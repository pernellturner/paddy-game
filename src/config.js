// All movement and layout numbers live here so they are easy to tweak.

export const GAME = {
  width: 844,
  height: 390,
  backgroundColor: '#7eb8d8',
};

export const WORLD = {
  width: 3000,
  height: 390,
  groundTop: 350,
  groundDepth: 80,
  spawnX: 180,
  spawnY: 350,
};

// Raised platforms (x, y = top of platform, width, height).
// Tallest step from the ground is 175px (the 175 platform). A full jump
// reaches about 148px, so that top shelf is a double-jump (or a step up
// from the 230 platform, a 55px hop). Every single step is well under
// a full jump, with a comfortable margin even on a short tap.
export const PLATFORMS = [
  { x: 520, y: 268, w: 200, h: 22 },
  { x: 820, y: 200, w: 170, h: 22 },
  { x: 1120, y: 268, w: 150, h: 22 },
  { x: 1480, y: 230, w: 220, h: 22 },
  { x: 1840, y: 175, w: 180, h: 22 },
  { x: 2140, y: 230, w: 180, h: 22 },
  { x: 2500, y: 200, w: 200, h: 22 },
];

export const MOVE = {
  speed: 350,
  // Ground acceleration is "soft start, firm middle": it begins at startAccel,
  // ramps up to accel at jerk px/s per second, so the first frame never
  // kicks. Top speed is reached in about 0.14s.
  startAccel: 1400,
  accel: 2700,
  decel: 3400,    // letting go stops in about 0.1s
  turnDecel: 5200, // reversing: a quick skid, not a flip or a slide
  jerk: 40000,
  skidSpeed: 200, // reversing faster than this kicks up dust and a little squash
  airAccel: 2200,
  airDecel: 1400,
  gravity: 1750,
  jumpVelocity: -720, // apex ≈ 148px; first platform is 82px up
  doubleJumpVelocity: -600, // smaller, distinct second boost (apex ≈ 103px)
  jumpCutMultiplier: 0.65,
  minJumpTime: 120, // ms before a release can shorten the jump
  maxFallSpeed: 860,
  coyoteTime: 100,
  jumpBuffer: 130,
  spriteScale: 0.55,
  breathAmount: 0.03,
  landDuration: 100,
  squashMin: 0.07,
  squashMax: 0.18,
  // Physics body, in texture (unscaled atlas cell) pixels.
  // Atlas cell is 384x254 with the foot at (143, 248).
  // Wider to fit the longer strike reach; the foot origin is unchanged.
  cellW: 384,
  cellH: 254,
  bodyWidth: 90,
  bodyHeight: 100,
  footX: 143,
  footY: 248,
  idleFps: 1,
  runFps: 16,       // frame rate at full run speed
  jumpFps: 16,
  walkFps: 11,      // frame rate at walk speed
  landFps: 10,
  // Drop the hitching frames (walk 03 changes angle/tail side; run 01 and 07
  // are extreme gathers that pop against the extended strides).
  walkFrames: [0, 1, 2, 4, 5],
  runFrames: [0, 2, 3, 4, 5, 6],
  idleSpeedIn: 22,   // drop to idle below this
  idleSpeedOut: 40,  // leave idle above this
  runSpeedIn: 240,   // switch the leg frames walk -> run above this speed
  runSpeedOut: 200,  // ...and back to walk below this (a gap stops flicker)
  // Legs move by distance travelled, not by a clock, so feet don't skate.
  // Pixels of ground covered per full leg cycle (walk 5 frames, run 6 frames).
  walkStride: 72,
  runStride: 131,
  walkCpsMin: 1.2, walkCpsMax: 3.6, // leg cycles per second limits
  runCpsMin: 1.5, runCpsMax: 3.8,
  jumpFrameSwap: 70, // ms of the first jump frame before the second
  takeoffTime: 110,  // little stretch as he leaves the ground
  landPoseMaxSpeed: 140, // landing running? skip the landing crouch pose
  leanDeg: 3.5,      // forward lean when speeding up, back when braking
  runAnimThreshold: 40,
  walkLead: 120, // ms of walk after leaving idle before a run can start
  doubleJumpBlend: 180, // ms to ease into the second jump
  walkMul: 0.45, // walk speed as a fraction of run
  crouchBodyWidth: 110,
  crouchBodyHeight: 58,
};


