import { MOVE, FEEL, DODGE } from '../config.js';
import { Combat } from './Combat.js';
import { Dodge } from './Dodge.js';
import { dust, niceFlash } from '../fx/HitFx.js';
import { tick } from '../audio/Sfx.js';
import { Animator } from './rig/Animator.js';

function approach(current, target, maxDelta) {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

function easeInOutSine(t) {
  const u = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * u) - 1) / 2;
}

// Middle of Paddy's body for each frame we spin, in atlas pixels from his
// feet (measured from the art). Spins turn around this point, not his toes.
const PIVOTS = {
  k_jump_00: [-16, -60],
  k_jump_01: [-8, -90],
  k_jump_03: [-6, -118],
  default: [0, -80],
};

/**
 * Paddy. The physics sprite is invisible and only does the moving and
 * colliding; a separate "view" image draws him, so he can lean, squash and
 * spin without his feet or hit box jumping around.
 */
export class Paddy {
  constructor(scene, x, y) {
    this.scene = scene;
    this.facing = 1;
    this.canDouble = true;
    this.variableJump = false;
    this.jumpStartedAt = 0;
    this.coyoteUntil = 0;
    this.jumpBufferUntil = 0;
    this.dodgeBufferUntil = 0;
    this.landingUntil = 0;
    this.wasOnFloor = true;
    this.lastVy = 0;
    this.squashUntil = 0;
    this.squashDuration = MOVE.landDuration;
    this.squashAmount = 0;
    this.crouching = false;
    this.visSX = 1;
    this.visSY = 1;
    this.visAngle = 0;
    this.breathPhase = null;
    this.djUntil = 0;
    this.djDuration = MOVE.doubleJumpBlend;
    this.djFromVy = 0;
    this.djToVy = 0;
    this.djStart = 0;
    this.gait = 'idle';
    this.now = 0;

    const sprite = scene.physics.add.sprite(x, y, 'paddy', 'k_spin_00');
    sprite.setOrigin(MOVE.footX / MOVE.cellW, MOVE.footY / MOVE.cellH);
    sprite.setScale(MOVE.spriteScale);
    sprite.setCollideWorldBounds(true);
    sprite.body.setSize(MOVE.bodyWidth, MOVE.bodyHeight);
    sprite.body.setOffset(MOVE.footX - MOVE.bodyWidth / 2, MOVE.footY - MOVE.bodyHeight);
    sprite.body.setMaxVelocity(FEEL.maxSpeedX, FEEL.fastFallMaxSpeed);
    sprite.body.setDrag(0, 0);
    sprite.setVisible(false);
    this.sprite = sprite;

    // What you actually see. Same art, same size, same foot point.
    this.view = scene.add.image(x, y, 'paddy', 'k_spin_00');
    this.view.setOrigin(sprite.originX, sprite.originY);
    this.view.setScale(MOVE.spriteScale);
    this.view.setDepth(12);
    // The old single picture is kept (hidden) for debug info only. What you
    // see is the puppet rig, posed every frame by the Animator.
    this.view.setVisible(false);
    this.anim = new Animator(this);
    this.rig = this.anim.rig;
    this.lastAnimAt = null;
    this.landImpact = 0;
    this.djStart = -10000;

    this.groundFrameName = 'k_spin_00';
    this.stridePhase = 0;
    this.lastPushAt = -1000;
    this.accelNow = MOVE.startAccel;
    this.skidding = false;
    this.skidUntil = 0;
    this.takeoffUntil = 0;
    this.lastVx = 0;
    this.leanAmt = 0;

    this.combat = new Combat(this);
    this.dodge = new Dodge(this);
    this.lungeRollUntil = -99999; // Swipe tapped before this = Lunging Paw Slam
    this.rollExitUntil = -99999;
    this.wasDodgeActive = false;
    this.wasDodgeGround = false;
    this.airHikeAt = -99999;
    this.wallKickAt = -99999;
    this.enemyStepAt = -99999;
    this.wallSlide = false;
    this.wallDir = 0;
    this.lastWallDir = 0;
    this.wallCoyoteUntil = 0;
    this.wantsFollowUpJump = false;
  }

  // Back-compat for older debug helpers.
  get attacking() {
    return this.combat.active;
  }

  setFacing(dir) {
    if (!dir) return;
    this.facing = dir;
    this.sprite.setFlipX(dir < 0);
  }

