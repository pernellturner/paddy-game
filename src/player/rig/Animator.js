import { shockwave } from '../../fx/HitFx.js';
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
import { MOVES, MOVE, WORLD } from '../../config.js';
import { POLISH } from './PolishData.js';

export const GAIT = {
  walkOffsets: { nh: 0.0, nf: 0.25, fh: 0.5, ff: 0.75 },
  // Rotary gallop: near hind lands, far hind just after, a floating leap,
  // then far front, near front just after, and a bunched-up float.
  runOffsets: { nh: 0.0, fh: 0.92, ff: 0.54, nf: 0.46 },
  walkDuty: 0.62,   // fraction of the cycle each paw is on the ground
  runDuty: 0.24,
  walkCycle: 84,    // body travel per full leg cycle (source px)
  runCycle: 250,   // ~0.4s per bound at full speed: fewer, bigger leaps
  gallopFrom: 170,  // speed (px/s) where the walk starts turning into a gallop
  gallopTo: 280,
  walkLift: 7,
  runLift: 14,
  walkDrop: 3,      // body sits a little lower when moving (bent legs)
  runDrop: 6,
  // Where each paw's stance is centred in the gallop (source px, - = further
  // back): hind paws land under the belly and push far behind the hips,
  // front paws reach out ahead and pull back under the chest.
  runCenter: { nh: -10, fh: -10, nf: -3, ff: -3 },
};

/**
 * The flight path of a paw in the gallop (the real rotary gallop of a cat:
 * near hind, far hind, stretched-out flight, far front, near front, bunched-up
 * flight). Keys are [s, frame, dx, dy, curl]:
 *   'g' keys sit near the ground: dx from the lift-off (early) or landing
 *       (late) spot, dy = height above the ground;
 *   'h' keys are measured from the leg's own hip, so the paw rides up with
 *       the leap: dx forward, dy down.
 * curl bends the paw (+ = toes folded back, - = reaching flat).
 * Front paws: flick up and back, fold under the chest in the bunched-up
 * flight, then reach right out in front in the stretched-out flight and land.
 * Hind paws: kick right out behind in the stretched-out flight, fold, then
 * swing far forward under the belly in the bunched-up flight and land.
 */
const SWING = {
  front: [[0, 'g', 0, 0, 0.2], [0.12, 'h', -26, 44, 1.6], [0.42, 'h', -6, 34, 1.7], [0.78, 'h', 52, 36, -0.6], [1, 'g', 0, 0, 0]],
  hind: [[0, 'g', 0, 0, 0.3], [0.16, 'h', -56, 50, -0.3], [0.5, 'h', -12, 44, 1.0], [0.84, 'h', 30, 44, 0.3], [1, 'g', 0, 0, 0]],
};

/**
 * The body through one gallop stride (phase 0-1). Columns:
 * [phase, y (+ = lower), pitch (+ = nose down), stretch, arch (+ = back
 *  humped), head nod, chest (+ = dips), hip (+ = rump tucked under)]
 * Back paws land at 0 and 0.08 and drive; he flies stretched out, long and
 * flat (0.32-0.46); front paws land at 0.46 and 0.54; the back humps up and
 * he flies again bunched into a ball (0.78-1) before the back paws land.
 */
const BOUND = [
  [0.0, -3.0, -0.02, 0.88, 0.5, 0.04, -0.04, 0.32],
  [0.1, 3.0, 0.02, 0.93, 0.3, 0.02, 0.0, 0.18],
  [0.22, 1.0, -0.1, 1.06, -0.02, -0.04, -0.06, -0.12],
  [0.38, -15.0, -0.05, 1.15, -0.2, -0.05, -0.1, -0.24],
  [0.5, 1.0, 0.12, 1.08, -0.08, 0.06, 0.06, -0.12],
  [0.62, 4.0, 0.1, 0.98, 0.22, 0.05, 0.1, 0.08],
  [0.74, 1.5, 0.0, 0.9, 0.48, 0.0, 0.04, 0.26],
  [0.88, -14.0, -0.04, 0.85, 0.62, 0.02, -0.04, 0.36],
];

/** Smooth looping curve through BOUND. Returns [y, pitch, stretch, arch, head, chest, hip]. */
function boundAt(ph) {
  const n = BOUND.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (BOUND[k][0] <= ph) i = k;
  const k0 = BOUND[(i - 1 + n) % n];
  const k1 = BOUND[i];
  const k2 = BOUND[(i + 1) % n];
  const k3 = BOUND[(i + 2) % n];
  const t0 = k1[0];
  let t1 = k2[0];
  if (t1 <= t0) t1 += 1;
  let p = ph;
  if (p < t0) p += 1;
  const t = (p - t0) / (t1 - t0);
  const out = [];
  for (let j = 1; j < BOUND[0].length; j++) {
    const a0 = k0[j], a1 = k1[j], a2 = k2[j], a3 = k3[j];
    out.push(0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t));
  }
  return out;
};

/**
 * Smooth (Hermite) path through the SWING keys, in body space.
 * Returns [x, y, curl].
 */
function gallopPath(keys, s, fromX, toX, groundY, hip, endSlope) {
  const P = keys.map(([ks, fr, dx, dy, c], i) => {
    if (fr === 'h') return [ks, hip[0] + dx, hip[1] + dy, c];
    const base = i === 0 || ks < 0.5 ? fromX : toX;
    return [ks, base + dx, groundY - dy, c];
  });
  let i = 0;
  while (i < P.length - 2 && s > P[i + 1][0]) i++;
  const p0 = P[i];
  const p1 = P[i + 1];
  const h = p1[0] - p0[0];
  const t = clamp((s - p0[0]) / h, 0, 1);
  const last = P.length - 1;
  const tan = (k, j) => {
    if ((k === 0 || k === last) && j === 1) return endSlope;
    if (k === 0 && j === 2) return -60; // lift straight up off the ground
    if (k === last && j === 2) return 40; // come down onto it
    if (k === 0) return (P[1][j] - P[0][j]) / P[1][0];
    if (k === last) return (P[k][j] - P[k - 1][j]) / (P[k][0] - P[k - 1][0]);
    return (P[k + 1][j] - P[k - 1][j]) / (P[k + 1][0] - P[k - 1][0]);
  };
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const out = [];
  for (let j = 1; j <= 3; j++) out.push(h00 * p0[j] + h10 * h * tan(i, j) + h01 * p1[j] + h11 * h * tan(i + 1, j));
  out[1] = Math.min(out[1], groundY); // never through the ground
  return out;
}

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

/**
 * Pernell's own gallop drawings (made in Venice), used while he runs fast.
 * The eight drawings are lined up on one canvas: same foot line, same eye
 * position, scaled to his normal size. Cycle order (sheet frames):
 * 1, 8, 7, 6, 2, 4, 5, 3.
 */
const VENICE = {
  frames: 8,
  cellW: 384,
  cellH: 254,
  footX: 143,
  footY: 245,
  stride: 138,     // game px of ground covered by one full gallop cycle
  onAt: 0.66,      // switch puppet -> drawings above this run amount
  offAt: 0.5,      // ...and back below this
  fade: 0.012,     // seconds for the cross-fade
  // bounding arc: how high he lifts (source px, scaled with the sprite),
  // where the arc is lowest and where it peaks (gallop phase 0..1),
  // and the gentle nose rock (degrees)
  bounce: 26,
  bounceLow: 0.125,  // middle of the two bunched contact drawings (cycle 1, 2)
  bouncePeak: 0.875, // full stretch, sheet frame 3 (cycle 7)
  pitchDeg: 4,
  bounceRamp: 0.15,  // seconds to ease the bounce in or out
};

// smooth 0..1..0 style curve between two phases, flat at both ends
function bounceAt(p) {
  const low = VENICE.bounceLow, peak = VENICE.bouncePeak;
  const q = frac(p - low);
  const up = frac(peak - low);
  if (q < up) return 0.5 - 0.5 * Math.cos(Math.PI * (q / up));
  return 0.5 + 0.5 * Math.cos(Math.PI * ((q - up) / (1 - up)));
}

/**
 * Pernell's own jump drawings (made in Venice). Same canvas, foot line and
 * eye position as the gallop drawings, so he stays the same size.
 * Grounded drawings (1, 2, 6, 7, 8) stand on the foot line; the airborne
 * ones (3, 4, 5) are lined up by the body so the switch between them is smooth.
 */
const VJUMP = {
  frames: 8,
  cellW: 384,
  cellH: 254,
  footX: 143,
  footY: 245,
  crouchT: 0.034,    // drawing 1, the coil, for about two frames
  launchVy: -430,   // drawing 2 while he is still pushing up hard
  apexVy: 150,      // drawing 4 while his up/down speed is small (near the top)
  fallVy: 170,      // drawing 5 once he is clearly dropping
  runVx: 60,        // landing while moving faster than this = running landing
  runLandT: 0.034,  // running landing: drawing 6 for about two frames
  land6: 0.05,      // stopped landing: touchdown
  land7: 0.09,      // ...settling onto all fours
  land8: 0.08,      // ...low crouch only after a heavy fall
  heavyVy: 640,
};

/**
 * Paddy's 16-frame flowing claw-swipe drawings (two 2x4 sheets combined into a
 * 4x4 sheet at native sharpness). Same foot line and size as his Venice gallop
 * and jump drawings. Plans are [ends at ms, drawing index] per move so each hit
 * flows directly into the next with zero reset pause, and settles cleanly to
 * ready stance (15 -> 16) when not chained.
 */
