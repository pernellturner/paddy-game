/**
 * Decides Paddy's pose every frame and hands it to the puppet rig.
 *
 *  - Ground: a real gait. Each paw is planted on the ground and stays put
 *    (no sliding) while the body moves over it, then lifts and swings forward.
 *    A light walk blends into a bounding gallop as he speeds up: the back
 *    stretches and bunches, the body rises and dips, the head stays steady.
 *  - Air: take-off push, stretched rise, tucked top, reaching fall, and a
 *    squash on landing that the legs soak up.
 *  - Moves: every swipe has a wind-up, a lunge and a follow-through
 *    (timelines in Poses.js, timed from config.js so the gameplay is the same).
 *  - Any change of state cross-fades over a few frames so nothing pops.
 */
import { PaddyRig, lerp, wrapAngle } from './PaddyRig.js';
import { AIR, GROUND, mix, evalTrack, trackFor, val, LEG_NAMES } from './Poses.js';
import { MOVES, MOVE } from '../../config.js';

export const GAIT = {
  walkOffsets: { nh: 0.0, nf: 0.25, fh: 0.5, ff: 0.75 },
  runOffsets: { nh: 0.0, fh: 0.9, nf: 0.42, ff: 0.52 },
  walkDuty: 0.62,   // fraction of the cycle each paw is on the ground
  runDuty: 0.28,
  walkCycle: 84,    // body travel per full leg cycle (source px)
  runCycle: 215,
  gallopFrom: 170,  // speed (px/s) where the walk starts turning into a gallop
  gallopTo: 280,
  walkLift: 7,
  runLift: 14,
  walkDrop: 3,      // body sits a little lower when moving (bent legs)
  runDrop: 4,
};

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
function smooth01(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}
function frac(v) {
  return v - Math.floor(v);
}

export class Animator {
  constructor(paddy) {
    this.p = paddy;
    this.scene = paddy.scene;
    this.scale = MOVE.spriteScale;
    this.rig = new PaddyRig(paddy.scene, this.scale);
    this.phase = 0;
    this.g = 0;
    this.moving = 0;
    this.legs = {};
    for (const n of LEG_NAMES) this.legs[n] = { mode: 'stance', toeW: null, s: 0, fromX: 0, fromY: 0, prevPhase: 0 };
    this.visFacing = paddy.facing;
    this.turnT = 1;
    this.turnFrom = paddy.facing;
    this.mode = 'ground';
    this.fadeFrom = null;
    this.fadeT = 1;
    this.fadeDur = 0.08;
    this.last = null;
    this.wasFloor = true;
    this.landT = 10;
    this.landAmt = 0;
    this.airT = 0;
    this.t = 0;
    this.breath = 0;
    this.flickT = 3;
    this.flick = 0;
    this.tracks = {};
    this.djSpin = 0;
    this.stats = { maxSlip: 0, maxOver: 0 };
    this.slip = {};
  }

  get root() {
    return this.rig.root;
  }

  _track(key) {
    if (!this.tracks[key]) this.tracks[key] = trackFor(key, MOVES[key]);
    return this.tracks[key];
  }

  // ------------------------------------------------------------------ gait
  _neutralToe(n) {
    return this.rig.legs[n].toe;
  }

  _toeLocal(n, worldX, facing) {
    const L = this.legs[n];
    return (L.toeW - worldX) / (this.scale * facing);
  }

  _plantAll(worldX, facing, toes) {
    for (const n of LEG_NAMES) {
      const L = this.legs[n];
      const tx = toes ? toes[n] : this._neutralToe(n)[0];
      L.mode = 'stance';
      L.toeW = worldX + tx * this.scale * facing;
      L.s = 0;
    }
  }

