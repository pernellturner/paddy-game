import { WORLD, WALLS } from '../config.js';
import { dust, starPoof, shockwave } from '../fx/HitFx.js';

const GRAVITY = 1360;
const GROUND_FRICTION = 2300;
const AIR_DRAG = 0.65;
const SLAM_BOUNCE = 0.58;   // high, readable bounce when slammed into the ground
const NORM_BOUNCE = 0.34;
const WINDUP_MS = 430;
const ATTACK_MS = 320;
const RECOVER_MS = 380;
const ATTACK_COOLDOWN_MS = 1600;
const KO_DIZZY_MS = 560;

const SPECS = {
  bulldog: {
    prefix: 'en_bulldog_m_',
    scale: 0.84,
    w: 74,
    h: 76,
    lungeSpeed: 390,
    detectRange: 250,
    atkRange: 195,
    footPad: 6,
  },
  possum: {
    prefix: 'en_possum_m_',
    scale: 0.86,
    w: 66,
    h: 64,
    lungeSpeed: 340,
    detectRange: 230,
    atkRange: 175,
    footPad: 5,
  },
};

/**
 * Family-friendly cartoon enemy (Grumpy Bulldog or Cheeky Possum).
 * Can telegraph and lunge-attack, be dodge-rolled through, hit, launched,
 * juggled, slammed with a ground bounce, and defeated with a dizzy-star poof.
 */
export class Enemy {
  constructor(scene, x, kind = 'bulldog', maxHp = 5) {
    this.scene = scene;
    this.kind = kind;
    this.spec = SPECS[kind] || SPECS.bulldog;
    this.homeX = x;
    this.maxHp = maxHp;
    this.w = this.spec.w;
    this.h = this.spec.h;

    this.shadow = scene.add.ellipse(x, WORLD.groundTop + 2, this.w * 0.9, 10, 0x000000, 0.2).setDepth(5);
    this.sprite = scene.add.image(x, WORLD.groundTop, this.spec.prefix + 'idle_00');
    this.sprite.setOrigin(0.5, 0.5);
    this.sprite.setScale(this.spec.scale);
    this.sprite.setDepth(8);

    // Cartoon "!" telegraph badge above the enemy during wind-up
    this.warn = scene.add.text(x, WORLD.groundTop - this.h - 24, '!', {
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: '28px',
      fontStyle: '900',
      color: '#ffe04a',
      stroke: '#3a2208',
      strokeThickness: 5,
    }).setOrigin(0.5).setDepth(14).setVisible(false);

    this.reset(x, maxHp);
  }

  reset(x = this.homeX, maxHp = this.maxHp) {
    this.homeX = x;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.alive = true;
    this.defeated = false;
    this.x = x;
    this.bottom = WORLD.groundTop;
    this.vx = 0;
    this.vy = 0;
    this.facing = -1; // faces left toward Paddy by default
    this.airborne = false;
    this.slammed = false;
    this.stingerKnock = false;
    this.spinKO = false;
    this.state = 'idle'; // idle | windup | attack | recover | hurt | air | ko | gone
    this.stateTime = 0;
    this.animTime = 0;
    this.cooldown = 400;
    this.lastSerial = -1;
    this.juggles = 0;
    this.floatLeft = 0;
    this.attackSerial = 0;
    this.attackDodged = false;
    this.attackHit = false;
    this.flashLeft = 0;

    this.sprite.setVisible(true).setAlpha(1).setAngle(0).clearTint();
    this.shadow.setVisible(true).setAlpha(0.2);
    this.warn.setVisible(false);
    this._syncVisual();
  }

  get y() {
    return this.bottom - this.h / 2;
  }

  getBounds() {
    if (!this.alive || this.state === 'ko' || this.state === 'gone') return null;
    return { x: this.x - this.w / 2, y: this.bottom - this.h, w: this.w, h: this.h };
  }

  /** Active attack hitbox while lunging, else null. */
  getAttackHitbox() {
    if (!this.alive || this.state !== 'attack') return null;
    if (this.stateTime < 30 || this.stateTime > ATTACK_MS - 40) return null;
    const reach = this.w * 0.78;
    const ax = this.facing > 0 ? this.x : this.x - reach;
    return { x: ax, y: this.bottom - this.h * 0.85, w: reach, h: this.h * 0.8 };
  }

  /** Manually start a telegraphed attack (useful for deterministic showcase). */
  triggerAttack(dir) {
    if (!this.alive || this.airborne || this.state === 'ko' || this.state === 'gone') return false;
    if (dir) this.facing = Math.sign(dir);
    this.state = 'windup';
    this.stateTime = 0;
    this.vx = 0;
    this.attackSerial += 1;
    this.attackDodged = false;
    this.attackHit = false;
    this.warn.setVisible(true).setScale(0.4);
    this.scene.tweens.add({ targets: this.warn, scale: 1.15, duration: 150, ease: 'Back.easeOut' });
    return true;
  }

