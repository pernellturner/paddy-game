import { GAME, WORLD, PLATFORMS, WALLS, MOVE, CAMERA, COMBO } from '../config.js';
import { PracticeTarget, overlaps } from '../targets/PracticeTarget.js';
import { Enemy } from '../enemies/Enemy.js';
import { Paddy } from '../player/Paddy.js';
import { InputState, hookKeyboard, mountTouchControls, gaitFromStick } from '../input/TouchControls.js';
import { Sfx, thump, chime , megaBoom } from '../audio/Sfx.js';
import { drawClawWave, hitSpark, dust, dodgeFlash, megaClawFx, shockwave } from '../fx/HitFx.js';
import { StyleMeter } from '../ui/StyleMeter.js';

export class TestLevel extends Phaser.Scene {
  constructor() {
    super('TestLevel');
  }

  create() {
    this.input.addPointer(3);
    this.physics.world.setBounds(0, 0, WORLD.width, WORLD.height);
    this.physics.world.gravity.y = MOVE.gravity;

    this.hideHud = new URLSearchParams(location.search).get('hud') === '0';
    this._drawBackdrop();
    this._buildGroundAndPlatforms();

    this.paddy = new Paddy(this, WORLD.spawnX, WORLD.spawnY);
    this.targets = [
      new PracticeTarget(this, 320, 'cushion'),
      new PracticeTarget(this, 445, 'straw'),
    ];
    this.enemies = [
      new Enemy(this, 1420, 'bulldog', 12),
      new Enemy(this, 1960, 'possum', 10),
    ];
    this.enemyAutoAI = true;
    this.hideHud = new URLSearchParams(location.search).get('hud') === '0';
    if (this.hideHud) {
      for (const id of ['touch-ui', 'style-meter', 'rotate', 'debug', 'debug-panel']) {
        const ui = document.getElementById(id);
        if (ui) ui.style.setProperty('display', 'none', 'important');
      }
    }

    this.physics.add.collider(this.paddy.sprite, this.ground);
    this.physics.add.collider(this.paddy.sprite, this.walls);
    this.projectiles = [];
    this.physics.add.collider(
      this.paddy.sprite,
      this.platforms,
      null,
      (player, platform) => {
        const body = player.body;
        return body.velocity.y >= 0 && body.bottom <= platform.body.top + 10;
      },
      this,
    );

    // The camera is driven by hand (see _updateCamera) so it can glide with
    // a steady, time-based ease and lead him in the direction he's running.
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
    this.cameras.main.setRoundPixels(false);
    this._snapCamera();
    // After the physics step: draw Paddy where his body ended up, then move
    // the camera, so both use the very same position.
    this.events.on('postupdate', (time, delta) => {
      this.paddy.syncView();
      this._updateCamera(Math.min(delta, 50) / 1000);
      this._enforceLayers();
    });
    // Enforce ordering again immediately before rendering, after tweens and hit-stop.
    this.game.events.on('prerender', this._enforceLayers, this);
    this.events.once('shutdown', () => this.game.events.off('prerender', this._enforceLayers, this));

    this.inputState = new InputState();
    hookKeyboard(this, this.inputState);
    this.inputState.getFacing = () => (this.paddy ? this.paddy.facing : 1);
    mountTouchControls(this.inputState);

    this._hitStopLeft = 0;
    this._frozenTargets = [];
    this._shakeUntil = 0;
    this.clock = 0; // game time; it stops while a hit freezes the action
    this.meter = new StyleMeter();
    this._lastRank = 0;
    this.events.on('target-landed', (t, bounced) => {
      dust(this, t.x, t.bottom, 0, bounced ? 6 : 4);
      if (!bounced) this.cameras.main.shake(60, 0.002);
    });
    this._exposeDebug();
  }

