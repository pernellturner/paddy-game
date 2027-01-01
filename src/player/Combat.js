import { MOVES, COMBO, DODGE } from '../config.js';
import { whoosh, chargeTick } from '../audio/Sfx.js';
import { upwardClawSlash, slashArc, afterimage, dust, speedLines, ChargeRing, shockwave } from '../fx/HitFx.js';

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
    this.pressedAt = -99999;
    this.clear();
  }

  clear() {
    this.earlyChargeSwipe = null;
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

  press(now, intent = null) {
    this.holdFrom = now;
    this.pressedAt = now;
    if (intent === 'charge') {
      if (this.state === null) {
        this.state = 'charge';
        this.chargeTime = 0;
        this.chargeStage = 0;
      }
      return;
    }
    if (this.state === 'charge') return;
    if (this.state === null) {
      const gap = now - this.lastEnd;
      const onBeat = gap <= COMBO.niceAfter;
      this.pending = { at: now, nice: onBeat, intent };
      return;
    }
    if (this.elapsed >= this.move.windowOpen) {
      this.pending = { at: now, nice: true, intent };
    } else {
      this.fumbled = true;
      this.pending = { at: now, nice: false, intent };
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
    if (this.state === 'hit' && this.key === 'meteor') {
      const s = this.p.sprite;
      shockwave(this.scene, s.x, s.y);
      dust(this.scene, s.x, s.y, 0, 9);
      this.scene.cameras.main.shake(150, 0.011);
      this._start('meteor_burst', now, { moveX: 0 });
      return;
    }
    if (this.move && this.move.air) {
      this.clear();
      this.lastKey = null;
    }
  }

  update(now, dt, input, onFloor) {
    // Release of Swipe button
    if (!input.attackHeld) {
      if (this.holdFrom !== null) this.releasedAfter = now - this.holdFrom;
      if (this.state === 'charge') {
        const stage = this.chargeStage;
        const fullLauncher = this.charge >= 1;
        const earlySwipe = this.earlyChargeSwipe;
        this.earlyChargeSwipe = null;
        this.clear();
        if (onFloor && stage === 0 && !fullLauncher && earlySwipe) {
          // A moderately long tap still completes the original swipe.
          this._start('swipe1', now, input);
          Object.assign(this, earlySwipe);
          this.startedHold = null;
          this.holdFrom = null;
          return;
        }
        if (onFloor) {
          if (stage >= 3) this._start('megaClaw', now, input);
          else if (stage >= 1) this._start('clawwave', now, input);
          else if (fullLauncher) this._start('hightime', now, input);
        }
      }
      this.holdFrom = null;
    }

    if (this.state === 'charge') this.pending = null;

    // High Time DMC follow-up: holding or tapping Jump springs Paddy right up after the launched enemy!
    if (this.state === 'hit' && this.key === 'hightime' && this.elapsed >= this.move.cancelAt && this.elapsed <= this.move.frames.reduce((a, f) => a + f.duration, 0) - 1
      && (input.jumpHeld || this.p.wantsFollowUpJump)) {
      this.p.wantsFollowUpJump = false;
      this.p.jumpBufferUntil = 0;
      this.clear();
      this.p.canDouble = true;
      this.p.sprite.body.setVelocityY(-565);
      this.p.sprite.body.setVelocityX(this.p.facing * 95);
      dust(this.scene, this.p.sprite.x, this.p.sprite.y, 0, 5, 0xffe8a0);
      return;
    }

    // Queued tap fires on cancel point, or immediately if Down+Swipe in air for Meteor Pounce
    const wantMeteorNow = !onFloor && input.crouch && this.pending && this.state === 'hit' && this.key !== 'meteor' && this.elapsed >= 65;
    if (this.pending && this.state !== 'charge'
      && (this.state === null || wantMeteorNow || (this.canCancel() && !this.fumbled))) {
      const tap = this.pending;
      this.pending = null;
      this._startNext(now, onFloor, input, tap);
    }

    // Holding the first Swipe gathers into a charge before the normal swipe lands.
    if (this.state === 'hit' && this.key === 'swipe1' && this.phase === 'windup' && onFloor
        && input.attackHeld && this.holdFrom !== null && this.startedHold === this.holdFrom
        && (now - this.holdFrom >= 190 || this.elapsed >= this.initialWindup - 35)) {
      const saved = { elapsed: this.elapsed, fi: this.fi, fElapsed: this.fElapsed,
        lastFi: this.lastFi, entryVelocity: this.entryVelocity, serial: this.serial };
      this.clear();
      this.earlyChargeSwipe = saved;
      this.state = 'charge';
      this.chargeTime = 0;
      this.chargeStage = 0;
    }

    // A sprint Swipe that turns out to be a HOLD becomes the normal charge instead of a lunge.
    if (this.state === 'hit' && this.move && this.move.lungeSlam && this.lungeHoldWatch && input.attackHeld
      && this.holdFrom !== null && now - this.holdFrom >= 170 && onFloor) {
      this.clear();
      this.state = 'charge';
      this.chargeTime = 0;
      this.chargeStage = 0;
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

  /** Running fast, not mid-combo, not fresh out of a dodge: a Swipe tap here is the lunge. */
  _sprintLungeReady(now) {
    if (now <= (this.p.lungeRollUntil || -99999)) return false;
    const vx = this.p.sprite.body.velocity.x;
    if (Math.abs(vx) < DODGE.sprintSpeed) return false;
    const last = this.lastKey ? MOVES[this.lastKey] : null;
    if (last && !last.air && now - this.lastEnd <= COMBO.branchWindow) return false;
    return true;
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
    // Fight Night right-stick directional intents + keyboard crouch specials
    const intent = tap && tap.intent;
    if (intent === 'halfcircle' && onFloor) {
      key = 'dmc_stinger';
      nice = true;
    } else if (intent === 'back' && onFloor) {
      key = 'dmc_trickster';
      nice = true;
    } else if (intent === 'up') {
      if (onFloor) {
        key = 'hightime';
        nice = true;
      } else {
        // Aerial Rave chain on up-flick in the air
        if (!(last && last.air && gap <= COMBO.chainWindow)) key = COMBO.airStart;
      }
    } else if (intent === 'down') {
      key = onFloor ? 'lunge_slam' : 'meteor';
      nice = true;
    } else if (onFloor && input.crouch) {
      key = 'hightime';
      nice = false;
    } else if (!onFloor && input.crouch) {
      key = 'meteor';
      nice = false;
    }
    // Lunging Paw Slam: a Swipe tap during / right after a ground dodge, or while
    // sprinting (when it isn't continuing a combo). Never on a hold (that charges).
    if (onFloor && (!intent || intent === 'forward')) {
      const heldNow = input.attackHeld ? now - this.pressedAt : this.releasedAfter;
      const isTap = heldNow === undefined || heldNow < 170;
      const afterDodge = now <= (this.p.lungeRollUntil || -99999);
      const vx = this.p.sprite.body.velocity.x;
      const sprinting = Math.abs(vx) >= DODGE.sprintSpeed && key === COMBO.groundStart && timing === 'start';
      const chainedFromStinger = timing === 'chain' && this.key === 'dmc_stinger';
      if (isTap && (afterDodge || sprinting || chainedFromStinger)) {
        // Back-spring counter, or the second Swipe chained out of Stinger -> Trickster Vault-Cleave.
        // Sprint or forward roll -> Stinger Dash-Slam.
        const backCounter = afterDodge && this.p.lungeDodgeKind === 'backspring';
        key = (backCounter || chainedFromStinger) ? 'dmc_trickster' : 'dmc_stinger';
        this.p.lungeRollUntil = -99999;
        nice = false;
      }
    }
    this.carryChain = timing === 'chain';
    this._start(key, now, input);
    this.carryChain = false;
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
    // All forward attack travel begins after the planted anticipation.
    const initialWindup = this.move.frames[0].phase === 'windup' ? this.move.frames[0].duration : 0;
    this.initialWindup = initialWindup;
    this.startedHold = input.attackHeld && !this.carryChain ? this.holdFrom : null;
    this.entryVelocity = body.velocity.x;
    this.lungeFrom = initialWindup;
    this.lungeDur = this.move.mega ? 310 : Math.max(160, (this.move.frames[1]?.duration || 120) + 40);
    // Close the gap during the opening spin so the contact frame lands the hit.
    if (this.key === 'roundtrip') this.lungeDur = 120;

    if (this.move.air) {
      this.hanging = this.hangs < COMBO.maxHangs;
      if (this.hanging) {
        this.hangs += 1;
        body.setVelocityY(Math.min(body.velocity.y * 0.1, 0) + COMBO.hangLift);
      }
      body.setVelocityX(body.velocity.x * 0.35 + this.p.facing * 85);
    } else {
      this.windupEase = !this.move.lungeSlam;
      if (this.move.lunge || this.move.zigzag) dust(this.scene, this.p.sprite.x, this.p.sprite.y, this.p.facing, this.move.heavy ? 7 : 4);
    }
    if (this.move.lungeSlam) {
      this.entryVx = body.velocity.x * this.p.facing; // keep his running momentum
      this.lungeHoldWatch = input.attackHeld && this.holdFrom !== null;
      this.slamSlow = false;
      this.lungeTravel = 0;
      this.skidFrom = null;
      dust(this.scene, this.p.sprite.x, this.p.sprite.y, -this.p.facing, 5);
    }
    if (this.move.dmc) {
      this.dashFxDone = false;
      if (this.move.dmc === 'trickster') {
        // blue launch glint at his feet
        const g = this.scene.add.ellipse(this.p.sprite.x, this.p.sprite.y - 3, 70, 16, 0x9fdcff, 0.55).setDepth(9.5);
        this.scene.tweens.add({ targets: g, scaleX: 1.8, scaleY: 1.6, alpha: 0, duration: 260, onComplete: () => g.destroy() });
      }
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
      if (this.move.dmc && !this.dashFxDone && this.elapsed >= this.initialWindup) {
        this.dashFxDone = true;
        speedLines(this.scene, this.p.sprite.x - this.p.facing * 20, this.p.sprite.y - 36, this.p.facing, 7, 0xffe08a);
      }
      if (this.move.lungeSlam && this.phase === 'recover' && prev && prev.phase === 'strike') {
        dust(this.scene, this.p.sprite.x, this.p.sprite.y, -this.p.facing, 6);
      }
      this.lastFi = this.fi;
    }
    if (this.phase === 'strike' && !this.struck) {
      this.struck = true;
      this._onStrike();
    }
    if (this.move.meteor && this.phase === 'strike' && !onFloor) {
      this.p.sprite.body.setVelocityY(this.move.diveVy || 1060);
      this.p.sprite.body.setVelocityX(this.p.facing * 120);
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
    } else if (this.move.lungeSlam && onFloor) {
      this._lungeSlamMotion(ms);
    } else if (!this.move.air && this.move.lunge && onFloor) {
      // Standard & Mega Pounce Claw forward root-motion lunge
      const u = clamp01((this.elapsed - this.lungeFrom) / this.lungeDur);
      const want = this.move.lunge * (u * u * (3 - 2 * u));
      const step = want - this.lungeMoved;
      if (step > 0) {
        this.lungeMoved = want;
        this.p.sprite.x += step * this.p.facing;
      }
    }

    // Subtle motion afterimages on fast moves only (blazing golden trail on Mega Pounce Claw & Zoomies!)
    const isMega = !!this.move.mega;
    const isLunge = !!this.move.lungeSlam;
    const isZoom = !!this.move.zigzag;
    const fastMove = isMega || isZoom || this.move.heavy || this.move.hop || this.key === 'twirl' || this.key === 'tailflip' || this.phase === 'strike';
    if (fastMove && (this.phase === 'strike' || this.frameSpec.dash || this.frameSpec.spinLead)) {
      this.ghostT -= ms;
      if (this.ghostT <= 0) {
        this.ghostT = isMega ? 16 : (isZoom ? 22 : (this.move.dmc ? 34 : (isLunge ? 46 : (this.move.heavy ? 34 : 52))));
        const tint = isMega ? 0xffd75e : (isZoom ? 0xffeaa0 : 0xfff0c4);
        afterimage(this.scene, this.p.rig || this.p.view, this.move.dmc ? 0xffe2a0 : tint, isMega ? 0.55 : (this.move.dmc ? 0.40 : (isLunge ? 0.34 : 0.30)), isMega ? 210 : (this.move.dmc ? 200 : (isLunge ? 170 : 125)));
      }
    }
  }

  /**
   * Lunging Paw Slam momentum curve (px/s along facing):
   *  f1 coil: carry speed dips a little.  f2-f4: explosive ease-out rocket lunge.
   *  f5 cleave: still driving forward.  f6-f8: smooth decelerating skid.
   */
  _lungeSlamMotion(ms) {
    const body = this.p.sprite.body;
    const t = this.elapsed;
    const sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
    const entry = Math.max(0, this.entryVx || 0);
    let v;
    const dmc = !!this.move.dmc;
    const frames = this.move.frames;
    const tCoil = frames[0].duration;
    const tSlam = tCoil + frames[1].duration;
    const tSkid = tSlam + frames[2].duration;
    if (t < tCoil) {
      // Plant and coil: carry incoming speed smoothly down to a stop.
      body.setVelocityX(this.entryVelocity * (1 - sm(t / tCoil)));
      return;
    } else if (t < tSlam) {
      const u = (t - tCoil) / (tSlam - tCoil);
      const top = dmc ? 740 : 650;
      v = u < 0.3 ? top * sm(u / 0.3) : top - (top - 360) * sm((u - 0.3) / 0.7);
    } else if (t < tSkid) {
      const u = (t - tSlam) / (tSkid - tSlam);
      v = 360 - 160 * sm(u);
    } else {
      if (this.skidFrom === null) this.skidFrom = body.velocity.x * this.p.facing;
      const u = (t - tSkid) / 150;
      v = this.skidFrom * (1 - sm(u));
    }
    // Close in on an enemy ahead: ease the drive down so the downward cleave lands
    // ON him instead of sailing past before the paw comes down.
    if (t >= tCoil && t < tSkid && !this.slamSlow) {
      const px = this.p.sprite.x;
      const f = this.p.facing;
      for (const e of this.p.scene.enemies || []) {
        if (!e.alive || e.state === 'ko' || e.state === 'gone') continue;
        const ahead = (e.x - px) * f;
        if (ahead > -70 && ahead < 64) {
          // gentle near the edge, firm only when he's right on top of the enemy
          const k = Math.max(0.5, Math.min(1, (ahead - 6) / 58));
          v = Math.min(v, Math.max(230, v * k));
        }
      }
    }
    // Pace the Stinger dash so Paddy reaches the enemy on the downward slam,
    // without pushing an untouched enemy ahead of him.
    if (this.key === 'dmc_stinger' && t >= tCoil && t < tSlam && !this.slamSlow) {
      const px = this.p.sprite.x;
      const f = this.p.facing;
      let target = null;
      let nearest = 340;
      for (const e of this.p.scene.enemies || []) {
        if (!e.alive || e.airborne || e.state === 'ko' || e.state === 'gone') continue;
        const ahead = (e.x - px) * f;
        if (ahead >= 0 && ahead < nearest) { nearest = ahead; target = e; }
      }
      if (target) {
        const distance = nearest - 112;
        const remaining = Math.max(16, tSlam - t) / 1000;
        v = distance <= 0 ? 0 : Math.min(900, distance / remaining);
      }
    }
    // connected: keep gliding slightly through on the slide-through, then settle
    if (this.slamSlow) v *= (this.move.dmc ? (t < tSkid ? 0.62 : 0.4) : 0.35);
    body.setVelocityX(v * this.p.facing);
  }

  /** A close Stinger connects as soon as the dash reaches its target. */
  strikeStingerOnContact() {
    if (this.state !== 'hit' || this.key !== 'dmc_stinger' || !this.frameSpec || !this.frameSpec.dash) return;
    this.fi = 2;
    this.lastFi = 2;
    this.fElapsed = 0;
    this.elapsed = this.move.frames[0].duration + this.move.frames[1].duration;
    this.struck = true;
    this._onStrike();
  }

  /** Called by the level when the Lunging Paw Slam connects. */
  onLungeHit() {
    if (this.move && this.move.lungeSlam) {
      this.slamSlow = true;
      this.p.sprite.body.setVelocityX(this.p.sprite.body.velocity.x * 0.25);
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
    if (m.highTime) upwardClawSlash(this.scene, s.x + 24 * f, s.y - 108, f);
    else slashArc(this.scene, s.x + m.arc.x * f, s.y + m.arc.y, f, m.arc);
    if (m.speedLines) speedLines(this.scene, s.x + f * 30, s.y - 40, f, m.mega ? 8 : 5);
    if (m.hop) {
      s.body.setVelocityY(m.hop);
      dust(this.scene, s.x, s.y, 0, 5);
    }
    if (m.clawWave && this.scene.spawnClawWave) {
      this.scene.spawnClawWave(s.x + this.p.facing * 44, s.y, this.p.facing);
    }
    if (m.air && !m.meteor) {
      s.body.setVelocityY(COMBO.hangLift);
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
