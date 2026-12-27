// Code-drawn hit effects: Dead Cells-style swept crescent slash arcs,
// directional hit sparks, afterimages, dust, shockwave, star KO poof.
// Everything is eased and fades cleanly so the screen stays crisp.

const DEG = Math.PI / 180;

/**
 * Dead Cells-style swept crescent slash arc:
 * - Supports elliptical shapes (rx, ry) or circular (r) so every move has its
 *   own unmistakable silhouette (wide horizontal, tall upward, full 360 ring,
 *   downward aerial arc).
 * - Warm white-gold palette (amber-gold outer glow, bright gold body, crisp
 *   white-cream leading edge).
 * - Fast whip-in (45ms) followed by tail peel-away + smooth fade (155ms).
 */
export function slashArc(scene, x, y, dir, arc) {
  const g = scene.add.graphics().setDepth(13);
  const rx = arc.rx || arc.r || 78;
  const ry = arc.ry || arc.r || 78;
  const w = arc.width || 22;
  const glowCol = arc.glow ?? 0xffc648;
  const midCol = arc.mid ?? 0xffe88c;
  const coreCol = arc.color ?? 0xfffef4;
  const tilt = (arc.tilt || 0) * DEG * dir;
  const state = { head: 0, tail: 0, fade: 1, grow: 1 };

  const draw = () => {
    g.clear();
    if (state.fade <= 0.01) return;
    const span = arc.to - arc.from;
    const a0 = arc.from + span * state.tail;
    const a1 = arc.from + span * state.head;
    if (Math.abs(a1 - a0) < 2) return;

    const sx = rx * state.grow;
    const sy = ry * state.grow;
    const layers = arc.double ? [[sx, sy, w], [sx * 0.78, sy * 0.78, w * 0.65]] : [[sx, sy, w]];
    for (const [lrx, lry, lw] of layers) {
      // 1. Warm gold outer glow
      sweptCrescent(g, x, y, dir, lrx, lry, a0, a1, lw * 1.75, tilt, glowCol, 0.34 * state.fade);
      // 2. Bright warm-gold blade body
      sweptCrescent(g, x, y, dir, lrx, lry, a0, a1, lw * 1.05, tilt, midCol, 0.84 * state.fade);
      // 3. Crisp white-cream leading edge
      sweptCrescent(g, x, y, dir, lrx, lry, a0 + (a1 - a0) * 0.14, a1, lw * 0.56, tilt, coreCol, 0.98 * state.fade);
    }
  };

  // Phase 1: fast whip-in of the leading edge
  scene.tweens.add({
    targets: state,
    head: 1,
    tail: 0.12,
    duration: 48,
    ease: 'Cubic.easeOut',
    onUpdate: draw,
    onComplete: () => {
      // Phase 2: tail peels forward as the crescent expands slightly & fades out
      scene.tweens.add({
        targets: state,
        tail: 0.88,
        fade: 0,
        grow: 1.07,
        duration: arc.double ? 185 : 150,
        ease: 'Quad.easeOut',
        onUpdate: draw,
        onComplete: () => g.destroy(),
      });
    },
  });
  draw();
}

// Tapered elliptical crescent: razor-sharp at both tips, widest near the leading belly.
function sweptCrescent(g, cx, cy, dir, rx, ry, fromDeg, toDeg, width, tiltRad, color, alpha) {
  if (alpha <= 0.01) return;
  const steps = 22;
  const outer = [];
  const inner = [];
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);

  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const a = (fromDeg + (toDeg - fromDeg) * u) * DEG;
    // Asymmetric blade profile: smooth taper from tail, full belly at u~0.72, razor tip at u=1
    const bell = Math.pow(Math.sin(u * Math.PI), 0.72) * (0.45 + 0.55 * u);
    const thick = width * bell;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Outer ellipse point in local facing space
    const ox0 = ca * rx * dir;
    const oy0 = sa * ry;
    // Inner point pulled inward along radial normal
    const ix0 = ca * Math.max(4, rx - thick) * dir;
    const iy0 = sa * Math.max(4, ry - thick * (ry / Math.max(rx, 1) * 0.7 + 0.3));
    // Apply optional tilt
    outer.push({ x: cx + ox0 * ct - oy0 * st, y: cy + ox0 * st + oy0 * ct });
    inner.push({ x: cx + ix0 * ct - iy0 * st, y: cy + ix0 * st + iy0 * ct });
  }
  g.fillStyle(color, alpha);
  g.beginPath();
  g.moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i += 1) g.lineTo(outer[i].x, outer[i].y);
  for (let i = inner.length - 1; i >= 0; i -= 1) g.lineTo(inner[i].x, inner[i].y);
  g.closePath();
  g.fillPath();
}