  /** Take a hit from Paddy. Returns { airborne, defeated } or null if ignored. */
  hit(serial, move, dir) {
    if (!this.alive || this.state === 'ko' || this.state === 'gone') return null;
    if (serial === this.lastSerial) return null;
    this.lastSerial = serial;

    const wasAir = this.airborne;
    const k = wasAir ? move.airKnock : move.knock;
    // Keep knockback lively without sending enemies off-screen too fast
    const maxVx = move.mega ? 620 : (wasAir ? 260 : 420);
    this.vx = dir * Math.min(Math.abs(k.x), maxVx) * Math.sign(k.x || 1);
    this.vy = k.y;
    this.apexState = 'rise';
    this.apexLeft = 0;
    this.facing = -dir; // face Paddy when hit
    this.warn.setVisible(false);

    if (wasAir) this.juggles += 1;
    else this.juggles = 0;
    if (wasAir && this.vy < 0) {
      this.vy *= Math.max(0.78, 1 - this.juggles * 0.03);
    }

    this.slammed = !!(move.endHang && this.vy > 200);
    this.stingerKnock = move.dmc === 'stinger' && !wasAir;
    if (this.stingerKnock) this.vx = dir * 440;
    if (move.mega && this.vy < 0) {
      // Send a spinning defeated enemy up and clear of Paddy's dash.
      this.vy = Math.min(this.vy, -800);
      this.bottom -= 12;
      this.vx = dir * Math.max(Math.abs(this.vx), 760);
    }
    this.floatLeft = (move.highTime || move.label === 'Sky Launcher'
      || ['Aerial Rave 1', 'Aerial Rave 2', 'Aerial Rave 3'].includes(move.label)) ? 1800 : 0;
    if (this.vy < -180 || wasAir || this.slammed) {
      this.airborne = true;
      this.state = 'air';
    } else {
      this.state = 'hurt';
    }
    this.stateTime = 0;

    // Damage
    const dmg = move.mega === 'full' ? 99 : (move.mega === 'partial' ? 3 : (move.heavy ? 2 : 1));
    if (move.mega) this.spinKO = true;
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0) this.defeated = true;

    // Brief warm impact tint (keeps cartoon outlines readable, never a blocky white cutout)
    this.flashLeft = 45;
    this.sprite.setTint(0xffe7a8);
    const sx = this.spec.scale * (move.heavy ? 1.30 : 1.20);
    const sy = this.spec.scale * (move.heavy ? 0.72 : 0.82);
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.setScale(sx, sy);
    this.scene.tweens.add({
      targets: this.sprite,
      scaleX: this.spec.scale,
      scaleY: this.spec.scale,
      duration: 180,
      ease: 'Back.easeOut',
    });

    // Hit-stop freezes enemy updates, so show the reaction on this exact frame.
    if (move.dmc === 'stinger') {
      this.animTime = 0;
      this._syncVisual();
    }