  _gait(dt, st, spine) {
    const facing = this.visFacing;
    const fwd = st.vx * facing;              // + = moving the way he faces
    // speed in game pixels (the lab tool draws him bigger, so it passes gameVx)
    const speed = Math.abs(st.gameVx === undefined ? st.vx : st.gameVx);
    const spL = Math.max(0, fwd) / this.scale; // source px per second
    const gT = smooth01((speed - GAIT.gallopFrom) / (GAIT.gallopTo - GAIT.gallopFrom));
    this.g += (gT - this.g) * Math.min(1, dt * 6);
    const g = this.g;
    const movingNow = speed > 14;
    this.moving += ((movingNow ? 1 : 0) - this.moving) * Math.min(1, dt * (movingNow ? 10 : 6));
    const duty = lerp(GAIT.walkDuty, GAIT.runDuty, g);
    const cyc = lerp(GAIT.walkCycle, GAIT.runCycle, g);
    const dPhase = (spL * dt) / cyc;
    if (movingNow && !this.wasMoving) this._startStepping(duty, g, st);
    this.wasMoving = movingNow;
    if (movingNow) this.phase = frac(this.phase + dPhase);
    const stanceHalf = (duty * cyc) / 2;
    const out = {};
    for (const n of LEG_NAMES) {
      const leg = this.legs[n];
      const info = this.rig.legs[n];
      const off = lerp(GAIT.walkOffsets[n], GAIT.runOffsets[n], g);
      const lp = frac(this.phase + off);
      const inSwingWin = lp >= duty;
      const crossed = movingNow && inSwingWin && leg.prevPhase < duty;
      leg.prevPhase = lp;
      const neutral = info.toe[0];
      const groundY = info.toe[1];
      const lift = lerp(GAIT.walkLift, GAIT.runLift, g) * (info.front ? 1 : 0.85);
      if (leg.toeW === null) leg.toeW = st.x + neutral * this.scale * facing;
      let tx;
      let ty = groundY;
      let curl = 0;
      if (leg.mode === 'stance') {
        tx = this._toeLocal(n, st.x, facing);
        const d = tx - neutral;
        if (Math.abs(d) > 90) {
          // teleported or respawned: just stand him on his feet again
          leg.toeW = st.x + neutral * this.scale * facing;
          tx = neutral;
        }
        const dd = tx - neutral;
        const tooFar = dd < -(stanceHalf + 12) || dd > stanceHalf + 14;
        const settle = !movingNow && this.moving < 0.5 && Math.abs(dd) > 5 && !this._anySwinging(n);
        // a real paw lifts as soon as the leg is fully stretched, so it never drags
        const stretched = movingNow && this._beyondReach(n, tx, ty, spine) > -0.5;
        if (crossed || tooFar || settle || stretched) {
          leg.mode = 'swing';
          leg.s = 0;
          leg.fromX = tx;
          leg.settle = !movingNow;
        }
      }
      if (leg.mode === 'swing') {
        const target = neutral + (movingNow ? stanceHalf * 0.92 : 0);
        let rate = (spL / cyc) / Math.max(0.2, 1 - duty);
        if (leg.settle || !movingNow) rate = Math.max(rate, 1 / 0.16);
        leg.s += rate * dt;
        if (movingNow && inSwingWin) {
          const se = (lp - duty) / (1 - duty);
          if (se > leg.s) leg.s += (se - leg.s) * Math.min(1, dt * 12);
        }
        const s = Math.min(1, leg.s);
        const e = s * s * (3 - 2 * s);
        tx = leg.fromX + (target - leg.fromX) * e;
        const h = leg.settle ? 4 : lift;
        ty = groundY - h * Math.sin(Math.PI * s);
        curl = Math.sin(Math.PI * s) * (info.front ? 1.1 : 0.75);
        if (leg.s >= 1) {
          leg.mode = 'stance';
          ty = groundY;
          curl = 0;
          // plant where the paw can really reach, so it never pops on landing
          if (!leg.settle) {
            const ang = this._footIK(n, [tx, ty], 0, spine);
            tx = this.rig.toeOf(n, ang, spine)[0];
            // if the ground is just out of reach there, plant where it can touch
            if (this._beyondReach(n, tx, ty, spine) > 0) {
              const L = this.rig.legs[n];
              const hip = spine.map(L.srcTop[0], L.srcTop[1]);
              const R = L.reach * 0.985 + L.l3 - 0.6;
              const dy = ty - hip[1];
              tx = hip[0] + Math.sign(tx - hip[0]) * Math.sqrt(Math.max(0, R * R - dy * dy));
            }
          }
          leg.toeW = st.x + tx * this.scale * facing;
        }
      }
      out[n] = this._footIK(n, [tx, ty], curl, spine);
      if (leg.mode === 'stance') {
        // how far the drawn toe is from where it's planted (should be ~0)
        const toe = this.rig.toeOf(n, out[n], spine);
        const slip = Math.hypot(toe[0] - tx, toe[1] - ty);
        this.slip[n] = slip;
        if (slip > this.stats.maxSlip) this.stats.maxSlip = slip;
      } else this.slip[n] = 0;
    }
    this._gaitOut = out;
    return { g, duty, cyc };
  }

