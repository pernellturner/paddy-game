/**
 * Paddy's puppet ("cut-out rig").
 *
 * His standing picture is cut into pieces by scripts/make-rig.py: a bendy
 * body, a bendy tail, his head and three pieces per leg. This file puts the
 * pieces back together every frame from a "pose" (how bent his back is, where
 * each paw is, and so on) so he can run, jump and swipe smoothly at full frame
 * rate. All the pixels are Paddy's own art; nothing is redrawn.
 *
 * Units: "source pixels" of the original 212x146 picture. The whole rig is
 * then scaled to his normal on-screen size (MOVE.spriteScale).
 */

const TAU = Math.PI * 2;

// The source pixel that sits on Paddy's foot point (his physics position).
export const ANCHOR = { x: 128, y: 145 };
// The body is drawn as a bendy strip along this centre line.
export const SPINE = { x0: 36, x1: 212, cy: 74, pivotX: 120, half: 88, points: 25 };
// Rearing up turns him around his hips instead of his middle.
const HIP = { x: 88, y: 74 };
// Draw order, back to front.
const LEG_ORDER_BACK = ['ff', 'fh'];
const LEG_ORDER_FRONT = ['nh', 'nf'];
const TAIL_SEGMENTS = 9;

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(a) {
  return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
}

function smoothstep(x, a, b) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// The back as a chain of bones from tail root to neck. Besides the even
// curve of the whole back ("bend"), three parts can move on their own:
//   arch  - the loins hump up (+) or sag (-), like a cat bunching up
//   hip   - the hips and rump tuck under (+) or swing up and back (-)
//   chest - the chest and shoulders dip (+) or lift (-)
// With all three at zero this is exactly the old smooth arc, so the walk and
// idle look the same as before.
const CHAIN = { lo: -60, hi: 280, step: 2 };

/** The bendy back: where any point of the body ends up for a given pose. */
export class Spine {
  constructor() {
    const n = Math.round((CHAIN.hi - CHAIN.lo) / CHAIN.step) + 1;
    this.tx = new Float64Array(n);
    this.ty = new Float64Array(n);
    this.set({ x: 0, y: 0, pitch: 0, bend: 0, stretch: 1, rear: 0 });
  }

  _extra(sx) {
    return this.arch * (smoothstep(sx, 45, 150) - 0.5)
      + this.chest * smoothstep(sx, 125, 170)
      - this.hip * (1 - smoothstep(sx, 70, 118));
  }

  set(R) {
    this.p = R.pitch + (R.rear || 0);
    this.k = R.bend / SPINE.half;
    this.st = R.stretch;
    this.arch = R.arch || 0;
    this.chest = R.chest || 0;
    this.hip = R.hip || 0;
    this.chain = Math.abs(this.arch) + Math.abs(this.chest) + Math.abs(this.hip) > 1e-6;
    if (this.chain) this.e0 = this._extra(SPINE.pivotX);
    // Centre of the back (local units, origin = foot point)
    let cx = SPINE.pivotX - ANCHOR.x;
    let cy = SPINE.cy - ANCHOR.y;
    if (R.rear) {
      // rotate the centre around the hips
      const hx = HIP.x - ANCHOR.x;
      const hy = HIP.y - ANCHOR.y;
      const dx = cx - hx;
      const dy = cy - hy;
      const c = Math.cos(R.rear);
      const s = Math.sin(R.rear);
      cx = hx + dx * c - dy * s;
      cy = hy + dx * s + dy * c;
    }
    this.px = cx + R.x;
    this.py = cy + R.y;
    if (this.chain) this._build();
    return this;
  }

  // walk the chain out from the middle of the back in small steps
  _build() {
    const { lo, step } = CHAIN;
    const n = this.tx.length;
    const i0 = Math.round((SPINE.pivotX - lo) / step);
    const h = step * this.st;
    this.tx[i0] = this.px;
    this.ty[i0] = this.py;
    for (let i = i0 + 1; i < n; i++) {
      const a = this.angle(lo + (i - 0.5) * step);
      this.tx[i] = this.tx[i - 1] + Math.cos(a) * h;
      this.ty[i] = this.ty[i - 1] + Math.sin(a) * h;
    }
    for (let i = i0 - 1; i >= 0; i--) {
      const a = this.angle(lo + (i + 0.5) * step);
      this.tx[i] = this.tx[i + 1] - Math.cos(a) * h;
      this.ty[i] = this.ty[i + 1] - Math.sin(a) * h;
    }
  }

