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

// Solid walls / tall blocks for Cat Wall Kick!
export const WALLS = [
  { x: 1745, y: 150, w: 46, h: 200 },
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
  jumpBuffer: 180,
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
  smoothTime: 0.18,    // seconds for the camera to settle onto its target
  lookAhead: 85,       // px the view leads in the running direction
  lookAheadTime: 0.30, // seconds for the lead to ease in and out
  deadZone: 28,        // px Paddy can move before the camera starts to follow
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
  rollSpeed: 760,
  rollEndSpeed: 330,     // eases from the peak down to this (about run speed, so it flows into a run)
  rollPeakSpeed: 820,    // top speed mid-roll
  rollEaseIn: 0.22,      // fraction of the roll spent easing up to the peak
  exitBlend: 150,        // ms after a roll ends over which speed eases to the stick's speed
  lungeWindow: 260,      // ms after a ground dodge in which a Swipe tap becomes the Lunging Paw Slam
  sprintSpeed: 285,      // Swipe tap while running at least this fast = Lunging Paw Slam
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
  // Hit 1 — Paw Swipe: crisp anticipation -> 2-frame fast horizontal strike -> held follow-through
  swipe1: {
    label: 'Paw Swipe',
    frames: [
      G('kt_swipe_g_00', 48, 'windup', { angle: -7, sx: 1.10, sy: 0.90 }),
      G('kt_swipe_g_03', 42, 'strike', { angle: 6, sx: 1.12, sy: 0.91 }),
      G('kt_swipe_g_04', 145, 'recover', { angle: 1 }),
    ],
    lunge: 48,
    hitbox: { x: 10, y: -88, w: 136, h: 86 },
    arc: { x: 10, y: -34, rx: 108, ry: 54, from: -120, to: 40, width: 26, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 120, y: -45 },
    airKnock: { x: 95, y: -320 },
    hitStop: 55, shake: 0.004, shakeTime: 60, style: 12, pitch: 1.0,
    windowOpen: 85, cancelAt: 125, next: 'swipe2', branch: 'million',
  },
  // Hit 2 — Rising Rake: low coil -> 2-frame fast upward rake -> launches enemy high!
  swipe2: {
    label: 'Rising Rake',
    frames: [
      G('kt_swipe_g_01', 50, 'windup', { angle: 10, sx: 1.12, sy: 0.86 }),
      G('kt_swipe_g_03', 45, 'strike', { angle: -15, sx: 0.92, sy: 1.16 }),
      G('kt_swipe_g_04', 150, 'recover', { angle: -4 }),
    ],
    lunge: 44,
    hitbox: { x: 6, y: -124, w: 138, h: 122 },
    arc: { x: 26, y: -48, rx: 76, ry: 102, from: 68, to: -88, width: 27, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 95, y: -610 },
    airKnock: { x: 80, y: -450 },
    hitStop: 68, shake: 0.005, shakeTime: 70, style: 14, pitch: 1.15,
    windowOpen: 90, cancelAt: 130, next: 'swipe3', branch: 'roundtrip',
  },
  // Hit 3 — Pounce Finisher: coiled anticipation -> big forward leap & pounce -> held skid follow-through
  swipe3: {
    label: 'Pounce Finisher',
    frames: [
      G('k_jump_00', 85, 'windup', { angle: 2, sx: 1.18, sy: 0.78 }),
      G('kt_swipe_g_03', 55, 'strike', { angle: 9, sx: 1.22, sy: 0.85 }),
      G('kt_swipe_g_04', 185, 'recover', { angle: 0 }),
    ],
    lunge: 112,
    lungeOnStrike: true,
    hitbox: { x: -50, y: -152, w: 208, h: 152 },
    arc: { x: 16, y: -44, rx: 124, ry: 70, from: -138, to: 44, width: 32, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 680, y: -380 },
    airKnock: { x: 540, y: -300 },
    hitStop: 105, shake: 0.010, shakeTime: 140, style: 24, pitch: 0.8, heavy: true, speedLines: true,
    windowOpen: 210, cancelAt: 245, next: 'swipe1', branch: 'zoomies',
  },
  // Short hold release: Sky Launcher
  launcher: {
    label: 'Sky Launcher',
    frames: [
      G('k_jump_00', 55, 'windup', { angle: 0, sx: 1.14, sy: 0.82 }),
      G('k_jump_02', 95, 'strike', { angle: 0, sx: 0.90, sy: 1.18 }),
      G('k_jump_03', 130, 'recover', { angle: 0 }),
    ],
    lunge: 20,
    hop: -530,
    hitbox: { x: -10, y: -170, w: 120, h: 168 },
    arc: { x: 36, y: -70, rx: 74, ry: 98, from: 95, to: -90, width: 26, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 30, y: -880 },
    airKnock: { x: 30, y: -700 },
    hitStop: 85, shake: 0.008, shakeTime: 110, style: 22, pitch: 1.3,
    windowOpen: 155, cancelAt: 180, next: 'swipe1',
  },
  // Full 3-stage charge release: MEGA POUNCE CLAW (ultra-fast ~40% screen dash-through + 3 giant claw slashes + cool stop look!)
  megaClaw: {
    label: 'Mega Pounce Claw',
    mega: 'full',
    frames: [
      G('k_jump_00', 35, 'windup', { angle: 6, sx: 1.24, sy: 0.76 }),
      G('kt_swipe_g_03', 120, 'strike', { angle: 12, sx: 1.28, sy: 0.80 }),
      G('kt_swipe_g_04', 440, 'recover', { angle: 0 }), // sliding stop + cool over-the-shoulder look!
    ],
    lunge: 210, // bold lunge that finishes cleanly on screen
    lungeOnStrike: true,
    hitbox: { x: -140, y: -135, w: 320, h: 135 },
    arc: { x: 24, y: -44, rx: 142, ry: 74, from: -140, to: 45, width: 34, color: 0xffffff, mid: 0xffe688, glow: 0xffaa28, double: true },
    knock: { x: 760, y: -520 },
    airKnock: { x: 680, y: -440 },
    hitStop: 180, shake: 0.014, shakeTime: 220, style: 45, pitch: 0.72, heavy: true, speedLines: true,
    windowOpen: 440, cancelAt: 490, next: 'swipe1',
  },
  // Partial charge release (stage 1-2): scaled-down Power Claw
  megaClawPartial: {
    label: 'Power Pounce Claw',
    mega: 'partial',
    frames: [
      G('k_jump_00', 40, 'windup', { angle: 4, sx: 1.18, sy: 0.82 }),
      G('kt_swipe_g_03', 95, 'strike', { angle: 10, sx: 1.22, sy: 0.85 }),
      G('kt_swipe_g_04', 280, 'recover', { angle: 0 }),
    ],
    lunge: 215,
    lungeOnStrike: true,
    hitbox: { x: -100, y: -125, w: 250, h: 125 },
    arc: { x: 20, y: -42, rx: 122, ry: 64, from: -135, to: 42, width: 28, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 540, y: -380 },
    airKnock: { x: 460, y: -320 },
    hitStop: 115, shake: 0.010, shakeTime: 150, style: 28, pitch: 0.85, heavy: true, speedLines: true,
    windowOpen: 280, cancelAt: 320, next: 'swipe1',
  },
  // Branch 1 (Tap, pause, tap): full 360-degree Spinning Tail Twirl
  twirl: {
    label: 'Twirl Swipe',
    frames: [
      G('k_spin_01', 42, 'windup', { sx: 1.08, sy: 0.92 }),
      G('k_spin_02', 42, 'strike'),
      G('k_spin_04', 42, 'strike'),
      G('kt_swipe_g_04', 140, 'recover'),
    ],
    lunge: 36,
    hitbox: { x: -110, y: -100, w: 240, h: 100 },
    arc: { x: 0, y: -42, rx: 98, ry: 48, from: -210, to: 155, width: 26, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 250, y: -195 },
    airKnock: { x: 120, y: -350 },
    hitStop: 72, shake: 0.006, shakeTime: 80, style: 20, pitch: 1.05,
    windowOpen: 145, cancelAt: 180, next: 'swipe2',
  },
  // Branch 2 (Tap, tap, pause, tap): CAT ZOOMIES! Back-and-forth lightning 3-hit multi-dash!
  zoomies: {
    label: 'Cat Zoomies',
    multi: true,
    zigzag: [125, -145, 95], // zip forward -> zip back through -> zip forward pop-up!
    frames: [
      G('kt_swipe_g_01', 45, 'windup', { angle: -5, sx: 1.15, sy: 0.84 }),
      G('kt_swipe_g_03', 85, 'strike', { angle: 8, sx: 1.24, sy: 0.84,
        hit: { knock: { x: 35, y: -30 }, airKnock: { x: 20, y: -260 }, hitStop: 42 } }),
      G('kt_swipe_g_02', 30, 'recover', { angle: -6 }),
      G('kt_swipe_g_03', 85, 'strike', { angle: -8, sx: 1.24, sy: 0.84,
        hit: { knock: { x: -25, y: -30 }, airKnock: { x: -15, y: -260 }, hitStop: 42 } }),
      G('kt_swipe_g_02', 30, 'recover', { angle: 6 }),
      G('kt_swipe_g_03', 95, 'strike', { angle: 10, sx: 1.26, sy: 0.84,
        hit: { knock: { x: 140, y: -590 }, airKnock: { x: 110, y: -440 }, hitStop: 85, shake: 0.008, shakeTime: 110, heavy: true } }),
      G('kt_swipe_g_04', 135, 'recover'),
    ],
    lunge: 0,
    hitbox: { x: -65, y: -118, w: 200, h: 118 },
    arc: { x: 18, y: -42, rx: 98, ry: 46, from: -110, to: 55, width: 22, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 40, y: -40 },
    airKnock: { x: 30, y: -240 },
    hitStop: 45, shake: 0.004, shakeTime: 55, style: 12, pitch: 1.38, speedLines: true,
    windowOpen: 365, cancelAt: 400, next: 'swipe3',
  },
  // DMC Stinger Dash-Slam - Swipe tap while sprinting, or during / right after a forward roll.
  // Low coiled beat -> blazing horizontal rocket dash with the paw rearing back -> overhead pounce
  // -> explosive downward slam -> slide-through -> stylish skid & look-back.
  dmc_stinger: {
    label: 'Stinger Dash-Slam',
    lungeSlam: true,
    dmc: 'stinger',
    frames: [
      G('k_jump_00', 45, 'windup', { sx: 1.12, sy: 0.86 }),
      G('k_jump_00', 60, 'windup', { sx: 1.18, sy: 0.86 }),
      G('k_jump_00', 65, 'windup', { sx: 1.02, sy: 1.04 }),
      G('k_jump_00', 75, 'windup', { sx: 1.04, sy: 1.0 }),
      G('k_jump_00', 95, 'strike', { sx: 1.14, sy: 0.88 }),
      G('k_jump_00', 70, 'recover'),
      G('k_jump_00', 70, 'recover'),
      G('k_jump_00', 90, 'recover'),
    ],
    lunge: 256,
    hitbox: { x: -120, y: -155, w: 300, h: 165 },
    arc: { x: 60, y: -80, rx: 66, ry: 118, from: -108, to: 74, width: 36, color: 0xffffff, mid: 0xffe27a, glow: 0xffb020, double: true },
    knock: { x: 260, y: -175 },
    airKnock: { x: 220, y: -240 },
    hitStop: 95, shake: 0.012, shakeTime: 150, style: 26, pitch: 0.8, heavy: true, speedLines: true,
    windowOpen: 330, cancelAt: 372, next: 'dmc_trickster',
  },
  // DMC Trickster Vault-Cleave - second Swipe chained out of Stinger, or Swipe during / right after a back-spring.
  // Blue-glint crouch -> flash dash -> upward dash-vault -> diving overhead slam -> golden glide -> skid.
  dmc_trickster: {
    label: 'Trickster Vault-Cleave',
    lungeSlam: true,
    dmc: 'trickster',
    frames: [
      G('k_jump_00', 45, 'windup', { sx: 1.1, sy: 0.88 }),
      G('k_jump_00', 60, 'windup', { sx: 1.18, sy: 0.86 }),
      G('k_jump_00', 70, 'windup', { sx: 0.96, sy: 1.1 }),
      G('k_jump_00', 70, 'windup', { sx: 1.04, sy: 1.0 }),
      G('k_jump_00', 95, 'strike', { sx: 1.16, sy: 0.86 }),
      G('k_jump_00', 70, 'recover'),
      G('k_jump_00', 70, 'recover'),
      G('k_jump_00', 85, 'recover'),
    ],
    lunge: 240,
    hitbox: { x: -120, y: -160, w: 300, h: 170 },
    arc: { x: 62, y: -82, rx: 64, ry: 122, from: -112, to: 76, width: 36, color: 0xffffff, mid: 0xffe27a, glow: 0xffb020, double: true },
    knock: { x: 520, y: -420 },
    airKnock: { x: 380, y: -360 },
    hitStop: 95, shake: 0.012, shakeTime: 150, style: 28, pitch: 0.9, heavy: true, speedLines: true,
    windowOpen: 330, cancelAt: 372, next: 'swipe2',
  },
  // Lunging Paw Slam - Swipe tap while sprinting, or during / right after a dodge.
  // Coiled crouch -> explosive forward lunge with the paw rearing high -> brief hang ->
  // heavy downward paw cleave -> momentum skid that cancels into Rising Rake, jump or dodge.
  lunge_slam: {
    label: 'Lunging Paw Slam',
    lungeSlam: true,
    frames: [
      G('k_jump_00', 55, 'windup', { sx: 1.12, sy: 0.86 }),
      G('k_jump_00', 50, 'windup', { sx: 1.16, sy: 0.88 }),
      G('k_jump_00', 70, 'windup', { sx: 0.96, sy: 1.08 }),
      G('k_jump_00', 80, 'windup', { sx: 1.06, sy: 0.98 }),
      G('k_jump_00', 90, 'strike', { sx: 1.14, sy: 0.88 }),
      G('k_jump_00', 70, 'recover'),
      G('k_jump_00', 70, 'recover'),
      G('k_jump_00', 80, 'recover'),
    ],
    lunge: 226,
    hitbox: { x: -120, y: -150, w: 295, h: 160 },
    arc: { x: 58, y: -78, rx: 62, ry: 112, from: -105, to: 72, width: 34, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 280, y: -210 },
    airKnock: { x: 230, y: -260 },
    hitStop: 85, shake: 0.011, shakeTime: 140, style: 22, pitch: 0.82, heavy: true, speedLines: true,
    windowOpen: 330, cancelAt: 372, next: 'swipe2',
  },
  // Branch after Hit 1 (pause then tap): MILLION SWIPES (DMC Million Stab flurry!)
  // Multi-hit rapid alternating paw flurry; a nicely-timed tap adds the big finisher.
  million: {
    label: 'Million Swipes',
    multi: true,
    frames: [
      G('kt_swipe_g_00', 48, 'windup', { angle: -4, sx: 1.08, sy: 0.92 }),
      G('kt_swipe_g_03', 56, 'strike', { angle: 4, sx: 1.12, sy: 0.92,
        hit: { knock: { x: 18, y: -18 }, airKnock: { x: 14, y: -240 }, hitStop: 28 } }),
      G('kt_swipe_g_02', 32, 'recover'),
      G('kt_swipe_g_03', 56, 'strike', { angle: 5, sx: 1.14, sy: 0.90,
        hit: { knock: { x: 18, y: -18 }, airKnock: { x: 14, y: -240 }, hitStop: 28 } }),
      G('kt_swipe_g_02', 32, 'recover'),
      G('kt_swipe_g_03', 56, 'strike', { angle: 4, sx: 1.14, sy: 0.90,
        hit: { knock: { x: 18, y: -18 }, airKnock: { x: 14, y: -240 }, hitStop: 28 } }),
      G('kt_swipe_g_02', 32, 'recover'),
      G('kt_swipe_g_03', 62, 'strike', { angle: 6, sx: 1.16, sy: 0.90,
        hit: { knock: { x: 24, y: -26 }, airKnock: { x: 18, y: -260 }, hitStop: 34 } }),
      G('kt_swipe_g_04', 120, 'recover'),
    ],
    lunge: 32,
    hitbox: { x: 8, y: -102, w: 150, h: 100 },
    arc: { x: 24, y: -42, rx: 104, ry: 52, from: -95, to: 55, width: 22, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 20, y: -20 },
    airKnock: { x: 16, y: -240 },
    hitStop: 30, shake: 0.003, shakeTime: 45, style: 9, pitch: 1.28,
    windowOpen: 210, cancelAt: 340, next: 'million_finisher', branch: 'hightime',
  },
  // Timed tap at the end of Million Swipes -> big rear-up thrust with gold burst!
  million_finisher: {
    label: 'Million Finisher',
    frames: [
      G('kt_swipe_g_01', 90, 'windup', { angle: -8, sx: 0.96, sy: 1.06 }),
      G('kt_swipe_g_03', 85, 'strike', { angle: 8, sx: 1.20, sy: 0.86 }),
      G('kt_swipe_g_04', 180, 'recover', { angle: 0 }),
    ],
    lunge: 84,
    lungeOnStrike: true,
    hitbox: { x: 0, y: -115, w: 175, h: 112 },
    arc: { x: 34, y: -46, rx: 120, ry: 68, from: -115, to: 65, width: 32, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 300, y: -210 },
    airKnock: { x: 220, y: -280 },
    hitStop: 95, shake: 0.010, shakeTime: 130, style: 24, pitch: 0.82, heavy: true, speedLines: true,
    windowOpen: 195, cancelAt: 235, next: 'swipe1', branch: 'clawwave',
  },
  // Pull down + Swipe on ground (or short hold release): HIGH TIME launcher!
  // Knocks enemy straight up; hold or tap Jump in the window to spring up with them!
  hightime: {
    label: 'High Time',
    highTime: true,
    frames: [
      G('k_jump_00', 85, 'windup', { sx: 1.16, sy: 0.82 }),
      G('k_jump_02', 95, 'strike', { sx: 0.92, sy: 1.16 }),
      G('k_jump_03', 260, 'recover'),
    ],
    lunge: 28,
    hitbox: { x: -6, y: -165, w: 144, h: 165 },
    arc: { x: 34, y: -68, rx: 72, ry: 108, from: 90, to: -95, width: 28, color: 0xffffff, mid: 0xffe688, glow: 0xffb336 },
    knock: { x: 40, y: -640 },
    airKnock: { x: 30, y: -500 },
    hitStop: 82, shake: 0.008, shakeTime: 105, style: 22, pitch: 1.32, speedLines: true,
    windowOpen: 165, cancelAt: 210, next: 'swipe1',
  },
  // Branch after Hit 2 (pause then tap): TAIL ROUND TRIP!
  // Spinning tail-whirl cartwheel on front paws (2 hits), then lands cleanly.
  roundtrip: {
    label: 'Tail Round Trip',
    multi: true,
    frames: [
      G('k_spin_01', 50, 'windup', { sx: 1.10, sy: 0.88 }),
      G('k_spin_02', 110, 'strike', {
        hit: { knock: { x: 48, y: -140 }, airKnock: { x: 35, y: -320 }, hitStop: 44 } }),
      G('k_spin_03', 45, 'recover'),
      G('k_spin_04', 120, 'strike', {
        hit: { knock: { x: 145, y: -430 }, airKnock: { x: 95, y: -440 }, hitStop: 74, heavy: true } }),
      G('kt_swipe_g_04', 165, 'recover'),
    ],
    lunge: 72,
    hitbox: { x: -95, y: -128, w: 230, h: 128 },
    arc: { x: 8, y: -56, rx: 102, ry: 72, from: -210, to: 155, width: 28, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 145, y: -410 },
    airKnock: { x: 95, y: -420 },
    hitStop: 68, shake: 0.007, shakeTime: 90, style: 24, pitch: 1.18, speedLines: true,
    windowOpen: 335, cancelAt: 375, next: 'swipe3', branch: 'zoomies',
  },
  // Claw Wave (DMC "Drive"): pause then tap after Million Finisher, OR release a medium (~0.6s) ground Swipe hold!
  // Sends a glowing golden crescent wave skimming along the ground hitting enemies at range.
  clawwave: {
    label: 'Claw Wave',
    clawWave: true,
    frames: [
      G('k_jump_00', 135, 'windup', { sx: 1.12, sy: 0.86 }),
      G('kt_swipe_g_03', 90, 'strike', { sx: 1.18, sy: 0.88 }),
      G('kt_swipe_g_04', 210, 'recover'),
    ],
    lunge: 32,
    lungeOnStrike: true,
    hitbox: { x: 10, y: -120, w: 148, h: 118 },
    arc: { x: 34, y: -52, rx: 118, ry: 88, from: -115, to: 65, width: 30, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 220, y: -230 },
    airKnock: { x: 180, y: -280 },
    hitStop: 72, shake: 0.008, shakeTime: 110, style: 26, pitch: 0.88, heavy: true, speedLines: true,
    windowOpen: 245, cancelAt: 285, next: 'swipe1',
  },
  // Aerial Rave 1-4: 4-hit mid-air claw combo, always airborne, keeping juggled enemies floating!
  air1: {
    label: 'Aerial Rave 1',
    air: true,
    frames: [
      G('kt_swipe_a_00', 44, 'windup', { angle: -6, sx: 1.06, sy: 0.94 }),
      G('kt_swipe_a_03', 58, 'strike', { angle: 6, sx: 1.12, sy: 0.91 }),
      G('kt_swipe_a_04', 120, 'recover', { angle: 2 }),
    ],
    hitbox: { x: -4, y: -126, w: 156, h: 132 },
    arc: { x: 32, y: -48, rx: 88, ry: 64, from: -85, to: 52, width: 24, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 65, y: -300 },
    airKnock: { x: 24, y: -270 },
    hitStop: 48, shake: 0.004, shakeTime: 55, style: 13, pitch: 1.12,
    windowOpen: 72, cancelAt: 102, next: 'air2',
  },
  air2: {
    label: 'Aerial Rave 2',
    air: true,
    frames: [
      G('kt_swipe_a_00', 44, 'windup', { angle: -10, sx: 1.04, sy: 0.96 }),
      G('kt_swipe_a_03', 54, 'strike', { angle: -8, sx: 1.10, sy: 0.94 }),
      G('kt_swipe_a_04', 115, 'recover', { angle: 0 }),
    ],
    hitbox: { x: -4, y: -134, w: 158, h: 138 },
    arc: { x: 30, y: -56, rx: 84, ry: 82, from: 70, to: -85, width: 24, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 60, y: -340 },
    airKnock: { x: 24, y: -275 },
    hitStop: 50, shake: 0.004, shakeTime: 60, style: 15, pitch: 1.22,
    windowOpen: 74, cancelAt: 104, next: 'air3_rave',
  },
  air3_rave: {
    label: 'Aerial Rave 3',
    air: true,
    frames: [
      G('k_jump_03', 46, 'windup', { angle: -12, sx: 0.96, sy: 1.08 }),
      G('kt_swipe_a_03', 58, 'strike', { angle: -14, sx: 1.08, sy: 0.96 }),
      G('kt_swipe_a_04', 120, 'recover', { angle: -2 }),
    ],
    hitbox: { x: -8, y: -142, w: 164, h: 144 },
    arc: { x: 28, y: -62, rx: 86, ry: 96, from: 85, to: -105, width: 26, color: 0xffffff, mid: 0xffe688, glow: 0xffbc3b },
    knock: { x: 60, y: -360 },
    airKnock: { x: 26, y: -280 },
    hitStop: 56, shake: 0.005, shakeTime: 68, style: 17, pitch: 1.32,
    windowOpen: 78, cancelAt: 108, next: 'air4_rave',
  },
  air4_rave: {
    label: 'Aerial Rave 4',
    air: true,
    frames: [
      G('kt_swipe_a_00', 48, 'windup', { angle: -6, sx: 1.08, sy: 0.92 }),
      G('kt_swipe_a_03', 68, 'strike', { angle: 12, sx: 1.18, sy: 0.88 }),
      G('kt_swipe_a_04', 150, 'recover', { angle: 2 }),
    ],
    hitbox: { x: -12, y: -138, w: 176, h: 146 },
    arc: { x: 32, y: -48, rx: 104, ry: 88, from: -125, to: 75, width: 32, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 180, y: -260 },
    airKnock: { x: 90, y: -250 },
    hitStop: 88, shake: 0.009, shakeTime: 120, style: 24, pitch: 0.92, heavy: true, speedLines: true,
    windowOpen: 145, cancelAt: 175, next: 'air1',
  },
  // Pull down + Swipe in the air: METEOR POUNCE (Helm Breaker)!
  // Fast downward plunge -> explosive ground burst on landing!
  meteor: {
    label: 'Meteor Pounce',
    air: true,
    meteor: true,
    frames: [
      G('k_jump_03', 75, 'windup', { sx: 0.92, sy: 1.08 }),
      G('kt_swipe_a_03', 620, 'strike', { angle: 16, sx: 1.10, sy: 0.92 }),
    ],
    hitbox: { x: -24, y: -116, w: 168, h: 138 },
    arc: { x: 20, y: -36, rx: 72, ry: 96, from: -105, to: 75, width: 28, color: 0xffffff, mid: 0xffe688, glow: 0xffb336 },
    knock: { x: 120, y: 760 },
    airKnock: { x: 95, y: 860 },
    hitStop: 72, shake: 0.008, shakeTime: 100, style: 20, pitch: 0.9, speedLines: true,
    endHang: true,
    diveVy: 1060,
    windowOpen: 500, cancelAt: 550, next: 'swipe1',
  },
  // Automatic ground impact burst when Meteor Pounce hits the floor!
  meteor_burst: {
    label: 'Meteor Pounce',
    frames: [
      G('kt_swipe_g_03', 105, 'strike', { sx: 1.22, sy: 0.80 }),
      G('kt_swipe_g_04', 250, 'recover'),
    ],
    lunge: 0,
    hitbox: { x: -115, y: -118, w: 250, h: 124 },
    arc: { x: 10, y: -24, rx: 118, ry: 44, from: -175, to: -5, width: 32, color: 0xffffff, mid: 0xffe688, glow: 0xffb336, double: true },
    knock: { x: 160, y: -340 },
    airKnock: { x: 110, y: 820 },
    hitStop: 105, shake: 0.013, shakeTime: 165, style: 26, pitch: 0.78, heavy: true, speedLines: true,
    windowOpen: 210, cancelAt: 245, next: 'swipe1',
  },
};