  /**
   * Starting off from standing: pick the point in the stride where one paw is
   * just lifting and the rest are down, so the first step looks deliberate.
   */
  _startStepping(duty, g, st) {
    let best = 0;
    let bestScore = 1e9;
    for (let k = 0; k < 100; k++) {
      const ph = k / 100;
      let score = 0;
      for (const n of LEG_NAMES) {
        const lp = frac(ph + lerp(GAIT.walkOffsets[n], GAIT.runOffsets[n], g));
        if (lp >= duty) score += 1 + 4 * ((lp - duty) / (1 - duty));
      }
      if (score < bestScore) {
        bestScore = score;
        best = ph;
      }
    }
    this.phase = best;
    for (const n of LEG_NAMES) {
      const leg = this.legs[n];
      const lp = frac(best + lerp(GAIT.walkOffsets[n], GAIT.runOffsets[n], g));
      leg.prevPhase = lp;
      if (lp >= duty && leg.mode === 'stance') {
        leg.mode = 'swing';
        leg.settle = false;
        leg.s = (lp - duty) / (1 - duty);
        leg.fromX = this._toeLocal(n, st.x, this.visFacing);
      }
    }
  }

  _anySwinging(except) {
    for (const n of LEG_NAMES) if (n !== except && this.legs[n].mode === 'swing') return true;
    return false;
  }

  /** Leg angles that put the toe on a spot, rolling up onto the toes if needed. */
  _footIK(n, toe, curl, spine) {
    const rig = this.rig;
    const L = rig.legs[n];
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    let pawW = L.w3 + curl;
    let ax = toe[0] - Math.cos(pawW) * L.l3;
    let ay = toe[1] - Math.sin(pawW) * L.l3;
    const r = L.reach * 0.985;
    const d = Math.hypot(ax - hip[0], ay - hip[1]);
    if (d > r) {
      // heel lifts: ankle on a circle around the toe, as close as it can reach
      const dx = toe[0] - hip[0];
      const dy = toe[1] - hip[1];
      const D = Math.hypot(dx, dy);
      if (D < r + L.l3 && D > 1e-3) {
        const a = (r * r - L.l3 * L.l3 + D * D) / (2 * D);
        const hh = Math.sqrt(Math.max(0, r * r - a * a));
        const mx = hip[0] + (a * dx) / D;
        const my = hip[1] + (a * dy) / D;
        const c1 = [mx + (hh * dy) / D, my - (hh * dx) / D];
        const c2 = [mx - (hh * dy) / D, my + (hh * dx) / D];
        const c = c1[1] < c2[1] ? c1 : c2;
        ax = c[0];
        ay = c[1];
        pawW = Math.atan2(toe[1] - ay, toe[0] - ax);
      } else {
        ax = hip[0] + (dx / D) * r;
        ay = hip[1] + (dy / D) * r;
        this.stats.maxOver = Math.max(this.stats.maxOver, D - r - L.l3);
      }
    }
    return rig.solveLeg(n, [ax, ay], pawW, spine);
  }

  // How far (source px) the toe is past what the leg can reach. Negative = fine.
  _beyondReach(n, tx, ty, spine) {
    const L = this.rig.legs[n];
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    return Math.hypot(tx - hip[0], ty - hip[1]) - (L.reach * 0.985 + L.l3);
  }