/**
 * Directional Dead Cells hit sparks: sharp warm white-gold streaks shooting
 * along the knockback vector, plus a tiny crisp 2-frame impact cross.
 */
export function hitSpark(scene, x, y, dir, heavy = false, angleDeg = -8) {
  const g = scene.add.graphics().setDepth(14);
  const baseAng = (dir >= 0 ? angleDeg : 180 - angleDeg) * DEG;
  const count = heavy ? 8 : 5;
  const sparks = [];
  for (let i = 0; i < count; i += 1) {
    const spread = ((i / Math.max(1, count - 1)) - 0.5) * (heavy ? 1.15 : 0.85) + (Math.random() - 0.5) * 0.2;
    sparks.push({
      ang: baseAng + spread,
      speed: (heavy ? 52 : 36) + Math.random() * (heavy ? 36 : 22),
      len: (heavy ? 24 : 16) + Math.random() * 10,
      w: heavy ? 3.2 : 2.3,
      gold: i % 2 === 1,
    });
  }
  const state = { t: 0 };
  const draw = () => {
    g.clear();
    const t = state.t;
    const a = Math.max(0, 1 - t);
    // Tiny crisp 2-frame impact cross (fades fast in first 35% of life)
    if (t < 0.35) {
      const ca = (1 - t / 0.35);
      const cr = (heavy ? 18 : 12) * (0.6 + t);
      g.lineStyle(heavy ? 3.5 : 2.5, 0xfffef4, 0.95 * ca);
      g.lineBetween(x - cr, y, x + cr, y);
      g.lineBetween(x, y - cr * 0.75, x, y + cr * 0.75);
      g.fillStyle(0xffe788, 0.85 * ca);
      g.fillCircle(x, y, (heavy ? 6 : 4) * ca);
    }
    // Directional flying spark streaks
    for (const sp of sparks) {
      const dist = sp.speed * (1 - Math.pow(1 - t, 2.2));
      const curLen = sp.len * (1 - t * 0.78);
      const x0 = x + Math.cos(sp.ang) * dist;
      const y0 = y + Math.sin(sp.ang) * dist;
      const x1 = x0 + Math.cos(sp.ang) * curLen;
      const y1 = y0 + Math.sin(sp.ang) * curLen;
      g.lineStyle(sp.w * (1 - t * 0.5), sp.gold ? 0xffd25a : 0xfffef4, a);
      g.lineBetween(x0, y0, x1, y1);
    }
  };
  scene.tweens.add({
    targets: state,
    t: 1,
    duration: heavy ? 220 : 160,
    ease: 'Quad.easeOut',
    onUpdate: draw,
    onComplete: () => g.destroy(),
  });
  draw();
}

/** A see-through copy of a sprite that fades away (subtle motion trail on fast moves). */
export function afterimage(scene, view, tint = 0xbfe8ff, alpha = 0.38, life = 140) {
  if (view && view.ghost) return view.ghost(tint, alpha, life);
  const img = scene.add.image(view.x, view.y, view.texture.key, view.frame.name);
  img.setOrigin(view.originX, view.originY);
  img.setScale(view.scaleX, view.scaleY);
  img.setAngle(view.angle);
  img.setFlipX(view.flipX);
  img.setTintFill(tint);
  img.setAlpha(alpha);
  img.setDepth(view.depth - 1);
  scene.tweens.add({
    targets: img,
    alpha: 0,
    duration: life,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy(),
  });
}

/** Small dust puffs at the feet on lunges & landings. dir pushes them backwards. */
export function dust(scene, x, y, dir = 0, count = 4, color = 0xe8d9be) {
  for (let i = 0; i < count; i += 1) {
    const c = scene.add.circle(x + (Math.random() - 0.5) * 14, y - 4, 3 + Math.random() * 3.5, color, 0.78);
    c.setDepth(9);
    scene.tweens.add({
      targets: c,
      x: c.x - dir * (14 + Math.random() * 22) + (Math.random() - 0.5) * 10,
      y: c.y - (5 + Math.random() * 12),
      alpha: 0,
      scale: 1.75,
      duration: 240 + Math.random() * 90,
      ease: 'Cubic.easeOut',
      onComplete: () => c.destroy(),
    });
  }
}

/** The glow ring while the swipe is held for a launcher. */
export class ChargeRing {
  constructor(scene) {
    this.scene = scene;
    this.g = scene.add.graphics().setDepth(11);
    this.full = false;
    this.pulse = 0;
  }