  angle(sx) {
    const a = this.p + this.k * (sx - SPINE.pivotX) * this.st;
    return this.chain ? a + this._extra(sx) - this.e0 : a;
  }

  /** Point on the centre line above source x. */
  point(sx) {
    if (this.chain) {
      const f = Math.max(0, Math.min(this.tx.length - 1.0001, (sx - CHAIN.lo) / CHAIN.step));
      const i = Math.floor(f);
      const t = f - i;
      return [lerp(this.tx[i], this.tx[i + 1], t), lerp(this.ty[i], this.ty[i + 1], t)];
    }
    const d = (sx - SPINE.pivotX) * this.st;
    const k = this.k;
    let ix;
    let iy;
    if (Math.abs(k) < 1e-6) {
      ix = d * Math.cos(this.p);
      iy = d * Math.sin(this.p);
    } else {
      const a1 = this.p + k * d;
      ix = (Math.sin(a1) - Math.sin(this.p)) / k;
      iy = -(Math.cos(a1) - Math.cos(this.p)) / k;
    }
    return [this.px + ix, this.py + iy];
  }

  /** Where a source pixel (sx, sy) of the body ends up. */
  map(sx, sy) {
    const [x, y] = this.point(sx);
    const a = this.angle(sx);
    const off = sy - SPINE.cy;
    return [x - Math.sin(a) * off, y + Math.cos(a) * off];
  }
}

/** One leg's fixed measurements (from the art). */
class LegInfo {
  constructor(name, j) {
    this.name = name;
    const L = (p) => [p[0] - ANCHOR.x, p[1] - ANCHOR.y];
    this.srcTop = j.top;
    this.top = L(j.top);
    this.knee = L(j.knee);
    this.ankle = L(j.ankle);
    this.toe = L(j.toe);
    const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
    this.l1 = len(this.top, this.knee);
    this.l2 = len(this.knee, this.ankle);
    this.l3 = len(this.ankle, this.toe);
    this.w1 = ang(this.top, this.knee);
    this.w2 = ang(this.knee, this.ankle);
    this.w3 = ang(this.ankle, this.toe);
    this.reach = this.l1 + this.l2;
    this.front = name[1] === 'f';
  }
}

/**
 * Two-bone reach: the upper and lower leg angles (world) that put the ankle
 * on the target, with the joint bending backwards like a cat's.
 */
export function solveTwoBone(hip, target, l1, l2, backX, backY) {
  let dx = target[0] - hip[0];
  let dy = target[1] - hip[1];
  let d = Math.hypot(dx, dy);
  const maxD = l1 + l2 - 0.05;
  const minD = Math.abs(l1 - l2) + 0.05;
  const over = d - maxD;
  if (d < 1e-6) {
    dx = 0;
    dy = 1;
    d = minD;
  }
  const dc = Math.max(minD, Math.min(maxD, d));
  const phi = Math.atan2(dy, dx);
  const cosA = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc);
  const alpha = Math.acos(Math.max(-1, Math.min(1, cosA)));
  // pick the solution whose knee points "back"
  const kA = [Math.cos(phi + alpha), Math.sin(phi + alpha)];
  const kB = [Math.cos(phi - alpha), Math.sin(phi - alpha)];
  const sA = kA[0] * backX + kA[1] * backY;
  const sB = kB[0] * backX + kB[1] * backY;
  const a1 = sA >= sB ? phi + alpha : phi - alpha;
  const kx = hip[0] + Math.cos(a1) * l1;
  const ky = hip[1] + Math.sin(a1) * l1;
  const ex = hip[0] + Math.cos(phi) * dc;
  const ey = hip[1] + Math.sin(phi) * dc;
  const a2 = Math.atan2(ey - ky, ex - kx);
  return { a1, a2, over };
}