  // ------------------------------------------------------------- update
  update(dt, st) {
    this.t += dt;
    const rig = this.rig;
    if (this.lastX !== undefined && Math.abs(st.x - this.lastX) > 80) {
      // teleported (respawn / test): no whiplash, feet back under him
      rig.resetSprings(true);
      this._plantAll(st.x, this.visFacing);
    }
    this.lastX = st.x;

    // Turning round: a quick squeeze through the middle, head first.
    if (st.facing !== this.visFacing) {
      if (st.snapTurn) {
        this.visFacing = st.facing;
        this.turnT = 1;
        this._plantAll(st.x, st.facing);
        this.wasMoving = false;
        rig.resetSprings(false);
      } else {
        this.turnFrom = this.visFacing;
        this.visFacing = st.facing;
        this.turnT = 0;
      }
    }
    let flip = this.visFacing;
    let headFlip = false;
    let turnSquash = 0;
    if (this.turnT < 1) {
      const before = this.turnT;
      this.turnT = Math.min(1, this.turnT + dt / 0.13);
      const t = this.turnT;
      // squeeze to about half width (never a paper-thin sliver), swap sides,
      // and spring back out
      const fv = Math.cos(Math.PI * t);
      flip = this.turnFrom * Math.sign(fv || 1) * (0.42 + 0.58 * Math.pow(Math.abs(fv), 1.4));
      headFlip = t > 0.22 && t < 0.5;
      turnSquash = Math.sin(Math.PI * t);
      if (before < 0.5 && t >= 0.5) {
        this._plantAll(st.x, this.visFacing);
        this.wasMoving = false; // pick up the stride again cleanly
        rig.resetSprings(false);
      }
    }

    // --- choose what he is doing -----------------------------------------
    let mode;
    let act = null;
    if (st.dodge.active) mode = st.dodge.air ? 'dash' : 'roll';
    else if (st.combat.state === 'charge') mode = 'charge';
    else if (st.combat.state === 'hit' && st.combat.key) mode = 'act:' + st.combat.key + ':' + st.combat.serial;
    else mode = st.onFloor ? 'ground' : 'air';

    // landing / take-off bookkeeping
    if (st.onFloor && !this.wasFloor) {
      this.landT = 0;
      this.landAmt = clamp(st.lastVy / 900, 0.25, 1) * (Math.abs(st.vx) > 140 ? 0.65 : 1);
      // put the paws down where they are now
      const toes = {};
      if (this.last) {
        const sp = rig.spine.set(this.last);
        for (const n of LEG_NAMES) toes[n] = clamp(rig.toeOf(n, this.last.legs[n], sp)[0], rig.legs[n].toe[0] - 30, rig.legs[n].toe[0] + 30);
      }
      this._plantAll(st.x, this.visFacing, this.last ? toes : null);
    }
    if (!st.onFloor && this.wasFloor) this.airT = 0;
    this.wasFloor = st.onFloor;
    this.landT += dt;
    this.airT += dt;

    // --- body (everything but the legs) -----------------------------------
    let B = { legs: {} };
    let airBase = null;
    if (st.onFloor) {
      B = this._groundBody(dt, st);
    } else {
      airBase = this._airPose(dt, st);
      B = airBase;
    }
    if (mode === 'roll') {
      const u = st.dodge.progress;
      const w = u < 0.12 ? smooth01(u / 0.12) : (u > 0.8 ? 1 - smooth01((u - 0.8) / 0.2) : 1);
      const tuck = GROUND.rollTuck;
      B = mix(B, tuck, w);
      // one even tumble (a gentle ease only at the end), done before he uncurls
      const su = clamp((u - 0.06) / 0.72, 0, 1);
      B.spin = Math.PI * 2 * (su + 0.25 * su * (1 - su));
      B.legs = tuck.legs;
      B.legW = w;
    } else if (mode === 'dash') {
      const u = st.dodge.progress;
      const w = u < 0.2 ? smooth01(u / 0.2) : (u > 0.8 ? 1 - smooth01((u - 0.8) / 0.2) : 1);
      B = mix(B, AIR.dash, w);
    } else if (mode === 'charge') {
      const c = GROUND.charge;
      B = mix(B, c, 1);
      B.tailWave = 0.35;
      B.tailWavePhase = this.t * 16;
      if (st.combat.charge >= 1) {
        B.x += (Math.random() - 0.5) * 2.5;
        B.tailWave = 0.5;
      }
    } else if (mode.startsWith('act:')) {
      act = st.combat.key;
      const keys = this._track(act);
      const A = evalTrack(keys, st.combat.elapsed);
      // fade the action in over its first few frames
      const w = smooth01(st.combat.elapsed / 45);
      const merged = mix(B, A, 1);
      // keep the locomotion/air values for whatever the move doesn't set
      B = mix(B, merged, w);
      B.legs = {};
      for (const n of LEG_NAMES) {
        const l = A.legs && A.legs[n];
        if (l) B.legs[n] = [l[0], l[1], l[2], (l[3] === undefined ? 1 : l[3]) * w];
      }
      // a front paw that's swiping is drawn in front of his chest
      B.front = {};
      for (const n of ['nf', 'ff']) {
        const l = A.legs && A.legs[n];
        const wOwn = l ? (l[3] === undefined ? 1 : l[3]) : 0;
        if (wOwn > 0.5 || (l && (l[1] < -6 || l[0] > 14))) B.front[n] = true;
      }
    }

    // landing squash (legs soak it up because the paws are planted)
    if (st.onFloor && this.landT < 0.22 && mode !== 'roll') {
      const t = this.landT;
      const env = t < 0.04 ? t / 0.04 : Math.max(0, 1 - (t - 0.04) / 0.18);
      const e = env * env * (3 - 2 * env) * this.landAmt;
      B.y = val(B, 'y') + 10 * e;
      B.stretch = val(B, 'stretch') - 0.07 * e;
      B.bend = val(B, 'bend') + 0.14 * e;
      B.pitch = val(B, 'pitch') + 0.05 * e;
      B.head = val(B, 'head') + 0.12 * e;
    }
    if (turnSquash > 0) {
      B.stretch = val(B, 'stretch') - 0.12 * turnSquash;
      B.bend = val(B, 'bend') + 0.14 * turnSquash;
      B.y = val(B, 'y') + 3 * turnSquash;
    }

    // --- legs ---------------------------------------------------------------
    const spine = rig.spine.set({
      x: val(B, 'x'), y: val(B, 'y'), pitch: val(B, 'pitch'), bend: val(B, 'bend'),
      stretch: val(B, 'stretch'), rear: val(B, 'rear'),
    });
    let legs = {};
    if (st.onFloor && mode !== 'roll') {
      this._gait(dt, st, spine);
      legs = { ...this._gaitOut };
    } else {
      const src = airBase || AIR.apex;
      for (const n of LEG_NAMES) {
        const l = (src.legs && src.legs[n]) || [0, 0, 0];
        legs[n] = rig.legFromBody(n, l[0], l[1], l[2], spine);
      }
    }
    // action / roll legs on top
    for (const n of LEG_NAMES) {
      const l = B.legs && B.legs[n];
      if (!l) continue;
      const w = mode === 'roll' ? B.legW : (l[3] === undefined ? 1 : l[3]);
      if (w <= 0) continue;
      const a = rig.legFromBody(n, l[0], l[1], l[2], spine);
      legs[n] = blendLeg(legs[n], a, w);
    }

    const R = {
      x: val(B, 'x'), y: val(B, 'y'), pitch: val(B, 'pitch'), bend: val(B, 'bend'), stretch: val(B, 'stretch'),
      rear: val(B, 'rear'), head: val(B, 'head'), tail: val(B, 'tail'), tailCurl: val(B, 'tailCurl'),
      spin: val(B, 'spin') + this.djSpin, sx: val(B, 'sx'), sy: val(B, 'sy'), headLevel: val(B, 'headLevel'),
      tailWave: B.tailWave || this.flick, tailWavePhase: B.tailWavePhase || this.t * 9,
      legs, flip, headFlip,
      front: B.front || null,
    };
    const yaw = val(B, 'yaw');
    if (yaw) {
      const fv = Math.cos(yaw);
      R.flip = this.visFacing * Math.sign(fv || 1) * (0.42 + 0.58 * Math.pow(Math.abs(fv), 1.4));
      R.headFlip = Math.cos(yaw + 0.5) * fv < 0;
    }

    // --- cross-fade between states so nothing pops ------------------------
    if (mode !== this.mode) {
      const prevMode = this.mode;
      this.mode = mode;
      if (this.last) {
        this.fadeFrom = this.last;
        this.fadeFrom.spin = wrapAngle(this.fadeFrom.spin || 0);
        this.fadeT = 0;
        this.fadeDur = (prevMode === 'air' && mode === 'ground') ? 0.06 : (mode === 'air' ? 0.07 : 0.09);
        if (prevMode === 'roll' || mode.startsWith('act:') && prevMode.startsWith('act:')) this.fadeDur = 0.07;
      }
    }
    let F = R;
    if (this.fadeFrom && this.fadeT < 1) {
      this.fadeT = Math.min(1, this.fadeT + dt / this.fadeDur);
      F = blendResolved(this.fadeFrom, R, smooth01(this.fadeT));
    }
    this.last = F;
    rig.render(F, { x: st.x, y: st.y, facing: this.visFacing }, dt);
    return F;
  }