  _enforceLayers() {
    if (!this.paddy || !this.enemies) return;
    for (const e of this.enemies) {
      if (e.sprite.depth !== 8) e.sprite.setDepth(8);
      if (e.shadow && e.shadow.depth !== 5) e.shadow.setDepth(5);
      if (e.warn && e.warn.depth !== 10) e.warn.setDepth(10);
    }
    const a = this.paddy.anim;
    const layers = [this.paddy.view, a.rig.root, a.vg, a.vj, a.vs, a.returnFade,
      ...(a.vcImgs || []).map((o) => o.img),
      ...Object.values(a.va || {}).map((o) => o && o.img)];
    for (const o of layers) {
      if (!o) continue;
      if (o === a.returnFade && a.returnGround) {
        if (o.depth !== 24.8) o.setDepth(24.8);
        continue;
      }
      // Preserve the relative order of Paddy's original layers.
      if (o.depth < 20) o.setDepth(o.depth + 13);
      if (o.depth < 25) o.setDepth(25);
    }
    for (const o of this.children.list) {
      const tex = o.texture && o.texture.key;
      if (tex && tex.startsWith('en_') && o.depth !== 8) o.setDepth(8);
      if (o.isPaddyLayer && o.depth < 24) o.setDepth(24);
      if (this.hideHud && (o.type === 'Text' || o.type === 'BitmapText')) {
        if (o.visible) o.setVisible(false);
      }
    }
  }

  _snapCamera() {
    const cam = this.cameras.main;
    const s = this.paddy.sprite;
    this.lookAhead = 0;
    this.camVel = 0;
    this._camKickX = 0;
    this._camKickY = 0;
    this._chargeZoom = 1;
    this.camX = Phaser.Math.Clamp(s.x - GAME.width / 2, 0, WORLD.width - GAME.width);
    this.camAim = s.x - GAME.width / 2;
    cam.setScroll(this.camX, 0);
  }

  /**
   * Smooth-damp follow: critically damped, so it never overshoots, and it is
   * written in seconds so it looks identical at 30, 60 or 120 frames a second.
   * The view leads a little in the direction he is running.
   */
  _updateCamera(dt) {
    if (this.recordingCamera !== null && this.recordingCamera !== undefined) {
      this.camX = this.recordingCamera;
      this.camAim = this.recordingCamera;
      this.camVel = 0;
      this.cameras.main.setScroll(this.recordingCamera, 0);
      return;
    }
    if (dt <= 0) return;
    const s = this.paddy.sprite;
    const vx = s.body.velocity.x;
    const wantLead = Phaser.Math.Clamp(vx / MOVE.speed, -1, 1) * CAMERA.lookAhead;
    this.lookAhead += (wantLead - this.lookAhead) * (1 - Math.exp(-dt / CAMERA.lookAheadTime));
    // Dead zone: small moves (a swipe lunge, a shuffle) don't drag the view;
    // only the part of a move beyond it does, so the camera stays calm.
    const want = s.x + this.lookAhead - GAME.width / 2;
    const off = want - this.camAim;
    if (Math.abs(off) > CAMERA.deadZone) this.camAim += off - Math.sign(off) * CAMERA.deadZone;
    const target = Phaser.Math.Clamp(this.camAim, 0, WORLD.width - GAME.width);
    const omega = 2 / CAMERA.smoothTime;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.camX - target;
    const temp = (this.camVel + omega * change) * dt;
    this.camVel = (this.camVel - omega * temp) * decay;
    this.camX = target + (change + temp) * decay;
    const cam = this.cameras.main;
    // Decay directional hit camera kick smoothly back to 0
    const kDecay = Math.exp(-dt * 18);
    this._camKickX = (this._camKickX || 0) * kDecay;
    this._camKickY = (this._camKickY || 0) * kDecay;
    if (Math.abs(this._camKickX) < 0.08) this._camKickX = 0;
    if (Math.abs(this._camKickY) < 0.08) this._camKickY = 0;
    // Keep camera zoom steady at 1.0 (no charge zoom pop!) and scroll smoothly
    if (cam.zoom !== 1 && cam.zoom < 1.15) cam.setZoom(1);
    cam.setScroll(this.camX + this._camKickX, this._camKickY);
  }

  _drawBackdrop() {
    const g = this.add.graphics();
    const h = WORLD.height;
    const w = WORLD.width;
    // Smooth sky gradient (canvas texture, no banding).
    if (!this.textures.exists('sky')) {
      const tex = this.textures.createCanvas('sky', 2, h);
      const ctx = tex.getContext();
      const grd = ctx.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#6eb0d6');
      grd.addColorStop(0.55, '#b9dce8');
      grd.addColorStop(1, '#e8ecd2');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, 2, h);
      tex.refresh();
    }
    this.add.image(0, 0, 'sky').setOrigin(0, 0).setDisplaySize(w, h).setDepth(-3);

