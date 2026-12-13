import { WORLD, PLATFORMS } from '../config.js';

const GRAVITY = 1500;
const GROUND_FRICTION = 2400;
const AIR_DRAG = 0.6;      // fraction of sideways speed kept per second in the air
const BOUNCE = 0.32;       // a hard landing bounces once
const DOWN_TIME = 520;     // lying down after a big hit
const GETUP_TIME = 300;
const HOME_AFTER = 1800;   // ms of rest away from home, then it pops back

/**
 * A practice dummy (cushion or straw sack). No AI and no damage: it just
 * reacts to Paddy's hits. Light hits push it back, the finisher knocks it
 * flying, the launcher sends it up for juggling, and it bounces, lies down
 * and gets back up.
 */
export class PracticeTarget {
  constructor(scene, x, kind = 'cushion') {
    this.scene = scene;
    this.kind = kind;
    this.w = kind === 'straw' ? 36 : 44;
    this.h = kind === 'straw' ? 52 : 30;
    this.homeX = x;
    this.x = x;
    this.bottom = WORLD.groundTop; // y of its base
    this.vx = 0;
    this.vy = 0;
    this.airborne = false;
    this.state = 'idle'; // idle | stagger | air | down | getup
    this.stateTime = 0;
    this.restTime = 0;
    this.lastSerial = -1;
    this.spin = 0;
    this.juggles = 0;

    const g = scene.add.container(x, this.bottom - this.h / 2);
    g.setDepth(6);
    this.container = g;
    this._draw(kind);
    this.shadow = scene.add.ellipse(x, WORLD.groundTop + 2, this.w, 8, 0x000000, 0.18).setDepth(5);
  }

  get y() {
    return this.bottom - this.h / 2;
  }

  _draw(kind) {
    const art = this.scene.add.graphics();
    if (kind === 'straw') {
      // A little straw sack on a short post.
      art.fillStyle(0x6b4a2a, 1);
      art.fillRect(-3, 4, 6, this.h / 2);
      art.fillStyle(0xc4a35a, 1);
      art.fillEllipse(0, -8, 30, 36);
      art.lineStyle(1.5, 0x8a6a30, 1);
      art.strokeEllipse(0, -8, 30, 36);
      art.lineStyle(1.2, 0x8a6a30, 0.7);
      art.lineBetween(-8, -18, 8, 2);
      art.lineBetween(8, -18, -8, 2);
      art.fillStyle(0x7a5228, 1);
      art.fillEllipse(0, -26, 10, 6);
    } else {
      // A small floor cushion.
      art.fillStyle(0xb86a4a, 1);
      art.fillRoundedRect(-22, -8, 44, 22, 8);
      art.fillStyle(0xd08a68, 1);
      art.fillRoundedRect(-22, -14, 44, 16, 8);
      art.lineStyle(1.5, 0x8a3e2a, 0.8);
      art.strokeRoundedRect(-22, -14, 44, 22, 8);
      art.fillStyle(0x8a3e2a, 1);
      art.fillCircle(0, -6, 2.5);
    }
    this.container.add(art);
    this.art = art;
    this.flash = this.scene.add.rectangle(0, kind === 'straw' ? -8 : -4, this.w, this.h, 0xffffff, 0);
    this.container.add(this.flash);
  }

  getBounds() {
    return { x: this.x - this.w / 2, y: this.bottom - this.h, w: this.w, h: this.h };
  }

