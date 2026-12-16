/**
 * Paddy's key poses for the puppet rig, and the timelines for every move.
 *
 * A pose is a small list of numbers:
 *   x, y      shift his body (source pixels; +y is down)
 *   pitch     tip his body (radians; + = nose down)
 *   rear      tip around his hips instead (rearing up)
 *   bend      curve his back (+ = arched up, - = stretched/dipped)
 *   stretch   make his body longer (>1) or shorter (<1)
 *   head      nod his head (+ = down)
 *   tail      swing the tail base (+ = up, - = down)
 *   tailCurl  curl the tail along its length
 *   spin      roll the whole cat (radians)
 *   legs      { nh, fh, nf, ff: [dx, dy, paw] } - ankle moved from where it
 *             rests (body space) and paw curl (+ = toes curl under)
 *             nh/fh = near/far hind leg, nf/ff = near/far front leg
 */

export const LEG_NAMES = ['nh', 'fh', 'nf', 'ff'];
const FIELDS = ['x', 'y', 'pitch', 'rear', 'bend', 'arch', 'chest', 'hip', 'stretch', 'head', 'tail', 'tailCurl', 'spin', 'sx', 'sy', 'yaw', 'headLevel'];
const ONE = { stretch: 1, sx: 1, sy: 1, headLevel: 0.55 };

export function val(p, f) {
  const v = p[f];
  return v === undefined ? (ONE[f] !== undefined ? ONE[f] : 0) : v;
}

export function legVal(p, n) {
  return (p.legs && p.legs[n]) || null;
}

/** Blend two poses (t = 0 gives a, 1 gives b). */
export function mix(a, b, t) {
  const out = { legs: {} };
  for (const f of FIELDS) out[f] = val(a, f) + (val(b, f) - val(a, f)) * t;
  for (const n of LEG_NAMES) {
    const la = legVal(a, n);
    const lb = legVal(b, n);
    if (!la && !lb) continue;
    // 4th number = how much this pose owns the leg (missing = not at all,
    // so the leg keeps doing what the feet were doing: standing or running)
    const A = la ? [la[0], la[1], la[2], la[3] === undefined ? 1 : la[3]] : [lb[0], lb[1], lb[2], 0];
    const B = lb ? [lb[0], lb[1], lb[2], lb[3] === undefined ? 1 : lb[3]] : [la[0], la[1], la[2], 0];
    out.legs[n] = [0, 1, 2, 3].map((i) => A[i] + (B[i] - A[i]) * t);
  }
  return out;
}

export function add(a, b, w = 1) {
  const out = { legs: { ...(a.legs || {}) } };
  for (const f of FIELDS) {
    const base = val(a, f);
    const d = val(b, f) - (ONE[f] !== undefined ? ONE[f] : 0);
    out[f] = base + d * w;
  }
  return out;
}

const ease = {
  lin: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inout: (t) => t * t * (3 - 2 * t),
  snap: (t) => 1 - Math.pow(1 - t, 3),
  back: (t) => {
    const c = 1.6;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  },
};

/** Value of a timeline at time t (ms). keys: [{t, p, e}] */
export function evalTrack(keys, t) {
  if (t <= keys[0].t) return keys[0].p;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (t <= k.t) {
      const k0 = keys[i - 1];
      const u = (t - k0.t) / Math.max(1, k.t - k0.t);
      return mix(k0.p, k.p, (ease[k.e] || ease.inout)(u));
    }
  }
  return keys[keys.length - 1].p;
}

