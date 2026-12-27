import { DODGE } from '../config.js';
import { afterimage, dust } from '../fx/HitFx.js';

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

/**
 * Dodge:
 *  - Forward flick on ground: existing forward dodge roll (unchanged).
 *  - Backwards flick away from facing on ground: startled-cat back-spring!
 *    Arched puffed hop backwards -> quick backflip -> crouched landing STILL facing the enemy.
 *  - In the air: short air dash.
 */
export class Dodge {
  constructor(paddy) {
    this.p = paddy;
    this.scene = paddy.scene;
    this.active = false;
    this.air = false;
    this.kind = 'roll'; // 'roll' | 'backspring' | 'air'
    this.elapsed = 0;
    this.dir = 1;
    this.ghostT = 0;
    this.readyAt = 0;
    this.airUsed = false;
  }

  canStart(now, onFloor) {
    if (this.active || now < this.readyAt) return false;
    return onFloor || !this.airUsed;
  }

  start(now, onFloor, dir, kind = 'roll') {
    this.active = true;
    this.air = !onFloor;
    this.kind = this.air ? 'air' : kind;
    if (this.air) this.airUsed = true;
    this.elapsed = 0;
    this.dir = dir;
    this.ghostT = 0;
    if (!this.air) {
      dust(this.scene, this.p.sprite.x, this.p.sprite.y, dir, 5);
      if (this.kind === 'backspring') {
        // Nimble startled-cat upward spring backwards!
        this.p.sprite.body.setVelocityY(-285);
      }
    }
  }

  get duration() {
    if (this.air) return DODGE.airDashTime;
    return this.kind === 'backspring' ? 330 : DODGE.rollTime;
  }

  get progress() {
    return Math.min(1, this.elapsed / this.duration);
  }

  get invulnerable() {
    return this.active && this.elapsed < (this.kind === 'backspring' ? 250 : DODGE.invulnTime);
  }

  end(now) {
    if (!this.active) return;
    this.active = false;
    this.kind = 'roll';
    this.readyAt = now + DODGE.cooldown;
  }

  onLand() {
    this.airUsed = false;
  }

  /** Drive Paddy's speed. Returns true while still dodging. */
  update(now, dt) {
    if (!this.active) return false;
    this.elapsed += dt * 1000;
    const body = this.p.sprite.body;
    const u = this.progress;
    if (this.air) {
      body.setVelocityX(this.dir * DODGE.airDashSpeed * (1 - 0.35 * easeOutQuad(u)));
      body.setVelocityY(0);
    } else if (this.kind === 'backspring') {
      const speed = 560 + (140 - 560) * easeOutQuad(u);
      body.setVelocityX(this.dir * speed);
    } else {
      const speed = DODGE.rollSpeed + (DODGE.rollEndSpeed - DODGE.rollSpeed) * easeOutQuad(u);
      body.setVelocityX(this.dir * speed);
    }
    this.ghostT -= dt * 1000;
    if (this.ghostT <= 0 && u < 0.9) {
      this.ghostT = DODGE.ghostEvery;
      afterimage(this.scene, this.p.rig || this.p.view, this.kind === 'backspring' ? 0xd4f2ff : 0xbfe8ff, 0.38, 140);
    }
    if (u >= 1) {
      if (this.kind === 'backspring') dust(this.scene, this.p.sprite.x, this.p.sprite.y, -this.dir, 4);
      this.end(now);
      return false;
    }
    return true;
  }

  pose() {
    const u = this.progress;
    if (this.air) return { frame: 'k_run_03', angle: 0, sx: 1.12, sy: 0.9 };
    if (this.kind === 'backspring') {
      if (u < 0.18) return { frame: 'k_jump_00', angle: -10, sx: 0.92, sy: 1.18 };
      if (u < 0.82) {
        const t = (u - 0.18) / 0.64;
        return { frame: 'k_jump_03', angle: -360 * easeOutQuad(t), sx: 0.94, sy: 0.94, pivot: true };
      }
      return { frame: 'k_jump_00', angle: 0, sx: 1.12, sy: 0.84 };
    }
    if (u < 0.14) return { frame: 'k_jump_00', angle: 0, sx: 1.1, sy: 0.84 };
    if (u < 0.86) {
      const t = (u - 0.14) / 0.72;
      return { frame: 'k_jump_01', angle: 360 * easeOutQuad(t), sx: 0.9, sy: 0.9, pivot: true };
    }
    return { frame: 'k_jump_00', angle: 0, sx: 1.06, sy: 0.9 };
  }
}
