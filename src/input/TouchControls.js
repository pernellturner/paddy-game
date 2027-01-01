import { TOUCH, MOVE } from '../config.js';

/**
 * Shared input from Fight Night-style twin virtual analog sticks and keyboard.
 *
 * Left virtual stick (anywhere on left half of screen):
 *   - Light push (0.16..0.56) = walk (analog speed)
 *   - Firm push (>= 0.56)     = run
 *   - Quick sideways flick    = dodge roll (in flick direction)
 *   - Quick upward flick      = jump / double jump / air hike / wall kick
 *   - Hold down               = crouch
 *
 * Right virtual stick (anywhere on right half of screen):
 *   - Flick forward (toward facing) = Paw Swipe (on-beat flicks chain combo; pause+flick branches)
 *   - Flick up                      = High Time launcher (ground) / Aerial Rave (air)
 *   - Flick down                    = Ground Slam (ground) / Meteor Pounce (air)
 *   - Flick back (opposite facing)  = Trickster back-spring vault-cleave
 *   - Half-circle (back -> forward) = Stinger dash-slam
 *   - Hold any direction & release  = Charged Claw Wave (medium) or Mega Pounce Claw (full)
 *
 * Keyboard keeps working with all existing equivalents.
 */
export class InputState {
  constructor() {
    this.moveX = 0;
    this.axis = 0;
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
    this._attackIntent = null;
    this._dodgeQueued = false;
    this.dodgeDir = 0;
    this.attackHeld = false;
    this._keyAttack = 0;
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
    this.getFacing = () => 1;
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

  queueAttack(intent = null) {
    this._attackQueued = true;
    this._attackIntent = intent;
  }

  consumeAttackPress() {
    if (this._attackQueued) {
      this._attackQueued = false;
      return true;
    }
    return false;
  }

  consumeAttackIntent() {
    const intent = this._attackIntent;
    this._attackIntent = null;
    return intent;
  }

  queueDodge(dir = 0) {
    this._dodgeQueued = true;
    this.dodgeDir = dir;
  }

  consumeDodgePress() {
    if (this._dodgeQueued) {
      this._dodgeQueued = false;
      return true;
    }
    return false;
  }

  step(dt) {
    dt = Math.min(Math.max(dt, 0), 0.05);
    const raw = this._rawAxis;
    if (!this._smooth) {
      this.axis = raw;
      this._held = raw;
      return;
    }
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
    if (this.crouch) this._rawAxis = 0;
    else if (this._touchActive) this._rawAxis = this._touchAxis;
    else this._rawAxis = this._keyMoveX * (this._keyShift ? MOVE.walkMul : 1);
    this._smooth = this._touchActive;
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
  const down = kb.addKey('DOWN', true, false);
  const a = kb.addKey('A', true, false);
  const d = kb.addKey('D', true, false);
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
    k.on('down', fresh(() => input.queueAttack(null)));
  }
  const onDodgeDown = fresh(() => input.queueDodge(0));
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

export function gaitFromStick(dx, dy, radius, lastGait = 'idle') {
  const dead = TOUCH.stickDeadzone;
  const walkMax = TOUCH.stickWalkMax;
  const runMin = TOUCH.stickRunMin;
  const r = Math.hypot(dx, dy) / radius;
  const crouch = dy > radius * 0.48 && dy > Math.abs(dx) * 1.2;
  if (crouch) return { moveX: 0, gait: 'idle', crouch: true, axis: 0 };
  const ax = Math.abs(dx) / radius;
  if (ax < dead) return { moveX: 0, gait: 'idle', crouch: false, axis: 0 };
  const dir = dx > 0 ? 1 : -1;
  let gait;
  if (ax >= runMin) gait = 'run';
  else if (ax <= walkMax) gait = 'walk';
  else gait = lastGait === 'run' ? 'run' : 'walk';
  const mag = Math.min(1, (ax - dead) / (1 - dead));
  // Smooth continuous analog curve: light push walks, firm push runs
  const shaped = mag < 0.5 ? mag * 0.92 : 0.46 + (mag - 0.5) * 1.08;
  return { moveX: dir, gait, crouch: false, axis: dir * Math.min(1, shaped) };
}

export function mountTouchControls(input) {
  const ui = document.getElementById('touch-ui');
  const leftZone = document.getElementById('left-zone');
  const rightZone = document.getElementById('right-zone');
  const leftStick = document.getElementById('left-stick');
  const rightStick = document.getElementById('right-stick');
  const leftKnob = document.getElementById('left-knob');
  const rightKnob = document.getElementById('right-knob');
  const leftHint = document.getElementById('left-hint');
  const rightHint = document.getElementById('right-hint');
  if (!ui || !leftZone || !rightZone || !leftStick || !rightStick) return;

  const R = 40; // max knob travel in px (inside 96px ring)

  const setKnob = (knob, nx, ny) => {
    const px = Math.max(-1, Math.min(1, nx)) * R;
    const py = Math.max(-1, Math.min(1, ny)) * R;
    knob.style.transform = `translate(calc(-50% + ${px.toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px))`;
  };

  let leftHintTimer = null;
  let rightHintTimer = null;
  const flashHint = (el, text, isRight) => {
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('show', !!text);
    if (isRight) {
      clearTimeout(rightHintTimer);
      if (text) rightHintTimer = setTimeout(() => el.classList.remove('show'), 750);
    } else {
      clearTimeout(leftHintTimer);
      if (text) leftHintTimer = setTimeout(() => el.classList.remove('show'), 650);
    }
  };

  // --- LEFT STICK (Movement: analog walk/run, side flick dodge, up flick jump, down crouch) ---
  let leftId = null;
  let leftOrigin = null;
  let leftDownAt = 0;
  let leftFlicked = false;
  let leftJumpFlicked = false;

  const resetLeftPos = () => {
    leftStick.style.left = '';
    leftStick.style.top = '';
    leftStick.style.bottom = '';
  };

  const applyLeftStick = (dx, dy, nowMs) => {
    const dist = Math.hypot(dx, dy);
    const cl = dist > R ? R / dist : 1;
    const nx = (dx * cl) / R;
    const ny = (dy * cl) / R;
    setKnob(leftKnob, nx, ny);

    const elapsed = nowMs - leftDownAt;
    // Quick upward flick = Jump!
    if (!leftJumpFlicked && elapsed <= 200 && ny <= -0.62 && Math.abs(ny) > Math.abs(nx) * 1.25) {
      leftJumpFlicked = true;
      input._touchJump = true;
      input.queueJump();
      flashHint(leftHint, 'JUMP', false);
    } else if (ny > -0.35) {
      input._touchJump = false;
    }

    // Quick sideways flick = Dodge Roll!
    if (!leftFlicked && elapsed <= 165 && Math.abs(nx) >= 0.72 && Math.abs(nx) > Math.abs(ny) * 1.45) {
      leftFlicked = true;
      input.queueDodge(nx > 0 ? 1 : -1);
      flashHint(leftHint, 'ROLL', false);
    }

    const res = gaitFromStick(dx * cl, dy * cl, R, input._stickGait);
    input._stickGait = res.gait;
    input._touchActive = true;
    input._touchMoveX = res.moveX;
    input._touchGait = res.gait;
    input._touchCrouch = res.crouch;
    input._touchAxis = res.axis;
    input.sync();
  };

  leftZone.addEventListener('pointerdown', (e) => {
    if (leftId !== null || e.pointerId === rightId) return;
    e.preventDefault();
    ui.classList.remove('kb');
    leftId = e.pointerId;
    leftOrigin = { x: e.clientX, y: e.clientY };
    leftDownAt = performance.now();
    leftFlicked = false;
    leftJumpFlicked = false;
    leftStick.classList.add('active');
    leftStick.style.left = `${Math.max(8, Math.min(window.innerWidth * 0.45, e.clientX - 48))}px`;
    leftStick.style.top = `${Math.max(8, Math.min(window.innerHeight - 108, e.clientY - 48))}px`;
    leftStick.style.bottom = 'auto';
    applyLeftStick(0, 0, leftDownAt);
    try { leftZone.setPointerCapture(e.pointerId); } catch (_) {}
  });

  leftZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== leftId || !leftOrigin) return;
    e.preventDefault();
    applyLeftStick(e.clientX - leftOrigin.x, e.clientY - leftOrigin.y, performance.now());
  });

  const endLeft = (e) => {
    if (e.pointerId !== leftId) return;
    leftId = null;
    leftOrigin = null;
    leftStick.classList.remove('active');
    setKnob(leftKnob, 0, 0);
    resetLeftPos();
    input._touchActive = false;
    input._touchMoveX = 0;
    input._touchGait = 'idle';
    input._touchCrouch = false;
    input._touchAxis = 0;
    input._touchJump = false;
    input._stickGait = 'idle';
    input.sync();
  };
  leftZone.addEventListener('pointerup', endLeft);
  leftZone.addEventListener('pointercancel', endLeft);
  leftZone.addEventListener('lostpointercapture', endLeft);

  // --- RIGHT STICK (Fight Night style: flick forward/up/down/back, half-circle Stinger, hold Charge) ---
  let rightId = null;
  let rightOrigin = null;
  let rightDownAt = 0;
  let rightFired = false;
  let rightCharging = false;
  let rightSamples = [];
  let rightChargeTimer = null;

  const resetRightPos = () => {
    rightStick.style.right = '';
    rightStick.style.left = '';
    rightStick.style.top = '';
    rightStick.style.bottom = '';
  };

  const detectHalfCircle = (samples, facing) => {
    if (samples.length < 4) return false;
    let sawBack = false;
    let sawMid = false;
    let minAng = Infinity, maxAng = -Infinity;
    for (const s of samples) {
      if (s.r < 0.42) continue;
      const fwd = s.nx * facing;
      if (fwd < -0.35) sawBack = true;
      if (sawBack && Math.abs(s.ny) > 0.35) sawMid = true;
      if (s.ang < minAng) minAng = s.ang;
      if (s.ang > maxAng) maxAng = s.ang;
    }
    const last = samples[samples.length - 1];
    const endsForward = last.r >= 0.50 && (last.nx * facing) > 0.45;
    return sawBack && sawMid && endsForward;
  };

  const classifyFlick = (nx, ny, facing) => {
    const fwd = nx * facing;
    if (Math.abs(ny) > Math.abs(nx) * 0.92) {
      return ny < 0 ? 'up' : 'down';
    }
    return fwd >= 0 ? 'forward' : 'back';
  };

  const hintForIntent = (intent) => {
    if (intent === 'forward') return 'SWIPE';
    if (intent === 'up') return 'UP / LAUNCH';
    if (intent === 'down') return 'SLAM';
    if (intent === 'back') return 'TRICKSTER';
    if (intent === 'halfcircle') return 'STINGER!';
    return '';
  };

  rightZone.addEventListener('pointerdown', (e) => {
    if (rightId !== null || e.pointerId === leftId) return;
    e.preventDefault();
    ui.classList.remove('kb');
    rightId = e.pointerId;
    rightOrigin = { x: e.clientX, y: e.clientY };
    rightDownAt = performance.now();
    rightFired = false;
    rightCharging = false;
    rightSamples = [];
    rightStick.classList.add('active');
    rightStick.style.left = `${Math.max(window.innerWidth * 0.5, Math.min(window.innerWidth - 104, e.clientX - 48))}px`;
    rightStick.style.right = 'auto';
    rightStick.style.top = `${Math.max(8, Math.min(window.innerHeight - 108, e.clientY - 48))}px`;
    rightStick.style.bottom = 'auto';
    setKnob(rightKnob, 0, 0);
    // If held past 190ms without firing a flick/half-circle, enter charge!
    clearTimeout(rightChargeTimer);
    rightChargeTimer = setTimeout(() => {
      if (rightId !== null && !rightFired && rightSamples.length > 0) {
        const last = rightSamples[rightSamples.length - 1];
        if (last.r >= 0.42) {
          rightCharging = true;
          rightStick.classList.add('charging');
          input._touchAttack = true;
          input.queueAttack('charge');
          input.sync();
          flashHint(rightHint, 'CHARGING...', true);
        }
      }
    }, 190);
    try { rightZone.setPointerCapture(e.pointerId); } catch (_) {}
  });

  rightZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== rightId || !rightOrigin) return;
    e.preventDefault();
    const dx = e.clientX - rightOrigin.x;
    const dy = e.clientY - rightOrigin.y;
    const dist = Math.hypot(dx, dy);
    const cl = dist > R ? R / dist : 1;
    const nx = (dx * cl) / R;
    const ny = (dy * cl) / R;
    const r = Math.min(1, dist / R);
    setKnob(rightKnob, nx, ny);

    const now = performance.now();
    rightSamples.push({ nx, ny, r, ang: Math.atan2(ny, nx), t: now });
    if (rightSamples.length > 24) rightSamples.shift();

    const facing = input.getFacing ? input.getFacing() : 1;
    if (!rightFired && !rightCharging) {
      // Check half-circle (back -> forward) first!
      if (now - rightDownAt <= 450 && detectHalfCircle(rightSamples, facing)) {
        rightFired = true;
        clearTimeout(rightChargeTimer);
        input.queueAttack('halfcircle');
        input.sync();
        flashHint(rightHint, 'STINGER!', true);
        return;
      }
      // Quick directional flick (not starting from back if half-circle might be forming? Allow instant flick on strong push!)
      if (now - rightDownAt <= 165 && r >= 0.68) {
        const intent = classifyFlick(nx, ny, facing);
        // If flicking back, wait a tiny moment on release or trigger cleanly on snap so half-circle can sweep through back
        if (intent !== 'back') {
          rightFired = true;
          clearTimeout(rightChargeTimer);
          input.queueAttack(intent);
          input.sync();
          flashHint(rightHint, hintForIntent(intent), true);
        }
      }
    }
  });

  const endRight = (e) => {
    if (e.pointerId !== rightId) return;
    clearTimeout(rightChargeTimer);
    const now = performance.now();
    const facing = input.getFacing ? input.getFacing() : 1;
    if (rightCharging) {
      rightCharging = false;
      rightStick.classList.remove('charging');
      input._touchAttack = false;
      input.sync();
      flashHint(rightHint, 'RELEASE!', true);
    } else if (!rightFired && rightSamples.length > 0) {
      // Check if user did a quick flick (including flick-back Trickster or a short tap-flick)
      let peak = rightSamples[0];
      for (const s of rightSamples) if (s.r > peak.r) peak = s;
      if (detectHalfCircle(rightSamples, facing)) {
        input.queueAttack('halfcircle');
        flashHint(rightHint, 'STINGER!', true);
      } else if (peak.r >= 0.35 && now - rightDownAt < 320) {
        const intent = classifyFlick(peak.nx, peak.ny, facing);
        input.queueAttack(intent);
        flashHint(rightHint, hintForIntent(intent), true);
      } else if (now - rightDownAt < 220) {
        // Gentle tap on right stick = forward swipe (forgiving for kids)
        input.queueAttack('forward');
        flashHint(rightHint, 'SWIPE', true);
      }
      input.sync();
    }
    rightId = null;
    rightOrigin = null;
    rightSamples = [];
    rightStick.classList.remove('active', 'charging');
    setKnob(rightKnob, 0, 0);
    resetRightPos();
  };
  rightZone.addEventListener('pointerup', endRight);
  rightZone.addEventListener('pointercancel', endRight);
  rightZone.addEventListener('lostpointercapture', endRight);

  const showTouch = () => ui.classList.remove('kb');
  const hideTouch = () => { if (!ui.classList.contains('demo-sticks')) ui.classList.add('kb'); };
  window.addEventListener('touchstart', showTouch, { passive: true });
  window.addEventListener('keydown', hideTouch, { passive: true });

  // Clean demo/test API so automated demos can show live twin-stick movements and drive real inputs
  window.__twinStick = {
    setDemoMode(on) {
      ui.classList.toggle('demo-sticks', !!on);
      if (on) ui.classList.remove('kb');
    },
    setLeft(nx, ny, active, hintText) {
      leftStick.classList.toggle('active', !!active);
      setKnob(leftKnob, nx, ny);
      if (hintText !== undefined) flashHint(leftHint, hintText, false);
      if (!active) {
        input._touchActive = false;
        input._touchMoveX = 0;
        input._touchGait = 'idle';
        input._touchCrouch = false;
        input._touchAxis = 0;
        input._touchJump = false;
        input._stickGait = 'idle';
        input.sync();
        return;
      }
      const res = gaitFromStick(nx * R, ny * R, R, input._stickGait);
      input._stickGait = res.gait;
      input._touchActive = true;
      input._touchMoveX = res.moveX;
      input._touchGait = res.gait;
      input._touchCrouch = res.crouch;
      input._touchAxis = res.axis;
      input.sync();
    },
    leftJump() {
      leftStick.classList.add('active');
      setKnob(leftKnob, 0, -0.95);
      flashHint(leftHint, 'JUMP', false);
      input._touchJump = true;
      input.queueJump();
      input.sync();
    },
    leftJumpRelease() {
      input._touchJump = false;
      input.sync();
    },
    leftRoll(dir) {
      leftStick.classList.add('active');
      setKnob(leftKnob, dir > 0 ? 0.95 : -0.95, 0);
      flashHint(leftHint, 'ROLL', false);
      input.queueDodge(dir);
      input.sync();
    },
    setRight(nx, ny, active, charging, hintText) {
      rightStick.classList.toggle('active', !!active);
      rightStick.classList.toggle('charging', !!charging);
      setKnob(rightKnob, nx, ny);
      if (hintText !== undefined) flashHint(rightHint, hintText, true);
    },
    rightFlick(intent, nx, ny, hintText) {
      rightStick.classList.add('active');
      setKnob(rightKnob, nx, ny);
      flashHint(rightHint, hintText || hintForIntent(intent), true);
      input.queueAttack(intent);
      input.sync();
    },
    rightChargeStart(nx = 0.85, ny = 0) {
      rightStick.classList.add('active', 'charging');
      setKnob(rightKnob, nx, ny);
      flashHint(rightHint, 'CHARGE', true);
      input._touchAttack = true;
      input.queueAttack('charge');
      input.sync();
    },
    rightChargeRelease() {
      rightStick.classList.remove('active', 'charging');
      setKnob(rightKnob, 0, 0);
      flashHint(rightHint, 'RELEASE!', true);
      input._touchAttack = false;
      input.sync();
    },
  };
}
