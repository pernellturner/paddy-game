import { MOVES, COMBO } from '../config.js';
import { whoosh } from '../audio/Sfx.js';
import { slashArc, afterimage, dust, ChargeRing } from '../fx/HitFx.js';

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

/**
 * Paddy's combo system (Devil May Cry style), all on one swipe button.
 * Timing matters - it's a rhythm, not a mash.
 *
 *  - Tap, tap, tap on the beat: Paw Swipe -> Rising Rake -> Pounce Finisher.
 *    Each move has a "next hit" window in roughly the last third of its
 *    swing. A tap there (or just after the swing ends) chains cleanly, with a
 *    small flash + click and a slightly longer hit-freeze.
 *  - Tapping too early (before the window opens) doesn't count, and the
 *    next hit then waits for the whole swing to finish - mashing is clunky.
 *  - PAUSE for a beat, then tap: a different move (the delayed combo).
 *    Tap, pause, tap = Twirl Swipe. Tap, tap, pause, tap = Paw Flurry.
 *  - Wait too long and it starts over from the first hit.
 *  - Tap in the air: Air Swipe -> Air Rake -> Spin Slam, with a little hang.
 *  - Hold the swipe until the ring fills, let go: Sky Launcher.
 *  - Push the other way between hits to turn around.
 *
 * Times here use the game clock, which stops during hit-freeze.
 */
export class Combat {
  constructor(paddy) {
    this.p = paddy;
    this.scene = paddy.scene;
    this.ring = new ChargeRing(this.scene);
    this.serial = 0;
    this.hangs = 0;
    this.lastKey = null;  // the move that just finished
    this.lastEnd = -99999; // when it finished
    this.pending = null;  // a tap waiting to fire: { at, nice }
    this.fumbled = false; // tapped too early during this move
    this.nice = false;    // the current move was chained on the beat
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
    this.lungeMoved = 0;
    this.ghostT = 0;
    this.lastFi = -1;
    this.frozen = 0; // ms of hit-freeze during this move
    this.ring.clear();
  }

  get active() {
    return this.state !== null;
  }

  get frameSpec() {
    return this.move ? this.move.frames[this.fi] : null;
  }

  get phase() {
    if (this.state === 'charge') return 'charge';
    return this.frameSpec ? this.frameSpec.phase : null;
  }

  /** A swipe press (tap or the start of a hold). */
  press(now) {
    this.holdFrom = now;
    if (this.state === 'hit') {
      // Hit-freeze time counts here, so the rhythm feels the same whether
      // or not the swipe connected.
      if (this.elapsed + this.frozen < this.move.windowOpen) {
        // Too early: ignored, and this move can no longer be cut short.
        this.fumbled = true;
        return;
      }
      this.pending = { at: now, nice: !this.fumbled };
      return;
    }
    const gap = now - this.lastEnd;
    this.pending = { at: now, nice: !this.fumbled && gap <= COMBO.niceAfter };
  }

  hasBuffered() {
    return this.pending !== null;
  }

  /** The next hit, a jump or a dodge may cut in now. */
  canCancel() {
    return this.state === 'charge'
      || (this.state === 'hit' && this.elapsed >= this.move.cancelAt);
  }

  /** Dodging can cut in a little earlier: any time after the wind-up. */
  canDodgeCancel() {
    return this.state === 'charge' || (this.state === 'hit' && this.phase !== 'windup');
  }

  /** Stop the current move (for a jump or dodge cancel). The chain is kept briefly. */
  cancel(now) {
    if (!this.active) return;
    if (this.state === 'hit') {
      this.lastKey = this.key;
      this.lastEnd = now;
    }
    this.pending = null;
    this.clear();
  }

  /** Paddy touched the ground. */
  onLand(now) {
    this.hangs = 0;
    if (this.move && this.move.air) {
      this.clear();
      this.lastKey = null;
    }
  }

