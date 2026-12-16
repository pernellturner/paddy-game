// Code-drawn hit effects: slash arcs, hit sparks, afterimages, dust.
// Nothing here changes Paddy's art. Everything fades out quickly so the
// screen stays clean.

const DEG = Math.PI / 180;

/**
 * A crescent-shaped slash that sweeps along an arc, then fades.
 * x, y = arc centre (world). dir = 1 facing right, -1 facing left.
 * from/to are degrees (0 = straight ahead, negative = up).
 */
export function slashArc(scene, x, y, dir, arc) {
  const g = scene.add.graphics().setDepth(12);
  const state = { sweep: 0, fade: 1 };
  const draw = () => {
    g.clear();
    const span = arc.to - arc.from;
    const end = arc.from + span * state.sweep;
    const layers = arc.double ? [arc.r, arc.r - arc.width * 0.9] : [arc.r];
    for (const r of layers) {
      // Soft coloured glow, then a bright white core on top.
      crescent(g, x, y, dir, r, arc.from, end, arc.width * 1.7, arc.glow, 0.38 * state.fade);
      crescent(g, x, y, dir, r, arc.from, end, arc.width, arc.color, 0.95 * state.fade);
    }
  };
  scene.tweens.add({
    targets: state,
    sweep: 1,
    duration: 60,
    ease: 'Quad.easeOut',
    onUpdate: draw,
    onComplete: () => {
      scene.tweens.add({
        targets: state,
        fade: 0,
        duration: 150,
        ease: 'Quad.easeIn',
        onUpdate: draw,
        onComplete: () => g.destroy(),
      });
    },
  });
  draw();
}

// A tapered crescent: thin at the tail, thickest near the leading edge.
function crescent(g, cx, cy, dir, r, fromDeg, toDeg, width, color, alpha) {
  if (alpha <= 0.01) return;
  const steps = 16;
  const outer = [];
  const inner = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const a = (fromDeg + (toDeg - fromDeg) * u) * DEG;
    const thick = width * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) * (u < 0.92 ? 1 : (1 - u) / 0.08);
    const ca = Math.cos(a) * dir;
    const sa = Math.sin(a);
    outer.push({ x: cx + ca * r, y: cy + sa * r });
    inner.push({ x: cx + ca * (r - thick), y: cy + sa * (r - thick) });
  }
  g.fillStyle(color, alpha);
  g.beginPath();
  g.moveTo(outer[0].x, outer[0].y);
  for (const p of outer) g.lineTo(p.x, p.y);
  for (let i = inner.length - 1; i >= 0; i -= 1) g.lineTo(inner[i].x, inner[i].y);
  g.closePath();
  g.fillPath();
}

/** A quick star-burst where a hit lands. heavy = bigger burst. */
export function hitSpark(scene, x, y, dir, heavy = false) {
  const g = scene.add.graphics().setDepth(13);
  const rays = heavy ? 9 : 6;
  const len = heavy ? 34 : 22;
  const state = { t: 0 };
  const angles = [];
  for (let i = 0; i < rays; i += 1) {
    angles.push((i / rays) * Math.PI * 2 + Math.random() * 0.4);
  }
  const draw = () => {
    g.clear();
    const t = state.t;
    const a = 1 - t;
    // A ring that pops out.
    g.lineStyle(heavy ? 4 : 3, 0xffffff, 0.9 * a);
    g.strokeCircle(x, y, 6 + t * (heavy ? 30 : 18));
    // Rays that shoot out and shrink.
    for (const ang of angles) {
      const r0 = 4 + t * len * 0.6;
      const r1 = r0 + len * (1 - t * 0.7);
      g.lineStyle(heavy ? 3.5 : 2.5, 0xfff4b8, a);
      g.lineBetween(
        x + Math.cos(ang) * r0, y + Math.sin(ang) * r0,
        x + Math.cos(ang) * r1, y + Math.sin(ang) * r1,
      );
    }
    g.fillStyle(0xffffff, a);
    g.fillCircle(x, y, (heavy ? 9 : 6) * (1 - t));
  };
  scene.tweens.add({
    targets: state,
    t: 1,
    duration: heavy ? 260 : 180,
    ease: 'Quad.easeOut',
    onUpdate: draw,
    onComplete: () => g.destroy(),
  });
  draw();
}

/** A see-through copy of a sprite that fades away (speed lines for rolls and dashes). */
export function afterimage(scene, view, tint = 0xbfe8ff, alpha = 0.45, life = 170) {
  if (view && view.ghost) return view.ghost(tint, alpha, life); // the puppet rig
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
    onComplete: () => img.destroy(),
  });
}

/** Small dust puffs at the feet. dir pushes them backwards. */
export function dust(scene, x, y, dir = 0, count = 4, color = 0xddc9a8) {
  for (let i = 0; i < count; i += 1) {
    const c = scene.add.circle(x + (Math.random() - 0.5) * 16, y - 3, 2.5 + Math.random() * 3, color, 0.7);
    c.setDepth(9);
    scene.tweens.add({
      targets: c,
      x: c.x - dir * (10 + Math.random() * 18) + (Math.random() - 0.5) * 10,
      y: c.y - (4 + Math.random() * 10),
      alpha: 0,
      scale: 1.8,
      duration: 260 + Math.random() * 90,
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
    // Background ring, then a bright arc that fills like a clock.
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
  const color = branch ? 0xffd76a : 0xffffff;
  const draw = () => {
    g.clear();
    g.lineStyle(2.5, color, 0.85 * (1 - state.t));
    g.strokeCircle(x, y, 10 + state.t * 26);
  };
  scene.tweens.add({ targets: state, t: 1, duration: 170, ease: 'Quad.easeOut', onUpdate: draw, onComplete: () => g.destroy() });
  draw();
}