  /** Tapped on the beat: a tiny flash at his paws and a click. */
  onNiceTiming(timing) {
    niceFlash(this.scene, this.sprite.x + this.facing * 30, this.sprite.y - 40, timing === 'branch');
    tick(timing === 'branch');
    this.niceCount = (this.niceCount || 0) + 1;
  }

  onAttackStart() {
    this._setCrouching(false);
    this.landingUntil = 0;
    this.squashUntil = 0;
    this.breathPhase = null;
    this.djUntil = 0;
  }

  /**
   * Which drawing to show on the ground, by distance travelled.
   * The legs advance by how far he actually moved (stride length), so they
   * keep pace with the ground at every speed, and the walk and run cycles
   * hand over at the same point in the stride - no restart, no flicker.
   */
  _groundFrame(speed, dt, time, pushing) {
    const was = this.gait;
    if (pushing) this.lastPushAt = time;
    let gait;
    // Swinging the stick across to the other side must not flash the
    // standing pose in the middle: hold the legs for a moment after a push.
    const turningThrough = time - this.lastPushAt < 80 && was !== 'idle';
    if (speed < (was === 'idle' || was === 'air' || was === 'crouch' ? MOVE.idleSpeedOut : MOVE.idleSpeedIn)
      && !turningThrough) {
      gait = 'idle';
    } else if (speed >= (was === 'run' ? MOVE.runSpeedOut : MOVE.runSpeedIn)) {
      gait = 'run';
    } else {
      gait = 'walk';
    }
    this.gait = gait;
    if (gait === 'idle') {
      this.stridePhase = 0;
      return 'k_spin_00';
    }
    const run = gait === 'run';
    const stride = run ? MOVE.runStride : MOVE.walkStride;
    const lo = run ? MOVE.runCpsMin : MOVE.walkCpsMin;
    const hi = run ? MOVE.runCpsMax : MOVE.walkCpsMax;
    const cps = Phaser.Math.Clamp(speed / stride, lo, hi);
    this.stridePhase = (this.stridePhase + cps * dt) % 1;
    const list = run ? MOVE.runFrames : MOVE.walkFrames;
    const idx = Math.min(list.length - 1, Math.floor(this.stridePhase * list.length));
    const prefix = run ? 'k_run_' : 'kt_walk_';
    return prefix + String(list[idx]).padStart(2, '0');
  }

  _frameFor(time, onFloor, vx, vy, dt, pushing) {
    if (!onFloor) {
      this.gait = 'air';
      if (vy < -90) return time - this.jumpStartedAt < MOVE.jumpFrameSwap ? 'k_jump_01' : 'k_jump_02';
      if (vy < 90) return 'k_jump_03';
      return 'k_jump_04';
    }
    if (this.crouching) {
      this.gait = 'crouch';
      return 'k_jump_00';
    }
    if (time < this.landingUntil && Math.abs(vx) < MOVE.landPoseMaxSpeed) {
      this.gait = 'idle';
      return 'k_jump_05';
    }
    return this._groundFrame(Math.abs(vx), dt, time, pushing);
  }

  _setCrouching(on) {
    if (this.crouching === on) return;
    this.crouching = on;
    const body = this.sprite.body;
    if (on) {
      body.setSize(MOVE.crouchBodyWidth, MOVE.crouchBodyHeight);
      body.setOffset(
        MOVE.footX - MOVE.crouchBodyWidth / 2,
        MOVE.footY - MOVE.crouchBodyHeight,
      );
    } else {
      body.setSize(MOVE.bodyWidth, MOVE.bodyHeight);
      body.setOffset(
        MOVE.footX - MOVE.bodyWidth / 2,
        MOVE.footY - MOVE.bodyHeight,
      );
    }
  }

  _doJump(velocity, isDouble = false, time = 0) {
    this._setCrouching(false);
    this.jumpStartedAt = time;
    this.coyoteUntil = 0;
    this.jumpBufferUntil = 0;
    this.landingUntil = 0;
    this.squashUntil = 0;
    this.variableJump = true;
    if (isDouble) {
      this.djUntil = 0;
      this.variableJump = false; // second jump is a fixed, eased boost
      this._prepareAcro('air', time, () => {
        const now = this.now;
        this.airHikeAt = now;
        this.djStart = now;
        this.djUntil = this.djStart + this.djDuration;
        this.djFromVy = this.sprite.body.velocity.y;
        this.djToVy = velocity;
        this.variableJump = false;
        this._puff();
      });
    } else {
      this.djUntil = 0;
      this.sprite.body.setVelocityY(velocity);
      this.takeoffUntil = time + MOVE.takeoffTime;
      dust(this.scene, this.sprite.x, this.sprite.y, 0, 3, 0xe8dcc4);
    }
  }