  draw(x, y, amount, dt) {
    const g = this.g;
    g.clear();
    if (amount <= 0) return;
    this.pulse += dt * 14;
    const full = amount >= 1;
    if (full && !this.full) {
      this.full = true;
      this.flash(x, y);
    }
    if (!full) this.full = false;
    const r = 34 + (full ? Math.sin(this.pulse) * 3 : 0);
    g.lineStyle(3, 0xffffff, 0.25);
    g.strokeCircle(x, y, r);
    g.lineStyle(4, full ? 0xb8ffc8 : 0xffffff, full ? 0.95 : 0.8);
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, amount));
    g.strokePath();
  }

  flash(x, y) {
    const c = this.scene.add.circle(x, y, 20, 0xb8ffc8, 0.6).setDepth(11);
    this.scene.tweens.add({
      targets: c,
      scale: 2.6,
      alpha: 0,
      duration: 220,
      ease: 'Quad.easeOut',
      onComplete: () => c.destroy(),
    });
  }

  clear() {
    this.g.clear();
    this.full = false;
  }
}

/** The "on the beat" cue: a thin ring that pops and fades. Gold for a pause branch. */
export function niceFlash(scene, x, y, branch = false) {
  const g = scene.add.graphics().setDepth(12);
  const state = { t: 0 };
  const color = branch ? 0xffd76a : 0xfff4c2;
  const draw = () => {
    g.clear();
    g.lineStyle(2.2, color, 0.72 * (1 - state.t));
    g.strokeCircle(x, y, 10 + state.t * 22);
  };
  scene.tweens.add({ targets: state, t: 1, duration: 150, ease: 'Quad.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  draw();
}

/** Ground-impact dust shockwave (expanding ring + outward dust puffs) for Spin Slam. */
export function shockwave(scene, x, y) {
  const ring = scene.add.ellipse(x, y - 4, 34, 12, 0xffffff, 0).setDepth(32);
  ring.setStrokeStyle(5, 0xfff4cc, 0.98);
  scene.tweens.add({
    targets: ring,
    scaleX: 7.5,
    scaleY: 3.4,
    alpha: 0,
    duration: 320,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const dist = 36 + (i / 14) * 98 + (Math.random() * 18);
    const r = 9 + Math.random() * 8;
    const puff = scene.add.circle(x + side * (8 + Math.random() * 14), y - 6, r, 0xf6eed8, 0.95).setDepth(31);
    puff.setStrokeStyle(1.5, 0xcabaa0, 0.55);
    scene.tweens.add({
      targets: puff,
      x: puff.x + side * dist,
      y: puff.y - (14 + Math.random() * 26),
      scale: 0.25,
      alpha: 0,
      duration: 300 + Math.random() * 140,
      ease: 'Cubic.easeOut',
      onComplete: () => puff.destroy(),
    });
  }
}

/** Family-friendly defeat: cheerful cartoon puff + big bright spinning stars. */
export function starPoof(scene, x, y) {
  const puff = scene.add.circle(x, y, 22, 0xffffff, 0.95).setDepth(34);
  puff.setStrokeStyle(2, 0xffe49c, 0.8);
  scene.tweens.add({
    targets: puff,
    scale: 2.8,
    alpha: 0,
    duration: 340,
    ease: 'Quad.easeOut',
    onComplete: () => puff.destroy(),
  });
  const colors = [0xffd84d, 0xff8ec4, 0x7ad4ff, 0x8ef0a8, 0xfff3a8];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    const d = 56 + Math.random() * 52;
    const star = scene.add.star(x, y, 5, 7, 16, colors[i % colors.length], 1).setDepth(36);
    star.setStrokeStyle(2, 0x4b3621, 0.85);
    scene.tweens.add({
      targets: star,
      x: x + Math.cos(a) * d,
      y: y + Math.sin(a) * d - 28,
      angle: (i % 2 === 0 ? 1 : -1) * 320,
      scale: { from: 0.85, to: 1.15 },
      alpha: { from: 1, to: 0 },
      duration: 640 + Math.random() * 140,
      ease: 'Cubic.easeOut',
      onComplete: () => star.destroy(),
    });
  }
}

export function dodgeFlash(scene, x, y, dir) {
  const ring = scene.add.circle(x, y, 20, 0xdcf4ff, 0.45).setDepth(34);
  ring.setStrokeStyle(3, 0x7ed6ff, 0.98);
  scene.tweens.add({
    targets: ring,
    scale: 2.5,
    alpha: 0,
    duration: 240,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });
  for (let i = 0; i < 5; i++) {
    const streak = scene.add.rectangle(x - dir * 10, y + (i - 2) * 10, 28, 3.5, 0xbef0ff, 0.92).setDepth(33);
    scene.tweens.add({
      targets: streak,
      x: streak.x + dir * 56,
      alpha: 0,
      duration: 200,
      ease: 'Quad.easeOut',
      onComplete: () => streak.destroy(),
    });
  }
}