  update(now, dt, input, onFloor) {
    // Let go of the button.
    if (!input.attackHeld) {
      if (this.state === 'charge') {
        const full = this.charge >= 1;
        this.clear();
        if (full && onFloor) this._start('launcher', now, input);
      }
      this.holdFrom = null;
    }

    // A queued tap fires as soon as we're free, or at the move's cancel
    // point if it was tapped on the beat (a fumbled move plays out in full).
    if (this.pending && this.state !== 'charge'
      && (this.state === null || (this.canCancel() && !this.fumbled))) {
      const tap = this.pending;
      this.pending = null;
      this._startNext(now, onFloor, input, tap);
    }

    // Still holding after a hit on the ground = start charging a launcher.
    const held = this.holdFrom === null ? 0 : now - this.holdFrom;
    if (this.state === null && this.holdFrom !== null && onFloor && held >= 160) {
      this.state = 'charge';
    }
    if (this.state === 'charge') {
      if (!onFloor) {
        this.clear();
      } else {
        this.charge = clamp01(held / COMBO.chargeTime);
        const s = this.p.sprite;
        this.ring.draw(s.x, s.y - 34, (held - 160) / (COMBO.chargeTime - 160), dt);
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
      key = last.branch; // paused for a beat = the other move
      nice = true;
      timing = 'branch';
    } else {
      key = onFloor ? COMBO.groundStart : COMBO.airStart;
    }
    // The ground chain never flows into an air move or back.
    if (!!MOVES[key].air === onFloor) key = onFloor ? COMBO.groundStart : COMBO.airStart;
    this._start(key, now, input);
    this.nice = nice;
    this.timing = timing;
    if (nice) this.p.onNiceTiming(timing);
  }

  _start(key, now, input) {
    // Turn around between hits by pushing the other way.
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
    this.lungeDur = this.move.lungeOnStrike ? windup * 0.55 + strike + 35 : windup + 75;
    if (this.move.air) {
      // The DMC "hang": a little pop up, then gravity is nearly switched off
      // until the swipe ends. Limited per jump so he can't fly forever.
      this.hanging = this.hangs < COMBO.maxHangs;
      if (this.hanging) {
        this.hangs += 1;
        body.setVelocityY(Math.min(body.velocity.y * 0.1, 0) + COMBO.hangLift);
      }
      body.setVelocityX(body.velocity.x * 0.35 + this.p.facing * 75);
    } else {
      body.setVelocityX(body.velocity.x * 0.55);
      if (this.move.lunge) dust(this.scene, this.p.sprite.x, this.p.sprite.y, this.p.facing, this.move.heavy ? 6 : 4);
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
      // In a multi-hit move, each new strike after a pause is a fresh hit.
      if (this.move.multi && this.phase === 'strike' && prev && prev.phase !== 'strike') {
        this.struck = false;
        this.serial += 1;
      }
      this.lastFi = this.fi;
    }
    if (this.phase === 'strike' && !this.struck) {
      this.struck = true;
      this._onStrike();
    }
    // Ground lunge: slide a set distance, eased, then stop dead.
    if (!this.move.air && this.move.lunge && onFloor) {
      const u = (this.elapsed - this.lungeFrom) / this.lungeDur;
      const want = this.move.lunge * easeOutCubic(u);
      const step = want - this.lungeMoved;
      if (step > 0) {
        this.lungeMoved = want;
        this.p.sprite.x += step * this.p.facing;
      }
    }
    // Subtle motion afterimage on fast moves only (big lunges, spin, dive, strike burst).
    const fastMove = this.move.heavy || this.move.hop || this.key === 'twirl' || this.phase === 'strike';
    if (fastMove) {
      this.ghostT -= ms;
      if (this.phase !== 'recover' && this.ghostT <= 0) {
        this.ghostT = this.move.heavy ? 36 : 55;
        afterimage(this.scene, this.p.rig || this.p.view, 0xfff0c4, this.move.heavy ? 0.32 : 0.22, 120);
      }
    }
  }

  _onStrike() {
    const m = this.move;
    const s = this.p.sprite;
    const f = this.p.facing;
    whoosh(m.pitch || 1, m.heavy ? 1.3 : 1);
    slashArc(this.scene, s.x + m.arc.x * f, s.y + m.arc.y, f, m.arc);
    if (m.hop) {
      s.body.setVelocityY(m.hop);
      dust(this.scene, s.x, s.y, 0, 5);
    }
    if (m.endHang) {
      this.hanging = false;
      // Spin Slam: dive straight down fast (drawing frames 4-5) to the ground
      s.body.setVelocityY(m.diveVy || 240);
    }
  }

  _finish(now) {
    this.lastKey = this.key;
    this.lastEnd = now;
    this.clear();
  }

  /** The numbers for the hit happening right now (a frame can override them). */
  hitInfo() {
    const spec = this.frameSpec;
    const info = { ...this.move, ...(spec && spec.hit ? spec.hit : {}) };
    if (this.nice) info.hitStop += COMBO.niceHitStopBonus;
    return info;
  }

  /** World-space hitbox while a strike is live, else null. */
  hitbox() {
    if (this.state !== 'hit' || this.phase !== 'strike') return null;
    const hb = this.move.hitbox;
    const s = this.p.sprite;
    const x = this.p.facing < 0 ? s.x - hb.x - hb.w : s.x + hb.x;
    return { x, y: s.y + hb.y, w: hb.w, h: hb.h };
  }

  /** How Paddy should look right now: frame, lean, squash, spin. */
  pose(dt) {
    if (this.state === 'charge') {
      const shake = this.charge >= 1 ? (Math.random() - 0.5) * 3 : 0;
      return { frame: 'k_jump_00', angle: shake, sx: 1.08, sy: 0.88 };
    }
    const spec = this.frameSpec;
    if (!spec) return null;
    const pose = { frame: spec.frame, angle: spec.angle || 0, sx: spec.sx || 1, sy: spec.sy || 1 };
    if (spec.spin) {
      // A full spin around his middle during this frame.
      pose.angle = spec.spin * clamp01(this.fElapsed / spec.duration);
      pose.pivot = true;
    }
    return pose;
  }

  /** Movement multiplier for the stick while attacking. */
  moveScale(onFloor) {
    if (this.state === 'charge') return 0;
    if (this.state !== 'hit') return 1;
    return onFloor ? COMBO.groundMoveMul : COMBO.airMoveMul;
  }

  gravityMul() {
    return this.hanging ? COMBO.hangGravityMul : null;
  }

  debug() {
    return {
      state: this.state, move: this.key, phase: this.phase, elapsed: Math.round(this.elapsed),
      nice: this.nice, timing: this.timing, fumbled: this.fumbled, charge: this.charge,
      hanging: this.hanging, hangs: this.hangs, serial: this.serial,
    };
  }
}