  _prepareAcro(kind, time, launch) {
    // Clear any previous aerial animation while gathering for the next one.
    this.airHikeAt = -99999;
    this.enemyStepAt = -99999;
    this.wallKickAt = -99999;
    this.acroPending = { kind, start: time, launch,
      vx: this.sprite.body.velocity.x, vy: this.sprite.body.velocity.y };
  }

  _puff() {
    const x = this.sprite.x;
    const y = this.sprite.y - 6;
    for (let i = 0; i < 5; i++) {
      const r = 3 + Math.random() * 3;
      const c = this.scene.add.circle(
        x + (Math.random() - 0.5) * 18,
        y,
        r,
        0xf4f0e4,
        0.55,
      );
      c.setDepth(11);
      this.scene.tweens.add({
        targets: c,
        x: c.x + (Math.random() - 0.5) * 28,
        y: c.y - (14 + Math.random() * 18),
        alpha: 0,
        scale: 1.5,
        duration: 240 + Math.random() * 80,
        onComplete: () => c.destroy(),
      });
    }
  }

  /**
   * One frame of Paddy. time is the game clock (it stops during hit-freeze).
   */
  update(time, delta, input) {
    this.now = time;
    const body = this.sprite.body;
    const onFloor = body.onFloor() || body.blocked.down;
    const dt = Math.min(delta, 32) / 1000;
    const combat = this.combat;
    const dodge = this.dodge;

    // --- Landing -----------------------------------------------------------
    if (onFloor) {
      if (this.acroPending) this.acroPending = null;
      this.canDouble = true;
      this.coyoteUntil = time + MOVE.coyoteTime;
      if (!this.wasOnFloor) {
        this.djUntil = 0;
        this.airHikeAt = -99999;
        this.wallKickAt = -99999;
        this.enemyStepAt = -99999;
        this.wallSlide = false;
        combat.onLand(time);
        dodge.onLand();
        const impact = Math.max(0, this.lastVy);
        this.landImpact = impact;
        const t = Math.min(1, impact / MOVE.maxFallSpeed);
        this.squashAmount = MOVE.squashMin + (MOVE.squashMax - MOVE.squashMin) * t;
        this.squashDuration = MOVE.landDuration;
        this.squashUntil = time + this.squashDuration;
        this.landingUntil = time + this.squashDuration;
        if (impact > 500) dust(this.scene, this.sprite.x, this.sprite.y, 0, 4, 0xe8dcc4);
      }
    } else {
      this._setCrouching(false);
    }
    this.wasOnFloor = onFloor;
    this.lastVy = body.velocity.y;

    // --- Button presses (all buffered, so early taps still count) ---------
    if (input.consumeJumpPress()) { this.jumpBufferUntil = time + MOVE.jumpBuffer; if (combat.state === 'hit' && combat.key === 'hightime') this.wantsFollowUpJump = true; }
    if (input.consumeAttackPress()) combat.press(time, input.consumeAttackIntent ? input.consumeAttackIntent() : null);
    if (input.consumeDodgePress()) this.dodgeBufferUntil = time + 180;

    // --- Dodge -------------------------------------------------------------
    if (time <= this.dodgeBufferUntil && dodge.canStart(time, onFloor)
      && (!combat.active || combat.canDodgeCancel())) {
      this.dodgeBufferUntil = 0;
      combat.cancel(time);
      this._setCrouching(false);
      this.djUntil = 0;
      const rawDir = input.moveX ? Math.sign(input.moveX) : this.facing;
      const isBackspring = onFloor && input.moveX && Math.sign(input.moveX) !== this.facing;
      if (isBackspring) {
        // Startled-cat back-spring: leap & backflip away while staying faced toward the enemy!
        dodge.start(time, onFloor, rawDir, 'backspring');
        this.lungeDodgeKind = 'backspring';
      } else {
        this.setFacing(rawDir);
        dodge.start(time, onFloor, rawDir, 'roll');
        this.lungeDodgeKind = 'roll';
      }
    }
    if (dodge.active) {
      const u = dodge.progress;
      if (!dodge.air && u >= 0.45 && time <= this.jumpBufferUntil) dodge.end(time); // roll-jump
      else if (u >= 0.55 && combat.hasBuffered()) dodge.end(time); // roll into a swipe
      else dodge.update(time, delta > 32 ? 0.032 : dt);
    }

    // Ground dodge just finished (or was cancelled into a swipe): open the lunge window
    // and ease speed out of the roll instead of snapping.
    if (this.wasDodgeActive && !dodge.active && this.wasDodgeGround) {
      this.lungeRollUntil = time + DODGE.lungeWindow;
      this.rollExitUntil = time + DODGE.exitBlend;
    }
    if (dodge.active && !dodge.air) this.lungeRollUntil = time + DODGE.lungeWindow;
    if (dodge.active && !dodge.air) this.lungeDodgeKind = dodge.kind;
    this.wasDodgeActive = dodge.active;
    this.wasDodgeGround = dodge.active && !dodge.air;

    // --- Wall Cling detection (for Cat Wall Kick!) -------------------------
    this.wallSlide = false;
    this.wallDir = 0;
    if (!onFloor && !dodge.active && !combat.active && this.scene.touchingWallDir) {
      const wd = this.scene.touchingWallDir(this.sprite);
      if (wd !== 0 && (time - this.wallKickAt) > 120) {
        this.wallDir = wd; // -1 = wall on left, +1 = wall on right
        this.lastWallDir = wd;
        this.wallCoyoteUntil = time + 120;
        if (body.velocity.y > -260) {
          this.wallSlide = true;
          this.setFacing(-wd); // face away from the wall, paws pressed on it!
          if (body.velocity.y > 155) body.setVelocityY(155);
        }
      }
    }

    // --- Jump, Wall Kick & DMC Enemy Step ----------------------------------
    if (this.acroPending) {
      const p = this.acroPending;
      if (dodge.active) {
        this.acroPending = null;
      } else if (time - p.start >= 180) {
        this.acroPending = null;
        p.launch();
      }
    }
    const wantsJump = time <= this.jumpBufferUntil && !this.acroPending;
    const inDouble = time < this.djUntil;
    // 1. DMC Enemy Step: pressing Jump in the air while touching/above an enemy
    //    bounces Paddy off its head, cancels air attacks, and refreshes Air Hike!
    let didSpecialJump = false;
    if (wantsJump && !onFloor && !dodge.active && !this.wallSlide && this.scene.findEnemyStepTarget) {
      const stepTarget = this.scene.findEnemyStepTarget(this.sprite.x, this.sprite.y);
      if (stepTarget && (time - this.enemyStepAt) > 150) {
        didSpecialJump = true;
        this.jumpBufferUntil = 0;
        this.coyoteUntil = 0;
        this.djUntil = 0;
        combat.cancel(time);
        combat.hangs = 0;
        this.canDouble = true; // refreshes Air Hike!
        this.enemyStepAt = -99999;
        this.variableJump = false;
        this._prepareAcro('enemy', time, () => {
          this.enemyStepAt = this.now;
          body.setVelocityY(-445);
          body.setVelocityX(this.facing * 65);
          this.scene.onEnemyStep(stepTarget, this.sprite.x, this.sprite.y);
        });
        this.acroPending.target = stepTarget;
      }
    }
    // 2. Cat Wall Kick: Jump while touching a wall kicks off in a flip!
    const activeWallDir = this.wallDir || (time <= this.wallCoyoteUntil ? this.lastWallDir : 0);
    if (!didSpecialJump && wantsJump && !onFloor && !dodge.active && activeWallDir !== 0) {
      didSpecialJump = true;
      const kickDir = -activeWallDir;
      this.wallCoyoteUntil = 0;
      this.jumpBufferUntil = 0;
      this.coyoteUntil = 0;
      this.djUntil = 0;
      this.wallSlide = false;
      combat.cancel(time);
      combat.hangs = 0;
      this.canDouble = true; // refreshes Air Hike!
        this.wallKickAt = -99999;
      this.variableJump = false;
      this._prepareAcro('wall', time, () => {
        this.wallKickAt = this.now;
        this.wallSlide = false;
        this.setFacing(kickDir);
        body.setVelocityX(kickDir * 440);
        body.setVelocityY(-615);
        dust(this.scene, this.sprite.x + activeWallDir * 22, this.sprite.y - 26, kickDir, 7, 0xffe8a0);
      if (this.scene.onWallKick) this.scene.onWallKick(this.sprite.x, this.sprite.y);
        });
    }
    // 3. Standard Jump & Air Hike double-jump
    const jumpBlocked = dodge.active || (combat.active && !combat.canCancel());
    if (!didSpecialJump && wantsJump && !inDouble && !jumpBlocked) {
      if (onFloor || time <= this.coyoteUntil) {
        combat.cancel(time);
        this._doJump(MOVE.jumpVelocity, false, time);
      } else if (this.canDouble) {
        combat.cancel(time);
        this.canDouble = false;
        this._doJump(MOVE.doubleJumpVelocity, true, time);
      }
    }

    if (time < this.djUntil) {
      const u = Phaser.Math.Clamp((time - this.djStart) / this.djDuration, 0, 1);
      body.setVelocityY(this.djFromVy + (this.djToVy - this.djFromVy) * easeInOutSine(u));
    } else if (
      this.variableJump
      && !input.jumpHeld
      && body.velocity.y < 0
      && time >= this.jumpStartedAt + MOVE.minJumpTime
    ) {
      // Let go early = shorter jump.
      body.setVelocityY(body.velocity.y * MOVE.jumpCutMultiplier);
      this.variableJump = false;
    }
    if (body.velocity.y >= 0 && time >= this.djUntil) this.variableJump = false;

    if (this.acroPending) {
      const p = this.acroPending;
      const u = Phaser.Math.Clamp((time - p.start) / 180, 0, 1);
      const remain = 1 - u * u * (3 - 2 * u);
      body.setVelocity(p.vx * remain, p.vy * remain * 0.5);
    }

    // --- Combat ------------------------------------------------------------
    const wasCombatActive = combat.active;
    if (!dodge.active) combat.update(time, dt, input, onFloor);
    // Crisp stop when a ground move finishes with no stick input (zero idle glide!)
    if (wasCombatActive && !combat.active && onFloor && input.moveX === 0) {
      this.settleUntil = time + 160; // ease the leftover momentum out instead of a hard stop
    }
    if (this.settleUntil && time < this.settleUntil && onFloor && input.moveX === 0 && !combat.active) {
      body.setVelocityX(body.velocity.x * Math.pow(0.002, dt / 0.16));
      if (Math.abs(body.velocity.x) < 4) body.setVelocityX(0);
    }
    // Blend walk/run into an attack: bleed speed off smoothly across the wind-up.
    if (combat.active && combat.state === 'hit' && combat.windupEase && combat.phase === 'windup' && onFloor) {
      const u = Phaser.Math.Clamp(combat.elapsed / Math.max(1, combat.initialWindup), 0, 1);
      body.setVelocityX(combat.entryVelocity * (1 - u * u * (3 - 2 * u)));
    }

    const wantCrouch = onFloor && input.crouch && !wantsJump && !combat.active && !dodge.active;
    this._setCrouching(wantCrouch);

    // --- Run / walk --------------------------------------------------------
    // The stick is analog: axis (-1..1) is how hard it's pushed, so speed
    // blends smoothly from a creep to a full run. Acceleration eases in
    // (a soft start), braking is firm, and reversing is a quick skid.
    const axis = wantCrouch ? 0 : input.axis;
    const dirIn = wantCrouch ? 0 : input.moveX;
    let vx = body.velocity.x;
    if (!dodge.active) {
      const wallKickHold = (time - this.wallKickAt) < 160;
      const target = wallKickHold ? body.velocity.x : axis * MOVE.speed * combat.moveScale(onFloor);
      const turning = target !== 0 && vx !== 0 && Math.sign(vx) !== Math.sign(target) && Math.abs(vx) > 20;
      const braking = !turning && Math.abs(target) < Math.abs(vx);
      let wantRate;
      if (onFloor) wantRate = turning ? MOVE.turnDecel : (braking ? MOVE.decel : MOVE.accel);
      else wantRate = turning ? MOVE.airAccel * 1.6 : (braking ? MOVE.airDecel : MOVE.airAccel);
      // From a standstill start gently, then ramp the rate up (jerk limit).
      if (onFloor && Math.abs(vx) < 25 && target !== 0) this.accelNow = Math.min(this.accelNow, MOVE.startAccel);
      this.accelNow = approach(this.accelNow, wantRate, MOVE.jerk * dt);
      if (dirIn !== 0 && !wantCrouch && !combat.active) this.setFacing(dirIn);
      // A quick skid when reversing at speed: dust and a little squash.
      if (turning && onFloor && Math.abs(vx) > MOVE.skidSpeed && !this.skidding) {
        this.skidding = true;
        this.skidUntil = time + 140;
        dust(this.scene, this.sprite.x, this.sprite.y, Math.sign(vx), 4);
      }
      if (!turning) this.skidding = false;
      vx = approach(vx, target, this.accelNow * dt);
      if (time < this.rollExitUntil && onFloor && !combat.active) {
        // just out of a roll: glide from the roll's exit speed toward the stick speed
        const k = Math.min(1, dt / 0.07);
        vx = body.velocity.x + (target - body.velocity.x) * k * 0.55 + (vx - body.velocity.x) * k * 0.45;
      }
      // Ground attacks own their velocity; the stick must not undo the eased slowdown.
      if (combat.active && combat.state === 'hit' && onFloor && combat.move && !combat.move.air) {
        const u = Phaser.Math.Clamp(combat.elapsed / Math.max(1, combat.initialWindup), 0, 1);
        vx = combat.phase === 'windup' && !combat.frameSpec.dash
          ? combat.entryVelocity * (1 - u * u * (3 - 2 * u))
          : 0;
      } else if (combat.active && combat.state === 'charge' && onFloor) {
        vx *= Math.exp(-dt / 0.12);
      }
      if (this.acroPending) {
        const p = this.acroPending;
        const u = Phaser.Math.Clamp((time - p.start) / 180, 0, 1);
        vx = p.vx * (1 - u * u * (3 - 2 * u));
      }
      body.setVelocityX(vx);
      if (combat.active && combat.move && combat.move.lungeSlam && combat.state === 'hit' && onFloor) {
        combat._lungeSlamMotion(0); // the lunge owns his speed; don't let running drag it
      }
    }
    const ax = dt > 0 ? (body.velocity.x - this.lastVx) / dt : 0;
    this.lastVx = body.velocity.x;
    this.leanAmt += (ax - this.leanAmt) * Math.min(1, dt * 14); // eased acceleration, for the lean

    // --- Gravity: heavier falls, a tiny float at the top, fast-fall, hang --
    let gMul = 1;
    let maxFall = (combat.state === 'hit' && combat.move && combat.move.meteor) ? 1250 : MOVE.maxFallSpeed;
    if (!onFloor) {
      const hang = combat.gravityMul();
      const vy = body.velocity.y;
      if (this.acroPending) gMul = 0;
      else if (dodge.active && (dodge.air || dodge.kind === 'backspring')) gMul = 0;
      else if (combat.state === 'hit' && combat.move && combat.move.air && combat.phase === 'windup') {
        // Freeze the vertical motion briefly while Paddy coils in mid-air.
        body.setVelocityY(0);
        gMul = 0;
      } else if (hang !== null) {
        if (Math.abs(vy) < 45) gMul = 0.16;
        else if (vy > 0) gMul = 1.65;
        else gMul = 0.85;
      } else if (time < this.djUntil) gMul = 1;
      else if (input.crouch && vy > -100 && combat.state !== 'hit') {
        gMul = FEEL.fastFallGravityMul;
        maxFall = FEEL.fastFallMaxSpeed;
      } else if (Math.abs(vy) < FEEL.apexBand) gMul = FEEL.apexGravityMul;
      else if (vy > 0) gMul = FEEL.fallGravityMul;
    }
    body.setGravityY(MOVE.gravity * (gMul - 1));
    if (body.velocity.y > maxFall) body.setVelocityY(maxFall);

    this.groundFrameName = this._frameFor(time, onFloor, body.velocity.x, body.velocity.y, dt, dirIn !== 0);
    this._applyVisual(time, dt, onFloor);
  }

