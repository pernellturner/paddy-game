import { TOUCH, MOVE } from '../config.js';

/**
 * Shared input from the left-side virtual stick, the jump button, and the keyboard.
 *
 * Stick, as a fraction of its radius:
 *   below stickDeadzone (0.15) = stop
 *   0.15–0.55 = walk
 *   0.60 and above = run
 *   a clearly downward hold (0.45, more down than sideways) = crouch
 *
 * Keyboard: arrows / WASD run, hold Shift to walk, Down / S to crouch,
 * Space / Up / W jump, X / J / Z swipe (hold then let go = launcher),
 * C / L dodge roll. On touch, a quick sideways flick of the stick rolls.
 * moveX is the facing direction (-1, 0, 1). gait is 'idle' | 'walk' | 'run'.
 */
export class InputState {
  constructor() {
    this.moveX = 0;   // direction asked for: -1, 0, 1 (flips the instant you push the other way)
    this.axis = 0;    // how hard, smoothed: -1..1 (stick position / keys)
    this._rawAxis = 0;
    this._held = 0;
    this._touchAxis = 0;
    this._smooth = true;
    this.gait = 'idle';
    this.crouch = false;
    this.left = false;
    this.right = false;
    this.jumpHeld = false;
    this._jumpQueued = false;
    this._attackQueued = false;
    this._dodgeQueued = false;
    this.attackHeld = false;
    this._keyAttack = 0; // how many attack keys are down
    this._touchAttack = false;
    this._touchMoveX = 0;
    this._touchGait = 'idle';
    this._touchCrouch = false;
    this._touchActive = false;
    this._keyMoveX = 0;
    this._keyGait = 'idle';
    this._keyCrouch = false;
    this._keyShift = false;
    this._keyJump = false;
    this._touchJump = false;
    this._stickGait = 'idle';
  }

  queueJump() {
    this._jumpQueued = true;
  }

  consumeJumpPress() {
    if (this._jumpQueued) {
      this._jumpQueued = false;
      return true;
    }
    return false;
  }

  queueAttack() {
    this._attackQueued = true;
  }

  consumeAttackPress() {
    if (this._attackQueued) {
      this._attackQueued = false;
      return true;
    }
    return false;
  }

  queueDodge() {
    this._dodgeQueued = true;
  }

  consumeDodgePress() {
    if (this._dodgeQueued) {
      this._dodgeQueued = false;
      return true;
    }
    return false;
  }

  /**
   * Once per frame. Eases the stick towards the thumb with a tiny low-pass
   * filter (about 30ms) so jitter and uneven touch reports don't stutter
   * him; easing off is nearly instant. Keys skip the filter.
   */
  step(dt) {
    dt = Math.min(Math.max(dt, 0), 0.05);
    const raw = this._rawAxis;
    if (!this._smooth) {
      this.axis = raw;
      this._held = raw;
      return;
    }
    // Backlash: the held push only follows the thumb once it has moved more
    // than a few percent, so jitter never reaches his speed. Full push and
    // letting go are exact.
    const bl = TOUCH.backlash;
    if (Math.abs(raw) >= 0.98 || raw === 0 || Math.sign(raw) !== Math.sign(this._held)) this._held = raw;
    else if (raw > this._held + bl) this._held = raw - bl;
    else if (raw < this._held - bl) this._held = raw + bl;
    const goal = this._held;
    const tau = Math.abs(goal) >= Math.abs(this.axis) ? TOUCH.smoothUp : TOUCH.smoothDown;
    const k = 1 - Math.exp(-dt / tau);
    this.axis += (goal - this.axis) * k;
    if (raw === 0 && Math.abs(this.axis) < 0.01) this.axis = 0;
  }

  sync() {
    if (this._touchActive) {
      this.crouch = this._touchCrouch;
      this.moveX = this.crouch ? 0 : this._touchMoveX;
      this.gait = this.crouch ? 'idle' : this._touchGait;
    } else {
      this.crouch = this._keyCrouch;
      this.moveX = this.crouch ? 0 : this._keyMoveX;
      this.gait = this.crouch ? 'idle' : this._keyGait;
    }
    // The raw push, before smoothing. Touch uses the continuous stick; keys
    // are all-or-nothing (Shift = a walk).
    if (this.crouch) this._rawAxis = 0;
    else if (this._touchActive) this._rawAxis = this._touchAxis;
    else this._rawAxis = this._keyMoveX * (this._keyShift ? MOVE.walkMul : 1);
    this._smooth = this._touchActive;
    this.moveX = Math.sign(this._rawAxis);
    this.left = this.moveX < 0;
    this.right = this.moveX > 0;
    this.jumpHeld = this._keyJump || this._touchJump;
    this.attackHeld = this._keyAttack > 0 || this._touchAttack;
  }
}