// ------------------------------------------------------------- air poses --
export const AIR = {
  // first instant off the ground: still pushing, body low behind the legs
  push: { y: 5, pitch: -0.06, stretch: 0.94, legs: { nh: [-8, 10, 0.8], fh: [-8, 10, 0.8], nf: [6, -4, 0.4], ff: [6, -4, 0.4] } },
  // flying up: stretched long, front paws reaching, back legs trailing
  rise: { pitch: -0.2, stretch: 1.07, bend: -0.08, tail: 0.15, legs: { nh: [-20, 0, 0.9], fh: [-18, -2, 0.9], nf: [18, -16, 0.6], ff: [16, -14, 0.6] } },
  // top of the jump: tucked up, back arched
  apex: { pitch: -0.02, stretch: 0.95, bend: 0.16, tail: -0.1, tailCurl: 0.05, legs: { nh: [8, -14, 1.0], fh: [8, -12, 1.0], nf: [4, -18, 1.1], ff: [4, -16, 1.1] } },
  // coming down: front paws reaching for the ground, back legs under him
  fall: { pitch: 0.13, stretch: 1.03, bend: 0.02, tail: -0.3, legs: { nh: [6, -6, 0.4], fh: [6, -6, 0.4], nf: [14, 2, -0.15], ff: [12, 2, -0.15] } },
  // double jump: a quick front flip, all tucked in
  tuck: { y: 0, pitch: 0, stretch: 0.84, bend: 0.4, head: 0.5, tailCurl: 0.18, legs: { nh: [16, -22, 1.2], fh: [14, -20, 1.2], nf: [-10, -26, 1.2], ff: [-10, -24, 1.2] } },
  dash: { pitch: 0.0, stretch: 1.13, bend: -0.12, head: -0.05, tail: 0.25, legs: { nh: [-26, -4, 0.9], fh: [-24, -2, 0.9], nf: [26, -12, -0.3], ff: [24, -10, -0.3] } },
};

// ---------------------------------------------------------- ground poses --
export const GROUND = {
  crouch: { y: 12, stretch: 0.95, bend: 0.06, pitch: 0.03, head: 0.04, tail: 0.15 },
  charge: { y: 11, x: -3, stretch: 0.92, bend: 0.13, pitch: 0.06, head: 0.06, tail: -0.15, legs: { nf: [0, 0, 0], ff: [0, 0, 0] } },
  rollTuck: { y: 28, stretch: 0.72, bend: 0.85, head: 0.85, tailCurl: 0.3, tail: 0.5, headLevel: 0, legs: { nh: [22, -30, 1.3], fh: [20, -28, 1.3], nf: [-18, -34, 1.3], ff: [-16, -32, 1.3] } },
};

// ---------------------------------------------------------------- moves --
// Pieces used by several moves.
// Paw Swipe: rock back with the paw cocked high, lunge long and low with the
// paw flung forward, then let it carry on down past the target.
const COCK = { pitch: -0.2, x: -9, y: -2, bend: 0.12, stretch: 0.93, head: -0.04, tail: 0.45, legs: { nf: [-4, -40, 1.25], ff: [3, -4, 0.2, 0.6] } };
const REACH = { pitch: 0.1, x: 15, y: 2, bend: -0.12, stretch: 1.12, head: 0.06, tail: -0.25, legs: { nf: [50, -36, -0.8], ff: [4, 0, 0, 0.4] } };
const FOLLOW = { pitch: 0.21, x: 15, y: 5, bend: -0.04, stretch: 1.06, head: 0.14, tail: -0.1, legs: { nf: [30, 6, 0.9], ff: [2, 0, 0, 0.3] } };

function phases(move) {
  let w = 0;
  let s = 0;
  let r = 0;
  for (const f of move.frames) {
    if (f.phase === 'windup') w += f.duration;
    else if (f.phase === 'strike') s += f.duration;
    else r += f.duration;
  }
  return { w, s, r, T: w + s + r };
}

const READY = { legs: {} };