  /** Work out squash, lean and frame, then draw the view. */
  _applyVisual(time, dt, onFloor) {
    let tx = 1;
    let ty = 1;
    let angle = 0;
    let frame = null;
    let pivot = false;
    let snapAngle = false;
    const inDouble = time < this.djUntil;
    const pose = this.dodge.active ? this.dodge.pose() : (this.combat.active ? this.combat.pose(dt) : null);
    if (pose) {
      this.breathPhase = null;
      frame = pose.frame;
      tx = pose.sx;
      ty = pose.sy;
      angle = pose.angle;
      pivot = !!pose.pivot;
      snapAngle = pivot; // spins are set exactly, not smoothed
    } else if (time < this.squashUntil && !this.crouching) {
      const t = 1 - (this.squashUntil - time) / this.squashDuration;
      const wave = Math.sin(Phaser.Math.Clamp(t, 0, 1) * Math.PI);
      const amt = this.squashAmount * wave;
      tx = 1 + amt;
      ty = 1 - amt * 1.2;
      this.breathPhase = null;
    } else if (inDouble) {
      const u = Phaser.Math.Clamp((time - this.djStart) / this.djDuration, 0, 1);
      const wave = Math.sin(u * Math.PI);
      tx = 1 - 0.06 * wave;
      ty = 1 + 0.10 * wave;
      angle = wave * -10; // a slight eased lean, back to 0 at the end
      this.breathPhase = null;
    } else if (time < this.takeoffUntil) {
      // A little stretch as he pushes off the ground.
      const wave = Math.sin(Phaser.Math.Clamp(1 - (this.takeoffUntil - time) / MOVE.takeoffTime, 0, 1) * Math.PI);
      tx = 1 - 0.07 * wave;
      ty = 1 + 0.12 * wave;
      this.breathPhase = null;
    } else if (this.gait === 'idle' && onFloor) {
      if (this.breathPhase === null) this.breathPhase = 0;
      else this.breathPhase += dt * 7;
      const breath = Math.sin(this.breathPhase) * MOVE.breathAmount;
      tx = 1 - breath * 0.45;
      ty = 1 + breath;
    } else {
      this.breathPhase = null;
    }
    // Moving on the ground: lean into speeding up, lean back when braking,
    // and a small squash while skidding through a turn.
    if (!pose && onFloor && (this.gait === 'walk' || this.gait === 'run')) {
      angle = Phaser.Math.Clamp(this.leanAmt * this.facing / 2700, -1, 1) * MOVE.leanDeg;
      if (time < this.skidUntil) {
        const w = Math.sin(Phaser.Math.Clamp(1 - (this.skidUntil - time) / 140, 0, 1) * Math.PI);
        tx *= 1 - 0.1 * w;
        ty *= 1 + 0.04 * w;
      }
    }

    const rate = pose ? 30 : ((tx === 1 && ty === 1) ? 14 : 20);
    this.visSX = approach(this.visSX, tx, rate * dt);
    this.visSY = approach(this.visSY, ty, rate * dt);
    if (tx === 1 && ty === 1 && Math.abs(this.visSX - 1) < 0.002 && Math.abs(this.visSY - 1) < 0.002) {
      this.visSX = 1;
      this.visSY = 1;
    }
    if (snapAngle) this.visAngle = angle;
    else this.visAngle = approach(this.visAngle, angle, (pose ? 900 : (inDouble ? 600 : 160)) * dt);
    if (Math.abs(this.visAngle) < 0.2 && angle === 0) this.visAngle = 0;

    // Keep the physics body matched to the visible size (same as before).
    const crouchBody = this.crouching || (this.dodge.active && !this.dodge.air);
    const srcW = (crouchBody ? MOVE.crouchBodyWidth : MOVE.bodyWidth) / this.visSX;
    const srcH = (crouchBody ? MOVE.crouchBodyHeight : MOVE.bodyHeight) / this.visSY;
    const body = this.sprite.body;
    body.setSize(srcW, srcH);
    body.setOffset(MOVE.footX - srcW / 2, MOVE.footY - srcH);
    this.sprite.setScale(MOVE.spriteScale * this.visSX, MOVE.spriteScale * this.visSY);

    this._viewFrame = frame || this.groundFrameName;
    this._viewPivot = pivot;
  }

