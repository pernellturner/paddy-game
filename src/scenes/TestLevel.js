import { GAME, WORLD, PLATFORMS, MOVE, CAMERA, COMBO } from '../config.js';
import { PracticeTarget, overlaps } from '../targets/PracticeTarget.js';
import { Enemy } from '../enemies/Enemy.js';
import { Paddy } from '../player/Paddy.js';
import { InputState, hookKeyboard, mountTouchControls, gaitFromStick } from '../input/TouchControls.js';
import { Sfx, thump, chime , megaBoom } from '../audio/Sfx.js';
import { hitSpark, dust, dodgeFlash , megaClawFx } from '../fx/HitFx.js';
import { StyleMeter } from '../ui/StyleMeter.js';

export class TestLevel extends Phaser.Scene {
  constructor() {
    super('TestLevel');
  }

  create() {
    this.input.addPointer(3);
    this.physics.world.setBounds(0, 0, WORLD.width, WORLD.height);
    this.physics.world.gravity.y = MOVE.gravity;

    this._drawBackdrop();
    this._buildGroundAndPlatforms();

    this.paddy = new Paddy(this, WORLD.spawnX, WORLD.spawnY);
    this.targets = [
      new PracticeTarget(this, 320, 'cushion'),
      new PracticeTarget(this, 445, 'straw'),
    ];
    this.enemies = [
      new Enemy(this, 1420, 'bulldog', 12),
      new Enemy(this, 1960, 'possum', 10),
    ];
    this.enemyAutoAI = true;
    this.hideHud = new URLSearchParams(location.search).get('hud') === '0';
    if (this.hideHud) {
      const ui = document.getElementById('touch-ui');
      if (ui) ui.style.display = 'none';
    }

    this.physics.add.collider(this.paddy.sprite, this.ground);
    this.physics.add.collider(
      this.paddy.sprite,
      this.platforms,
      null,
      (player, platform) => {
        const body = player.body;
        return body.velocity.y >= 0 && body.bottom <= platform.body.top + 10;
      },
      this,
    );

    // The camera is driven by hand (see _updateCamera) so it can glide with
    // a steady, time-based ease and lead him in the direction he's running.
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
    this.cameras.main.setRoundPixels(false);
    this._snapCamera();
    // After the physics step: draw Paddy where his body ended up, then move
    // the camera, so both use the very same position.
    this.events.on('postupdate', (time, delta) => {
      this.paddy.syncView();
      this._updateCamera(Math.min(delta, 50) / 1000);
    });

    this.inputState = new InputState();
    hookKeyboard(this, this.inputState);
    mountTouchControls(this.inputState);

    this._hitStopLeft = 0;
    this._frozenTargets = [];
    this._shakeUntil = 0;
    this.clock = 0; // game time; it stops while a hit freezes the action
    this.meter = new StyleMeter();
    this._lastRank = 0;
    this.events.on('target-landed', (t, bounced) => {
      dust(this, t.x, t.bottom, 0, bounced ? 6 : 4);
      if (!bounced) this.cameras.main.shake(60, 0.002);
    });
    this._exposeDebug();
  }

  _snapCamera() {
    const cam = this.cameras.main;
    const s = this.paddy.sprite;
    this.lookAhead = 0;
    this.camVel = 0;
    this._camKickX = 0;
    this._camKickY = 0;
    this._chargeZoom = 1;
    this.camX = Phaser.Math.Clamp(s.x - GAME.width / 2, 0, WORLD.width - GAME.width);
    this.camAim = s.x - GAME.width / 2;
    cam.setScroll(this.camX, 0);
  }