  /**
   * Take a hit. serial stops one swing hitting twice.
   * Returns { airborne } (was it in the air when hit) or null if ignored.
   */
  hit(serial, move, dir) {
    if (serial === this.lastSerial) return null;
    this.lastSerial = serial;
    const wasAir = this.airborne;
    const k = wasAir ? move.airKnock : move.knock;
    this.vx = dir * k.x;
    this.vy = k.y;
    if (wasAir) this.juggles += 1;
    else this.juggles = 0;
    // Each juggle hit pops a little less, so it slowly comes back down.
    if (wasAir && this.vy < 0) this.vy *= Math.max(0.55, 1 - this.juggles * 0.06);
    if (this.vy < 0) {
      // Big pops fly (and land hard). Small pops are just a stagger hop.
      this.airborne = true;
      this.state = (this.vy < -250 || wasAir) ? 'air' : 'stagger';
    } else if (!this.airborne) {
      this.state = 'stagger';
    }
    this.stateTime = 0;
    this.restTime = 0;
    this.heavy = !!move.heavy;
    this.spin = dir * (move.heavy ? 720 : 360);

    // Squash + white flash.
    const tw = this.scene.tweens;
    tw.killTweensOf(this.flash);
    this.flash.setAlpha(1);
    tw.add({ targets: this.flash, alpha: 0, duration: 160 });
    this.container.setScale(1.22, 0.82);
    tw.add({ targets: this.container, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.easeOut' });
    return { airborne: wasAir };
  }

  /** Little jitter while the game is frozen on a hit. */
  jitter(on) {
    const dx = on ? (Math.random() - 0.5) * 6 : 0;
    this.container.x = this.x + dx;
  }

  update(dt) {
    this.stateTime += dt * 1000;
    if (this.airborne) {
      this.vy += GRAVITY * dt;
      this.vx *= Math.pow(AIR_DRAG, dt);
      const before = this.bottom;
      this.x += this.vx * dt;
      this.bottom += this.vy * dt;
      this.container.angle += this.spin * dt;
      const floor = this._floorBelow(before, this.bottom);
      if (floor !== null) this._land(floor);
    } else {
      // Slide to a stop on the ground.
      const s = Math.sign(this.vx);
      this.vx = s * Math.max(0, Math.abs(this.vx) - GROUND_FRICTION * dt);
      this.x += this.vx * dt;
      if (this.bottom < WORLD.groundTop && !this._onPlatform()) {
        this.airborne = true; // slid off a platform edge
        this.vy = 0;
      }
      this._groundState(dt);
    }
    // Stay inside the level.
    const minX = 30;
    const maxX = WORLD.width - 30;
    if (this.x < minX || this.x > maxX) {
      this.x = Phaser.Math.Clamp(this.x, minX, maxX);
      this.vx = -this.vx * 0.4;
    }
    this.container.x = this.x;
    this.container.y = this.bottom - this.h / 2;
    this.shadow.x = this.x;
    const lift = Math.max(0, WORLD.groundTop - this.bottom);
    this.shadow.setAlpha(this.bottom <= WORLD.groundTop + 1 ? 0.18 * Math.max(0.25, 1 - lift / 260) : 0);
    this.shadow.scaleX = Math.max(0.4, 1 - lift / 400);
  }

  _groundState(dt) {
    const c = this.container;
    if (this.state === 'stagger') {
      c.angle = Phaser.Math.Linear(c.angle, 0, Math.min(1, dt * 12));
      if (this.stateTime > 200 && Math.abs(this.vx) < 20) this.state = 'idle';
    } else if (this.state === 'down') {
      if (this.stateTime > DOWN_TIME) {
        this.state = 'getup';
        this.stateTime = 0;
        this.scene.tweens.add({ targets: c, angle: 0, duration: GETUP_TIME, ease: 'Back.easeOut' });
        this.container.setScale(1, 1);
      }
    } else if (this.state === 'getup') {
      if (this.stateTime > GETUP_TIME) this.state = 'idle';
    } else if (this.state === 'idle') {
      c.angle = Phaser.Math.Linear(c.angle, 0, Math.min(1, dt * 10));
      // Wandered far away or up on a ledge? Pop back home after a rest.
      const far = Math.abs(this.x - this.homeX) > 90 || this.bottom < WORLD.groundTop;
      this.restTime = far ? this.restTime + dt * 1000 : 0;
      if (this.restTime > HOME_AFTER) this._goHome();
    }
  }

  _land(floorY) {
    this.bottom = floorY;
    const hard = this.vy > 520 || this.heavy || this.juggles > 0 || this.state === 'air';
    if (hard && this.vy > 360 && !this._bounced) {
      // One bounce, then settle.
      this._bounced = true;
      this.vy = -this.vy * BOUNCE;
      this.vx *= 0.6;
      this.scene.events.emit('target-landed', this, true);
      return;
    }
    this._bounced = false;
    this.airborne = false;
    this.vy = 0;
    this.juggles = 0;
    this.heavy = false;
    this.scene.events.emit('target-landed', this, false);
    if (hard) {
      // Lie down on its side, then get up.
      this.state = 'down';
      this.stateTime = 0;
      const side = this.vx >= 0 ? 1 : -1;
      this.scene.tweens.add({ targets: this.container, angle: 90 * side, duration: 90 });
    } else {
      this.state = 'stagger';
      this.stateTime = 0;
    }
  }

  _floorBelow(before, after) {
    if (this.vy <= 0) return null;
    if (after >= WORLD.groundTop) return WORLD.groundTop;
    for (const p of PLATFORMS) {
      if (this.x >= p.x && this.x <= p.x + p.w && before <= p.y && after >= p.y) return p.y;
    }
    return null;
  }

  _onPlatform() {
    return PLATFORMS.some((p) => Math.abs(this.bottom - p.y) < 1 && this.x >= p.x && this.x <= p.x + p.w);
  }

  _goHome() {
    this.restTime = 0;
    const c = this.container;
    this.scene.tweens.add({
      targets: c,
      alpha: 0,
      duration: 160,
      onComplete: () => {
        this.x = this.homeX;
        this.bottom = WORLD.groundTop;
        this.vx = 0;
        this.vy = 0;
        c.angle = 0;
        c.setPosition(this.x, this.y);
        this.scene.tweens.add({ targets: c, alpha: 1, duration: 200 });
      },
    });
  }

  debugState() {
    return {
      kind: this.kind, x: Math.round(this.x), bottom: Math.round(this.bottom),
      vx: Math.round(this.vx), vy: Math.round(this.vy), airborne: this.airborne,
      state: this.state, angle: Math.round(this.container.angle), flash: this.flash.alpha,
    };
  }
}

export function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