export const COMBO = {
  groundStart: 'swipe1',
  airStart: 'air1',
  niceAfter: 110,
  chainWindow: 240,
  branchWindow: 650,
  niceHitStopBonus: 20,
  niceStyleBonus: 1.3,
  chargeTime: 400,      // short hold -> Sky Launcher
  powerStage1: 480,     // 3 visible power-charge stages (~1.2s total, forgiving for kids)
  powerStage2: 840,
  powerStage3: 1180,
  groundMoveMul: 0.15,
  airMoveMul: 0.55,
  hangGravityMul: 0.28, // buoyant gravity arc: small rise on hit, gentle drift down between hits
  hangLift: -155,       // lively upward pop per aerial hit
  maxHangs: 9,
};

export const STYLE = {
  ranks: [
    { word: 'Nice!', at: 0, color: '#9ee6ff' },
    { word: 'Cool!', at: 45, color: '#9ff0a8' },
    { word: 'Fluffy!', at: 100, color: '#ffe066' },
    { word: 'Purr-fect!', at: 165, color: '#ff9f68' },
    { word: 'Super Paddy!!', at: 240, color: '#ff73c6' },
  ],
  max: 340,
  decayDelay: 1200,
  decayPerSec: 48,
  dropAfter: 3200,
  varietyBonus: 1.25,
  repeatPenalty: 0.35,
  repeatDrop: 12,
  airBonus: 1.35,
};