const VSWIPE = {
  frames: 16,
  cols: 4,
  cellW: 565,
  cellH: 374,
  footX: 210.29,
  footY: 360.29,
  res: 1.4706,
  moves: {
    // Hit 1 (Paw Swipe, 270ms): 1 lean windup -> 2 mid-swing -> 3 full reach -> 4 coiled follow-through (-> 15 -> 16 if unchained)
    swipe1: [[55, 0], [95, 1], [155, 2], [210, 3], [242, 14], [99999, 15]],
    // Hit 2 (Rising Rake, 265ms): picks up straight from frame 4 into 5 spring -> 6 mid rake -> 7 peak rake -> 8 forward pivot (-> 15 -> 16 if unchained)
    swipe2: [[55, 4], [105, 5], [165, 6], [220, 7], [244, 14], [99999, 15]],
    // Hit 3 (Pounce Finisher, 420ms): dives straight from frame 8 into 9 dive -> 10 launch -> 11 mid-air pounce -> 12 peak lunge -> 13 skid -> 14 tuck -> 15 rise -> 16 ready
    swipe3: [[55, 8], [110, 9], [175, 10], [245, 11], [290, 12], [335, 13], [380, 14], [99999, 15]],
    // Branch move Paw Flurry (530ms, 4 rapid strikes): alternating snappy paw jabs & rising rake
    flurry: [[60, 0], [105, 2], [140, 1], [185, 5], [220, 1], [265, 2], [300, 3], [380, 10], [450, 13], [495, 14], [99999, 15]],
  },
};

/**
 * Pernell's Venice dodge roll, air combo and Spin Slam drawings.
 * Same 0.375 scale, eye line and foot line as the gallop / jump drawings,
 * on a bigger 480x330 canvas (48 px extra each side, 40 px above) so tails
 * and stretched paws are never cut off. Foot at (191, 285).
 */
const VACT = {
  frames: 8,
  cellW: 480,
  cellH: 330,
  footX: 191,
  footY: 285,
  // roll progress (0..1 of the 300 ms roll) where each drawing ends
  rollCuts: [0.10, 0.22, 0.38, 0.54, 0.68, 0.80, 0.90],
  ballRollDeg: 50,
  air: {
    // Air Swipe (235 ms): wind-up 0-70, strike 70-145, recover 145-235
    air1: [[60, 0], [95, 1], [150, 2], [99999, 3]],
    // Air Rake (215 ms): wind-up 0-45, strike 45-125, recover 125-215
    air2: [[45, 4], [110, 5], [160, 6], [99999, 7]],
  },
  slamDiveAt: 140,   // end of the spin (wind-up); the dive drawings follow
  slam6: 0.06,       // smash on landing
  slam7: 0.07,       // low landing
  slam8: 0.08,       // rise to ready
};


/**
 * 8-frame Dead Cells-style Venice combo sheets (480x330 cells, foot at 191,285).
 * Each 8-frame sheet runs: 0-1 anticipation -> 2-3 smear strike -> 4-5 follow-through -> 6-7 recovery.
 * Any sheet not present falls back seamlessly to VSWIPE / VACT.
 */
const VCOMBO = {
  frames: 8,
  cellW: 480,
  cellH: 330,
  footX: 191,
  footY: 285,
  // Map combat move key -> { tex, prefix, cuts: [[endMs, frameIdx], ...] }
  // Ground & air moves play anticipation fast (0-1), snappy 2-frame smear strike (2-3),
  // held follow-through (4-5), then recovery (6-7) if unchained.
  moves: {
    swipe1: {
      tex: 'paddyComboSwipe', prefix: 'cs',
      cuts: [[30,0],[60,8],[250,9],[370,10],[530,11],[580,12],[660,13],[99999,6]]
    },
    swipe2: {
      tex: 'paddyComboRake', prefix: 'cr',
      cuts: [[30,0],[60,8],[240,9],[360,2],[520,4],[570,10],[650,5],[99999,11]],
    },
    swipe3: {
      tex: 'paddyComboPounce', prefix: 'cp',
      cuts: [[30,0],[60,8],[250,1],[325,2],[400,3],[560,5],[610,9],[690,6],[99999,10]]
    },
    air1: {
      tex: 'paddyDmcAerialRave', prefix: 'da', frames: 12,
      cuts: [[20,0],[30,12],[133,0],[243,1],[403,2],[463,13],[99999,2]]
    },
    air2: {
      tex: 'paddyDmcAerialRave', prefix: 'da', frames: 12,
      cuts: [[20,2],[30,14],[133,3],[243,4],[403,5],[463,15],[99999,5]]
    },
    tailflip: {
      tex: 'paddyTailFlip', prefix: 'ct',
      cuts: [[25,0],[50,1],[78,2],[108,3],[140,4],[175,5],[210,6],[99999,7]],
    },
    zoomies: {
      tex: 'paddyZoomies', prefix: 'cz',
      // 0-1 coil -> 2 bullet dash fwd -> 3 skid -> 4 turn -> 6 reverse dash -> 2/5 dash-jab fwd -> 7 crouch
      cuts: [[30,7],[60,8],[240,0],[300,9],[360,10],[420,2],[470,3],[520,4],[580,11],[640,12],[700,13],[750,4],[800,1],[860,14],[920,15],[980,5],[1140,5],[1190,16],[1270,3],[99999,7]],
    },
    megaClaw: {
      tex: 'paddyPowerStrike', prefix: 'cm',
      cuts: [[30,8],[60,9],[240,10],[300,1],[350,11],[400,2],[550,3],[710,5],[760,12],[840,6],[99999,13]],
    },
    dmc_stinger: {
      tex: 'paddyDmcStinger', prefix: 'ds',
      // f1 coil 0-45 | f2 rocket dash 45-105 | f3 paw rears back 105-170 | f4 overhead pounce 170-245
      // | f5 downward slam 245-340 | f6 slide 340-410 | f7 skid 410-480 | f8 look-back 480+
      cuts: [[30,8],[60,9],[240,0],[300,1],[360,10],[420,11],[490,2],[560,3],[680,4],[840,5],[890,12],[970,6],[99999,13]],
    },
    dmc_trickster: {
      tex: 'paddyDmcTrickster', prefix: 'dk',
      cuts: [[30,8],[60,9],[240,0],[320,1],[400,2],[480,10],[560,3],[680,4],[840,5],[890,11],[970,6],[99999,12]],
    },
    lunge_slam: {
      tex: 'paddyLungeSlam', prefix: 'cl',
      // f1 coil 0-55 | f2 launch 55-105 | f3 paw rears high 105-175 | f4 hang/whip over 175-255
      // | f5 downward cleave 255-345 | f6-8 momentum skid 345-565
      cuts: [[30,8],[60,9],[240,0],[300,1],[360,10],[420,11],[490,2],[560,3],[680,4],[840,5],[890,12],[970,6],[99999,13]],
    },
    million: {
      tex: 'paddyDmcMillion', prefix: 'dm',
      // f0 coil -> rapid alternating flurry f1 -> f2 -> f3 -> f1 -> f4 -> f3 -> f2 (avoids stuck f3/f5)
      cuts: [[30,11],[60,12],[240,0],[350,1],[385,13],[430,5],[540,2],[575,14],[620,0],[730,3],[765,15],[810,5],[920,4],[1080,4],[1130,16],[1210,7],[99999,10]],
    },
    million_finisher: {
      tex: 'paddyDmcMillion', prefix: 'dm',
      // f5 rear-up windup -> f6 huge thrust burst -> f7 smooth settle
      cuts: [[30,0],[60,8],[240,5],[380,6],[540,2],[590,9],[670,7],[99999,10]],
    },
    hightime: {
      tex: 'paddyDmcHighTime', prefix: 'dh',
      // deliberate 85ms crouch coil (f0) -> rising swipe (f1) -> full uppercut (f2) -> spring up (f3-4) -> land & settle (f5-7)
      cuts: [[30,8],[60,9],[250,0],[380,2],[540,3],[590,10],[670,4],[99999,5]]
    },
    roundtrip: {
      tex: 'paddyDmcRoundTrip', prefix: 'dr', frames: 10,
      // genuine continuous double-rotation front-paw cartwheel:
      // f0 crouch -> f1 45° kick-up -> f2 vertical handstand #1 -> f3 past-vertical -> f4 low horizontal spin
      // -> f5 2nd upside-down handstand -> f6 whipping cartwheel over top -> f7 dust landing -> f8 settle
      cuts: [[30,10],[60,11],[240,0],[300,1],[360,2],[430,3],[500,4],[570,5],[640,6],[710,4],[780,3],[940,7],[990,12],[1070,8],[99999,13]],
    },
    clawwave: {
      tex: 'paddyDmcClawWave', prefix: 'dw',
      // f0 crouch sparks -> f1 rear up -> f2 peak golden glow -> f3 explosive crescent throw
      // -> f4 sweeping follow-through -> f5 recoil -> f6 rise -> f7 cool ready stance
      cuts: [[30,8],[60,9],[240,1],[390,3],[550,4],[600,10],[680,5],[99999,11]],
    },
    air3_rave: {
      tex: 'paddyDmcAerialRave', prefix: 'da', frames: 12,
      cuts: [[20,5],[30,16],[133,6],[243,7],[403,8],[463,17],[99999,8]]
    },
    air4_rave: {
      tex: 'paddyDmcAerialRave', prefix: 'da', frames: 12,
      cuts: [[20,8],[30,18],[133,9],[243,10],[403,11],[463,19],[99999,11]]
    },
    meteor: {
      tex: 'paddyDmcMeteor', prefix: 'dp',
      // f0 tucked mid-air coil -> f1-f3 blazing downward dive
      cuts: [[20,8],[30,9],[133,0],[223,1],[313,10],[403,2],[493,11],[583,3],[673,1],[763,10],[853,2],[99999,11]]
    },
    meteor_burst: {
      tex: 'paddyDmcMeteor', prefix: 'dp',
      // f4 explosive ground burst -> f5 rebound -> f6 pop up -> f7 ready
      cuts: [[110,4],[270,5],[320,12],[400,7],[99999,13]],
    },
        megaClawPartial: {
      tex: 'paddyPowerStrike', prefix: 'cm',
      cuts: [[30,8],[60,9],[240,10],[300,1],[350,11],[400,2],[550,3],[710,5],[760,12],[840,6],[99999,13]],
    },
  },
};


