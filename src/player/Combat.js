import { MOVES, COMBO } from '../config.js';
import { whoosh, chargeTick } from '../audio/Sfx.js';
import { slashArc, afterimage, dust, speedLines, ChargeRing } from '../fx/HitFx.js';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export class Combat {
  constructor(paddy) {
    this.p = paddy;
    this.scene = paddy.scene;
    this.ring = new ChargeRing(this.scene);
    this.serial = 0;
    this.hangs = 0;
    this.lastKey = null;
    this.lastEnd = -99999;
    this.pending = null;
    this.fumbled = false;
    this.nice = false;
    this.holdFrom = null;
    this.clear();
  }

  clear() {
    this.state = null; // null | 'hit' | 'charge'
    this.key = null;
    this.move = null;
    this.fi = 0;
    this.fElapsed = 0;
    this.elapsed = 0;
    this.struck = false;
    this.hanging = false;
    this.charge = 0;
    this.chargeStage = 0; // 0 = launcher, 1..3 = Mega Pounce Claw stages
    this.chargeTime = 0;
    this.lungeMoved = 0;
    this.zigIdx = -1;
    this.zigMoved = 0;
    this.ghostT = 0;
    this.lastFi = -1;
    this.frozen = 0;
    this.ring.clear();
  }

  get active() { return this.state !== null; }
  get frameSpec() { return this.move ? this.move.frames[this.fi] : null; }
  get phase() {
    if (this.state === 'charge') return 'charge';
    return this.frameSpec ? this.frameSpec.phase : null;
  }

  press(now) {
    this.holdFrom = now;
    if (this.state === 'charge') return;
    if (this.state === null) {
      const gap = now - this.lastEnd;
      const onBeat = gap <= COMBO.niceAfter;
      this.pending = { at: now, nice: onBeat };
      return;
    }
    if (this.elapsed >= this.move.windowOpen) {
      this.pending = { at: now, nice: true };
    } else {
      this.fumbled = true;
      this.pending = { at: now, nice: false };
    }
  }

  hasBuffered() { return this.pending !== null; }
  canCancel() { return this.state === 'hit' && this.elapsed >= this.move.cancelAt; }
  canDodgeCancel() { return this.state === 'charge' || (this.state === 'hit' && this.phase !== 'windup'); }

  cancel(now) {
    if (!this.active) return;
    if (this.state === 'hit') {
      this.lastKey = this.key;
      this.lastEnd = now;
    }
    this.pending = null;
    this.clear();
  }

  onLand(now) {
    this.hangs = 0;
    if (this.move && this.move.air) {
      this.clear();
      this.lastKey = null;
    }
  }

  update(now, dt, input, onFloor) {
    // Release of Swipe button
    if (!input.attackHeld) {
      if (this.state === 'charge') {
        const stage = this.chargeStage;
        const fullLauncher = this.charge >= 1;
        this.clear();
        if (onFloor) {
          if (stage >= 3) this._start('megaClaw', now, input);
          else if (stage >= 1) this._start('megaClawPartial', now, input);
          else if (fullLauncher) this._start('launcher', now, input);
        }
      }
      this.holdFrom = null;
    }

    // Queued tap fires on cancel point or when free
    if (this.pending && this.state !== 'charge'
      && (this.state === null || (this.canCancel() && !this.fumbled))) {
      const tap = this.pending;
      this.pending = null;
      this._startNext(now, onFloor, input, tap);
    }

    // Hold Swipe on ground -> enter charge (short hold = Sky Launcher, longer hold = 3-stage Mega Pounce Claw!)
    const held = this.holdFrom === null ? 0 : now - this.holdFrom;
    if (this.state === null && this.holdFrom !== null && onFloor && held >= 160) {
      this.state = 'charge';
      this.chargeTime = 0;
      this.chargeStage = 0;
    }
    if (this.state === 'charge') {
      if (!onFloor) {
        this.clear();
      } else {
        this.chargeTime += dt * 1000;
        this.charge = clamp01(held / COMBO.chargeTime);
        const prevStage = this.chargeStage;
        const stage = held >= COMBO.powerStage3 ? 3 : (held >= COMBO.powerStage2 ? 2 : (held >= COMBO.powerStage1 ? 1 : 0));
        this.chargeStage = stage;
        if (stage > prevStage) chargeTick(stage);
        const s = this.p.sprite;
        const pct = stage >= 1 ? clamp01((held - COMBO.powerStage1) / (COMBO.powerStage3 - COMBO.powerStage1)) : clamp01((held - 160) / (COMBO.chargeTime - 160));
        this.ring.draw(s.x, s.y - 34, Math.max(0.15, pct), dt, stage);
      }
    }

    if (this.state === 'hit') this._advance(now, dt, onFloor);
  }

  _startNext(now, onFloor, input, tap) {
    let key;
    let nice = false;
    let timing = 'start';
    const last = this.state === 'hit' ? MOVES[this.key] : (this.lastKey ? MOVES[this.lastKey] : null);
    const gap = this.state === 'hit' ? 0 : tap.at - this.lastEnd;
    const sameGround = last && !!last.air === !onFloor;
    if (last && sameGround && gap <= COMBO.chainWindow) {
      key = last.next;
      nice = tap.nice;
      timing = 'chain';
    } else if (last && sameGround && last.branch && gap <= COMBO.branchWindow) {
      key = last.branch;
      nice = true;
      timing = 'branch';
    } else {
      key = onFloor ? COMBO.groundStart : COMBO.airStart;
    }
    if (!!MOVES[key].air === onFloor) key = onFloor ? COMBO.groundStart : COMBO.airStart;
    this._start(key, now, input);
    this.nice = nice;
    this.timing = timing;
    if (nice) this.p.onNiceTiming(timing);
  }

  _start(key, now, input) {
    if (input.moveX) this.p.setFacing(Math.sign(input.moveX));
    this.clear();
    this.fumbled = false;
    this.nice = false;
    this.timing = 'start';
    this.state = 'hit';
    this.key = key;
    this.move = MOVES[key];
    this.serial += 1;
    const body = this.p.sprite.body;
    const windup = this.move.frames.filter((f) => f.phase === 'windup').reduce((a, f) => a + f.duration, 0);
    const strike = this.move.frames.filter((f) => f.phase === 'strike').reduce((a, f) => a + f.duration, 0);
    this.lungeFrom = this.move.lungeOnStrike ? windup * 0.45 : 0;
    this.lungeDur = this.move.lungeOnStrike ? windup * 0.55 + strike + 30 : windup + 75;
    if (this.move.air) {
      this.hanging = this.hangs < COMBO.maxHangs;
      if (this.hanging) {
        this.hangs += 1;
        body.setVelocityY(Math.min(body.velocity.y * 0.1, 0) + COMBO.hangLift);
      }
      body.setVelocityX(body.velocity.x * 0.35 + this.p.facing * 85);
    } else {
      body.setVelocityX(body.velocity.x * 0.55);
      if (this.move.lunge || this.move.zigzag) dust(this.scene, this.p.sprite.x, this.p.sprite.y, this.p.facing, this.move.heavy ? 7 : 4);
    }
    this.p.onAttackStart();
  }

  _advance(now, dt, onFloor) {
    const ms = dt * 1000;
    this.elapsed += ms;
    this.fElapsed += ms;
    const frames = this.move.frames;
    while (this.fElapsed >= frames[this.fi].duration) {
      this.fElapsed -= frames[this.fi].duration;
      this.fi += 1;
      if (this.fi >= frames.length) {
        this._finish(now);
        return;
      }
    }
    if (this.fi !== this.lastFi) {
      const prev = this.lastFi >= 0 ? frames[this.lastFi] : null;
      if (this.move.multi && this.phase === 'strike' && prev && prev.phase !== 'strike') {
        this.struck = false;
        this.serial += 1;
      }
      // Skid dust when Mega Pounce Claw enters its cool stop pose!
      if (this.move.mega && this.phase === 'recover' && prev && prev.phase === 'strike') {
        dust(this.scene, this.p.sprite.x, this.p.sprite.y, -this.p.facing, 8);
      }
      this.lastFi = this.fi;
    }
    if (this.phase === 'strike' && !this.struck) {
      this.struck = true;
      this._onStrike();
    }

    // Zoomies back-and-forth zigzag multi-dash root motion!
    if (this.move.zigzag && this.phase === 'strike' && onFloor) {
      const zIdx = Math.min(this.move.zigzag.length - 1, this.zigIdx);
      const dist = this.move.zigzag[zIdx];
      const dur = frames[this.fi].duration;
      const want = dist * easeOutCubic(this.fElapsed / dur);
      const step = want - this.zigMoved;
      this.zigMoved = want;
      this.p.sprite.x += step * this.p.facing;
    } else if (!this.move.air && this.move.lunge && onFloor) {
      // Standard & Mega Pounce Claw forward root-motion lunge
      const u = (this.elapsed - this.lungeFrom) / this.lungeDur;
      const want = this.move.lunge * easeOutCubic(u);
      const step = want - this.lungeMoved;
      if (step > 0) {
        this.lungeMoved = want;
        this.p.sprite.x += step * this.p.facing;
      }
    }

    // Subtle motion afterimages on fast moves only (blazing golden trail on Mega Pounce Claw & Zoomies!)
    const isMega = !!this.move.mega;
    const isZoom = !!this.move.zigzag;
    const fastMove = isMega || isZoom || this.move.heavy || this.move.hop || this.key === 'twirl' || this.key === 'tailflip' || this.phase === 'strike';
    if (fastMove && this.phase !== 'recover') {
      this.ghostT -= ms;
      if (this.ghostT <= 0) {
        this.ghostT = isMega ? 16 : (isZoom ? 22 : (this.move.heavy ? 34 : 52));
        const tint = isMega ? 0xffd75e : (isZoom ? 0xffeaa0 : 0xfff0c4);
        afterimage(this.scene, this.p.rig || this.p.view, tint, isMega ? 0.55 : 0.30, isMega ? 210 : 125);
      }
    }
  }

  _onStrike() {
    const m = this.move;
    const s = this.p.sprite;
    let f = this.p.facing;
    if (m.zigzag) {
      this.zigIdx += 1;
      this.zigMoved = 0;
      const zDist = m.zigzag[Math.min(m.zigzag.length - 1, this.zigIdx)];
      f = zDist < 0 ? -this.p.facing : this.p.facing;
      dust(this.scene, s.x, s.y, f, 4);
    }
    whoosh(m.pitch || 1, m.heavy ? 1.35 : 1);
    slashArc(this.scene, s.x + m.arc.x * f, s.y + m.arc.y, f, m.arc);
    if (m.speedLines) speedLines(this.scene, s.x + f * 30, s.y - 40, f, m.mega ? 8 : 5);
    if (m.hop) {
      s.body.setVelocityY(m.hop);
      dust(this.scene, s.x, s.y, 0, 5);
    }
    if (m.endHang) {
      this.hanging = false;
      s.body.setVelocityY(m.diveVy || 240);
    }
  }

  _finish(now) {
    this.lastKey = this.key;
    this.lastEnd = now;
    this.clear();
  }

  hitInfo() {
    const spec = this.frameSpec;
    const info = { ...this.move, ...(spec && spec.hit ? spec.hit : {}) };
    if (this.nice) info.hitStop += COMBO.niceHitStopBonus;
    return info;
  }

  hitbox() {
    if (this.state !== 'hit' || this.phase !== 'strike') return null;
    const hb = this.move.hitbox;
    const s = this.p.sprite;
    const x = this.p.facing < 0 ? s.x - hb.x - hb.w : s.x + hb.x;
    return { x, y: s.y + hb.y, w: hb.w, h: hb.h };
  }

  pose(dt) {
    if (this.state === 'charge') {
      // Rhythmic cat butt-wiggle squash & stretch growing with charge stage!
      const wig = Math.sin(this.chargeTime * (0.022 + this.chargeStage * 0.008));
      const amp = 0.03 + this.chargeStage * 0.022;
      return { frame: 'k_jump_00', angle: wig * (2 + this.chargeStage * 1.4), sx: 1.08 + wig * amp, sy: 0.88 - wig * amp };
    }
    const spec = this.frameSpec;
    if (!spec) return null;
    const pose = { frame: spec.frame, angle: spec.angle || 0, sx: spec.sx || 1, sy: spec.sy || 1 };
    if (spec.spin) {
      pose.angle = spec.spin * clamp01(this.fElapsed / spec.duration);
      pose.pivot = true;
    }
    return pose;
  }

  moveScale(onFloor) {
    if (this.state === 'charge') return 0;
    if (this.state !== 'hit') return 1;
    return onFloor ? COMBO.groundMoveMul : COMBO.airMoveMul;
  }

  gravityMul() { return this.hanging ? COMBO.hangGravityMul : null; }

  debug() {
    return {
      state: this.state, move: this.key, phase: this.phase, elapsed: Math.round(this.elapsed),
      nice: this.nice, timing: this.timing, fumbled: this.fumbled, charge: this.charge,
      chargeStage: this.chargeStage, hanging: this.hanging, hangs: this.hangs, serial: this.serial,
    };
  }
}
