import { MOVE, FEEL } from '../config.js';
import { Combat } from './Combat.js';
import { Dodge } from './Dodge.js';
import { dust, niceFlash } from '../fx/HitFx.js';
import { tick } from '../audio/Sfx.js';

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
    this.walkLeadUntil = 0;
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
    this.view.setDepth(10);

    this._createAnims(scene);
    sprite.play('idle');

    this.combat = new Combat(this);
    this.dodge = new Dodge(this);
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

  _createAnims(scene) {
    if (scene.anims.exists('idle')) return;
    const named = (prefix, indexes) =>
      indexes.map((i) => ({ key: 'paddy', frame: `${prefix}${String(i).padStart(2, '0')}` }));

    scene.anims.create({
      key: 'idle',
      frames: [{ key: 'paddy', frame: 'k_spin_00' }],
      frameRate: MOVE.idleFps,
      repeat: -1,
    });
    scene.anims.create({
      key: 'walk',
      frames: named('kt_walk_', MOVE.walkFrames),
      frameRate: MOVE.walkFps,
      repeat: -1,
    });
    scene.anims.create({
      key: 'run',
      frames: named('k_run_', MOVE.runFrames),
      frameRate: MOVE.runFps,
      repeat: -1,
    });
    scene.anims.create({
      key: 'crouch',
      frames: [{ key: 'paddy', frame: 'k_jump_00' }],
      frameRate: 1,
      repeat: -1,
    });
    scene.anims.create({
      key: 'jump',
      frames: named('k_jump_', [1, 2]),
      frameRate: MOVE.jumpFps,
      repeat: 0,
    });
    scene.anims.create({
      key: 'apex',
      frames: [{ key: 'paddy', frame: 'k_jump_03' }],
      frameRate: 1,
      repeat: 0,
    });
    scene.anims.create({
      key: 'fall',
      frames: [{ key: 'paddy', frame: 'k_jump_04' }],
      frameRate: 1,
      repeat: 0,
    });
    scene.anims.create({
      key: 'land',
      frames: [{ key: 'paddy', frame: 'k_jump_05' }],
      frameRate: MOVE.landFps,
      repeat: 0,
    });
  }

  _play(key, ignoreIfSame = true) {
    if (ignoreIfSame && this.sprite.anims.currentAnim?.key === key) return;
    this.sprite.play(key, true);
  }

  _frameIndex0() {
    const anim = this.sprite.anims.currentAnim;
    const frame = this.sprite.anims.currentFrame;
    if (!anim || !frame) return 0;
    const n = anim.frames.length;
    // Phaser's AnimationFrame.index is 1-based.
    let i = frame.index;
    if (i >= 1 && i <= n) i -= 1;
    return Phaser.Math.Clamp(i, 0, Math.max(0, n - 1));
  }

  _cyclePhase() {
    const anim = this.sprite.anims.currentAnim;
    const frame = this.sprite.anims.currentFrame;
    if (!anim || !frame) return 0;
    const n = anim.frames.length;
    if (n <= 0) return 0;
    const dur = frame.duration || this.sprite.anims.msPerFrame || 1;
    const frac = Math.max(0, Math.min(0.999, (this.sprite.anims.accumulator || 0) / dur));
    return (this._frameIndex0() + frac) / n;
  }

  _playCycle(key, vx = 0) {
    const cur = this.sprite.anims.currentAnim?.key;
    const keep = cur === 'walk' || cur === 'run';
    const phase = keep ? this._cyclePhase() : 0;
    if (cur !== key) {
      const anim = this.sprite.anims.animationManager.get(key);
      const n = anim ? anim.frames.length : 1;
      const raw = phase * n;
      const idx = Math.max(0, Math.min(n - 1, Math.floor(raw)));
      const into = raw - idx;
      this.sprite.play({ key, startFrame: idx, repeat: -1 });
      this._updateCycleRate(vx);
      this.sprite.anims.accumulator = into * (this.sprite.anims.msPerFrame || 0);
    } else {
      this._updateCycleRate(vx);
    }
  }

  _updateCycleRate(vx) {
    const key = this.sprite.anims.currentAnim?.key;
    let scale = 1;
    if (key === 'walk') {
      scale = Math.abs(vx) / (MOVE.speed * MOVE.walkMul);
    } else if (key === 'run') {
      scale = Math.abs(vx) / MOVE.speed;
    }
    this.sprite.anims.timeScale = Phaser.Math.Clamp(scale, 0.55, 1.3);
  }

  _pickGait(vx, inputGait, onFloor, time) {
    const speed = Math.abs(vx);
    if (!onFloor) return this.gait === 'idle' ? 'idle' : this.gait;
    if (this.crouching) return 'crouch';
    if (this.gait === 'idle') {
      if (speed < MOVE.idleSpeedOut) return 'idle';
      this.walkLeadUntil = time + (MOVE.walkLead || 120);
    } else if (speed < MOVE.idleSpeedIn) {
      this.walkLeadUntil = 0;
      return 'idle';
    }
    // A walk-intent stick/key never reaches run speed. A short walk lead
    // from idle lets one stride show before the run cycle takes over.
    if (
      inputGait === 'walk'
      || time < this.walkLeadUntil
      || speed < (this.gait === 'run' ? MOVE.runSpeedOut : MOVE.runSpeedIn)
    ) {
      return 'walk';
    }
    return 'run';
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
      this.djStart = time;
      this.djUntil = this.djStart + this.djDuration;
      this.djFromVy = this.sprite.body.velocity.y;
      this.djToVy = velocity;
      this.variableJump = false; // second jump is a fixed, eased boost
      this._puff();
    } else {
      this.djUntil = 0;
      this.sprite.body.setVelocityY(velocity);
      this._play('jump', false);
      dust(this.scene, this.sprite.x, this.sprite.y, 0, 3, 0xe8dcc4);
    }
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
      this.canDouble = true;
      this.coyoteUntil = time + MOVE.coyoteTime;
      if (!this.wasOnFloor) {
        this.djUntil = 0;
        combat.onLand(time);
        dodge.onLand();
        const impact = Math.max(0, this.lastVy);
        const t = Math.min(1, impact / MOVE.maxFallSpeed);
        this.squashAmount = MOVE.squashMin + (MOVE.squashMax - MOVE.squashMin) * t;
        this.squashDuration = MOVE.landDuration;
        this.squashUntil = time + this.squashDuration;
        this.landingUntil = time + this.squashDuration;
        if (impact > 500) dust(this.scene, this.sprite.x, this.sprite.y, 0, 4, 0xe8dcc4);
        if (!combat.active && !dodge.active) this._play('land', false);
      }
    } else {
      this._setCrouching(false);
    }
    this.wasOnFloor = onFloor;
    this.lastVy = body.velocity.y;

    // --- Button presses (all buffered, so early taps still count) ---------
    if (input.consumeJumpPress()) this.jumpBufferUntil = time + MOVE.jumpBuffer;
    if (input.consumeAttackPress()) combat.press(time);
    if (input.consumeDodgePress()) this.dodgeBufferUntil = time + 150;

    // --- Dodge -------------------------------------------------------------
    if (time <= this.dodgeBufferUntil && dodge.canStart(time, onFloor)
      && (!combat.active || combat.canDodgeCancel())) {
      this.dodgeBufferUntil = 0;
      combat.cancel(time);
      this._setCrouching(false);
      this.djUntil = 0;
      const dir = input.moveX ? Math.sign(input.moveX) : this.facing;
      this.setFacing(dir);
      dodge.start(time, onFloor, dir);
    }
    if (dodge.active) {
      const u = dodge.progress;
      if (!dodge.air && u >= 0.45 && time <= this.jumpBufferUntil) dodge.end(time); // roll-jump
      else if (u >= 0.55 && combat.hasBuffered()) dodge.end(time); // roll into a swipe
      else dodge.update(time, delta > 32 ? 0.032 : dt);
    }

    // --- Jump (can cancel an attack's recovery) ---------------------------
    const wantsJump = time <= this.jumpBufferUntil;
    const inDouble = time < this.djUntil;
    const jumpBlocked = dodge.active || (combat.active && !combat.canCancel());
    if (wantsJump && !inDouble && !jumpBlocked) {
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

    // --- Combat ------------------------------------------------------------
    if (!dodge.active) combat.update(time, dt, input, onFloor);

    const wantCrouch = onFloor && input.crouch && !wantsJump && !combat.active && !dodge.active;
    this._setCrouching(wantCrouch);

    // --- Run / walk --------------------------------------------------------
    const moveX = Phaser.Math.Clamp(input.moveX || 0, -1, 1);
    const inputGait = input.gait || 'idle';
    let vx = body.velocity.x;
    if (!dodge.active) {
      const top = wantCrouch ? 0 : (inputGait === 'walk' ? MOVE.speed * MOVE.walkMul : MOVE.speed);
      const target = wantCrouch ? 0 : moveX * top * combat.moveScale(onFloor);
      const accel = onFloor ? MOVE.accel : MOVE.airAccel;
      const decel = onFloor ? MOVE.decel : MOVE.airDecel;
      if (!wantCrouch && moveX !== 0) {
        if (!combat.active) this.setFacing(Math.sign(moveX));
        const turning = Math.sign(vx) !== 0 && Math.sign(vx) !== Math.sign(moveX);
        const rate = turning ? decel + accel : (Math.abs(target) < Math.abs(vx) ? decel : accel);
        vx = approach(vx, target, rate * dt);
      } else {
        vx = approach(vx, 0, decel * dt);
      }
      body.setVelocityX(vx);
    }

    // --- Gravity: heavier falls, a tiny float at the top, fast-fall, hang --
    let gMul = 1;
    let maxFall = MOVE.maxFallSpeed;
    if (!onFloor) {
      const hang = combat.gravityMul();
      if (dodge.active && dodge.air) gMul = 0;
      else if (hang !== null) gMul = hang;
      else if (time < this.djUntil) gMul = 1;
      else if (input.crouch && body.velocity.y > -100) {
        gMul = FEEL.fastFallGravityMul;
        maxFall = FEEL.fastFallMaxSpeed;
      } else if (input.jumpHeld && Math.abs(body.velocity.y) < FEEL.apexBand) gMul = FEEL.apexGravityMul;
      else if (body.velocity.y > 0) gMul = FEEL.fallGravityMul;
    }
    body.setGravityY(MOVE.gravity * (gMul - 1));
    if (body.velocity.y > maxFall) body.setVelocityY(maxFall);

    this.gait = this._pickGait(body.velocity.x, inputGait, onFloor, time);
    this._updateAnim(time, onFloor, body.velocity.x, body.velocity.y);
    this._applyVisual(time, dt);
  }

  _updateAnim(time, onFloor, vx, vy) {
    if (this.combat.active || this.dodge.active) {
      this.sprite.anims.timeScale = 1;
      return; // the view shows the move's own frames
    }
    if (!onFloor) {
      this.landingUntil = 0;
      // Pose follows actual vertical speed so the second jump eases
      // fall -> apex -> rise -> apex -> fall instead of snapping frames.
      if (vy < -90) {
        if (this.sprite.anims.currentAnim?.key !== 'jump') this._play('jump');
      } else if (vy < 90) {
        this._play('apex');
      } else {
        this._play('fall');
      }
      return;
    }
    if (this.crouching) {
      this._play('crouch');
      return;
    }
    if (time < this.landingUntil && this.sprite.anims.currentAnim?.key === 'land') {
      return;
    }
    if (this.gait === 'walk' || this.gait === 'run') {
      this._playCycle(this.gait, vx);
    } else {
      this._play('idle');
      this.sprite.anims.timeScale = 1;
    }
  }

  /** Work out squash, lean and frame, then draw the view. */
  _applyVisual(time, dt) {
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
    } else if (this.sprite.anims.currentAnim?.key === 'idle') {
      if (this.breathPhase === null) this.breathPhase = 0;
      else this.breathPhase += dt * 7;
      const breath = Math.sin(this.breathPhase) * MOVE.breathAmount;
      tx = 1 - breath * 0.45;
      ty = 1 + breath;
    } else {
      this.breathPhase = null;
    }

    const rate = pose ? 30 : ((tx === 1 && ty === 1) ? 14 : 20);
    this.visSX = approach(this.visSX, tx, rate * dt);
    this.visSY = approach(this.visSY, ty, rate * dt);
    if (tx === 1 && ty === 1 && Math.abs(this.visSX - 1) < 0.002 && Math.abs(this.visSY - 1) < 0.002) {
      this.visSX = 1;
      this.visSY = 1;
    }
    if (snapAngle) this.visAngle = angle;
    else this.visAngle = approach(this.visAngle, angle, 900 * dt);
    if (Math.abs(this.visAngle) < 0.2 && angle === 0) this.visAngle = 0;

    // Keep the physics body matched to the visible size (same as before).
    const crouchBody = this.crouching || (this.dodge.active && !this.dodge.air);
    const srcW = (crouchBody ? MOVE.crouchBodyWidth : MOVE.bodyWidth) / this.visSX;
    const srcH = (crouchBody ? MOVE.crouchBodyHeight : MOVE.bodyHeight) / this.visSY;
    const body = this.sprite.body;
    body.setSize(srcW, srcH);
    body.setOffset(MOVE.footX - srcW / 2, MOVE.footY - srcH);
    this.sprite.setScale(MOVE.spriteScale * this.visSX, MOVE.spriteScale * this.visSY);

    this._drawView(frame || this.sprite.frame.name, pivot);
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
      anim: this.sprite.anims.currentAnim?.key || null,
      frameName: this.view.frame.name,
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