    // Distant hills, decorative only.
    g.fillStyle(0x6fa37a, 0.55);
    g.fillEllipse(400, WORLD.groundTop + 10, 700, 180);
    g.fillEllipse(1200, WORLD.groundTop + 20, 900, 200);
    g.fillStyle(0x5b8d68, 0.5);
    g.fillEllipse(2000, WORLD.groundTop + 16, 800, 190);
    g.fillEllipse(2700, WORLD.groundTop + 8, 640, 160);

    // Soft clouds.
    const cloud = (x, y, s) => {
      g.fillStyle(0xffffff, 0.55);
      g.fillEllipse(x, y, 90 * s, 36 * s);
      g.fillEllipse(x + 34 * s, y + 4 * s, 70 * s, 30 * s);
      g.fillEllipse(x - 30 * s, y + 6 * s, 64 * s, 26 * s);
    };
    cloud(260, 70, 1);
    cloud(780, 50, 0.8);
    cloud(1400, 80, 1.15);
    cloud(1980, 44, 0.9);
    cloud(2520, 72, 1);

    this.introTitle = this.add.text(180, 56, "Paddy's Way Home", {
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: '28px',
      color: '#f7f4ea',
      stroke: '#2c4c5c',
      strokeThickness: 4,
    }).setOrigin(0, 0).setDepth(1);

    this.introHelp = this.add.text(180, 90, 'Tap swipe to combo. Hold, let go to launch. Flick the stick to roll.', {
      fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#2c4c5c',
    }).setOrigin(0, 0).setDepth(1);