  _groundBody(dt, st) {
    const g = this.g;
    const m = this.moving;
    const ph = this.phase * Math.PI * 2;
    const B = { legs: {} };
    // gallop: back bunches and stretches, nose tips, body rises and dips
    const ga = g * m;
    const wa = (1 - g) * m;
    B.pitch = ga * 0.07 * Math.sin(ph - 0.3 * Math.PI * 2) + wa * 0.015 * Math.sin(ph * 2);
    B.stretch = 1 + ga * 0.055 * Math.cos(ph - 0.38 * Math.PI * 2);
    B.bend = -ga * 0.14 * Math.cos(ph - 0.38 * Math.PI * 2) + wa * 0.02 * Math.sin(ph);
    B.y = -ga * 2.4 * Math.cos(2 * (ph - 0.35 * Math.PI * 2)) + wa * 1.0 * Math.cos(2 * ph)
      + m * lerp(GAIT.walkDrop, GAIT.runDrop, g);
    B.headLevel = 0.55 + 0.35 * m;
    B.tail = 0.55 * ga + 0.2 * wa;
    B.head = 0.03 * m;
    // lean into speeding up / back when braking
    const lean = clamp((st.lean * this.visFacing) / 2700, -1, 1);
    B.pitch += lean * 0.07;
    if (st.skidding) {
      B.pitch -= 0.1;
      B.bend += 0.08;
      B.stretch -= 0.06;
    }
    // idle: breathing, and now and then a tail flick
    const idle = 1 - m;
    this.breath += dt * 2.2;
    B.stretch += idle * 0.007 * Math.sin(this.breath);
    B.bend += idle * 0.012 * Math.sin(this.breath);
    B.head += idle * 0.02 * Math.sin(this.breath * 0.5 + 1);
    this.flickT -= dt;
    if (this.flickT <= 0) {
      this.flickT = 2.5 + Math.random() * 3.5;
      this.flick = 0.3;
    }
    this.flick *= Math.exp(-dt * 2.2);
    if (st.crouching) {
      const c = GROUND.crouch;
      B.y += c.y;
      B.stretch += c.stretch - 1;
      B.bend += c.bend;
      B.pitch += c.pitch;
      B.tail += c.tail;
    }
    return B;
  }