    return { airborne: wasAir, defeated: this.defeated };
  }

  jitter(on) {
    if (!this.alive) return;
    const dx = on ? (Math.random() - 0.5) * 7 : 0;
    this.sprite.x = this.x + dx;
  }

  _startKo() {
    this.state = 'ko';
    this.stateTime = 0;
    this.airborne = false;
    this.bottom = WORLD.groundTop;
    this.vy = 0;
    this.vx *= 0.25;
    this.spinKO = false;
    this.sprite.setAngle(0);
    this.warn.setVisible(false);
    // Juicy ground squash on KO landing
    this.scene.tweens.killTweensOf(this.sprite);
    this.sprite.setScale(this.spec.scale * 1.28, this.spec.scale * 0.72);
    this.scene.tweens.add({ targets: this.sprite, scaleX: this.spec.scale, scaleY: this.spec.scale, duration: 200, ease: 'Back.easeOut' });
    dust(this.scene, this.x, WORLD.groundTop, 0, 6);
  }

  update(dt, paddyX, autoAI = true) {
    if (!this.alive) return;
    const ms = dt * 1000;
    this.stateTime += ms;
    this.animTime += ms;

    if (this.flashLeft > 0) {
      this.flashLeft -= ms;
      if (this.flashLeft <= 0) this.sprite.clearTint();
    }

    if (this.state === 'ko') {
      this.x += this.vx * dt;
      this.vx *= Math.pow(0.05, dt);
      if (this.stateTime >= KO_DIZZY_MS) {
        starPoof(this.scene, this.x, this.bottom - this.h * 0.45);
        this.alive = false;
        this.state = 'gone';
        this.sprite.setVisible(false);
        this.shadow.setVisible(false);
        this.warn.setVisible(false);
        return;
      }
      this._syncVisual();
      return;
    }

    if (this.airborne) {
      if (this.spinKO) this.sprite.angle += (this.vx >= 0 ? 1 : -1) * 860 * dt;
      const P = this.scene.paddy;
      const preparingStep = P && P.acroPending && P.acroPending.kind === 'enemy' && P.acroPending.target === this;
      if (preparingStep && !this.defeated) {
        // Hold the launch beneath Paddy while he gathers himself for Enemy Step.
        this.vy *= Math.exp(-dt / 0.07);
        this.vx *= Math.exp(-dt / 0.07);
        this.x += this.vx * dt;
      } else if (this.floatLeft > 0 && !this.defeated && !this.slammed) {
        this.floatLeft -= ms;
        const c = P && P.combat;
        if (c && (c.state !== 'hit' || !c.move || !c.move.air) && P.sprite.y < WORLD.groundTop - 5
            && this.stateTime > 180 && P.sprite.body.velocity.y > 120) {
          // Once Paddy starts dropping, the juggled enemy drops with him.
          this.floatLeft = 0;
        }
        if (c && c.state === 'hit' && c.move && c.move.air && !c.move.meteor) {
          // Keep the juggled enemy alongside Paddy through the longer aerial wind-ups.
          const targetY = Math.min(WORLD.groundTop, P.sprite.y + 18);
          const targetX = P.sprite.x + P.facing * 132;
          const desiredY = Phaser.Math.Clamp((targetY - this.bottom) * 9 + P.sprite.body.velocity.y * 0.65, -650, 1050);
          const desiredX = Phaser.Math.Clamp((targetX - this.x) * 5, -220, 220);
          const k = 1 - Math.exp(-dt / 0.10);
          this.vy += (desiredY - this.vy) * k;
          this.vx += (desiredX - this.vx) * k;
        } else {
          this._fall(dt);
          this.vx *= Math.pow(AIR_DRAG, dt);
        }
        this.x += this.vx * dt;
      } else {
        this._fall(dt);
        this.vx *= Math.pow(AIR_DRAG, dt);
        this.x += this.vx * dt;
      }
      this.bottom += this.vy * dt;

      if (this.bottom >= WORLD.groundTop) {
        this.bottom = WORLD.groundTop;
        const impactVy = this.vy;
        this.sprite.setAngle(0);
        if (this.slammed && impactVy > 220) {
          // Big slam bounce + squash + dust shockwave!
          this.slammed = false;
          this.vy = -Math.max(360, impactVy * SLAM_BOUNCE);
          this.vx *= 0.72;
          this.scene.tweens.killTweensOf(this.sprite);
          this.sprite.setScale(this.spec.scale * 1.32, this.spec.scale * 0.68);
          this.scene.tweens.add({ targets: this.sprite, scaleX: this.spec.scale, scaleY: this.spec.scale, duration: 190, ease: 'Back.easeOut' });
          shockwave(this.scene, this.x, WORLD.groundTop);
          this.scene.cameras.main.shake(120, 0.006);
        } else if (impactVy > 340) {
          this.vy = -impactVy * NORM_BOUNCE;
          this.vx *= 0.65;
          this.scene.tweens.killTweensOf(this.sprite);
          this.sprite.setScale(this.spec.scale * 1.24, this.spec.scale * 0.76);
          this.scene.tweens.add({ targets: this.sprite, scaleX: this.spec.scale, scaleY: this.spec.scale, duration: 170, ease: 'Back.easeOut' });
          dust(this.scene, this.x, WORLD.groundTop, 0, 5);
        } else {
          this.vy = 0;
          this.airborne = false;
          this.spinKO = false;
          if (this.defeated) {
            this._startKo();
          } else {
            this.state = 'hurt';
            this.stateTime = 0;
          }
        }
      }
    } else {
      // Grounded state machine
      if (this.state === 'windup') {
        this.vx = 0;
        if (this.stateTime >= WINDUP_MS) {
          this.state = 'attack';
          this.stateTime = 0;
          this.warn.setVisible(false);
          this.vx = this.facing * this.spec.lungeSpeed;
          dust(this.scene, this.x, WORLD.groundTop, this.facing, 6);
        }
      } else if (this.state === 'attack') {
        this.x += this.vx * dt;
        this.vx *= Math.pow(0.18, dt);
        if (this.stateTime >= ATTACK_MS) {
          this.state = 'recover';
          this.stateTime = 0;
          this.vx = 0;
        }
      } else if (this.state === 'recover') {
        if (this.stateTime >= RECOVER_MS) {
          this.state = 'idle';
          this.stateTime = 0;
          this.cooldown = ATTACK_COOLDOWN_MS;
        }
      } else if (this.state === 'hurt') {
        this.x += this.vx * dt;
        const dec = (this.stingerKnock ? 1100 : GROUND_FRICTION) * dt;
        if (Math.abs(this.vx) <= dec) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * dec;
        if (this.defeated && this.stateTime >= 220) {
          this._startKo();
        } else if (this.stateTime >= 340 && !(this.stingerKnock && this.vx !== 0)) {
          this.state = 'idle';
          this.stateTime = 0;
          this.cooldown = 700;
        }
      } else {
        // idle
        this.x += this.vx * dt;
        this.vx *= Math.pow(0.05, dt);
        if (this.cooldown > 0) this.cooldown -= ms;
        if (paddyX !== undefined) {
          const dx = paddyX - this.x;
          if (Math.abs(dx) > 12) this.facing = Math.sign(dx);
          if (autoAI && this.cooldown <= 0 && Math.abs(dx) <= this.spec.atkRange) {
            this.triggerAttack(Math.sign(dx));
          }
        }
      }
    }

    this.x = Phaser.Math.Clamp(this.x, 50, WORLD.width - 50);
    // Keep enemies outside solid stone walls (bounce cleanly off pillar sides)
    for (const w of (WALLS || [])) {
      const halfW = this.w * 0.52;
      if (this.bottom > w.y + 8 && (this.bottom - this.h) < w.y + w.h) {
        if (this.x > w.x - halfW && this.x < w.x + w.w / 2) {
          this.x = w.x - halfW;
          if (this.vx > 0) this.vx = -this.vx * 0.35;
        } else if (this.x < w.x + w.w + halfW && this.x >= w.x + w.w / 2) {
          this.x = w.x + w.w + halfW;
          if (this.vx < 0) this.vx = -this.vx * 0.35;
        }
      }
    }
    this._syncVisual();
  }

  _fall(dt) {
    if (this.slammed) {
      this.vy += GRAVITY * 2.3 * dt;
      this.vy = Math.min(this.vy, 1250);
      return;
    }
    if (this.apexState === 'hang') {
      this.apexLeft -= dt * 1000;
      this.vy = 0;
      if (this.apexLeft <= 0) {
        this.apexState = 'fall';
        this.vy = 25;
      }
      return;
    }
    if (this.vy < 0) {
      // Rising enemies decelerate; tiny knock-ups still get a short apex.
      this.vy += GRAVITY * dt;
      if (this.vy >= 0) {
        this.apexState = 'hang';
        this.apexLeft = 85;
        this.vy = 0;
      }
    } else {
      this.apexState = 'fall';
      this.vy += GRAVITY * 2.15 * dt;
      this.vy = Math.min(this.vy, 1180);
    }
  }

  _syncVisual() {
    let act = 'idle';
    let fps = 6;
    if (this.state === 'windup') { act = 'wind'; fps = 9; }
    else if (this.state === 'attack') { act = 'atk'; fps = 12; }
    else if (this.state === 'hurt') { act = 'hurt'; fps = 10; }
    else if (this.state === 'air') { act = 'air'; fps = 10; }
    else if (this.state === 'ko') { act = 'ko'; fps = 7; }

    // Never play upside-down bulldog ko_01, and use upright hurt pose when descending near ground!
    if (act === 'air' && this.bottom >= WORLD.groundTop - 28 && this.vy >= 0) {
      act = 'hurt';
      fps = 10;
    }
    const koSeq = this.kind === 'bulldog' ? [0, 2, 2, 3] : [0, 1, 2, 3];
    // The bulldog's airborne drawings tumble inconsistently; use one readable
    // knocked-back pose while moving through the air, following its arc.
    const idx = act === 'ko'
      ? koSeq[Math.min(3, Math.floor((this.stateTime / KO_DIZZY_MS) * 4))]
      : (act === 'air' && this.kind === 'bulldog' ? 0 : Math.floor((this.animTime / 1000) * fps) % 4);
    const key = this.spec.prefix + act + '_0' + idx;
    if (this.scene.textures.exists(key)) this.sprite.setTexture(key);

    const halfH = (this.sprite.displayHeight || this.h) * 0.5;
    const clampedY = Math.min(this.bottom - halfH + this.spec.footPad, WORLD.groundTop - halfH + 2);
    this.sprite.setPosition(this.x, clampedY);
    // Source art faces right; flipX when facing left
    this.sprite.setFlipX(this.facing < 0);
    this.sprite.setDepth(8);

    const hAbove = Math.max(0, WORLD.groundTop - this.bottom);
    const shScale = Math.max(0.35, 1 - hAbove / 280);
    this.shadow.setPosition(this.x, WORLD.groundTop + 2).setScale(shScale, shScale);

    if (this.warn.visible) {
      this.warn.setPosition(this.x, this.bottom - this.h - 22);
    }
  }

  debugState() {
    return {
      kind: this.kind, x: Math.round(this.x), bottom: Math.round(this.bottom),
      hp: this.hp, state: this.state, airborne: this.airborne, alive: this.alive,
    };
  }
}