    if (this.hideHud) {
      this.introTitle.setVisible(false);
      this.introHelp.setVisible(false);
    }
    g.setDepth(-2);
  }

  _buildGroundAndPlatforms() {
    this.ground = this.physics.add.staticGroup();
    this.platforms = this.physics.add.staticGroup();
    this.walls = this.physics.add.staticGroup();

    const ground = this.add.rectangle(
      WORLD.width / 2,
      WORLD.groundTop + WORLD.groundDepth / 2,
      WORLD.width,
      WORLD.groundDepth,
      0x6b9a45,
    );
    this.physics.add.existing(ground, true);
    this.ground.add(ground);
    // Grass lip + dirt body (visual only).
    this.add.rectangle(
      WORLD.width / 2,
      WORLD.groundTop + 6,
      WORLD.width,
      12,
      0x7fb350,
    ).setDepth(0);
    this.add.rectangle(
      WORLD.width / 2,
      WORLD.groundTop + WORLD.groundDepth / 2 + 18,
      WORLD.width,
      WORLD.groundDepth - 24,
      0x8b5a3c,
    );

    for (const p of PLATFORMS) {
      const plat = this.add.rectangle(p.x + p.w / 2, p.y + p.h / 2, p.w, p.h, 0x7aa44e);
      plat.setStrokeStyle(2, 0x4e7530);
      this.physics.add.existing(plat, true);
      this.platforms.add(plat);
    }
    this.wallRects = [];
    for (const w of WALLS) {
      const wall = this.add.rectangle(w.x + w.w / 2, w.y + w.h / 2, w.w, w.h, 0x7d8a7e).setDepth(3);
      wall.setStrokeStyle(3, 0x4e5b50);
      // Grassy cap on top of the stone pillar so it fits the family-friendly meadow look
      this.add.rectangle(w.x + w.w / 2, w.y + 6, w.w + 4, 12, 0x7aa44e).setStrokeStyle(2, 0x4e7530).setDepth(3.1);
      this.physics.add.existing(wall, true);
      wall.body.setSize(w.w + 20, w.h);
      wall.body.setOffset(-10, 0);
      this.walls.add(wall);
      this.wallRects.push({ x: w.x - 10, y: w.y, w: w.w + 20, h: w.h });
    }
  }

  _exposeDebug() {
    const debug = new URLSearchParams(location.search).has('debug');
    this._debug = debug;
    if (debug) {
      this.physics.world.createDebugGraphic();
      this._hitboxGfx = this.add.graphics().setDepth(20);
    }
    window.__paddy = {
      getState: () => this.paddy.getState(),
      setPos: (x, y) => {
        this.paddy.sprite.setPosition(x, y);
        this.paddy.sprite.body.reset(x, y);
        this.paddy.sprite.body.setVelocity(0, 0);
        this.paddy.canDouble = true;
        this.paddy.djUntil = 0;
        this.paddy.squashUntil = 0;
        this.paddy.landingUntil = 0;
        this.paddy.variableJump = false;
        this.paddy.sprite.setAngle(0);
        this.paddy.visSX = 1;
        this.paddy.visSY = 1;
        this.paddy.gait = 'idle';
        this.paddy.combat.clear();
        this.paddy.combat.holdFrom = null;
        this.paddy.combat.pending = null;
        this.paddy.combat.lastKey = null;
        this.paddy.dodge.active = false;
        this._endHitStop();
        this.paddy._setCrouching(false);
        this.paddy.stridePhase = 0;
        this.paddy.accelNow = MOVE.startAccel;
        this._snapCamera();
      },
      startLog: () => { this._paddyLog = []; this._paddyLogging = true; },
      stopLog: () => { this._paddyLogging = false; return this._paddyLog || []; },
      isFlipX: () => this.paddy.sprite.flipX,
      zoom: (z) => this.cameras.main.setZoom(z), // close-up for animation checks
      world: { width: WORLD.width, height: WORLD.height, groundTop: WORLD.groundTop },
      platforms: PLATFORMS.slice(),
      camera: () => ({
        x: this.cameras.main.scrollX,
        y: this.cameras.main.scrollY,
      }),
      gaitFromStick,
      targets: () => this.targets.map((t) => t.debugState()),
      enemies: () => this.enemies.map((e) => e.debugState()),
      setAutoAI: (on) => { this.enemyAutoAI = !!on; },
      triggerEnemyAttack: (i, dir) => this.enemies[i] && this.enemies[i].triggerAttack(dir),
      resetEnemies: (xs) => {
        this.enemies.forEach((e, i) => e.reset(xs && xs[i] !== undefined ? xs[i] : e.homeX));
      },
      style: () => this.meter.state(),
      clock: () => this.clock,
      flicks: () => this.inputState.flickCount || 0,
      sfx: () => ({ unlocked: Sfx.unlocked, whoosh: Sfx.whooshCount, thump: Sfx.thumpCount }),
      hitStopLeft: () => this._hitStopLeft,
      isShaking: () => this.time.now < this._shakeUntil,
    };
  }

  _resolveHits() {
    const c = this.paddy.combat;
    if (c.state === 'hit' && c.key === 'dmc_stinger' && c.frameSpec && c.frameSpec.dash) {
      const f = this.paddy.facing;
      for (const e of this.enemies) {
        if (!e.alive || e.airborne || e.state === 'ko' || e.state === 'gone') continue;
        const ahead = (e.x - this.paddy.sprite.x) * f;
        if (ahead >= 0 && ahead <= 108.5) {
          c.strikeStingerOnContact();
          break;
        }
      }
    }
    const hb = this.paddy.getHitbox();
    if (!hb) return;
    const combat = this.paddy.combat;
    const move = combat.hitInfo();
    const dir = this.paddy.facing;
    const hitNow = [];
    for (const target of [...this.targets, ...this.enemies]) {
      const tb = target.getBounds();
      if (!tb || !overlaps(hb, tb)) continue;
      const res = target.hit(combat.serial, move, dir);
      if (!res) continue;
      hitNow.push(target);
      // Spark where the swipe and the target overlap.
      const x = (Math.max(hb.x, tb.x) + Math.min(hb.x + hb.w, tb.x + tb.w)) / 2;
      const y = (Math.max(hb.y, tb.y) + Math.min(hb.y + hb.h, tb.y + tb.h)) / 2;
      const kn = res.airborne ? (move.airKnock || move.knock) : move.knock;
      const sparkAng = kn && kn.y < -300 ? -38 : (kn && kn.y > 300 ? 55 : -10);
      if (move.mega) megaClawFx(this, x, y, dir, move.mega === 'full');
      hitSpark(this, x, y, dir, !!move.heavy, sparkAng);
      if (combat.move && combat.move.lungeSlam) combat.onLungeHit();
      const pts = move.style * (combat.nice ? COMBO.niceStyleBonus : 1);
      this.meter.addHit(this.clock, combat.key, pts, res.airborne);
    }
    if (!hitNow.length) return;
    if (move.mega) megaBoom(); else thump(!!move.heavy);
    const rank = this.meter.rank();
    if (rank > this._lastRank) chime();
    this._lastRank = rank;
    // Hit-freeze: everything that was hit (and Paddy) holds still for a beat.
    this._hitStopLeft = Math.max(this._hitStopLeft, move.hitStop);
    this._frozenTargets = hitNow;
    this.physics.world.pause();
    // Small directional camera kick along the blow vector (Dead Cells impact feel)
    const kn0 = move.air ? (move.airKnock || move.knock) : move.knock;
    this._camKickX = dir * (move.heavy ? 7.5 : 3.5);
    this._camKickY = kn0 && kn0.y < -300 ? -4.5 : (kn0 && kn0.y > 300 ? 7.0 : 0);
    if (move.heavy) this.cameras.main.shake(move.shakeTime, move.shake * 0.7);
    this._shakeUntil = this.time.now + move.shakeTime;
  }

  _endHitStop() {
    this._hitStopLeft = 0;
    for (const t of this._frozenTargets) t.jitter(false);
    this._frozenTargets = [];
    if (this.physics.world.isPaused) this.physics.world.resume();
  }

  _resolveEnemyAttacks() {
    const s = this.paddy.sprite;
    const pb = { x: s.x - 24, y: s.y - 54, w: 48, h: 54 };
    for (const e of this.enemies) {
      const ab = e.getAttackHitbox();
      if (!ab || !overlaps(pb, ab)) continue;
      if (this.paddy.isInvulnerable()) {
        if (!e.attackDodged) {
          e.attackDodged = true;
          dodgeFlash(this, s.x, s.y, this.paddy.facing);
          chime();
        }
      } else if (!e.attackHit) {
        e.attackHit = true;
        // Fair risk: getting caught while charging interrupts the charge!
        if (this.paddy.combat.state === 'charge') this.paddy.combat.cancel(this.clock);
        // Gentle family-friendly knockback nudge if caught without rolling
        s.body.setVelocityX(e.facing * 240);
        s.body.setVelocityY(-180);
        this.cameras.main.shake(70, 0.003);
      }
    }
  }

  /** Returns -1 if touching a wall on Paddy's left, +1 if on Paddy's right, else 0. */
  touchingWallDir(sprite) {
    const b = sprite.body;
    const px = sprite.x;
    const py = sprite.y;
    for (const w of (this.wallRects || [])) {
      if (py <= w.y + 10 || py - 70 >= w.y + w.h) continue;
      if (b.blocked.right || (px <= w.x + 8 && Math.abs((b.right) - w.x) <= 14)) return 1;
      if (b.blocked.left || (px >= w.x + w.w - 8 && Math.abs((b.left) - (w.x + w.w)) <= 14)) return -1;
    }
    return 0;
  }

  /** Find a living enemy close beneath/beside Paddy for DMC Enemy Step. */
  findEnemyStepTarget(px, py) {
    let best = null;
    let bestD = 9999;
    for (const e of [...this.enemies, ...this.targets]) {
      const tb = e.getBounds && e.getBounds();
      if (!tb) continue;
      const dx = Math.abs(px - (tb.x + tb.w / 2));
      const inY = py >= tb.y - 52 && (py - 85) <= tb.y + tb.h + 18;
      if (dx <= 105 && inY && dx < bestD) {
        best = e;
        bestD = dx;
      }
    }
    return best;
  }

  onEnemyStep(target, px, py) {
    // Gentle springy boop on the enemy so it hovers right below Paddy for follow-up Aerial Rave!
    if (target.airborne !== undefined) {
      target.vy = target.airborne ? -255 : 0;
    }
    // Golden spring ring beneath Paddy's paws
    const ring = this.add.ellipse(px, py - 6, 58, 16, 0xffe87a, 0.72).setDepth(11.5);
    ring.setStrokeStyle(3, 0xffffff, 0.9);
    this.tweens.add({ targets: ring, scaleX: 1.9, scaleY: 1.5, alpha: 0, duration: 240, onComplete: () => ring.destroy() });
    chime();
    this.meter.addHit(this.clock, 'enemy_step', 18, true);
  }

  onWallKick(px, py) {
    const ring = this.add.ellipse(px, py - 24, 34, 48, 0xffe89a, 0.55).setDepth(11.5);
    this.tweens.add({ targets: ring, scaleX: 1.8, scaleY: 1.5, alpha: 0, duration: 220, onComplete: () => ring.destroy() });
    chime();
  }

  /** Spawn a glowing golden crescent Claw Wave (DMC "Drive") skimming along the ground! */
  spawnClawWave(x, y, dir) {
    const gfx = this.add.graphics().setDepth(11.8);
    const drawWave = (g, s = 1) => drawClawWave(g, s);
    drawWave(gfx, 1);
    gfx.setPosition(x, y - 52);
    gfx.setScale(dir, 1);
    shockwave(this, x, y);
    this.projectiles.push({
      gfx,
      x,
      y: y - 52,
      vx: dir * 420,
      dir,
      life: 1.2,
      dustT: 0,
      serial: 90000 + Math.floor(this.clock),
      hitIds: new Set(),
    });
  }

  _updateProjectiles(dt) {
    const move = {
      knock: { x: 210, y: -260 },
      airKnock: { x: 160, y: -320 },
      hitStop: 72,
      shake: 0.008,
      shakeTime: 110,
      heavy: true,
      style: 26,
    };
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.gfx.setPosition(p.x, p.y);
      p.dustT -= dt;
      if (p.dustT <= 0) {
        p.dustT = 0.045;
        dust(this, p.x - p.dir * 16, WORLD.groundTop, -p.dir, 2, 0xffe49e);
      }
      const hb = { x: p.x - 42, y: p.y - 54, w: 84, h: 108 };
      for (const target of [...this.targets, ...this.enemies]) {
        if (p.hitIds.has(target)) continue;
        const tb = target.getBounds && target.getBounds();
        if (!tb || !overlaps(hb, tb)) continue;
        const res = target.hit(p.serial, move, p.dir);
        if (!res) continue;
        p.hitIds.add(target);
        hitSpark(this, p.x, p.y, p.dir, true, -18);
        thump(true);
        this.meter.addHit(this.clock, 'clawwave_proj', 26, res.airborne);
        const rank = this.meter.rank();
        if (rank > this._lastRank) chime();
        this._lastRank = rank;
        this._hitStopLeft = Math.max(this._hitStopLeft, 68);
        this._frozenTargets.push(target);
        this.physics.world.pause();
        this._camKickX = p.dir * 6.5;
        this.cameras.main.shake(100, 0.006);
      }
      if (p.life < 0.18) p.gfx.setAlpha(Math.max(0, p.life / 0.18));
      if (p.life <= 0) {
        p.gfx.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  /** Keep grounded enemies visibly side-by-side with Paddy at paw's reach so hits stay 100% readable. */
  _separateEnemies(dt) {
    // Always keep grounded enemies separated from each other so they never overlap
    const minEnemyGap = 122;
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (!a.alive || a.airborne || a.state === 'ko' || a.state === 'gone') continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (!b.alive || b.airborne || b.state === 'ko' || b.state === 'gone') continue;
        const d = b.x - a.x;
        if (Math.abs(d) < minEnemyGap) {
          const sgn = d === 0 ? (i < j ? 1 : -1) : Math.sign(d);
          const push = (minEnemyGap - Math.abs(d)) * 0.55;
          a.x = Phaser.Math.Clamp(a.x - sgn * push, 50, WORLD.width - 50);
          b.x = Phaser.Math.Clamp(b.x + sgn * push, 50, WORLD.width - 50);
        }
      }
    }
    const P = this.paddy;
    if (P.dodge.active) return;
    if (P.combat.active && P.combat.move && P.combat.move.zigzag) return;
    const px = P.sprite.x;
    if (!P.sprite.body.onFloor()) return;
    for (const e of this.enemies) {
      if (!e.alive || e.airborne || e.state === 'ko' || e.state === 'gone') continue;
      const dx = e.x - px;
      const c = P.combat;
      if (c.state === 'hit' && c.key === 'dmc_stinger' && e.lastSerial !== c.serial
          && dx * P.facing >= 0) {
        // Before the slam connects, Paddy closes in without shoving the enemy.
        // Only Paddy is limited here; the enemy stays planted until the hit.
        const approachGap = 108;
        if (dx * P.facing < approachGap) {
          P.sprite.x = e.x - P.facing * approachGap;
          P.sprite.body.reset(P.sprite.x, P.sprite.y);
        }
        continue;
      }
      // Let the Stinger's knockback carry the enemy away instead of jumping it at impact.
      const minGap = c.state === 'hit' && c.key === 'dmc_stinger' && e.lastSerial === c.serial ? 108 : 146;
      if (Math.abs(dx) < minGap) {
        const pushDir = (P.combat.active ? P.facing : (Math.sign(dx) || P.facing || 1));
        let nextEx = Phaser.Math.Clamp(px + pushDir * minGap, 50, WORLD.width - 50);
        // Never push an enemy through a solid wall; if blocked, nudge Paddy back instead
        let blocked = false;
        for (const w of (WALLS || [])) {
          const halfW = e.w * 0.55;
          if (e.x < w.x + w.w / 2 && nextEx > w.x - halfW) { nextEx = w.x - halfW; blocked = true; }
          else if (e.x >= w.x + w.w / 2 && nextEx < w.x + w.w + halfW) { nextEx = w.x + w.w + halfW; blocked = true; }
        }
        e.x = nextEx;
        if (blocked) {
          P.sprite.x = e.x - pushDir * minGap;
          P.sprite.body.reset(P.sprite.x, P.sprite.y);
        }
      }
    }
  }

  _drawHitbox() {
    if (!this._hitboxGfx) return;
    this._hitboxGfx.clear();
    const hb = this.paddy.getHitbox();
    if (!hb) return;
    this._hitboxGfx.lineStyle(2, 0xff4d4d, 0.95);
    this._hitboxGfx.fillStyle(0xff4d4d, 0.22);
    this._hitboxGfx.fillRect(hb.x, hb.y, hb.w, hb.h);
    this._hitboxGfx.strokeRect(hb.x, hb.y, hb.w, hb.h);
  }

  _log(extra) {
    if (!this._paddyLogging) return;
    const s = this.paddy.getState();
    s.t = this.clock;
    Object.assign(s, extra);
    this._paddyLog.push(s);
  }

  update(time, delta) {
    if (!this.paddy) return;
    this.inputState.sync();
    if (this._hitStopLeft > 0) {
      this._hitStopLeft -= delta;
      this.paddy.combat.frozen += delta;
      for (const t of this._frozenTargets) {
        t.jitter(true);
        if (t.flashLeft > 0) {
          t.flashLeft -= delta;
          if (t.flashLeft <= 0 && t.sprite) t.sprite.clearTint();
        }
      }
      if (this._hitStopLeft <= 0) this._endHitStop();
      this._drawHitbox();
      this._log({ hitStop: true });
      return;
    }
    const step = Math.min(delta, 50);
    this.clock += step;
    const dt = step / 1000;
    this.paddy.update(this.clock, step, this.inputState);
    for (const t of this.targets) t.update(dt);
    const px = this.paddy.sprite.x;
    for (const e of this.enemies) e.update(dt, px, this._autoEnemyAI);
    this._resolveHits();
    this._updateProjectiles(dt);
    this._separateEnemies(dt);
    this._resolveEnemyAttacks();
    this._enforceLayers();
    this.meter.update(this.clock, dt);
    this._drawHitbox();
    this._log({});

    if (this.paddy.sprite.y > WORLD.height + 80) {
      this.paddy.sprite.setPosition(WORLD.spawnX, WORLD.spawnY);
      this.paddy.sprite.body.setVelocity(0, 0);
    }
  }
}