export const CAMERA = {
  smoothTime: 0.15,    // seconds for the camera to settle onto its target
  lookAhead: 85,       // px the view leads in the running direction
  lookAheadTime: 0.30, // seconds for the lead to ease in and out
  deadZone: 22,        // px Paddy can move before the camera starts to follow
};

export const TOUCH = {
  stickRadius: 56,
  // Continuous stick: nothing below stickOn counts (stickOff once moving, so
  // a shaky thumb can't stutter at the edge), then speed rises smoothly to
  // full at stickFull. A light push walks, a firm push runs.
  stickOn: 0.17,
  stickOff: 0.10,
  stickFull: 0.80,
  stickMinSpeed: 0.18, // fraction of top speed just past the dead zone
  backlash: 0.04,      // pushes smaller than this (4% of top speed) are ignored: a shaky thumb can't wobble his speed
  smoothUp: 0.030,     // seconds: thumb-jitter smoothing when pushing out
  smoothDown: 0.012,   // ...and when easing off (kept short so stops feel instant)
  // Fractions of the stick radius. A light push walks, a firm push runs.
  stickDeadzone: 0.15, // below this, no move
  stickWalkEnd: 0.55,  // 0.15–0.55 = walk
  stickRunStart: 0.60, // 0.60 and above = run
  stickCrouch: 0.45,   // downward hold = crouch
  jumpRadius: 42,
  // Flick the stick sideways to dodge: from the middle to the edge, fast.
  // Timed from 15% out to 85% out (70% of the way), so a whole flick from
  // the centre to the edge has to take about 120ms or less.
  flickCentre: 0.15, // thumb counts as "in the middle" inside this
  flickEdge: 0.85,   // ...and has to reach this far out
  flickTime: 85,     // ...within this many ms (a normal push is slower)
};

// ---------------------------------------------------------------------------
// FEEL: extra movement polish on top of MOVE (Dead Cells style).
// ---------------------------------------------------------------------------
export const FEEL = {
  maxSpeedX: 900,        // hard cap so rolls and dashes can go faster than a run
  fallGravityMul: 1.7,   // falling is heavier than rising = snappy arcs, no floaty drop
  fastFallGravityMul: 2.2, // hold down in the air to drop fast
  fastFallMaxSpeed: 1150,
  apexGravityMul: 0.8,   // a tiny float at the top of a held jump
  apexBand: 70,          // |vertical speed| below this counts as "the top"
};

// Dodge roll (ground) and air dash. Times in ms, speeds in px/s.
export const DODGE = {
  rollTime: 300,
  rollSpeed: 720,
  rollEndSpeed: 260,     // eases from rollSpeed down to this
  invulnTime: 220,       // safe from hits for this long
  jumpCancelAt: 0.45,    // fraction of the roll after which jump cancels it
  attackCancelAt: 0.55,  // fraction after which a swipe cancels it
  cooldown: 140,
  airDashTime: 190,
  airDashSpeed: 700,
  ghostEvery: 34,        // afterimage spacing
};

// The combo system (Devil May Cry style). Each move lists its frames.
// phase: 'windup' -> 'strike' (hitbox live) -> 'recover'.
// angle = lean in degrees (positive tips the nose down when facing right).
// sx/sy = squash and stretch on top of Paddy's normal size (always returns to 1).
// hitbox / arc are in world pixels from Paddy's feet, facing right.
// knock = how the practice target is pushed (x away from Paddy, y up is negative).
// windowOpen = ms into the move when the "next hit" window opens (about the
//   last third of the swing). Taps before this are too early and don't count.
// cancelAt = ms after which a queued next hit, a jump or a dodge can cut in.
// next = the normal next hit. branch = the different move you get if you
//   PAUSE for a beat before tapping again (the Devil May Cry delayed combo).
// A frame can carry its own hit: { ... } to override knock / hitStop for that strike.
const G = (frame, duration, phase, extra = {}) => ({ frame, duration, phase, ...extra });