export class PaddyRig {
  constructor(scene, scale) {
    this.scene = scene;
    this.scale = scale;
    const meta = scene.cache.json.get('paddyRigMeta');
    this.meta = meta;
    const tex = scene.textures.get('paddyRig');
    for (const [k, f] of Object.entries(meta.frames)) {
      if (!tex.has(k)) tex.add(k, 0, f.x, f.y, f.w, f.h);
    }
    this.spine = new Spine();
    this.legs = {};
    for (const [name, j] of Object.entries(meta.legs)) this.legs[name] = new LegInfo(name, j);

    this.root = scene.add.container(0, 0);
    this.root.setDepth(25);

    const piece = (name) => {
      const f = meta.frames[name];
      const img = scene.add.image(0, 0, 'paddyRig', name);
      img.setOrigin((f.pivot[0] - f.src[0]) / f.w, (f.pivot[1] - f.src[1]) / f.h);
      this.root.add(img);
      return img;
    };
    // a leg piece inside a holder whose x axis runs along the bone
    const bonePiece = (name, rest) => {
      const img = piece(name);
      this.root.remove(img);
      img.rotation = -rest;
      const h = scene.add.container(0, 0, [img]);
      this.root.add(h);
      return h;
    };
    this.legStretch = 1;
    this.legImgs = {};
    const addLeg = (n) => {
      const L = this.legs[n];
      this.legImgs[n] = { up: bonePiece(n + '_up', L.w1), lo: bonePiece(n + '_lo', L.w2), paw: bonePiece(n + '_paw', L.w3) };
    };
    LEG_ORDER_BACK.forEach(addLeg);

    // Tail: a bendy strip that follows a springy chain.
    this._initTail(scene);
    // Near legs sit just behind the body: his furry belly hangs over their tops.
    LEG_ORDER_FRONT.forEach(addLeg);
    // Body: a bendy strip along the spine.
    this.body = scene.add.rope(0, 0, 'paddyRig', 'body', SPINE.points, true);
    this.root.add(this.body);
    // nape patch that rides with the head so the neck never shows a gap
    this.collar = meta.frames.collar ? piece('collar') : null;
    this.head = piece('head');
    // Front-of-chest versions of the front legs' tops, shown while swiping.
    this.frontUp = {};
    for (const n of ['nf', 'ff']) {
      if (meta.frames[n + '_upF']) {
        this.frontUp[n] = bonePiece(n + '_upF', this.legs[n].w1);
        this.frontUp[n].setVisible(false);
      }
    }
    this.inFront = { nf: false, ff: false };

    // Springs for follow-through.
    this.headAng = 0;
    this.headVel = 0;
    this.lastRootX = null;
    this.lastRootY = null;
    this.rootVX = 0;
    this.rootVY = 0;
    this.rootAX = 0;
    this.rootAY = 0;
  }

