# Paddy's Way Home — feel + combo test (branch `feel-combo`)

A clean restart of Paddy's Way Home. This branch has no history from the old game.
The live game on `main` is untouched.

Right now Paddy can run, jump, and do one front-paw swipe, on one quiet test level. No enemies or other forms.

## Play

Open `index.html` through any static file server (needed for ES modules), or use the test link from a commit on this `fresh-start` branch:

`https://raw.githack.com/pernellturner/paddy-game/<commit-sha>/index.html`

On a phone, turn it sideways. A stick is on the left; Attack and Jump are on the right, close enough for one thumb. A light push on the stick (about 15–55% of the way out) is a walk; a firm push (60% and beyond) is a run. Push the stick down to crouch. On a keyboard: arrows or WASD to run, hold Shift to walk, Down or S to crouch, Space / Up / W to jump, X / J / Z to swipe. Tap jump again in the air for a double jump. Let go early for a shorter jump. You can jump from a crouch. A second tap of Attack during the swipe recovery queues one more swipe.

## Feel + combo test

- Movement: snappy run, coyote time, jump buffer, short/long jumps, heavier falls, hold down in the air to fast-fall, double jump.
- Dodge: keyboard C or L; on touch, a quick sideways flick of the stick (centre to edge in about 120ms). Ground roll, or a once-per-jump air dash.
- Swipe combo (one button, timing-based): tap on the beat for Paw Swipe -> Rising Rake -> Pounce Finisher. Tap, pause, tap = Twirl Swipe. Tap, tap, pause, tap = Paw Flurry. Too early taps don't count; too late starts over. In the air: Air Swipe -> Air Rake -> Spin Slam, with a little hang. Hold swipe until the ring fills and let go = Sky Launcher.
- Running (smoothness pass): the stick is analog, so speed blends continuously from a creep to a full run, with a dead zone, a backlash filter and light smoothing so thumb jitter can't stutter him. Soft-start acceleration, firm braking, a quick skid on reversals. Movement uses real frame time (no fixed 60Hz tick), so 30, 60 and 120Hz screens move him identically. He is drawn after the physics step, the camera eases with a time-based critically damped follow and leads in the running direction, and pixel snapping is off. Leg frames advance by distance travelled (no skating) and walk and run hand over mid-stride.
- Hit-freeze, screen shake, code-drawn slash arcs and sparks, combo counter with D/C/B/A/S style rank (top right).
- Timing numbers live in `src/config.js` (MOVES, COMBO, DODGE, TOUCH).

## What's in this folder

- `index.html` — page, layout, iPhone landscape / safe-area / rotate hint
- `src/main.js` — Phaser 3 game setup
- `src/config.js` — every movement and layout number, in one place
- `src/scenes/BootScene.js` — loads the Paddy spritesheet
- `src/scenes/TestLevel.js` — the test level, camera, collisions
- `src/player/Paddy.js` — run, jump, double jump, coyote time, jump buffer, drawing
- `src/player/Combat.js` — the timing-based combo system
- `src/player/Dodge.js` — dodge roll and air dash
- `src/fx/HitFx.js` — slash arcs, sparks, afterimages, dust
- `src/ui/StyleMeter.js` — combo counter and style rank
- `src/input/TouchControls.js` — virtual stick, jump and attack buttons, keyboard
- `src/targets/PracticeTarget.js` — stationary practice dummies that wobble when hit
- `src/audio/Sfx.js` — tiny synthesised swipe whoosh and hit thump, unlocked on first tap
- `lib/phaser.min.js` — Phaser 3.90.0, vendored so there is no CDN
- `assets/paddy/` — base Paddy art only (idle, run, jump / fall)
- `scripts/pack-sprites.py` — rebuilds the spritesheet from the individual PNGs

## Art

These are the same base Paddy frames the old game used (not Dante, Golden Fury, or any other costume). Idle, run and jump all come from the Kitti `k_` sheets so the face stays side-on:

- Idle: `k_spin_00`, with a light breathing scale (the older `idle_test_1` sheet had a different face angle)
- Walk: `kt_walk_00`, `01`, `02`, `04`, `05` (`03` is packed but skipped — it flips the tail and body angle)
- Run: `k_run_00`, `02`, `03`, `04`, `05`, `06` (`01` and `07` are packed but skipped — they bunch up and hitch against the long strides)
- Crouch: `k_jump_00` (the gather frame; there is no separate k_crouch sheet)
- Jump, apex, fall, land: `k_jump_00`–`05` (rise is 01–02, apex 03, fall 04, land 05)
- Swipe: processed `kt_m_airswipe` frames (same face and colour as the walk). On the ground they are planted on the hind feet, with the front paw carefully extended on the strike and a short forward lunge; in the air they keep a slight leap. A hit briefly freezes, shakes the screen, and plays a small synthesised whoosh and thump (only after the first tap, for iOS).

They are packed into `assets/paddy/paddy.png` plus `paddy.json`, with a shared foot origin so he does not wobble when the animation changes. Each source family is rescaled at pack time (idle stays 1, walk is slightly reduced, run is slightly enlarged) so the body matches one size, measured ear-tip to eye, not including the tail. Idle breathing and the landing squash always return to scale 1.

## Engine

Phaser 3, Arcade physics, plain ES modules. No build step. Tune feel in `src/config.js`.