  /**
   * Smooth-damp follow: critically damped, so it never overshoots, and it is
   * written in seconds so it looks identical at 30, 60 or 120 frames a second.
   * The view leads a little in the direction he is running.
   */
  _updateCamera(dt) {
    if (dt <= 0) return;
    const s = this.paddy.sprite;
    const vx = s.body.velocity.x;
    const wantLead = Phaser.Math.Clamp(vx / MOVE.speed, -1, 1) * CAMERA.lookAhead;
    this.lookAhead += (wantLead - this.lookAhead) * (1 - Math.exp(-dt / CAMERA.lookAheadTime));
    // Dead zone: small moves (a swipe lunge, a shuffle) don't drag the view;
    // only the part of a move beyond it does, so the camera stays calm.
    const want = s.x + this.lookAhead - GAME.width / 2;
    const off = want - this.camAim;
    if (Math.abs(off) > CAMERA.deadZone) this.camAim += off - Math.sign(off) * CAMERA.deadZone;
    const target = Phaser.Math.Clamp(this.camAim, 0, WORLD.width - GAME.width);
    const omega = 2 / CAMERA.smoothTime;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.camX - target;
    const temp = (this.camVel + omega * change) * dt;
    this.camVel = (this.camVel - omega * temp) * decay;
    this.camX = target + (change + temp) * decay;
    const cam = this.cameras.main;
    // Decay directional hit camera kick smoothly back to 0
    const kDecay = Math.exp(-dt * 18);
    this._camKickX = (this._camKickX || 0) * kDecay;
    this._camKickY = (this._camKickY || 0) * kDecay;
    if (Math.abs(this._camKickX) < 0.08) this._camKickX = 0;
    if (Math.abs(this._camKickY) < 0.08) this._camKickY = 0;
    // Subtle camera zoom-in while Paddy powers up his charged swipe (1.0 -> 1.07)
    const cState = this.paddy.combat;
    const wantZoom = (cState.state === 'charge' && cState.chargeStage >= 1) ? (1 + cState.chargeStage * 0.025) : 1;
    this._chargeZoom = (this._chargeZoom || 1) + (wantZoom - (this._chargeZoom || 1)) * (1 - Math.exp(-dt * 8));
    if (Math.abs(this._chargeZoom - 1) > 0.001) {
      cam.setZoom(this._chargeZoom);
      cam.setScroll(this.camX + this._camKickX, this._camKickY);
    } else if (cam.zoom !== 1 && cam.zoom < 1.15) {
      cam.setZoom(1);
      cam.setScroll(this.camX + this._camKickX, this._camKickY);
    } else if (cam.zoom !== 1) {
      cam.setScroll(this.camX + this._camKickX, s.y - 50 - GAME.height / 2 + this._camKickY);
    } else {
      cam.setScroll(this.camX + this._camKickX, this._camKickY);
    }
  }

  _drawBackdrop() {
    const g = this.add.graphics();
    const h = WORLD.height;
    const w = WORLD.width;
    // Smooth sky gradient (canvas texture, no banding).
    if (!this.textures.exists('sky')) {
      const tex = this.textures.createCanvas('sky', 2, h);
      const ctx = tex.getContext();
      const grd = ctx.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#6eb0d6');
      grd.addColorStop(0.55, '#b9dce8');
      grd.addColorStop(1, '#e8ecd2');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 2, h);
      tex.refresh();
    }
    this.add.image(0, 0, 'sky').setOrigin(0, 0).setDisplaySize(w, h).setDepth(-3);

    // Distant hills, decorative only.
    g.fillStyle(0x6fa37a, 0.55);
    g.fillEllipse(400, WORLD.groundTop + 10, 700, 180);
    g.fillEllipse(1200, WORLD.groundTop + 20, 900, 200);
    g.fillStyle(0x5b8d68, 0.5);
    g.fillEllipse(2000, WORLD.groundTop + 16, 800, 190);
    g.fillEllipse(2700, WORLD.groundTop + 8, 640, 160);

    // Soft clouds.
    const cloud = (x, y, s) => {
      g.fillStyle(0xffffff, 0.55);
      g.fillEllipse(x, y, 90 * s, 36 * s);
      g.fillEllipse(x + 34 * s, y + 4 * s, 70 * s, 30 * s);
      g.fillEllipse(x - 30 * s, y + 6 * s, 64 * s, 26 * s);
    };
    cloud(260, 70, 1);
    cloud(780, 50, 0.8);
    cloud(1400, 80, 1.15);
    cloud(1980, 44, 0.9);
    cloud(2520, 72, 1);

    this.add.text(180, 56, "Paddy's Way Home", {
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: '28px',
      color: '#f7f4ea',
      stroke: '#2c4c5c',
      strokeThickness: 4,
    }).setOrigin(0, 0).setDepth(1);

    this.add.text(180, 90, 'Tap swipe to combo. Hold, let go to launch. Flick the stick to roll.', {
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#2c4c5c',
    }).setOrigin(0, 0).setDepth(1);