function comboFrameXY(i) {
  const cols = 8;
  return [(i % cols) * VCOMBO.cellW, Math.floor(i / cols) * VCOMBO.cellH];
}

export class Animator {
  constructor(paddy) {
    this.p = paddy;
    this.scene = paddy.scene;
    this.scale = MOVE.spriteScale;
    this.rig = new PaddyRig(paddy.scene, this.scale);
    this._initVenice();
    this._initVJump();
    this._initVSwipe();
    this._initVAct();
    this._initVCombo();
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

  _initVenice() {
    const scene = this.scene;
    this.vg = null;
    if (!scene.textures.exists('paddyVenice')) return;
    const tex = scene.textures.get('paddyVenice');
    for (let i = 0; i < VENICE.frames; i++) {
      const k = 'vg' + i;
      if (!tex.has(k)) tex.add(k, 0, i * VENICE.cellW, 0, VENICE.cellW, VENICE.cellH);
    }
    this.vg = scene.add.image(0, 0, 'paddyVenice', 'vg0');
    this.vg.setOrigin(VENICE.footX / VENICE.cellW, VENICE.footY / VENICE.cellH);
    this.vg.setDepth(12.1);
    this.vg.setVisible(false);
    this.vgOn = false;
    this.vgW = 0;       // 0 = puppet only, 1 = drawings only
    this.vgPhase = 0;   // position in the gallop cycle, 0..1
    this.vgX = null;
    this.vgB = 0;       // bounce strength, eased in and out
    this.vgLift = 0;    // current lift in game px
  }

  /**
   * Show the drawn gallop while he runs fast on the ground. The drawings
   * step on in time with the ground he covers, so the paws keep pace with
   * his speed. Walking, standing, jumping, rolling and swiping stay on the
   * puppet, and the change between the two is a very quick fade.
   */
  _venice(dt, st, mode) {
    if (!this.vg) return;
    const rig = this.rig;
    const running = mode === 'ground' && st.onFloor;
    // stay on the puppet until the gallop is well under way, then switch
    // over quickly so the two pictures don't sit on top of each other
    // on/off with a gap between the two so the drawings don't flicker
    const gm = running ? this.g * this.moving : 0;
    const fastSlide = running && Math.abs(st.vx) > 105;
    if (!this.vgOn && (gm > VENICE.onAt || fastSlide)) this.vgOn = true;
    if (this.vgOn && ((!fastSlide && gm < VENICE.offAt) || !running)) this.vgOn = false;
    // quick straight cross-fade (under one frame) so the puppet and the
    // drawings never sit half on top of each other for long
    const step = dt / VENICE.fade;
    this.vgW = this.vgOn ? Math.min(1, this.vgW + step) : Math.max(0, this.vgW - step);
    // advance the cycle by distance covered (only forward travel counts)
    const dx = this.vgX === null ? 0 : st.x - this.vgX;
    this.vgX = st.x;
    if (Math.abs(dx) < 60 && running) this.vgPhase = frac(this.vgPhase + Math.abs(dx) / VENICE.stride);
    const w = this.vgW;
    const img = this.vg;
    if (w <= 0) {
      img.setVisible(false);
      img.setRotation(0);
      this.vgB = 0;
      rig.root.setAlpha(1);
      // if he left the gallop while up in the air, let the puppet settle
      // down from that height instead of dropping in one frame
      if (this.vgLift > 0.05) {
        this.vgLift *= Math.max(0, 1 - dt / 0.05);
        if (this.vgLift < 0.05) this.vgLift = 0;
        rig.root.y -= this.vgLift;
      }
      return;
    }
    const idx = Math.floor(this.vgPhase * VENICE.frames) % VENICE.frames;
    img.setFrame('vg' + idx);
    img.setVisible(true);
    // bounding arc: lowest on the bunched contact drawings, highest at full
    // stretch. Driven by the continuous phase so it glides every frame.
    this.vgB += ((this.vgOn ? 1 : 0) - this.vgB) * Math.min(1, dt / VENICE.bounceRamp);
    const bAmt = smooth01(this.vgB) * w;
    const lift = bounceAt(this.vgPhase) * VENICE.bounce * bAmt;
    const eps = 0.002;
    const slope = (bounceAt(this.vgPhase + eps) - bounceAt(this.vgPhase - eps)) / (2 * eps);
    const face = rig.root.scaleX < 0 ? -1 : 1;
    // nose up while rising, level at the top, nose down while coming down
    const pitch = Math.max(-1, Math.min(1, slope / 2.2)) * VENICE.pitchDeg * bAmt;
    this.vgLift = lift * Math.abs(rig.root.scaleY);
    img.setPosition(st.x, st.y - this.vgLift);
    img.setRotation((-pitch * face * Math.PI) / 180);
    // follow the puppet's size, squash and turn-around squeeze
    img.setScale(rig.root.scaleX, rig.root.scaleY);
    img.setAlpha(w * rig.root.alpha);
    rig.root.setAlpha(1 - w);
  }

  _initVJump() {
    const scene = this.scene;
    this.vj = null;
    if (!scene.textures.exists('paddyVeniceJump')) return;
    const tex = scene.textures.get('paddyVeniceJump');
    for (let i = 0; i < VJUMP.frames; i++) {
      const k = 'vj' + i;
      if (!tex.has(k)) tex.add(k, 0, i * VJUMP.cellW, 0, VJUMP.cellW, VJUMP.cellH);
    }
    this.vj = scene.add.image(0, 0, 'paddyVeniceJump', 'vj0');
    this.vj.setOrigin(VJUMP.footX / VJUMP.cellW, VJUMP.footY / VJUMP.cellH);
    this.vj.setDepth(12.2);
    this.vj.setVisible(false);
    this.vjFloor = true;
    this.vjAirT = 0;
    this.vjLand = null;   // null, 'run' or 'stop'
    this.vjLandT = 0;
    this.vjHeavy = false;
    this.vjW = 0;         // how much of the jump drawing is showing
    this.vjIdx = 0;
    this.vjFall = 0;
  }

  /**
   * Jump drawings, picked by what his body is doing (never by a fixed clock,
   * and never holding up the jump itself):
   *   take-off: 1 briefly, then 2 while pushing up hard, 3 rising, 4 near the top
   *   falling:  5, dipping down toward the ground, until he touches down
   *   landing while moving: 6 for a blink, straight back into gallop / walk
   *   landing standing: 6 -> 7 (-> 8 only after a heavy fall) -> standing
   * Swipes, rolls and the double-jump flip stay on the puppet; afterwards the
   * drawings pick up again from his current speed.
   */
  _vjump(dt, st, mode) {
    if (!this.vj) return;
    const rig = this.rig;
    const landed = st.onFloor && !this.vjFloor;
    const left = !st.onFloor && this.vjFloor;
    this.vjFloor = st.onFloor;
    if (left) { this.vjAirT = 0; this.vjLand = null; this.vjFall = 0; }
    if (!st.onFloor) this.vjAirT += dt;
    if (landed) {
      this.vjLandT = 0;
      this.vjLand = Math.abs(st.vx) > VJUMP.runVx ? 'run' : 'stop';
      this.vjHeavy = (st.lastVy || 0) > VJUMP.heavyVy;
    }
    if (this.vjLand) {
      this.vjLandT += dt;
      const moving = Math.abs(st.vx) > VJUMP.runVx;
      const total = this.vjLand === 'run' ? VJUMP.runLandT
        : VJUMP.land6 + VJUMP.land7 + (this.vjHeavy ? VJUMP.land8 : 0);
      if (!st.onFloor || this.vjLandT >= total) this.vjLand = null;
      else if (this.vjLand === 'stop' && moving && this.vjLandT > VJUMP.land6) this.vjLand = null;
    }
    const busy = mode === 'roll' || mode === 'dash' || mode === 'charge' || mode.startsWith('act:')
      || (st.djAge !== null && st.djAge !== undefined);
    let idx = -1;
    if (!busy) {
      if (!st.onFloor) {
        const vy = st.vy;
        if (vy > VJUMP.fallVy) this.vjFall = 1;
        if (this.vjAirT < VJUMP.crouchT && vy < 0) idx = 0;
        else if (vy < VJUMP.launchVy) idx = 1;
        else if (vy < -VJUMP.apexVy) idx = 2;
        else if (!this.vjFall && vy <= VJUMP.fallVy) idx = 3;
        else idx = 4;
      } else if (this.vjLand === 'run') {
        idx = 5;
      } else if (this.vjLand === 'stop') {
        const t = this.vjLandT;
        if (t < VJUMP.land6) idx = 5;
        else if (t < VJUMP.land6 + VJUMP.land7) idx = 6;
        else idx = 7;
      }
    }
    // after a Spin Slam's own landing drawings (6-8), don't replay the
    // jump's landing crouch
    if (this.slamLandHold && st.onFloor) this.vjLand = null;
    if (!st.onFloor) this.slamLandHold = false;
    const img = this.vj;
    // clean swaps: the drawings and the puppet never sit half on top of
    // each other (a cross-fade reads as a ghost / double image)
    if (idx >= 0) {
      this.vjIdx = idx;
      this.vjW = 1;
    } else {
      this.vjW = 0;
    }
    const galOn = !!(this.vg && this.vg.visible);
    if (this.vjW <= 0) {
      img.setVisible(false);
      rig.root.setAlpha(galOn ? 1 - this.vgW : 1);
      return;
    }
    img.setFrame('vj' + this.vjIdx);
    img.setVisible(true);
    img.setRotation(0);
    img.setPosition(st.x, st.y);
    img.setScale(rig.root.scaleX, rig.root.scaleY);
    const w = this.vjW;
    const base = rig.root.alpha; // puppet alpha left by the gallop drawings (1 unless galloping)
    img.setAlpha(w * (galOn ? 1 : base));
    rig.root.setAlpha(base * (1 - w));
    if (galOn) this.vg.setAlpha(this.vg.alpha * (1 - w));
  }

  _initVSwipe() {
    const scene = this.scene;
    this.vs = null;
    if (!scene.textures.exists('paddyVeniceSwipe')) return;
    const tex = scene.textures.get('paddyVeniceSwipe');
    for (let i = 0; i < VSWIPE.frames; i++) {
      const k = 'vs' + i;
      const cx = (i % VSWIPE.cols) * VSWIPE.cellW;
      const cy = Math.floor(i / VSWIPE.cols) * VSWIPE.cellH;
      if (!tex.has(k)) tex.add(k, 0, cx, cy, VSWIPE.cellW, VSWIPE.cellH);
    }
    this.vs = scene.add.image(0, 0, 'paddyVeniceSwipe', 'vs0');
    this.vs.setOrigin(VSWIPE.footX / VSWIPE.cellW, VSWIPE.footY / VSWIPE.cellH);
    this.vs.setDepth(12.3);
    this.vs.setVisible(false);
    this.vsOn = false;
    this.vsIdx = -1;
  }

  /**
   * Swipe drawings for the grounded 3-hit combo, picked by how far into the
   * move he is (the move's own wind-up / strike / follow-through times):
   *   Paw Swipe:       1 wind-up -> 2 slash -> 3 full reach -> 4 recover
   *   Rising Rake:     5 crouch  -> 6 rearing upward rake  -> 4 recover
   *   Pounce Finisher: 5 crouch  -> 7 double-paw pounce    -> 8 settle
   * Clean one-frame swaps with the puppet / gallop / jump drawings (no fade).
   */
  _vswipe(dt, st, mode) {
    if (!this.vs) return;
    const rig = this.rig;
    let idx = -1;
    if (mode.startsWith('act:')) {
      const plan = VSWIPE.moves[st.combat.key];
      if (plan) {
        const t = st.combat.elapsed;
        idx = plan[plan.length - 1][1];
        for (const [end, f] of plan) { if (t < end) { idx = f; break; } }
      }
    }
    const img = this.vs;
    if (idx < 0) {
      if (this.vsOn) { img.setVisible(false); this.vsOn = false; rig.ghostSource = null; }
      return;
    }
    this.vsOn = true;
    rig.ghostSource = img; // lunge afterimages copy the drawing, not the hidden puppet
    if (idx !== this.vsIdx) { img.setFrame('vs' + idx); this.vsIdx = idx; }
    img.setVisible(true);
    img.setAlpha(1);
    img.setRotation(0);
    img.setPosition(st.x, st.y);
    img.setScale(rig.root.scaleX / VSWIPE.res, rig.root.scaleY / VSWIPE.res);
    // the drawing replaces everything else for the whole move
    rig.root.setAlpha(0);
    if (this.vg) this.vg.setAlpha(0);
    if (this.vj) this.vj.setVisible(false);
  }


  _initVCombo() {
    const scene = this.scene;
    this.vc = {};
    const made = {};
    for (const [mkey, spec] of Object.entries(VCOMBO.moves)) {
      if (!scene.textures.exists(spec.tex)) continue;
      if (!made[spec.tex]) {
        const tex = scene.textures.get(spec.tex);
        const fCount = Math.max(spec.frames || VCOMBO.frames, Math.floor(tex.source[0].width / VCOMBO.cellW) * Math.floor(tex.source[0].height / VCOMBO.cellH));
        for (let i = 0; i < fCount; i++) {
          const k = spec.prefix + i;
          if (!tex.has(k)) tex.add(k, 0, comboFrameXY(i)[0], comboFrameXY(i)[1], VCOMBO.cellW, VCOMBO.cellH);
        }
        const img = scene.add.image(0, 0, spec.tex, spec.prefix + '0');
        img.setOrigin(VCOMBO.footX / VCOMBO.cellW, VCOMBO.footY / VCOMBO.cellH);
        img.setDepth(12.5);
        img.setVisible(false);
        made[spec.tex] = { img, prefix: spec.prefix, idx: -1 };
      }
      this.vc[mkey] = { ...made[spec.tex], cuts: spec.cuts, tex: spec.tex };
    }
    // Power Charge butt-wiggle loop sheet (8 frames)
    this.vcCharge = null;
    if (scene.textures.exists('paddyPowerCharge')) {
      const tex = scene.textures.get('paddyPowerCharge');
      for (let i = 0; i < VCOMBO.frames; i++) {
        if (!tex.has('cc' + i)) tex.add('cc' + i, 0, comboFrameXY(i)[0], comboFrameXY(i)[1], VCOMBO.cellW, VCOMBO.cellH);
      }
      const img = scene.add.image(0, 0, 'paddyPowerCharge', 'cc0');
      img.setOrigin(VCOMBO.footX / VCOMBO.cellW, VCOMBO.footY / VCOMBO.cellH);
      img.setDepth(12.5);
      img.setVisible(false);
      this.vcCharge = { img, prefix: 'cc', idx: -1 };
      made.paddyPowerCharge = this.vcCharge;
    }
    // Startled-cat Back-Spring dodge sheet (8 frames)
    this.vcBack = null;
    if (scene.textures.exists('paddyBackspring')) {
      const tex = scene.textures.get('paddyBackspring');
      for (let i = 0; i < Math.floor(tex.source[0].width / VCOMBO.cellW) * Math.floor(tex.source[0].height / VCOMBO.cellH); i++) {
        if (!tex.has('cb' + i)) tex.add('cb' + i, 0, comboFrameXY(i)[0], comboFrameXY(i)[1], VCOMBO.cellW, VCOMBO.cellH);
      }
      const img = scene.add.image(0, 0, 'paddyBackspring', 'cb0');
      img.setOrigin(VCOMBO.footX / VCOMBO.cellW, VCOMBO.footY / VCOMBO.cellH);
      img.setDepth(12.5);
      img.setVisible(false);
      this.vcBack = { img, prefix: 'cb', idx: -1 };
      made.paddyBackspring = this.vcBack;
    }
    // DMC Air Hike double-jump flip sheet (8 frames: glow ring kick-off -> tight forward flip -> open out)
    this.vcAirHike = null;
    if (scene.textures.exists('paddyDmcAirHike')) {
      const tex = scene.textures.get('paddyDmcAirHike');
      for (let i = 0; i < Math.floor(tex.source[0].width / VCOMBO.cellW) * Math.floor(tex.source[0].height / VCOMBO.cellH); i++) {
        if (!tex.has('ah' + i)) tex.add('ah' + i, 0, comboFrameXY(i)[0], comboFrameXY(i)[1], VCOMBO.cellW, VCOMBO.cellH);
      }
      const img = scene.add.image(0, 0, 'paddyDmcAirHike', 'ah0');
      img.setOrigin(VCOMBO.footX / VCOMBO.cellW, VCOMBO.footY / VCOMBO.cellH);
      img.setDepth(12.5);
      img.setVisible(false);
      this.vcAirHike = { img, prefix: 'ah', idx: -1 };
      made.paddyDmcAirHike = this.vcAirHike;
    }
        // Cat Acrobatics sheet: Wall Kick (0-3) + Enemy Step bounce flip (4-7)
    this.vcAcro = null;
    if (scene.textures.exists('paddyDmcAcrobat')) {
      const tex = scene.textures.get('paddyDmcAcrobat');
      for (let i = 0; i < Math.floor(tex.source[0].width / VCOMBO.cellW) * Math.floor(tex.source[0].height / VCOMBO.cellH); i++) {
        if (!tex.has('ac' + i)) tex.add('ac' + i, 0, comboFrameXY(i)[0], comboFrameXY(i)[1], VCOMBO.cellW, VCOMBO.cellH);
      }
      const img = scene.add.image(0, 0, 'paddyDmcAcrobat', 'ac0');
      img.setOrigin(VCOMBO.footX / VCOMBO.cellW, VCOMBO.footY / VCOMBO.cellH);
      img.setDepth(12.5);
      img.setVisible(false);
      this.vcAcro = { img, prefix: 'ac', idx: -1 };
      made.paddyDmcAcrobat = this.vcAcro;
    }
    // Separate drawings let any move settle into the same neutral standing pose.
    const polish = POLISH.sheets.filter(sheet => scene.textures.exists(sheet.tex));
    this.vcPolish = polish.map((sheet, i) => {
      const tex = scene.textures.get(sheet.tex);
      for (const f of POLISH.index[sheet.tex]) {
        if (!tex.has(f.name)) tex.add(f.name, 0, f.x, f.y, VCOMBO.cellW, VCOMBO.cellH);
      }
      const img = scene.add.image(0, 0, sheet.tex, POLISH.index[sheet.tex][0].name);
      img.setOrigin(VCOMBO.footX / VCOMBO.cellW, VCOMBO.footY / VCOMBO.cellH);
      img.setDepth(12.5).setVisible(false);
      const item = { img, prefix: 'pp', idx: -1, tex: sheet.tex };
      made['polish' + i] = item;
      return item;
    });
    this.vcImgs = Object.values(made);
    this.vcOn = false;
  }


  // Play key poses with a short interpolated in-between between them, so a slowed
  // move stays fluid. In-betweens for consecutive keys sit at base+key.
  _ibSeq(u, keys, base) {
    const seq = [];
    for (let i = 0; i < keys.length; i++) {
      seq.push(keys[i]);
      if (i < keys.length - 1) seq.push(base + keys[i]);
    }
    const weights = seq.map((f, i) => (i % 2 === 0 ? 2 : 1));
    const total = weights.reduce((a, b) => a + b, 0);
    let x = Math.min(0.999, Math.max(0, u)) * total;
    for (let i = 0; i < seq.length; i++) {
      if (x < weights[i]) return seq[i];
      x -= weights[i];
    }
    return seq[seq.length - 1];
  }

  _vcombo(dt, st, mode) {
    if (!this.vcImgs || !this.vcImgs.length) return false;
    const c = st.combat;
    const rig = this.rig;

    // 1. Startled-cat Back-Spring dodge sheet
    if (mode === 'roll' && st.dodge && st.dodge.kind === 'backspring' && this.vcBack) {
      for (const o of this.vcImgs) if (o.img !== this.vcBack.img) o.img.setVisible(false);
      const u = Math.min(0.999, st.dodge.progress);
      const idx = this._ibSeq(u, [0,1,2,3,4,5,6,7], 8);
      if (idx !== this.vcBack.idx) { this.vcBack.img.setFrame('cb' + idx); this.vcBack.idx = idx; }
      this.vcBack.img.setVisible(true).setAlpha(1).setRotation(0).setPosition(st.x, st.y).setScale(rig.root.scaleX, rig.root.scaleY);
      rig.ghostSource = this.vcBack.img;
      rig.root.setAlpha(0);
      if (this.vg) this.vg.setAlpha(0);
      if (this.vj) this.vj.setVisible(false);
      if (this.vs) this.vs.setVisible(false);
      this._vaHide();
      this.vcOn = true;
      return true;
    }

    // 2. Power Charge butt-wiggle & fur-puff loop sheet
    if (c.state === 'charge' && this.vcCharge) {
      for (const o of this.vcImgs) if (o.img !== this.vcCharge.img) o.img.setVisible(false);
      const stage = c.chargeStage || 0;
      // A clearly drawn raised-paw charge pose for as long as Swipe is held.
      const chargeTex = this.scene.textures.exists('paddyDmcClawWave') ? 'paddyDmcClawWave' : 'paddyPowerCharge';
      const chargeFrame = chargeTex === 'paddyDmcClawWave'
        ? (c.chargeTime < 70 ? 'dw0' : 'dw2')
        : 'cc1';
      this.vcCharge.img.setTexture(chargeTex, chargeFrame);
      this.vcCharge.idx = -1;
      void stage;
      this.vcCharge.img.setVisible(true).setAlpha(1).setRotation(0).setPosition(st.x, st.y)
        .setScale(MOVE.spriteScale * (st.facing < 0 ? -1 : 1), MOVE.spriteScale);
      rig.ghostSource = this.vcCharge.img;
      rig.root.setAlpha(0);
      if (this.vg) this.vg.setAlpha(0);
      if (this.vj) this.vj.setVisible(false);
      if (this.vs) this.vs.setVisible(false);
      this._vaHide();
      this.vcOn = true;
      return true;
    }

    // Aerial acrobatics gather into a tucked pose before pushing off.
    if (st.acroPrep && this.vcAcro) {
      const wall = st.acroPrep.kind === 'wall';
      const entry = wall ? this.vcAcro : (this.vc.meteor || this.vcAcro);
      for (const o of this.vcImgs) if (o.img !== entry.img) o.img.setVisible(false);
      const idx = 0;
      entry.img.setFrame(entry.prefix + idx);
      entry.idx = idx;
      let sx = MOVE.spriteScale * (st.facing < 0 ? -1 : 1);
      let x = st.x;
      if (wall) {
        const wd = this.p.lastWallDir || 1;
        sx = wd > 0 ? -MOVE.spriteScale : MOVE.spriteScale;
        x = st.x - wd * 22;
      }
      entry.img.setVisible(true).setAlpha(1).setRotation(0).setPosition(x, st.y).setScale(sx, MOVE.spriteScale);
      rig.ghostSource = entry.img;
      rig.root.setAlpha(0);
      if (this.vg) this.vg.setAlpha(0);
      if (this.vj) this.vj.setVisible(false);
      if (this.vs) this.vs.setVisible(false);
      this._vaHide();
      this.vcOn = true;
      return true;
    }

    // 2b. Cat Wall Cling, Wall Kick & Enemy Step acrobatics!
    if (!st.onFloor && !mode.startsWith('act:') && mode !== 'roll' && this.vcAcro) {
      let acroIdx = -1;
      if (st.wallSlide) {
        acroIdx = 0; // clinging paws against wall
      } else if (st.wallKickT >= 0 && st.wallKickT < 0.62) {
        const u = Math.min(0.999, st.wallKickT / 0.62);
        acroIdx = this._ibSeq(u, [1, 2, 3], 8); // frames 1 -> 2 -> 3, with in-betweens
      } else if (st.enemyStepT >= 0 && st.enemyStepT < 0.66) {
        const u = Math.min(0.999, st.enemyStepT / 0.66);
        acroIdx = this._ibSeq(u, [4, 5, 6, 7], 8); // frames 4 -> 5 -> 6 -> 7, with in-betweens
      }
      if (acroIdx >= 0) {
        for (const o of this.vcImgs) if (o.img !== this.vcAcro.img) o.img.setVisible(false);
        if (acroIdx !== this.vcAcro.idx) { this.vcAcro.img.setFrame('ac' + acroIdx); this.vcAcro.idx = acroIdx; }
        const absSX = Math.abs(rig.root.scaleX);
        let drawX = st.x;
        let drawSX = rig.root.scaleX;
        let drawRot = 0;
        if (st.wallSlide) {
          // ac0 has paws on the LEFT side; flip when wall is on the RIGHT (+1) and offset outside the wall face
          const wd = st.wallDir || 1;
          drawSX = wd > 0 ? -absSX : absSX;
          drawX = st.x - wd * 22;
        } else if (st.wallKickT >= 0 && st.wallKickT < 0.62) {
          const u = Math.min(1, st.wallKickT / 0.62);
          // Crisp acrobatic flip tilt during wall kick-off
          drawRot = Math.sin(u * Math.PI) * -0.45 * Math.sign(drawSX || 1);
        }
        this.vcAcro.img.setVisible(true).setAlpha(1).setRotation(drawRot).setPosition(drawX, st.y).setScale(MOVE.spriteScale * (drawSX < 0 ? -1 : 1), MOVE.spriteScale);
        rig.ghostSource = this.vcAcro.img;
        rig.root.setAlpha(0);
        if (this.vg) this.vg.setAlpha(0);
        if (this.vj) this.vj.setVisible(false);
        if (this.vs) this.vs.setVisible(false);
        this._vaHide();
        this.vcOn = true;
        return true;
      }
    }

    // 3. DMC Air Hike double-jump glow-ring flip
    if (!st.onFloor && !mode.startsWith('act:') && mode !== 'roll' && this.vcAirHike && st.airHikeT >= 0 && st.airHikeT < 0.72) {
      for (const o of this.vcImgs) if (o.img !== this.vcAirHike.img) o.img.setVisible(false);
      const u = Math.min(0.999, st.airHikeT / 0.72);
      const idx = this._ibSeq(u, [0,1,2,3,4,5,6,7], 8);
      if (idx !== this.vcAirHike.idx) { this.vcAirHike.img.setFrame('ah' + idx); this.vcAirHike.idx = idx; }
      this.vcAirHike.img.setVisible(true).setAlpha(1).setRotation(0).setPosition(st.x, st.y).setScale(MOVE.spriteScale * (st.facing < 0 ? -1 : 1), MOVE.spriteScale);
      rig.ghostSource = this.vcAirHike.img;
      rig.root.setAlpha(0);
      if (this.vg) this.vg.setAlpha(0);
      if (this.vj) this.vj.setVisible(false);
      if (this.vs) this.vs.setVisible(false);
      this._vaHide();
      this.vcOn = true;
      return true;
    }

        let entry = mode.startsWith('act:') && c.state === 'hit' ? this.vc[c.key] : null;
    if (!entry) {
      if (this.vcOn) {
        for (const o of this.vcImgs) o.img.setVisible(false);
        this.vcOn = false;
      }
      return false;
    }
    for (const o of this.vcImgs) {
      if (o.img !== entry.img) o.img.setVisible(false);
    }
    const t = c.elapsed;
    let idx = entry.cuts[entry.cuts.length - 1][1];
    for (const [end, f] of entry.cuts) { if (t < end) { idx = f; break; } }

    let custom = null;
    const timing = POLISH.timings[c.key];
    const anticipation = POLISH.anticipation[c.key];
    if (anticipation && t < timing.windup) {
      custom = anticipation.length === 1 || t >= 30 ? anticipation[anticipation.length - 1] : anticipation[0];
    }
    const recovery = POLISH.recovery[c.key];
    if (recovery && timing && t >= timing.recovery) {
      const rt = t - timing.recovery;
      if (rt >= 180) {
        const ends = [245, 315, 390, 470, 99999];
        const j = ends.findIndex(end => rt < end);
        custom = recovery.frames[j < 0 ? recovery.frames.length - 1 : j];
      } else if (c.key === 'hightime') {
        // Hold a low landing pose after the uppercut.
        custom = recovery.frames[0];
      }
    }
    if (custom) {
      const chosen = this.vcPolish.find(o => o.tex === custom.tex);
      if (chosen) {
        for (const o of this.vcImgs) o.img.setVisible(false);
        chosen.img.setTexture(custom.tex, custom.frame);
        entry = { ...entry, img: chosen.img };
      } else custom = null;
    }
    if (!custom && (String(entry.img.frame.name) !== entry.prefix + idx || entry.idx !== idx)) {
      entry.img.setFrame(entry.prefix + idx); entry.idx = idx;
    }
    entry.img.setVisible(true);
    entry.img.setAlpha(1);
    entry.img.setRotation(0);
    entry.img.setPosition(st.x, st.y);
    const flipZoom = 1; // zoomies frame 6 is already drawn facing backwards!
    // Fixed character scale for every combat pose, including the Pounce Finisher.
    entry.img.setScale(MOVE.spriteScale * (st.facing < 0 ? -1 : 1), MOVE.spriteScale);
    rig.ghostSource = entry.img;
    rig.root.setAlpha(0);
    if (this.vg) this.vg.setAlpha(0);
    if (this.vj) this.vj.setVisible(false);
    if (this.vs) this.vs.setVisible(false);
    this._vaHide();
    this.vcOn = true;
    return true;
  }

  _initVAct() {
    const scene = this.scene;
    this.va = {};
    const mk = (key, texKey, prefix, depth) => {
      if (!scene.textures.exists(texKey)) return null;
      const tex = scene.textures.get(texKey);
      for (let i = 0; i < VACT.frames; i++) {
        const k = prefix + i;
        if (!tex.has(k)) tex.add(k, 0, i * VACT.cellW, 0, VACT.cellW, VACT.cellH);
      }
      const img = scene.add.image(0, 0, texKey, prefix + '0');
      img.setOrigin(VACT.footX / VACT.cellW, VACT.footY / VACT.cellH);
      img.setDepth(depth);
      img.setVisible(false);
      return { img, prefix, idx: -1 };
    };
    this.va.roll = mk('roll', 'paddyVeniceRoll', 'vr', 10.4);
    this.va.air = mk('air', 'paddyVeniceAir', 'va', 10.4);
    const slamTex = scene.textures.exists('paddyComboSlam') ? 'paddyComboSlam' : 'paddyVeniceSlam';
    this.va.slam = mk('slam', slamTex, 'vk', 10.4);
    this.vaOn = null;       // which drawing set is showing
    this.slamSeq = null;    // Spin Slam progress (continues onto the ground)
    this.slamLandT = 0;
    this.slamLanded = false;
    this.slamWasFloor = true;
    this.rollWas = false;
  }

  _vaShow(which, idx, st, rot) {
    const rig = this.rig;
    for (const k of ['roll', 'air', 'slam']) {
      const o = this.va[k];
      if (o && k !== which) o.img.setVisible(false);
    }
    const o = this.va[which];
    if (idx !== o.idx) { o.img.setFrame(o.prefix + idx); o.idx = idx; }
    o.img.setVisible(true);
    o.img.setAlpha(1);
    o.img.setRotation(rot || 0);
    o.img.setPosition(st.x, st.y);
    o.img.setScale(rig.root.scaleX, rig.root.scaleY);
    rig.ghostSource = o.img;
    rig.root.setAlpha(0);
    if (this.vg) this.vg.setAlpha(0);
    if (this.vj) this.vj.setVisible(false);
    if (this.vs) this.vs.setVisible(false);
    this.vaOn = which;
  }

  _vaHide() {
    if (!this.vaOn) return;
    for (const k of ['roll', 'air', 'slam']) if (this.va[k]) this.va[k].img.setVisible(false);
    this.vaOn = null;
    this.rig.ghostSource = null;
  }

  /**
   * Venice dodge roll, air combo and Spin Slam drawings.
   *  roll: 1 crouch-tuck, 2 dive, 3-5 ball (rolling forward), 6 uncurl,
   *        7 land low, 8 spring into a run -> gallop if still moving, idle if not
   *  air1: 1 cock, 2 slash, 3 full reach, 4 twist follow-through
   *  air2: 5 upward rake, 6 rake peak, 7 curl, 8 airborne ready
   *        then straight back to the jump's falling drawing
   *  slam: 1-3 spin in the air, 4-5 dive down, 6 paw smash on landing,
   *        7 low landing, 8 rise to ready -> idle or gallop
   */
  _vact(dt, st, mode) {
    if (!this.va.roll && !this.va.air && !this.va.slam) return;
    const rig = this.rig;
    const c = st.combat;
    const rolling = mode === 'roll' && !!this.va.roll;

    // ---- Spin Slam sequence ------------------------------------------------
    let slam = null;
    if (this.va.slam) {
      const inSlam = c.state === 'hit' && c.key === 'air3';
      if (inSlam && !this.slamSeq) { this.slamSeq = { t: 0 }; this.slamLanded = false; this.slamLandT = 0; }
      if (this.slamSeq) {
        const interrupted = rolling || mode === 'dash' || c.state === 'charge'
          || (c.state === 'hit' && c.key !== 'air3') || (st.djAge !== null && st.djAge !== undefined);
        if (interrupted) this.slamSeq = null;
      }
      if (this.slamSeq) {
        this.slamSeq.t = inSlam ? c.elapsed : this.slamSeq.t + dt * 1000;
        if (st.onFloor && !this.slamLanded && this.slamSeq.t >= VACT.slamDiveAt) {
          this.slamLanded = true; this.slamLandT = 0;
          // Ground impact: dust shockwave + screen shake!
          shockwave(this.scene, st.x, st.y);
          this.scene.cameras.main.shake(140, 0.008);
        }
        if (this.slamLanded) {
          this.slamLandHold = true;
          this.slamLandT += dt;
          if (!st.onFloor) { this.slamSeq = null; }
          else if (this.slamLandT >= VACT.slam6 + VACT.slam7 + VACT.slam8) this.slamSeq = null;
        } else if (!inSlam && st.onFloor) {
          // move ended on the ground without the dive flag: land now
          this.slamLanded = true; this.slamLandT = 0;
        } else if (!inSlam && this.slamSeq.t > 140 + 90 + 140 + 400) this.slamSeq = null;
      }
      if (this.slamSeq) {
        const t = this.slamSeq.t;
        if (this.slamLanded) {
          const lt = this.slamLandT;
          slam = lt < VACT.slam6 + 0.03 ? 6 : 7;
        } else if (t < 32) slam = 0;
        else if (t < 64) slam = 1;
        else if (t < 96) slam = 2;
        else if (t < 125) slam = 3;
        else if (t < 155) slam = 4;
        else slam = 5;
      }
    }

    // ---- pick a drawing ----------------------------------------------------
    let which = null, idx = -1, rot = 0;
    if (rolling) {
      const u = st.dodge.progress;
      const cuts = VACT.rollCuts;
      idx = cuts.length;
      for (let i = 0; i < cuts.length; i++) { if (u < cuts[i]) { idx = i; break; } }
      which = 'roll';
      if (idx >= 2 && idx <= 4) {
        // the ball rolls forward a little between the three ball drawings
        const a = cuts[1], b = cuts[4];
        rot = ((u - a) / (b - a)) * VACT.ballRollDeg * Math.PI / 180 * (rig.root.scaleX < 0 ? -1 : 1);
      }
    } else if (slam !== null) {
      which = 'slam'; idx = slam;
      // New paddyComboSlam already has a full 4-frame hand-drawn 360 somersault (frames 0-3),
      // so only apply subtle code rotation if falling back to old paddyVeniceSlam!
      if (!this.scene.textures.exists('paddyComboSlam') && !this.slamLanded && this.slamSeq && this.slamSeq.t < VACT.slamDiveAt) {
        const u = Math.min(1, this.slamSeq.t / VACT.slamDiveAt);
        rot = u * Math.PI * 2 * (rig.root.scaleX < 0 ? -1 : 1);
      }
    } else if (this.va.slam && c.state === 'hit' && c.key === 'twirl') {
      // Branch move Spinning Tail / Twirl: crisp Venice spin frames
      which = 'slam';
      const t = c.elapsed;
      idx = t < 55 ? 0 : (t < 115 ? 1 : (t < 185 ? 2 : (t < 245 ? 1 : 7)));
      if (t < 245) rot = (t / 245) * Math.PI * 2 * (rig.root.scaleX < 0 ? -1 : 1);
    } else if (this.va.air && c.state === 'hit' && (c.key === 'air1' || c.key === 'air2')) {
      const plan = VACT.air[c.key];
      idx = plan[plan.length - 1][1];
      for (const [end, f] of plan) { if (c.elapsed < end) { idx = f; break; } }
      which = 'air';
    }

    if (which) this._vaShow(which, idx, st, rot);
    else this._vaHide();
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
    let gT = smooth01((speed - GAIT.gallopFrom) / (GAIT.gallopTo - GAIT.gallopFrom));
    // turning round at speed: his speed passes through zero for a moment, but
    // he is still galloping, so keep the gallop going (no stutter mid-turn)
    if (this.t - (this.turnSeenT ?? -9) < 0.3 && gT < this.g) gT = this.g;
    this.g += (gT - this.g) * Math.min(1, dt * 6);
    const g = this.g;
    const movingNow = speed > 14;
    if (st.onFloor && Math.abs(st.vx) > 30) this.moving = 1;
    else this.moving += ((movingNow ? 1 : 0) - this.moving) * Math.min(1, dt * (movingNow ? 12 : 8));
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
        const cdd = dd - (movingNow ? GAIT.runCenter[n] * g : 0);
        const tooFar = cdd < -(stanceHalf + 12) || cdd > stanceHalf + 14;
        const settle = !movingNow && this.moving < 0.5 && Math.abs(dd) > 5 && !this._anySwinging(n);
        // a real paw lifts as soon as the leg is fully stretched, so it never drags
        const stretched = movingNow && this._beyondReach(n, tx, ty, spine) > -0.5;
        if (crossed || tooFar || settle || stretched) {
          leg.mode = 'swing';
          leg.s = 0;
          leg.fromX = tx;
          leg.liftCurl = leg.lastCurl || 0;
          leg.liftLp = lp; // the flight always runs from here to its next beat
          leg.settle = !movingNow;
        }
      }
      if (leg.mode === 'swing') {
        const center = movingNow ? GAIT.runCenter[n] * g : 0;
        let target = neutral + center + (movingNow ? stanceHalf * 0.92 : 0);
        if (movingNow && g > 0.01) {
          // never aim a landing further than this leg can comfortably reach
          const xr = this._reachX(n, groundY, spine) - 3;
          if (target > xr) target = lerp(target, xr, g);
        }
        let rate = (spL / cyc) / Math.max(0.2, 1 - duty);
        if (leg.settle || !movingNow) rate = Math.max(rate, 1 / 0.16);
        leg.s += rate * dt;
        if (movingNow && inSwingWin) {
          const se = (lp - duty) / (1 - duty);
          if (se > leg.s) leg.s += (se - leg.s) * Math.min(1, dt * 12);
        }
        if (movingNow && g > 0.01 && !leg.settle && leg.liftLp !== undefined) {
          // gallop: the paw lands exactly on its beat (lp wraps to 0), so the
          // four paws keep a steady rhythm even when one has to lift early
          const span = Math.max(0.12, 1 - leg.liftLp);
          const prog = lp >= leg.liftLp ? (lp - leg.liftLp) / span : 1;
          leg.s = lerp(leg.s, Math.max(leg.s, prog), g);
        }
        const s = Math.min(1, leg.s);
        const e = s * s * (3 - 2 * s);
        tx = leg.fromX + (target - leg.fromX) * e;
        const h = leg.settle ? 4 : lift;
        ty = groundY - h * Math.sin(Math.PI * s);
        curl = Math.sin(Math.PI * s) * (info.front ? 1.1 : 0.75);
        if (g > 0.001 && movingNow && !leg.settle) {
          // gallop: blend toward the big reaching flight path
          const endSlope = -0.45 * (1 - duty) * cyc;
          const hip = spine.map(info.srcTop[0], info.srcTop[1]);
          const keys = info.front ? SWING.front : SWING.hind;
          const gs = gallopPath(keys, s, leg.fromX, target, groundY, hip, endSlope);
          tx = lerp(tx, gs[0], g);
          ty = lerp(ty, gs[1], g);
          curl = lerp(curl, gs[2], g);
          // start the flight from the paw angle it pushed off with
          const k = 1 - smooth01(s / 0.3);
          curl += ((leg.liftCurl || 0) - keys[0][4] * g) * k * g;
        }
        if (leg.s >= 1 && g > 0.01 && movingNow && !leg.settle) {
          // still too high in the leap to touch the ground? keep the paw
          // reaching down a moment longer rather than land it on thin air
          const L = this.rig.legs[n];
          const hip = spine.map(L.srcTop[0], L.srcTop[1]);
          if (groundY - hip[1] > this._r(L) + L.l3 - 1) leg.s = 0.999;
        }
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
              const R = this._r(L) + L.l3 - 0.6;
              const dy = ty - hip[1];
              tx = hip[0] + Math.sign(tx - hip[0]) * Math.sqrt(Math.max(0, R * R - dy * dy));
            }
          }
          leg.toeW = st.x + tx * this.scale * facing;
        }
      }
      out[n] = this._footIK(n, [tx, ty], curl, spine);
      leg.lastCurl = this._lastPawW - this.rig.legs[n].w3;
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
    let best = this.phase;
    let bestScore = g > 0.3 ? -1 : 1e9; // mid-gallop (turning round): keep the beat
    for (let k = 0; k < 100 && bestScore >= 0; k++) {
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
        if (g > 0.01) {
          // already running (e.g. just after turning round): lift off from
          // the ground now and land on the beat, instead of jumping mid-step
          leg.s = 0;
          leg.liftLp = lp;
          leg.liftCurl = 0;
        }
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
    // In the gallop the knee never goes fully straight (a dead-straight leg
    // flips angle wildly for tiny moves, which reads as twitching).
    const r = this._r(L);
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
        let c = c1[1] < c2[1] ? c1 : c2;
        if (this.g > 0.01) {
          // gallop: roll onto the toes smoothly from where the heel was
          const e1 = Math.hypot(c1[0] - ax, c1[1] - ay);
          const e2 = Math.hypot(c2[0] - ax, c2[1] - ay);
          c = e1 < e2 ? c1 : c2;
        }
        ax = c[0];
        ay = c[1];
        pawW = Math.atan2(toe[1] - ay, toe[0] - ax);
      } else {
        ax = hip[0] + (dx / D) * r;
        ay = hip[1] + (dy / D) * r;
        this.stats.maxOver = Math.max(this.stats.maxOver, D - r - L.l3);
      }
    }
    this._lastPawW = pawW;
    return rig.solveLeg(n, [ax, ay], pawW, spine);
  }

  _smoothLegs(legs, dt, st, mode) {
    const prev = this._prevLegs;
    const event = this.eventT !== undefined && this.t - this.eventT < 0.12;
    const out = {};
    for (const n of LEG_NAMES) {
      const l = legs[n];
      const p = prev && prev[n];
      const planted = st.onFloor && mode === 'ground' && this.legs[n].mode === 'stance';
      const active = (this.g > 0.01 && !planted) || event;
      if (!p || !l || !active || mode === 'roll') {
        out[n] = l;
        continue;
      }
      // near touchdown the limit opens up so the paw always arrives exactly
      const lg = this.legs[n];
      const late = lg.mode === 'swing' ? clamp((lg.s - 0.6) / 0.35, 0, 1) : 0;
      const max = (event ? 0.28 : 0.45) * (1 + 4 * late) * dt * 60;
      const step = (from, to) => wrapAngle(from + clamp(wrapAngle(to - from), -max, max));
      out[n] = { a1: step(p.a1, l.a1), a2: step(p.a2, l.a2), a3: step(p.a3, l.a3), ls: l.ls || 1 };
    }
    this._prevLegs = out;
    return out;
  }

  // How far this leg's ankle can reach from its hip (a little further at full
  // gallop, where the leg may stretch).
  _r(L) {
    return L.reach * (0.985 - 0.045 * this.g) * this.rig.legStretch;
  }

  // Furthest forward (source px) this paw can touch the ground at height y.
  _reachX(n, y, spine) {
    const L = this.rig.legs[n];
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    const R = this._r(L) + L.l3;
    const dy = y - hip[1];
    return hip[0] + Math.sqrt(Math.max(0, R * R - dy * dy));
  }

  // How far (source px) the toe is past what the leg can reach. Negative = fine.
  _beyondReach(n, tx, ty, spine) {
    const L = this.rig.legs[n];
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    return Math.hypot(tx - hip[0], ty - hip[1]) - (this._r(L) + L.l3);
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
      this.turnSeenT = this.t;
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
        this.eventT = this.t;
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
    if (!st.onFloor && this.wasFloor) {
      this.airT = 0;
      this.eventT = this.t;
    }
    if (st.onFloor && !this.wasFloor) this.eventT = this.t;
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
      const w = u < 0.12 ? smooth01(u / 0.12) : (u > 0.58 ? 1 - smooth01((u - 0.58) / 0.22) : 1);
      const tuck = GROUND.rollTuck;
      B = mix(B, tuck, w);
      // one even tumble at a steady speed, finished before he uncurls (so he
      // never seems to sit up on his bottom at the end)
      const su = clamp((u - 0.04) / 0.6, 0, 1);
      B.spin = Math.PI * 2 * su;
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
      arch: val(B, 'arch'), chest: val(B, 'chest'), hip: val(B, 'hip'),
    });
    // legs may stretch a touch only at full gallop on the ground
    rig.legStretch = st.onFloor && mode !== 'roll' ? 1 + 0.15 * this.g : 1;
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

    // No leg may snap: in the gallop (and just after a landing, take-off or
    // turn re-plant) a paw in the air can only turn so far in one frame.
    legs = this._smoothLegs(legs, dt, st, mode);

    const R = {
      x: val(B, 'x'), y: val(B, 'y'), pitch: val(B, 'pitch'), bend: val(B, 'bend'), stretch: val(B, 'stretch'),
      rear: val(B, 'rear'), arch: val(B, 'arch'), chest: val(B, 'chest'), hip: val(B, 'hip'), head: val(B, 'head'), tail: val(B, 'tail'), tailCurl: val(B, 'tailCurl'),
      spin: val(B, 'spin') + this.djSpin, sx: val(B, 'sx'), sy: val(B, 'sy'), headLevel: val(B, 'headLevel'),
      tailWave: B.tailWave || this.flick, tailWavePhase: B.tailWavePhase || this.t * 9,
      // gallop: a calmer, heavier tail that follows through instead of ringing
      tailDamp: st.onFloor ? lerp(0.55, 0.95, this.g) : 0.55,
      tailBounce: st.onFloor ? lerp(1, 0.55, this.g) : 1,
      legs, flip, headFlip,
      front: B.front || null,
    };
    const yaw = val(B, 'yaw');
    if (yaw) {
      const fv = Math.cos(yaw);
      R.flip = this.visFacing * Math.sign(fv || 1) * (0.52 + 0.48 * Math.pow(Math.abs(fv), 1.2));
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
    this._venice(dt, st, mode);
    this._vjump(dt, st, mode);
    const vcUsed = this._vcombo(dt, st, mode);
    this.isIdlePose = (mode === 'ground' && st.onFloor && !vcUsed && !this.vgOn && !this.vsOn && this.moving < 0.15);
    if (!vcUsed) {
      this._vswipe(dt, st, mode);
      this._vact(dt, st, mode);
    }
    this._settleVisual(dt, st, vcUsed);
    this._keepAboveFloor(st);
    return F;
  }


  // Cache the actual opaque outline of each combat drawing; transparent cell
  // padding must not lift a sprite away from the floor.
  _spriteOutline(im) {
    if (!this.outlines) this.outlines = new Map();
    const key = im.texture.key + ':' + im.frame.name;
    if (this.outlines.has(key)) return this.outlines.get(key);
    const f = im.frame;
    if (!this.outlineCanvas) {
      this.outlineCanvas = document.createElement('canvas');
      this.outlineCanvas.width = VCOMBO.cellW;
      this.outlineCanvas.height = VCOMBO.cellH;
    }
    const cv = this.outlineCanvas;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(im.texture.getSourceImage(), f.cutX, f.cutY, f.cutWidth, f.cutHeight,
      0, 0, f.cutWidth, f.cutHeight);
    const px = ctx.getImageData(0, 0, f.cutWidth, f.cutHeight).data;
    const points = [];
    // Convex-hull outline handles rotation without checking every pixel each frame.
    const cols = [];
    for (let x = 0; x < f.cutWidth; x += 2) {
      let top = -1, bottom = -1;
      for (let y = 0; y < f.cutHeight; y++) {
        if (px[(y * f.cutWidth + x) * 4 + 3] > 40) {
          if (top < 0) top = y;
          bottom = y + 1;
        }
      }
      if (top >= 0) { cols.push([x, top], [x, bottom], [x + 1, top], [x + 1, bottom]); }
    }
    cols.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const pt of cols) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
      lower.push(pt);
    }
    for (let i = cols.length - 1; i >= 0; i--) {
      const pt = cols[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
      upper.push(pt);
    }
    lower.pop(); upper.pop();
    points.push(...lower, ...upper);
    this.outlines.set(key, points);
    return points;
  }

  _keepAboveFloor(st) {
    const c = st.combat;
    const back = this.vcBack && this.vcBack.img;
    if (back && back.visible && st.dodge && st.dodge.active && st.dodge.kind === 'backspring') {
      // Add a smooth upward arc to the backflip, strongest while upside down.
      const u = Math.max(0, Math.min(1, st.dodge.progress));
      back.y -= Math.sin(Math.PI * u) * 24;
    }

    const images = (this.vcImgs || []).map(o => o.img);
    if (this.returnFade) images.push(this.returnFade);
    for (const im of images) {
      if (!im.visible || im.alpha <= 0) continue;
      const points = this._spriteOutline(im);
      const sn = Math.sin(im.rotation), cs = Math.cos(im.rotation);
      let maxY = -Infinity;
      for (const [x, y] of points) {
        const lx = (x - im.originX * im.frame.cutWidth) * im.scaleX;
        const ly = (y - im.originY * im.frame.cutHeight) * im.scaleY;
        maxY = Math.max(maxY, lx * sn + ly * cs);
      }
      // Keep feet on raised platforms as well when Paddy is standing on one.
      const floor = st.onFloor ? Math.min(WORLD.groundTop, st.y) : WORLD.groundTop;
      const over = im.y + maxY - floor;
      if (over > 0) im.y -= over;
    }

    // Remember the corrected position for a continuous return to idle.
    if (this.lastMoveVisual) {
      const active = (this.vcImgs || []).find(o => o.img.visible && o.img.alpha > 0.5);
      if (active) {
        this.lastMoveVisual.x = active.img.x;
        this.lastMoveVisual.y = active.img.y;
      }
    }
  }

  // Ease the last move drawing into the approved idle, walk or air animation.
  _settleVisual(dt, st, vcUsed) {
    if (vcUsed) {
      if (this.returnFade) this.returnFade.setVisible(false);
      this.returnT = 1;
      const active = (this.vcImgs || []).find(o => o.img.visible && o.img.alpha > 0.5);
      if (active) {
        const im = active.img;
        this.lastMoveVisual = { tex: im.texture.key, frame: im.frame.name,
          x: im.x, y: im.y, sx: im.scaleX, sy: im.scaleY,
          rotation: im.rotation, originX: im.originX, originY: im.originY,
          px: st.x, py: st.y };
      }
      return;
    }
    if (this.lastMoveVisual) {
      const last = this.lastMoveVisual;
      this.lastMoveVisual = null;
      if (!this.returnFade) {
        this.returnFade = this.scene.add.image(0, 0, last.tex, last.frame).setDepth(13).setVisible(false);
      }
      if (Math.abs(st.x - last.px) < 80) {
        this.returnFrom = last;
        this.returnT = 0;
        this.returnGround = !!st.onFloor;
        this.returnFade.setTexture(last.tex, last.frame)
          .setOrigin(last.originX, last.originY)
          .setScale(last.sx, last.sy).setRotation(last.rotation);
      }
    }
    if (!this.returnFade || !this.returnFrom || this.returnT >= 1) return;
    // Account for landing: don't drag an airborne pose sideways through the ground.
    const last = this.returnFrom;
    const duration = this.returnGround ? 0.22 : 0.12;
    this.returnT = Math.min(1, this.returnT + dt / duration);
    const interrupted = st.combat && (st.combat.state === 'charge' || st.combat.state === 'hit') ||
      (st.dodge && st.dodge.active);
    if (this.returnT >= 1 || Math.abs(st.x - last.px) > 100 || interrupted) {
      this.returnFade.setVisible(false);
      this.returnFrom = null;
      return;
    }
    const w = smooth01(this.returnT);
    // Keep the returning drawing opaque underneath, avoiding a see-through cat.
    this.rig.root.setAlpha(this.rig.root.alpha * w);
    for (const o of [this.vg, this.vj, this.vs, ...Object.values(this.va || {}).map(v => v && v.img)]) {
      if (o && o.visible) o.setAlpha(o.alpha * w);
    }
    const x = last.x + (st.x - last.px);
    const y = last.y + (st.y - last.py) * w;
    // Ground recovery: the new pose fades in over an opaque previous pose,
    // so the background never shows through Paddy during the blend.
    this.returnFade.setDepth(this.returnGround ? 24.8 : 26);
    this.returnFade.setPosition(x, y).setRotation(last.rotation * (1 - w))
      .setAlpha(this.returnGround ? Math.min(1, (1 - w) * 4) : 1 - w).setVisible(true);
  }

  _groundBody(dt, st) {
    const g = this.g;
    const m = this.moving;
    const ph = this.phase * Math.PI * 2;
    const B = { legs: {} };
    // gallop: back bunches and stretches, nose tips, body rises and dips
    const ga = g * m;
    const wa = (1 - g) * m;
    // Gallop beat: back paws down 0-0.4, flying stretched out ~0.44, front
    // paws down 0.48-0.88, flying bunched up ~0.94.
    const T = Math.PI * 2;
    const bd = boundAt(this.phase);
    B.pitch = ga * bd[1] + wa * 0.015 * Math.sin(ph * 2);
    B.stretch = 1 + ga * (bd[2] - 1);
    B.bend = wa * 0.02 * Math.sin(ph);
    // the back is a chain: loins, hips and chest each move on their own
    B.arch = ga * bd[3];
    B.chest = ga * bd[5];
    B.hip = ga * bd[6];
    B.y = ga * bd[0] + wa * 1.0 * Math.cos(2 * ph) + m * lerp(GAIT.walkDrop, GAIT.runDrop, g);
    B.headLevel = 0.55 + 0.35 * m - 0.2 * ga; // gallop: head mostly steady, neck stays joined
    const headNod = ga * bd[4];
    // tail rides up and down a beat behind the body (follow-through)
    B.tail = 0.55 * ga + 0.2 * wa + ga * 0.28 * Math.sin(ph - 0.2 * T);
    B.head = 0.03 * m + headNod;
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
  return { a1: lerpAng(a.a1, b.a1, t), a2: lerpAng(a.a2, b.a2, t), a3: lerpAng(a.a3, b.a3, t), ls: lerp(a.ls || 1, b.ls || 1, t) };
}

function blendResolved(A, B, t) {
  const out = { ...B };
  for (const f of ['x', 'y', 'pitch', 'bend', 'stretch', 'rear', 'arch', 'chest', 'hip', 'head', 'tail', 'tailCurl', 'sx', 'sy', 'headLevel']) {
    out[f] = lerp(A[f] ?? 0, B[f] ?? 0, t);
  }
  out.spin = lerpAng(A.spin || 0, B.spin || 0, t);
  out.legs = {};
  for (const n of LEG_NAMES) out.legs[n] = blendLeg(A.legs[n], B.legs[n], t);
  return out;
}