export function hookKeyboard(scene, input) {
  const kb = scene.input.keyboard;
  const left = kb.addKey('LEFT', true, false);
  const right = kb.addKey('RIGHT', true, false);
  const a = kb.addKey('A', true, false);
  const d = kb.addKey('D', true, false);
  const down = kb.addKey('DOWN', true, false);
  const s = kb.addKey('S', true, false);
  const onShift = (e) => { input._keyShift = !!e.shiftKey; };
  window.addEventListener('keydown', onShift);
  window.addEventListener('keyup', onShift);
  const up = kb.addKey('UP', true, false);
  const w = kb.addKey('W', true, false);
  const space = kb.addKey('SPACE', true, false);
  const xKey = kb.addKey('X', true, false);
  const jKey = kb.addKey('J', true, false);
  const zKey = kb.addKey('Z', true, false);
  const cKey = kb.addKey('C', true, false);
  const lKey = kb.addKey('L', true, false);

  // Holding a key makes the computer repeat it; only the first press counts.
  const fresh = (fn) => (key, event) => { if (!(event && event.repeat)) fn(); };

  const onJumpDown = () => {
    input._keyJump = true;
    input.queueJump();
  };
  const onJumpUp = () => {
    input._keyJump = false;
  };

  up.on('down', fresh(onJumpDown));
  w.on('down', fresh(onJumpDown));
  space.on('down', fresh(onJumpDown));
  up.on('up', onJumpUp);
  w.on('up', onJumpUp);
  space.on('up', onJumpUp);

  const attackKeys = [xKey, jKey, zKey];
  for (const k of attackKeys) {
    k.on('down', fresh(() => input.queueAttack()));
  }
  const onDodgeDown = fresh(() => input.queueDodge());
  cKey.on('down', onDodgeDown);
  lKey.on('down', onDodgeDown);

  scene.events.on('update', (time, delta) => {
    const l = left.isDown || a.isDown;
    const r = right.isDown || d.isDown;
    input._keyCrouch = down.isDown || s.isDown;
    input._keyAttack = attackKeys.filter((k) => k.isDown).length;
    input._keyMoveX = (r ? 1 : 0) - (l ? 1 : 0);
    if (input._keyMoveX === 0) input._keyGait = 'idle';
    else input._keyGait = input._keyShift ? 'walk' : 'run';
    input.sync();
    input.step((delta || 16.7) / 1000);
  });
}

/**
 * Map a stick offset to direction + gait.
 * dx/dy are pixels from the stick centre (down is positive dy, matching pointer coords).
 * lastGait is used for hysteresis between 0.55 and 0.60.
 */
export function gaitFromStick(dx, dy, radius, lastGait = 'idle') {
  const dead = radius * TOUCH.stickDeadzone;
  const walkEnd = radius * TOUCH.stickWalkEnd;
  const runStart = radius * TOUCH.stickRunStart;
  const crouchDown = radius * TOUCH.stickCrouch;

  if (dy >= crouchDown && dy >= Math.abs(dx)) {
    return { moveX: 0, gait: 'idle', crouch: true };
  }

  const ax = Math.abs(dx);
  if (ax <= dead) {
    return { moveX: 0, gait: 'idle', crouch: false };
  }

  const sign = Math.sign(dx);
  let gait;
  if (ax >= runStart) gait = 'run';
  else if (ax <= walkEnd) gait = 'walk';
  else gait = lastGait === 'run' ? 'run' : 'walk';

  return { moveX: sign, gait, crouch: false };
}

/**
 * The continuous side-to-side push of the stick, signed, 0..1 of top speed.
 * wasMoving gives a smaller dead zone once moving (hysteresis).
 */
export function axisFromStick(dx, radius, wasMoving) {
  const f = Math.abs(dx) / radius;
  const dead = wasMoving ? TOUCH.stickOff : TOUCH.stickOn;
  if (f <= dead) return 0;
  const a = Math.min(1, (f - dead) / (TOUCH.stickFull - dead));
  const speed = TOUCH.stickMinSpeed + (1 - TOUCH.stickMinSpeed) * a;
  return Math.sign(dx) * speed;
}