  /**
   * Draw him. Called after the physics step each frame (not before it), so
   * the picture is always exactly where the body is and the camera sees the
   * same position - no one-frame lag that shows up as a shimmer.
   */
  syncView() {
    this._drawView(this._viewFrame || this.groundFrameName, !!this._viewPivot);
    // Puppet rig: runs on the game clock, so it freezes during hit-freeze.
    const now = this.now;
    const dt = this.lastAnimAt === null ? 1 / 60 : Math.max(0, Math.min(0.05, (now - this.lastAnimAt) / 1000));
    this.lastAnimAt = now;
    const b = this.sprite.body;
    const c = this.combat;
    const djAge = (now - this.djStart) / 1000;
    this.anim.update(dt, {
      x: this.sprite.x,
      y: this.sprite.y,
      vx: b.velocity.x,
      vy: b.velocity.y,
      onFloor: b.onFloor() || b.blocked.down,
      facing: this.facing,
      crouching: this.crouching,
      lean: this.leanAmt,
      skidding: now < this.skidUntil,
      lastVy: this.landImpact,
      jumping: this.jumpStartedAt > 0 && now - this.jumpStartedAt < 400 && now >= this.djUntil && djAge > 0.4,
      jumpAge: (now - this.jumpStartedAt) / 1000,
      djAge: djAge >= 0 && djAge < 0.4 ? djAge : null,
      dodge: { active: this.dodge.active, air: this.dodge.air, kind: this.dodge.kind || 'roll', progress: this.dodge.active ? this.dodge.progress : 0 },
      combat: { state: c.state, key: c.key, elapsed: c.elapsed, serial: c.serial, charge: c.charge, chargeStage: c.chargeStage || 0, chargeTime: c.chargeTime || 0 },
      wallSlide: !!this.wallSlide,
      wallDir: this.wallDir || this.lastWallDir || 0,
      wallKickT: this.wallKickAt > 0 ? (now - this.wallKickAt) / 1000 : -1,
      airHikeT: this.airHikeAt > 0 ? (now - this.airHikeAt) / 1000 : -1,
      enemyStepT: this.enemyStepAt > 0 ? (now - this.enemyStepAt) / 1000 : -1,
      acroPrep: this.acroPending ? { kind: this.acroPending.kind, elapsed: now - this.acroPending.start } : null,
      landSquash: (now < this.squashUntil && this.squashDuration > 0) ? this.squashAmount * Math.sin(Math.max(0, Math.min(1, 1 - (this.squashUntil - now) / this.squashDuration)) * Math.PI) : 0,
      snapTurn: this.dodge.active || c.state === 'hit' || this.wallSlide,
    });
  }