export const MOVES = {
  swipe1: {
    label: 'Paw Swipe',
    frames: [
      G('kt_swipe_g_00', 55, 'windup', { angle: -5, sx: 1.06, sy: 0.94 }),
      G('kt_swipe_g_02', 30, 'windup', { angle: -2 }),
      G('kt_swipe_g_03', 75, 'strike', { angle: 4, sx: 1.04, sy: 0.97 }),
      G('kt_swipe_g_04', 110, 'recover', { angle: 1 }),
    ],
    lunge: 28,
    hitbox: { x: 10, y: -88, w: 120, h: 84 },
    arc: { x: 24, y: -34, r: 54, from: -70, to: 45, width: 13, color: 0xffffff, glow: 0xa8e4ff },
    knock: { x: 170, y: -110 },
    airKnock: { x: 90, y: -300 },
    hitStop: 55, shake: 0.004, shakeTime: 70, style: 12, pitch: 1.0,
    windowOpen: 160, cancelAt: 190, next: 'swipe2', branch: 'twirl',
  },
  swipe2: {
    label: 'Rising Rake',
    frames: [
      G('kt_swipe_g_01', 50, 'windup', { angle: 8, sx: 1.08, sy: 0.9 }),
      G('kt_swipe_g_02', 25, 'windup', { angle: 2 }),
      G('kt_swipe_g_03', 80, 'strike', { angle: -12, sx: 0.96, sy: 1.1 }),
      G('kt_swipe_g_04', 110, 'recover', { angle: -4 }),
    ],
    lunge: 34,
    hitbox: { x: 6, y: -112, w: 124, h: 108 },
    arc: { x: 10, y: -58, r: 56, from: 60, to: -78, width: 14, color: 0xffffff, glow: 0xffe9a8 },
    knock: { x: 210, y: -200 },
    airKnock: { x: 100, y: -340 },
    hitStop: 65, shake: 0.005, shakeTime: 80, style: 14, pitch: 1.15,
    windowOpen: 160, cancelAt: 190, next: 'swipe3', branch: 'flurry',
  },
  swipe3: {
    label: 'Pounce Finisher',
    frames: [
      G('k_jump_00', 110, 'windup', { angle: 0, sx: 1.12, sy: 0.84 }),
      G('kt_swipe_g_03', 70, 'strike', { angle: 6, sx: 1.16, sy: 0.9 }),
      G('kt_swipe_g_03', 70, 'strike', { angle: 3, sx: 1.06, sy: 0.96 }),
      G('kt_swipe_g_04', 170, 'recover', { angle: 0 }),
    ],
    lunge: 88,
    lungeOnStrike: true, // glides smoothly from launch through the pounce and into the skid
    hitbox: { x: 0, y: -96, w: 150, h: 92 },
    arc: { x: 26, y: -38, r: 62, from: -58, to: 52, width: 18, color: 0xffffff, glow: 0xffc4e0, double: true },
    knock: { x: 560, y: -340 },
    airKnock: { x: 460, y: -260 },
    hitStop: 120, shake: 0.011, shakeTime: 170, style: 24, pitch: 0.8, heavy: true,
    windowOpen: 290, cancelAt: 320, next: 'swipe1',
  },
  launcher: {
    label: 'Sky Launcher',
    frames: [
      G('k_jump_00', 55, 'windup', { angle: 0, sx: 1.12, sy: 0.84 }),
      G('k_jump_02', 120, 'strike', { angle: 0, sx: 0.94, sy: 1.12 }),
      G('k_jump_03', 120, 'recover', { angle: 0 }),
    ],
    lunge: 10,
    hop: -520, // Paddy springs up with the target so a jump follows easily
    hitbox: { x: -10, y: -170, w: 120, h: 168 },
    arc: { x: 36, y: -70, r: 70, from: 100, to: -90, width: 16, color: 0xffffff, glow: 0xb8ffc8 },
    knock: { x: 30, y: -880 },
    airKnock: { x: 30, y: -700 },
    hitStop: 90, shake: 0.008, shakeTime: 120, style: 22, pitch: 1.3,
    windowOpen: 180, cancelAt: 200, next: 'swipe1',
  },
  // Tap, pause, tap: Paddy twirls on the spot and swipes both sides.
  twirl: {
    label: 'Twirl Swipe',
    frames: [
      G('k_spin_01', 45, 'windup', { sx: 1.04, sy: 0.96 }),
      G('k_spin_02', 45, 'strike'),
      G('k_spin_04', 45, 'strike'),
      G('k_spin_05', 45, 'strike'),
      G('kt_swipe_g_03', 70, 'strike', { angle: 3 }),
      G('kt_swipe_g_04', 120, 'recover'),
    ],
    lunge: 10,
    hitbox: { x: -110, y: -96, w: 240, h: 96 },
    arc: { x: 0, y: -44, r: 70, from: -200, to: 160, width: 14, color: 0xffffff, glow: 0xc8b8ff },
    knock: { x: 230, y: -170 },
    airKnock: { x: 120, y: -330 },
    hitStop: 75, shake: 0.006, shakeTime: 90, style: 20, pitch: 1.05,
    windowOpen: 250, cancelAt: 280, next: 'swipe2',
  },
  // Tap, tap, pause, tap: a fast flurry of four little swipes, then a big one.
  flurry: {
    label: 'Paw Flurry',
    multi: true, // every strike frame is its own hit
    frames: [
      G('kt_swipe_g_01', 60, 'windup', { angle: -4, sx: 1.06, sy: 0.92 }),
      G('kt_swipe_g_03', 45, 'strike', { angle: 4 }),
      G('kt_swipe_g_02', 35, 'recover', { angle: -6 }),
      G('kt_swipe_g_03', 45, 'strike', { angle: -6, sy: 1.06 }),
      G('kt_swipe_g_02', 35, 'recover', { angle: 2 }),
      G('kt_swipe_g_03', 45, 'strike', { angle: 6 }),
      G('kt_swipe_g_02', 35, 'recover', { angle: -4 }),
      G('kt_swipe_g_03', 80, 'strike', { angle: 8, sx: 1.12, sy: 0.92,
        hit: { knock: { x: 380, y: -260 }, airKnock: { x: 300, y: -300 }, hitStop: 100, shake: 0.009, shakeTime: 130, heavy: true } }),
      G('kt_swipe_g_04', 150, 'recover'),
    ],
    lunge: 40,
    hitbox: { x: 10, y: -96, w: 128, h: 92 },
    arc: { x: 52, y: -46, r: 54, from: -60, to: 50, width: 11, color: 0xffffff, glow: 0xffe9a8 },
    knock: { x: 50, y: -40 },
    airKnock: { x: 30, y: -220 },
    hitStop: 35, shake: 0.003, shakeTime: 50, style: 8, pitch: 1.35,
    windowOpen: 420, cancelAt: 450, next: 'swipe3',
  },
  air1: {
    label: 'Air Swipe',
    air: true,
    frames: [
      G('kt_swipe_a_00', 45, 'windup', { angle: -6 }),
      G('kt_swipe_a_02', 25, 'windup', { angle: -2 }),
      G('kt_swipe_a_03', 75, 'strike', { angle: 6, sx: 1.05, sy: 0.96 }),
      G('kt_swipe_a_04', 90, 'recover', { angle: 2 }),
    ],
    hitbox: { x: 0, y: -110, w: 128, h: 116 },
    arc: { x: 50, y: -50, r: 58, from: -80, to: 60, width: 13, color: 0xffffff, glow: 0xa8e4ff },
    knock: { x: 120, y: -220 },
    airKnock: { x: 60, y: -360 },
    hitStop: 55, shake: 0.004, shakeTime: 70, style: 14, pitch: 1.1,
    windowOpen: 140, cancelAt: 160, next: 'air2',
  },
  air2: {
    label: 'Air Rake',
    air: true,
    frames: [
      G('kt_swipe_a_01', 45, 'windup', { angle: 10, sx: 1.06, sy: 0.94 }),
      G('kt_swipe_a_03', 80, 'strike', { angle: -14, sx: 0.96, sy: 1.08 }),
      G('kt_swipe_a_04', 90, 'recover', { angle: -5 }),
    ],
    hitbox: { x: 0, y: -124, w: 128, h: 128 },
    arc: { x: 46, y: -54, r: 62, from: 75, to: -70, width: 14, color: 0xffffff, glow: 0xffe9a8 },
    knock: { x: 130, y: -240 },
    airKnock: { x: 70, y: -380 },
    hitStop: 60, shake: 0.005, shakeTime: 80, style: 16, pitch: 1.25,
    windowOpen: 130, cancelAt: 150, next: 'air3',
  },
  air3: {
    label: 'Spin Slam',
    air: true,
    frames: [
      G('k_jump_03', 140, 'windup', { spin: -360, sx: 0.92, sy: 0.92 }),
      G('kt_swipe_a_03', 90, 'strike', { angle: 18, sx: 1.12, sy: 0.92 }),
      G('kt_swipe_a_04', 140, 'recover', { angle: 8 }),
    ],
    hitbox: { x: -20, y: -120, w: 160, h: 140 },
    arc: { x: 30, y: -46, r: 76, from: -150, to: 120, width: 18, color: 0xffffff, glow: 0xffc4e0, double: true },
    knock: { x: 460, y: -200 },
    airKnock: { x: 380, y: 520 }, // slams an airborne target down
    hitStop: 110, shake: 0.01, shakeTime: 150, style: 24, pitch: 0.85, heavy: true,
    endHang: true, // Paddy drops after the slam
    diveVy: 900,   // ...fast, so the dive drawings carry him down to the smash
    windowOpen: 250, cancelAt: 270, next: 'air1',
  },
};