  _initTail(scene) {
    const m = this.meta.tail;
    const line = m.line.slice();
    // extend the sampled line to the full strip length
    const total = m.length;
    const pts = [];
    const segLens = [];
    let acc = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const l = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
      segLens.push(l);
      acc += l;
    }
    const last = line[line.length - 1];
    const prev = line[line.length - 2];
    const extra = total - acc;
    const dirX = (last[0] - prev[0]) / segLens[segLens.length - 1];
    const dirY = (last[1] - prev[1]) / segLens[segLens.length - 1];
    line.push([last[0] + dirX * extra, last[1] + dirY * extra]);
    segLens.push(extra);
    const cum = [0];
    segLens.forEach((l) => cum.push(cum[cum.length - 1] + l));
    const at = (d) => {
      let i = 0;
      while (i < segLens.length - 1 && cum[i + 1] < d) i++;
      const t = segLens[i] > 0 ? (d - cum[i]) / segLens[i] : 0;
      return [lerp(line[i][0], line[i + 1][0], t), lerp(line[i][1], line[i + 1][1], t)];
    };
    const n = TAIL_SEGMENTS;
    for (let j = 0; j <= n; j++) pts.push(at((total * j) / n));
    this.tailSeg = total / n;
    this.tailBase = pts[0];
    this.tailRest = [];
    for (let j = 0; j < n; j++) {
      this.tailRest.push(Math.atan2(pts[j + 1][1] - pts[j][1], pts[j + 1][0] - pts[j][0]));
    }
    this.tailW = this.tailRest.slice();
    this.tailV = new Array(n).fill(0);
    this.tail = scene.add.rope(0, 0, 'paddyRig', 'tail', n + 1, true);
    this.root.add(this.tail);
  }

  /** Put the tail back to rest (after a teleport or a turn). */
  resetSprings(full = true) {
    if (full) this.tailInit = false;
    this.lastRootX = null;
  }

  /** Leg angles (relative to the back at the hip) that put the ankle at target. */
  solveLeg(name, target, pawWorld, spine) {
    const L = this.legs[name];
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    const th = spine.angle(L.srcTop[0]);
    // At full gallop the leg may stretch a little (up to legStretch) so the
    // paws can reach right out in front and kick right out behind.
    let ls = 1;
    if (this.legStretch > 1) {
      const d = Math.hypot(target[0] - hip[0], target[1] - hip[1]);
      ls = Math.max(1, Math.min(this.legStretch, d / ((L.l1 + L.l2) * 0.94)));
    }
    const r = solveTwoBone(hip, target, L.l1 * ls, L.l2 * ls, -Math.cos(th), -Math.sin(th));
    return { a1: r.a1 - th, a2: r.a2 - th, a3: pawWorld - th, over: r.over, ls };
  }

  /** Leg angles for an ankle offset from its resting spot, in body space. */
  legFromBody(name, dx, dy, paw, spine) {
    const L = this.legs[name];
    const th = spine.angle(L.srcTop[0]);
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    const rx = L.ankle[0] - L.top[0] + dx;
    const ry = L.ankle[1] - L.top[1] + dy;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const target = [hip[0] + rx * c - ry * s, hip[1] + rx * s + ry * c];
    return this.solveLeg(name, target, L.w3 + th + paw, spine);
  }

  /** Where a leg's toe would be on screen (local units) for given angles. */
  toeOf(name, ang, spine) {
    const L = this.legs[name];
    const th = spine.angle(L.srcTop[0]);
    const hip = spine.map(L.srcTop[0], L.srcTop[1]);
    const w1 = th + ang.a1;
    const w2 = th + ang.a2;
    const w3 = th + ang.a3;
    const ls = ang.ls || 1;
    const kx = hip[0] + Math.cos(w1) * L.l1 * ls;
    const ky = hip[1] + Math.sin(w1) * L.l1 * ls;
    const ax = kx + Math.cos(w2) * L.l2 * ls;
    const ay = ky + Math.sin(w2) * L.l2 * ls;
    return [ax + Math.cos(w3) * L.l3, ay + Math.sin(w3) * L.l3];
  }

  /**
   * Draw him.
   * R: resolved pose (x, y, pitch, bend, stretch, rear, head, tail, tailCurl,
   *    spin, sx, sy, legs{name:{a1,a2,a3}}, flip, headFlip, alpha)
   * world: { x, y, facing } where his feet are.
   */
  render(R, world, dt) {
    const spine = this.spine.set(R);
    const root = this.root;
    root.x = world.x;
    root.y = world.y;
    root.scaleX = this.scale * (R.sx || 1) * (R.flip == null ? world.facing : R.flip);
    root.scaleY = this.scale * (R.sy || 1);
    root.alpha = R.alpha == null ? 1 : R.alpha;

    // Whole-body spin (rolls, flips) around the middle of his back.
    const c0 = spine.point(SPINE.pivotX);
    const sc = Math.cos(R.spin || 0);
    const ss = Math.sin(R.spin || 0);
    const spin = R.spin || 0;
    const xf = (p) => {
      const dx = p[0] - c0[0];
      const dy = p[1] - c0[1];
      return [c0[0] + dx * sc - dy * ss, c0[1] + dx * ss + dy * sc];
    };

    // Body strip
    const bp = this.body.points;
    for (let i = 0; i < SPINE.points; i++) {
      const sx = SPINE.x0 + ((SPINE.x1 - SPINE.x0) * i) / (SPINE.points - 1);
      const p = xf(spine.point(sx));
      bp[i].x = p[0];
      bp[i].y = p[1];
    }
    this.body.dirty = true;

    // Head, with a little springy lag (and kept fairly level while running)
    const neckX = this.meta.head.pivot[0];
    const neckAng = spine.angle(neckX);
    const headTarget = neckAng * (1 - (R.headLevel == null ? 0.55 : R.headLevel)) + (R.head || 0);
    const step = Math.min(dt, 0.05);
    const k = 520;
    const cdamp = 2 * 0.75 * Math.sqrt(k);
    if (!this.tailInit) {
      this.headAng = headTarget;
      this.headVel = 0;
    }
    // vertical bounce nods the head a touch
    this.headVel += (k * (headTarget - this.headAng) - cdamp * this.headVel - this.rootAY * 0.00012) * step;
    this.headAng += this.headVel * step;
    const hp = xf(spine.map(neckX, this.meta.head.pivot[1]));
    this.head.x = hp[0];
    this.head.y = hp[1];
    this.head.rotation = this.headAng + spin;
    this.head.scaleX = R.headFlip ? -1 : 1;
    if (this.collar) {
      this.collar.x = hp[0];
      this.collar.y = hp[1];
      this.collar.rotation = this.head.rotation;
      this.collar.scaleX = this.head.scaleX;
    }

    // Legs
    for (const name of Object.keys(this.legs)) {
      const L = this.legs[name];
      const a = (R.legs && R.legs[name]) || { a1: L.w1, a2: L.w2, a3: L.w3 };
      const th = spine.angle(L.srcTop[0]);
      const hip = spine.map(L.srcTop[0], L.srcTop[1]);
      const w1 = th + a.a1;
      const w2 = th + a.a2;
      const w3 = th + a.a3;
      const ls = a.ls || 1;
      const kx = hip[0] + Math.cos(w1) * L.l1 * ls;
      const ky = hip[1] + Math.sin(w1) * L.l1 * ls;
      const ax = kx + Math.cos(w2) * L.l2 * ls;
      const ay = ky + Math.sin(w2) * L.l2 * ls;
      const im = this.legImgs[name];
      const front = !!(R.front && R.front[name]) && this.frontUp[name];
      if (front !== this.inFront[name] && this.frontUp[name]) this._setFront(name, front);
      const upImg = front ? this.frontUp[name] : im.up;
      let p = xf(hip);
      // each leg piece sits in a holder turned along the bone, so it can be
      // stretched lengthwise without skewing the fur
      upImg.setPosition(p[0], p[1]);
      upImg.rotation = w1 + spin;
      upImg.scaleX = ls;
      p = xf([kx, ky]);
      im.lo.setPosition(p[0], p[1]);
      im.lo.rotation = w2 + spin;
      im.lo.scaleX = ls;
      p = xf([ax, ay]);
      im.paw.setPosition(p[0], p[1]);
      im.paw.rotation = w3 + spin;
    }

    // Tail: springy chain hanging off the rump
    this._tail(R, spine, xf, spin, world, dt);
  }

  _tail(R, spine, xf, spin, world, dt) {
    const n = TAIL_SEGMENTS;
    const base = spine.map(this.tailBase[0], this.tailBase[1]);
    const baseAng = spine.angle(this.tailBase[0]) + spin + (R.tail || 0);
    const curl = R.tailCurl || 0;
    const b = xf(base);
    // How fast the rig itself is being shoved around (local units).
    const facing = world.facing || 1;
    const lx = (world.x / this.scale) * facing;
    const ly = world.y / this.scale;
    const gx = b[0] + lx;
    const gy = b[1] + ly;
    if (!this.tailInit) {
      for (let j = 0; j < n; j++) {
        this.tailW[j] = (j === 0 ? baseAng : this.tailW[j - 1]) + (j === 0 ? this.tailRest[0] : this.tailRest[j] - this.tailRest[j - 1]) + curl;
        this.tailV[j] = 0;
      }
      this.tailInit = true;
    }
    if (this.lastRootX === null || dt <= 0) {
      this.lastRootX = gx;
      this.lastRootY = gy;
      this.rootVX = 0;
      this.rootVY = 0;
      this.rootAX = 0;
      this.rootAY = 0;
    } else {
      const h = Math.min(dt, 0.05);
      const vx = (gx - this.lastRootX) / h;
      const vy = (gy - this.lastRootY) / h;
      // smoothed acceleration
      const ax = (vx - this.rootVX) / h;
      const ay = (vy - this.rootVY) / h;
      const f = Math.min(1, h * 20);
      this.rootAX += (ax - this.rootAX) * f;
      this.rootAY += (ay - this.rootAY) * f;
      this.rootVX = vx;
      this.rootVY = vy;
      this.lastRootX = gx;
      this.lastRootY = gy;
      const subs = Math.max(1, Math.ceil(h / (1 / 240)));
      const sh = h / subs;
      const accX = Math.max(-6000, Math.min(6000, this.rootAX));
      // the gallop's bounce is fast; let the tail ride it instead of ringing
      const accY = Math.max(-6000, Math.min(6000, this.rootAY)) * (R.tailBounce == null ? 1 : R.tailBounce);
      const dampK = R.tailDamp == null ? 0.55 : R.tailDamp;
      for (let s = 0; s < subs; s++) {
        for (let j = 0; j < n; j++) {
          const parent = j === 0 ? baseAng + this.tailRest[0] : this.tailW[j - 1] + (this.tailRest[j] - this.tailRest[j - 1]);
          const target = parent + curl * (0.6 + j * 0.12) + (R.tailWave ? R.tailWave * Math.sin(R.tailWavePhase - j * 0.55) : 0);
          const stiff = 900 * (1 - 0.55 * (j / n));
          const damp = 2 * dampK * Math.sqrt(stiff);
          const dx = Math.cos(this.tailW[j]);
          const dy = Math.sin(this.tailW[j]);
          // inertia: the tail lags behind when he speeds up, turns or lands
          const torque = (dx * accY - dy * accX) * 0.0016 * (0.6 + j / n);
          const err = wrapAngle(target - this.tailW[j]);
          this.tailV[j] += (stiff * err - damp * this.tailV[j] - torque) * sh;
          this.tailW[j] += this.tailV[j] * sh;
          // never fold back on itself
          const rel = wrapAngle(this.tailW[j] - parent);
          if (Math.abs(rel) > 1.1) {
            this.tailW[j] = parent + Math.sign(rel) * 1.1;
            this.tailV[j] *= 0.3;
          }
        }
      }
    }
    const tp = this.tail.points;
    let x = b[0];
    let y = b[1];
    tp[0].x = x;
    tp[0].y = y;
    for (let j = 0; j < n; j++) {
      x += Math.cos(this.tailW[j]) * this.tailSeg;
      y += Math.sin(this.tailW[j]) * this.tailSeg;
      tp[j + 1].x = x;
      tp[j + 1].y = y;
    }
    this.tail.dirty = true;
  }

  /** Move a front leg in front of his chest (while swiping) or back behind. */
  _setFront(name, on) {
    const im = this.legImgs[name];
    const fu = this.frontUp[name];
    this.inFront[name] = on;
    im.up.setVisible(!on);
    fu.setVisible(on);
    if (on) {
      this.root.bringToTop(fu);
      this.root.bringToTop(im.lo);
      this.root.bringToTop(im.paw);
    } else {
      // back to just behind the body
      this.root.moveBelow(im.lo, this.body);
      this.root.moveBelow(im.paw, this.body);
    }
  }

  /** A see-through copy of him right now (for dodge and lunge afterimages). */
  ghost(tint, alpha, life) {
    const scene = this.scene;
    // while a hand-drawn frame is standing in for the puppet (the swipe
    // drawings), the afterimage copies that drawing instead
    const d = this.ghostSource;
    if (d && d.visible) {
      const im = scene.add.image(d.x, d.y, d.texture.key, d.frame.name);
      im.setOrigin(d.originX, d.originY);
      im.setScale(d.scaleX, d.scaleY);
      im.setDepth(24);
      im.isPaddyLayer = true;
      im.setRotation(d.rotation);
      im.setFlipX(d.flipX);
      im.setTint(tint);
      im.setAlpha(alpha);
      scene.tweens.add({ targets: im, alpha: 0, duration: life, onComplete: () => im.destroy() });
      return im;
    }
    const src = this.root;
    const g = scene.add.container(src.x, src.y);
    g.setScale(src.scaleX, src.scaleY);
    g.setDepth(24);
    g.isPaddyLayer = true;
    const clone = (ch) => {
      let c;
      if (ch.type === 'Container') {
        c = scene.add.container(ch.x, ch.y);
        c.rotation = ch.rotation;
        c.scaleX = ch.scaleX;
        c.scaleY = ch.scaleY;
        for (const k of ch.list) c.add(clone(k));
        return c;
      }
      if (ch.type === 'Rope') {
        c = scene.add.rope(0, 0, ch.texture.key, ch.frame.name, ch.points.map((q) => ({ x: q.x, y: q.y })), true);
      } else {
        c = scene.add.image(ch.x, ch.y, ch.texture.key, ch.frame.name);
        c.setOrigin(ch.originX, ch.originY);
        c.rotation = ch.rotation;
        c.scaleX = ch.scaleX;
        c.scaleY = ch.scaleY;
      }
      if (c.setTint) c.setTint(tint);
      return c;
    };
    for (const ch of src.list) {
      if (!ch.visible) continue;
      g.add(clone(ch));
    }
    g.setAlpha(alpha);
    scene.tweens.add({ targets: g, alpha: 0, duration: life, onComplete: () => g.destroy() });
    return g;
  }

  setVisible(v) {
    this.root.setVisible(v);
  }

  destroy() {
    this.root.destroy();
  }
}