export function mountTouchControls(input) {
  const ui = document.getElementById('touch-ui');
  const stick = document.getElementById('stick');
  const base = document.getElementById('stick-base');
  const knob = document.getElementById('stick-knob');
  const jumpBtn = document.getElementById('jump-btn');
  const attackBtn = document.getElementById('attack-btn');
  if (!ui || !stick || !base || !knob || !jumpBtn || !attackBtn) return;

  ui.classList.add('ready');

  const radius = TOUCH.stickRadius;
  let stickId = null;
  let jumpId = null;
  let attackId = null;
  let originX = 0;
  let originY = 0;

  const resetKnob = () => {
    knob.style.transform = 'translate(-50%, -50%)';
    input._touchMoveX = 0;
    input._touchAxis = 0;
    input._touchGait = 'idle';
    input._touchCrouch = false;
    input._touchActive = false;
    input._stickGait = 'idle';
    input.sync();
  };

  // Flick to dodge: the thumb has to start near the middle, then travel
  // out to the edge (mostly sideways) fast. Crossing times are worked out
  // between touch samples, so it doesn't depend on how often the phone
  // reports the thumb. A normal walk or run push is slower, so it never
  // counts. One flick per trip out: come back near the middle to flick again.
  let flickArmed = false;
  let leftCentreAt = 0;
  let prevFrac = 0;
  let prevAt = 0;

  // When did the thumb pass "target" between the last sample and this one?
  const crossTime = (target, frac, now) => {
    if (frac === prevFrac) return now;
    const u = (target - prevFrac) / (frac - prevFrac);
    return prevAt + (now - prevAt) * Math.max(0, Math.min(1, u));
  };

  const checkFlick = (dx, dy, dist, now) => {
    const frac = dist / radius;
    if (frac <= TOUCH.flickCentre) {
      flickArmed = true;
      leftCentreAt = now;
    } else if (prevFrac <= TOUCH.flickCentre && flickArmed) {
      leftCentreAt = crossTime(TOUCH.flickCentre, frac, now);
    }
    if (flickArmed && frac >= TOUCH.flickEdge) {
      const edgeAt = crossTime(TOUCH.flickEdge, frac, now);
      flickArmed = false;
      if (edgeAt - leftCentreAt <= TOUCH.flickTime && Math.abs(dx) > Math.abs(dy) * 1.5) {
        input.queueDodge();
        input.flickCount = (input.flickCount || 0) + 1;
      }
    }
    prevFrac = frac;
    prevAt = now;
  };

  const setStickFromEvent = (e, first = false) => {
    const dx = e.clientX - originX;
    const dy = e.clientY - originY;
    const dist = Math.hypot(dx, dy);
    if (first) {
      // A thumb that lands away from the middle is a run, not a flick.
      flickArmed = dist / radius <= TOUCH.flickCentre;
      leftCentreAt = performance.now();
      prevFrac = dist / radius;
      prevAt = leftCentreAt;
    } else {
      checkFlick(dx, dy, dist, performance.now());
    }
    const clamp = dist > radius ? radius / dist : 1;
    const kx = dx * clamp;
    const ky = dy * clamp;
    knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    const result = gaitFromStick(kx, ky, radius, input._stickGait);
    input._stickGait = result.gait;
    input._touchAxis = result.crouch ? 0 : axisFromStick(kx, radius, input._touchAxis !== 0);
    input._touchMoveX = result.moveX;
    input._touchGait = result.gait;
    input._touchCrouch = result.crouch;
    input._touchActive = true;
    input.sync();
  };

  const startStick = (e) => {
    if (stickId !== null) return;
    if (e.pointerId === jumpId || e.pointerId === attackId) return;
    stickId = e.pointerId;
    const rect = base.getBoundingClientRect();
    originX = rect.left + rect.width / 2;
    originY = rect.top + rect.height / 2;
    stick.classList.add('active');
    try { stick.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    setStickFromEvent(e, true);
  };

  const moveStick = (e) => {
    if (e.pointerId !== stickId) return;
    setStickFromEvent(e);
  };

  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    stick.classList.remove('active');
    resetKnob();
  };

  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    startStick(e);
  });
  stick.addEventListener('pointermove', (e) => {
    e.preventDefault();
    moveStick(e);
  });
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);
  stick.addEventListener('lostpointercapture', endStick);

  const startJump = (e) => {
    if (jumpId !== null) return;
    if (e.pointerId === stickId || e.pointerId === attackId) return;
    e.preventDefault();
    jumpId = e.pointerId;
    jumpBtn.classList.add('active');
    input._touchJump = true;
    input.queueJump();
    input.sync();
    try { jumpBtn.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  };

  const endJump = (e) => {
    if (e.pointerId !== jumpId) return;
    jumpId = null;
    jumpBtn.classList.remove('active');
    input._touchJump = false;
    input.sync();
  };

  jumpBtn.addEventListener('pointerdown', startJump);
  jumpBtn.addEventListener('pointerup', endJump);
  jumpBtn.addEventListener('pointercancel', endJump);
  jumpBtn.addEventListener('lostpointercapture', endJump);

  const startAttack = (e) => {
    if (attackId !== null) return;
    if (e.pointerId === stickId || e.pointerId === jumpId) return;
    e.preventDefault();
    attackId = e.pointerId;
    attackBtn.classList.add('active');
    input._touchAttack = true;
    input.queueAttack();
    input.sync();
    try { attackBtn.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  };
  const endAttack = (e) => {
    if (e.pointerId !== attackId) return;
    attackId = null;
    attackBtn.classList.remove('active');
    input._touchAttack = false;
    input.sync();
  };
  attackBtn.addEventListener('pointerdown', startAttack);
  attackBtn.addEventListener('pointerup', endAttack);
  attackBtn.addEventListener('pointercancel', endAttack);
  attackBtn.addEventListener('lostpointercapture', endAttack);

  const showTouch = () => ui.classList.remove('kb');
  const hideTouch = () => ui.classList.add('kb');
  window.addEventListener('touchstart', showTouch, { passive: true });
  window.addEventListener('keydown', hideTouch, { passive: true });
}