/** Build the timeline for a move from its frame timings in config.js. */
export function trackFor(key, move) {
  const { w, s, T } = phases(move);
  const S = w + s;
  switch (key) {
    case 'swipe1':
      return [
        { t: 0, p: READY },
        { t: w * 0.75, p: COCK, e: 'out' },
        { t: w, p: mix(COCK, REACH, 0.12), e: 'in' },
        { t: w + s * 0.4, p: REACH, e: 'snap' },
        { t: S, p: FOLLOW, e: 'out' },
        { t: T, p: READY, e: 'inout' },
      ];
    case 'swipe2': {
      const low = { y: 9, x: 6, pitch: 0.2, stretch: 0.92, bend: 0.14, head: 0.16, tail: -0.2, legs: { nf: [26, 8, 0.2], ff: [8, 0, 0.1, 0.5] } };
      const up = { y: -9, x: 8, rear: -0.42, stretch: 1.08, bend: -0.12, head: -0.2, headLevel: 0.3, tail: 0.5, legs: { nf: [24, -58, -0.6], ff: [16, -30, 0.3] } };
      const over = { y: -8, x: 8, rear: -0.46, stretch: 1.05, head: -0.12, headLevel: 0.3, tail: 0.45, legs: { nf: [2, -62, 1.0], ff: [12, -32, 0.5] } };
      return [
        { t: 0, p: READY },
        { t: w, p: low, e: 'out' },
        { t: w + s * 0.45, p: up, e: 'snap' },
        { t: S, p: over, e: 'out' },
        { t: T, p: READY, e: 'inout' },
      ];
    }
    case 'swipe3': {
      const crouch = { y: 10, x: -5, pitch: 0.07, stretch: 0.88, bend: 0.2, head: 0.1, tail: -0.35, legs: { nh: [8, 0, 0.5], fh: [8, 0, 0.5], nf: [-4, -2, 0.2], ff: [-4, 0, 0.2] } };
      const pounce = { y: -10, x: 10, pitch: -0.04, stretch: 1.14, bend: -0.16, head: -0.02, tail: 0.3, legs: { nf: [34, -12, -0.6], ff: [30, -8, -0.5], nh: [-24, -2, 1.0], fh: [-22, 0, 1.0] } };
      const land = { y: 6, x: 10, pitch: 0.16, stretch: 1.02, bend: 0.04, head: 0.14, tail: -0.2, legs: { nf: [20, 4, 0.2], ff: [18, 4, 0.2], nh: [-6, 0, 0.4], fh: [-6, 0, 0.4] } };
      return [
        { t: 0, p: READY },
        { t: w * 0.85, p: crouch, e: 'out' },
        { t: w, p: crouch },
        { t: w + s * 0.45, p: pounce, e: 'snap' },
        { t: S, p: land, e: 'in' },
        { t: T, p: READY, e: 'inout' },
      ];
    }
    case 'launcher': {
      const low = { y: 11, stretch: 0.9, bend: 0.14, pitch: 0.06, head: 0.08, legs: { nh: [4, 0, 0.3], fh: [4, 0, 0.3] } };
      const rearUp = { y: -6, rear: -0.72, stretch: 1.06, bend: -0.12, head: -0.35, headLevel: 0.2, tail: 0.5,
        legs: { nf: [8, -44, -0.4], ff: [12, -40, -0.3], nh: [-6, 0, 0.6], fh: [-6, 0, 0.6] } };
      const top = { y: -4, rear: -0.6, stretch: 1.02, head: -0.2, headLevel: 0.3, tail: 0.4, legs: { nf: [2, -40, 0.6], ff: [6, -36, 0.6], nh: [-4, 0, 0.5], fh: [-4, 0, 0.5] } };
      return [
        { t: 0, p: READY },
        { t: w, p: low, e: 'out' },
        { t: w + s * 0.4, p: rearUp, e: 'snap' },
        { t: S, p: top, e: 'out' },
        { t: T, p: AIR.rise, e: 'inout' },
      ];
    }
    case 'twirl': {
      const wind = { y: 5, stretch: 0.94, bend: 0.08, head: 0.05, tail: 0.2 };
      const spinStart = w;
      const spinEnd = w + (s - move.frames[move.frames.length - 2].duration);
      return [
        { t: 0, p: READY },
        { t: w, p: wind, e: 'out' },
        { t: spinStart + (spinEnd - spinStart) * 0.5, p: { ...wind, y: 2, yaw: Math.PI, tail: -0.3, legs: { nf: [10, -16, 0.6], ff: [6, -10, 0.4] } }, e: 'lin' },
        { t: spinEnd, p: { ...COCK, yaw: Math.PI * 2 }, e: 'lin' },
        { t: spinEnd + 25, p: { ...REACH, yaw: Math.PI * 2 }, e: 'snap' },
        { t: S, p: { ...FOLLOW, yaw: Math.PI * 2 }, e: 'out' },
        { t: T, p: { yaw: Math.PI * 2 }, e: 'inout' },
      ];
    }
    case 'flurry': {
      const keys = [{ t: 0, p: READY }];
      let t = 0;
      let side = 0;
      const n = move.frames.length;
      move.frames.forEach((f, i) => {
        t += f.duration;
        const near = side % 2 === 0;
        if (f.phase === 'windup') {
          keys.push({ t, p: { ...COCK, pitch: -0.06 }, e: 'out' });
        } else if (f.phase === 'strike') {
          const last = i === n - 2;
          if (last) {
            keys.push({ t: t - f.duration * 0.5, p: { ...REACH, stretch: 1.12, x: 12, legs: { nf: [32, -10, -0.6], ff: [28, -6, -0.5] } }, e: 'snap' });
            keys.push({ t, p: FOLLOW, e: 'out' });
          } else {
            const reach = near
              ? { ...REACH, pitch: 0.08, legs: { nf: [28, -12, -0.6], ff: [-2, 0, 0] } }
              : { ...REACH, pitch: 0.06, legs: { ff: [26, -8, -0.6], nf: [2, -14, 0.8] } };
            keys.push({ t, p: reach, e: 'snap' });
          }
          side += 1;
        } else if (i < n - 1) {
          const cock = near
            ? { ...COCK, pitch: -0.02, x: 0, legs: { ff: [-4, -24, 1.0], nf: [16, -2, 0.4] } }
            : { ...COCK, pitch: -0.02, x: 0, legs: { nf: [-6, -26, 1.0], ff: [12, -2, 0.4] } };
          keys.push({ t, p: cock, e: 'out' });
        } else {
          keys.push({ t, p: READY, e: 'inout' });
        }
      });
      return keys;
    }
    case 'air1': {
      const cock = { ...AIR.apex, pitch: -0.12, legs: { ...AIR.apex.legs, nf: [-6, -28, 1.0] } };
      const hit = { ...AIR.apex, pitch: 0.16, stretch: 1.06, bend: -0.04, tail: -0.3, legs: { ...AIR.apex.legs, nf: [30, -6, -0.6] } };
      const fol = { ...AIR.apex, pitch: 0.18, legs: { ...AIR.apex.legs, nf: [18, 8, 0.7] } };
      return [
        { t: 0, p: AIR.apex },
        { t: w, p: cock, e: 'out' },
        { t: w + s * 0.4, p: hit, e: 'snap' },
        { t: S, p: fol, e: 'out' },
        { t: T, p: AIR.apex, e: 'inout' },
      ];
    }
    case 'air2': {
      const low = { ...AIR.apex, pitch: 0.16, legs: { ...AIR.apex.legs, nf: [20, 6, 0.3] } };
      const up = { ...AIR.apex, pitch: -0.3, stretch: 1.06, bend: -0.1, tail: 0.3, legs: { ...AIR.apex.legs, nf: [16, -44, -0.5], ff: [10, -24, 0.3] } };
      return [
        { t: 0, p: AIR.apex },
        { t: w, p: low, e: 'out' },
        { t: w + s * 0.45, p: up, e: 'snap' },
        { t: S, p: { ...up, pitch: -0.34, legs: { ...up.legs, nf: [2, -46, 0.8] } }, e: 'out' },
        { t: T, p: AIR.apex, e: 'inout' },
      ];
    }
    case 'air3': {
      const roll0 = { ...AIR.tuck, spin: 0 };
      const roll1 = { ...AIR.tuck, spin: -Math.PI * 2 };
      const slam = { pitch: 0.42, stretch: 1.1, bend: -0.1, head: 0.2, tail: -0.5, legs: { nf: [24, 10, -0.4], ff: [20, 12, -0.4], nh: [-16, -8, 0.8], fh: [-14, -6, 0.8] } };
      const after = { pitch: 0.3, stretch: 1.04, head: 0.15, tail: -0.4, legs: { nf: [14, 14, 0.6], ff: [12, 14, 0.6], nh: [-10, -6, 0.6], fh: [-10, -4, 0.6] } };
      return [
        { t: 0, p: roll0 },
        { t: w, p: roll1, e: 'inout' },
        { t: w + s * 0.4, p: slam, e: 'snap' },
        { t: S, p: after, e: 'out' },
        { t: T, p: AIR.fall, e: 'inout' },
      ];
    }
    default:
      return [{ t: 0, p: READY }, { t: T, p: READY }];
  }
}