  _airPose(dt, st) {
    const vy = st.vy;
    // rise -> apex -> fall by vertical speed
    const up = smooth01((-vy - 120) / 300);
    const down = smooth01((vy - 120) / 300);
    let P = mix(AIR.apex, AIR.rise, up);
    P = mix(P, AIR.fall, down);
    // the first moments after take-off: push then stretch
    if (st.jumpAge < 0.16 && st.jumping) {
      const t = st.jumpAge;
      const push = t < 0.05 ? 1 : 1 - smooth01((t - 0.05) / 0.11);
      P = mix(P, AIR.push, push * 0.9);
    }
    // double jump: a little front flip
    if (st.djAge !== null && st.djAge < 0.36) {
      const u = st.djAge / 0.36;
      const w = Math.sin(Math.PI * Math.min(1, u * 1.15));
      P = mix(P, AIR.tuck, clamp(w * 1.3, 0, 1));
      this.djSpin = Math.PI * 2 * smooth01(u);
    } else {
      this.djSpin = 0;
    }
    return P;
  }
}

function lerpAng(a, b, t) {
  return a + wrapAngle(b - a) * t;
}

function blendLeg(a, b, t) {
  if (!a) return b;
  return { a1: lerpAng(a.a1, b.a1, t), a2: lerpAng(a.a2, b.a2, t), a3: lerpAng(a.a3, b.a3, t) };
}

function blendResolved(A, B, t) {
  const out = { ...B };
  for (const f of ['x', 'y', 'pitch', 'bend', 'stretch', 'rear', 'head', 'tail', 'tailCurl', 'sx', 'sy', 'headLevel']) {
    out[f] = lerp(A[f] ?? 0, B[f] ?? 0, t);
  }
  out.spin = lerpAng(A.spin || 0, B.spin || 0, t);
  out.legs = {};
  for (const n of LEG_NAMES) out.legs[n] = blendLeg(A.legs[n], B.legs[n], t);
  return out;
}