  _drawView(frameName, pivot) {
    const v = this.view;
    const s = this.sprite;
    const sx = MOVE.spriteScale * this.visSX;
    const sy = MOVE.spriteScale * this.visSY;
    const deg = this.visAngle * this.facing;
    if (v.frame.name !== frameName) v.setFrame(frameName);
    v.setFlipX(this.facing < 0);
    v.setScale(sx, sy);
    v.setAngle(deg);
    if (pivot && deg !== 0) {
      // Rotate around the middle of his body instead of his feet.
      const p = PIVOTS[frameName] || PIVOTS.default;
      const cx = p[0] * sx * this.facing;
      const cy = p[1] * sy;
      const a = deg * Math.PI / 180;
      const dx = -cx;
      const dy = -cy;
      v.x = s.x + cx + dx * Math.cos(a) - dy * Math.sin(a);
      v.y = s.y + cy + dx * Math.sin(a) + dy * Math.cos(a);
    } else {
      v.x = s.x;
      v.y = s.y;
    }
  }

  getHitbox() {
    return this.combat.hitbox();
  }

  isInvulnerable() {
    return this.dodge.invulnerable;
  }

  getState() {
    const b = this.sprite.body;
    return {
      x: this.sprite.x,
      y: this.sprite.y,
      vx: b.velocity.x,
      vy: b.velocity.y,
      onFloor: b.onFloor() || b.blocked.down,
      canDouble: this.canDouble,
      facing: this.facing,
      anim: this.gait,
      isIdlePose: !!this.anim.isIdlePose,
      frameName: this.view.frame.name,
      rig: { mode: this.anim.mode, phase: this.anim.phase, g: this.anim.g, legs: Object.fromEntries(Object.entries(this.anim.legs).map(([k, v]) => [k, v.mode])), stats: this.anim.stats },
      gait: this.gait,
      crouching: this.crouching,
      scaleX: this.visSX,
      scaleY: this.visSY,
      angle: this.view.angle,
      bodyH: b.height,
      bodyW: b.width,
      attacking: this.combat.active,
      combat: this.combat.debug(),
      niceCount: this.niceCount || 0,
      dodging: this.dodge.active,
      airDash: this.dodge.active && this.dodge.air,
      invulnerable: this.dodge.invulnerable,
      hitbox: this.getHitbox(),
    };
  }
}