    g.setDepth(-2);
  }

  _buildGroundAndPlatforms() {
    this.ground = this.physics.add.staticGroup();
    this.platforms = this.physics.add.staticGroup();

    const ground = this.add.rectangle(
      WORLD.width / 2,
      WORLD.groundTop + WORLD.groundDepth / 2,
      WORLD.width,
      WORLD.groundDepth,
      0x6b9a45,
    );
    this.physics.add.existing(ground, true);
    this.ground.add(ground);
    // Grass lip + dirt body (visual only).
    this.add.rectangle(
      WORLD.width / 2,
      WORLD.groundTop + 6,
      WORLD.width,
      12,
      0x7fb350,
    ).setDepth(0);
    this.add.rectangle(
      WORLD.width / 2,
      WORLD.groundTop + WORLD.groundDepth / 2 + 18,
      WORLD.width,
      WORLD.groundDepth - 24,
      0x8b5a3c,
    );

    for (const p of PLATFORMS) {
      const plat = this.add.rectangle(p.x + p.w / 2, p.y + p.h / 2, p.w, p.h, 0x7aa44e);
      plat.setStrokeStyle(2, 0x4e7530);
      this.physics.add.existing(plat, true);
      this.platforms.add(plat);
    }
  }

  _exposeDebug() {
    const debug = new URLSearchParams(location.search).has('debug');
    this._debug = debug;
    if (debug) {
      this.physics.world.createDebugGraphic();
      this._hitboxGfx = this.add.graphics().setDepth(20);
    }
    window.__paddy = {
      getState: () => this.paddy.getState(),
      setPos: (x, y) => {
        this.paddy.sprite.setPosition(x, y);
        this.paddy.sprite.body.reset(x, y);
        this.paddy.sprite.body.setVelocity(0, 0);
        this.paddy.canDouble = true;
        this.paddy.djUntil = 0;
        this.paddy.squashUntil = 0;
        this.paddy.landingUntil = 0;
        this.paddy.variableJump = false;
        this.paddy.sprite.setAngle(0);
        this.paddy.visSX = 1;
        this.paddy.visSY = 1;
        this.paddy.gait = 'idle';
        this.paddy.combat.clear();
        this.paddy.combat.holdFrom = null;
        this.paddy.combat.pending = null;
        this.paddy.combat.lastKey = null;
        this.paddy.dodge.active = false;
        this._endHitStop();
        this.paddy._setCrouching(false);
        this.paddy.stridePhase = 0;
        this.paddy.accelNow = MOVE.startAccel;
        this._snapCamera();
      },
      startLog: () => { this._paddyLog = []; this._paddyLogging = true; },
      stopLog: () => { this._paddyLogging = false; return this._paddyLog || []; },
      isFlipX: () => this.paddy.sprite.flipX,
      zoom: (z) => this.cameras.main.setZoom(z), // close-up for animation checks
      world: { width: WORLD.width, height: WORLD.height, groundTop: WORLD.groundTop },
      platforms: PLATFORMS.slice(),
      camera: () => ({
        x: this.cameras.main.scrollX,
        y: this.cameras.main.scrollY,
      }),
      gaitFromStick,
      targets: () => this.targets.map((t) => t.debugState()),
      enemies: () => this.enemies.map((e) => e.debugState()),
      setAutoAI: (on) => { this.enemyAutoAI = !!on; },
      triggerEnemyAttack: (i, dir) => this.enemies[i] && this.enemies[i].triggerAttack(dir),
      resetEnemies: (xs) => {
        this.enemies.forEach((e, i) => e.reset(xs && xs[i] !== undefined ? xs[i] : e.homeX));
      },
      style: () => this.meter.state(),
      clock: () => this.clock,
      flicks: () => this.inputState.flickCount || 0,
      sfx: () => ({ unlocked: Sfx.unlocked, whoosh: Sfx.whooshCount, thump: Sfx.thumpCount }),
      hitStopLeft: () => this._hitStopLeft,
      isShaking: () => this.time.now < this._shakeUntil,
    };
  }

  _resolveHits() {
    const hb = this.paddy.getHitbox();
    if (!hb) return;
    const combat = this.paddy.combat;
    const move = combat.hitInfo();
    const dir = this.paddy.facing;
    const hitNow = [];
    for (const target of [...this.targets, ...this.enemies]) {
      const tb = target.getBounds();
      if (!tb || !overlaps(hb, tb)) continue;
      const res = target.hit(combat.serial, move, dir);
      if (!res) continue;
      hitNow.push(target);
      // Spark where the swipe and the target overlap.
      const x = (Math.max(hb.x, tb.x) + Math.min(hb.x + hb.w, tb.x + tb.w)) / 2;
      const y = (Math.max(hb.y, tb.y) + Math.min(hb.y + hb.h, tb.y + tb.h)) / 2;
      const kn = res.airborne ? (move.airKnock || move.knock) : move.knock;
      const sparkAng = kn && kn.y < -300 ? -38 : (kn && kn.y > 300 ? 55 : -10);
      if (move.mega) megaClawFx(this, x, y, dir, move.mega === 'full');
      hitSpark(this, x, y, dir, !!move.heavy, sparkAng);
      if (combat.move && combat.move.lungeSlam) combat.onLungeHit();
      const pts = move.style * (combat.nice ? COMBO.niceStyleBonus : 1);
      this.meter.addHit(this.clock, combat.key, pts, res.airborne);
    }
    if (!hitNow.length) return;
    if (move.mega) megaBoom(); else thump(!!move.heavy);
    const rank = this.meter.rank();
    if (rank > this._lastRank) chime();
    this._lastRank = rank;
    // Hit-freeze: everything that was hit (and Paddy) holds still for a beat.
    this._hitStopLeft = Math.max(this._hitStopLeft, move.hitStop);
    this._frozenTargets = hitNow;
    this.physics.world.pause();
    // Small directional camera kick along the blow vector (Dead Cells impact feel)
    const kn0 = move.air ? (move.airKnock || move.knock) : move.knock;
    this._camKickX = dir * (move.heavy ? 7.5 : 3.5);
    this._camKickY = kn0 && kn0.y < -300 ? -4.5 : (kn0 && kn0.y > 300 ? 7.0 : 0);
    if (move.heavy) this.cameras.main.shake(move.shakeTime, move.shake * 0.7);
    this._shakeUntil = this.time.now + move.shakeTime;
  }

  _endHitStop() {
    this._hitStopLeft = 0;
    for (const t of this._frozenTargets) t.jitter(false);
    this._frozenTargets = [];
    if (this.physics.world.isPaused) this.physics.world.resume();
  }

  _resolveEnemyAttacks() {
    const s = this.paddy.sprite;
    const pb = { x: s.x - 24, y: s.y - 54, w: 48, h: 54 };
    for (const e of this.enemies) {
      const ab = e.getAttackHitbox();
      if (!ab || !overlaps(pb, ab)) continue;
      if (this.paddy.isInvulnerable()) {
        if (!e.attackDodged) {
          e.attackDodged = true;
          dodgeFlash(this, s.x, s.y, this.paddy.facing);
          chime();
        }
      } else if (!e.attackHit) {
        e.attackHit = true;
        // Fair risk: getting caught while charging interrupts the charge!
        if (this.paddy.combat.state === 'charge') this.paddy.combat.cancel(this.clock);
        // Gentle family-friendly knockback nudge if caught without rolling
        s.body.setVelocityX(e.facing * 240);
        s.body.setVelocityY(-180);
        this.cameras.main.shake(70, 0.003);
      }
    }
  }

  _drawHitbox() {
    if (!this._hitboxGfx) return;
    this._hitboxGfx.clear();
    const hb = this.paddy.getHitbox();
    if (!hb) return;
    this._hitboxGfx.lineStyle(2, 0xff4d4d, 0.95);
    this._hitboxGfx.fillStyle(0xff4d4d, 0.22);
    this._hitboxGfx.fillRect(hb.x, hb.y, hb.w, hb.h);
    this._hitboxGfx.strokeRect(hb.x, hb.y, hb.w, hb.h);
  }

  _log(extra) {
    if (!this._paddyLogging) return;
    const s = this.paddy.getState();
    s.t = this.clock;
    Object.assign(s, extra);
    this._paddyLog.push(s);
  }

  update(time, delta) {
    if (!this.paddy) return;
    this.inputState.sync();
    if (this._hitStopLeft > 0) {
      this._hitStopLeft -= delta;
      this.paddy.combat.frozen += delta;
      for (const t of this._frozenTargets) {
        t.jitter(true);
        if (t.flashLeft > 0) {
          t.flashLeft -= delta;
          if (t.flashLeft <= 0 && t.sprite) t.sprite.clearTint();
        }
      }
      if (this._hitStopLeft <= 0) this._endHitStop();
      this._drawHitbox();
      this._log({ hitStop: true });
      return;
    }
    const step = Math.min(delta, 50);
    this.clock += step;
    const dt = step / 1000;
    this.paddy.update(this.clock, step, this.inputState);
    for (const t of this.targets) t.update(dt);
    const px = this.paddy.sprite.x;
    for (const e of this.enemies) e.update(dt, px, this._autoEnemyAI);
    this._resolveHits();
    this._resolveEnemyAttacks();
    this.meter.update(this.clock, dt);
    this._drawHitbox();
    this._log({});

    if (this.paddy.sprite.y > WORLD.height + 80) {
      this.paddy.sprite.setPosition(WORLD.spawnX, WORLD.spawnY);
      this.paddy.sprite.body.setVelocity(0, 0);
    }
  }
}