export const COMBO = {
  groundStart: 'swipe1',
  airStart: 'air1',
  // Timing (all in ms). A tap counts as "on the beat" (clean chain + a little
  // flash and click) if it lands from the move's windowOpen up to niceAfter
  // ms after the move ends.
  niceAfter: 90,
  chainWindow: 200,    // after a move ends: tap within this = normal next hit
  branchWindow: 650,   // tap between chainWindow and this = the PAUSE branch
                       // later than this = start over from the first hit
  niceHitStopBonus: 20, // on-the-beat hits freeze a touch longer
  niceStyleBonus: 1.3,
  chargeTime: 400,     // hold the swipe this long, then let go = launcher
  groundMoveMul: 0.15, // stick barely moves Paddy during a ground hit (the lunge does it)
  airMoveMul: 0.5,
  hangGravityMul: 0.12, // gravity while swiping in the air (the "hang")
  hangLift: -90,       // small upward pop when an air swipe starts
  maxHangs: 6,         // per trip into the air, so he can't fly forever
};

// Combo counter and style rank, shown small in the top-right corner.
export const STYLE = {
  ranks: [
    { letter: 'D', word: 'Dandy', at: 0, color: '#9fb4c4' },
    { letter: 'C', word: 'Cool', at: 50, color: '#8fd3ff' },
    { letter: 'B', word: 'Bravo', at: 120, color: '#9ff0a8' },
    { letter: 'A', word: 'Awesome', at: 210, color: '#ffd76a' },
    { letter: 'S', word: 'Stylish!', at: 320, color: '#ff8ac2' },
  ],
  max: 420,
  decayDelay: 900,  // ms after a hit before points start draining
  decayPerSec: 70,
  dropAfter: 2200,  // no hits for this long = combo over
  repeatPenalty: 0.5, // same move three times running scores half
  airBonus: 1.4,    // hitting a target that's in the air
};
