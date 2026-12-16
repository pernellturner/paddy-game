import { DODGE } from '../config.js';
import { afterimage, dust } from '../fx/HitFx.js';

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

/**
 * Dodge: a quick forward roll on the ground, or a short dash in the air
 * (once per jump). Paddy can't be hit for most of it. There is no roll
 * drawing yet, so the roll tumbles an existing jump frame around his middle
 * with see-through afterimages; the air dash stretches a run frame.
 */
export class Dodge {
  constructor(paddy) {
    this.p = paddy;
    this.scene = paddy.scene;
    this.active = false;
    this.air = false;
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

  start(now, onFloor, dir) {
    this.active = true;
    this.air = !onFloor;
    if (this.air) this.airUsed = true;
    this.elapsed = 0;
    this.dir = dir;
    this.ghostT = 0;
    if (!this.air) dust(this.scene, this.p.sprite.x, this.p.sprite.y, dir, 5);
  }

  get duration() {
    return this.air ? DODGE.airDashTime : DODGE.rollTime;
  }

  get progress() {
    return Math.min(1, this.elapsed / this.duration);
  }

  get invulnerable() {
    return this.active && this.elapsed < DODGE.invulnTime;
  }

  end(now) {
    if (!this.active) return;
    this.active = false;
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
    } else {
      const speed = DODGE.rollSpeed + (DODGE.rollEndSpeed - DODGE.rollSpeed) * easeOutQuad(u);
      body.setVelocityX(this.dir * speed);
    }
    this.ghostT -= dt * 1000;
    if (this.ghostT <= 0 && u < 0.9) {
      this.ghostT = DODGE.ghostEvery;
      afterimage(this.scene, this.p.rig || this.p.view);
    }
    if (u >= 1) {
      this.end(now);
      return false;
    }
    return true;
  }

  /** How Paddy looks during the dodge. */
  pose() {
    const u = this.progress;
    if (this.air) {
      return { frame: 'k_run_03', angle: 0, sx: 1.12, sy: 0.9 };
    }
    if (u < 0.14) return { frame: 'k_jump_00', angle: 0, sx: 1.1, sy: 0.84 };
    if (u < 0.86) {
      const t = (u - 0.14) / 0.72;
      return { frame: 'k_jump_01', angle: 360 * easeOutQuad(t), sx: 0.9, sy: 0.9, pivot: true };
    }
    return { frame: 'k_jump_00', angle: 0, sx: 1.06, sy: 0.9 };
  }
}
