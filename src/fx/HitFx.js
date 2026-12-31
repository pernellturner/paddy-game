// Code-drawn hit effects: Dead Cells-style swept crescent slash arcs,
// directional hit sparks, speed lines, 3-stage charge aura with inward sparkles,
// Mega Pounce Claw 3-claw-mark burst, afterimages, dust, shockwave, star KO poof.

const DEG = Math.PI / 180;

/**
 * Big bright swept crescent slash arc with crisp white core + soft warm-gold outer glow.
 */
let slashSerial = 0;

export function slashArc(scene, x, y, dir, arc) {
  const rx = (arc.rx || arc.r || 85) * 1.18;
  const ry = (arc.ry || arc.r || 85) * 1.18;
  const w = (arc.width || 24) * 1.12;
  const glowCol = arc.glow ?? 0xffb830;
  const midCol = arc.mid ?? 0xffe88c;
  const coreCol = arc.color ?? 0xffffff;
  const tilt = (arc.tilt || 0) * DEG * dir;
  const state = { head: 0, tail: 0, fade: 1, grow: 1 };
  const radius = Math.ceil(Math.max(rx, ry) * 1.15 + w * 2 + 12);
  const size = radius * 2;
  const key = 'clean-slash-' + (++slashSerial);
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex.getContext();
  const img = scene.add.image(x, y, key).setOrigin(0.5).setDepth(28);
  let destroyed = false;

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    img.destroy();
    scene.textures.remove(key);
    scene.events.off('shutdown', destroy);
  };
  scene.events.once('shutdown', destroy);

  const crescent = (lrx, lry, fromDeg, toDeg, width, color, alpha) => {
    if (alpha <= 0.01) return;
    const steps = 32;
    const outer = [], inner = [];
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = (fromDeg + (toDeg - fromDeg) * u) * DEG;
      const bell = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.7) * (0.45 + 0.55 * u);
      const thick = width * bell;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ox = ca * lrx * dir, oy = sa * lry;
      const ix = ca * Math.max(4, lrx - thick) * dir;
      const iy = sa * Math.max(4, lry - thick * (lry / Math.max(lrx, 1) * 0.7 + 0.3));
      outer.push([radius + ox * ct - oy * st, radius + ox * st + oy * ct]);
      inner.push([radius + ix * ct - iy * st, radius + ix * st + iy * ct]);
    }
    const pts = outer.concat(inner.reverse());
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  const draw = () => {
    if (destroyed) return;
    ctx.clearRect(0, 0, size, size);
    const span = arc.to - arc.from;
    const a0 = arc.from + span * state.tail;
    const a1 = arc.from + span * state.head;
    if (state.fade > 0.01 && Math.abs(a1 - a0) >= 2) {
      const sx = rx * state.grow, sy = ry * state.grow;
      const layers = arc.double ? [[sx, sy, w], [sx * 0.78, sy * 0.78, w * 0.68]] : [[sx, sy, w]];
      for (const [lrx, lry, lw] of layers) {
        crescent(lrx, lry, a0, a1, lw * 1.55, glowCol, 0.25 * state.fade);
        crescent(lrx, lry, a0, a1, lw * 1.08, midCol, 0.86 * state.fade);
        crescent(lrx, lry, a0 + (a1 - a0) * 0.12, a1, lw * 0.56, coreCol, 0.99 * state.fade);
      }
    }
    tex.refresh();
  };

  scene.tweens.add({
    targets: state, head: 1, tail: 0.10, duration: 46, ease: 'Cubic.easeOut',
    onUpdate: draw,
    onComplete: () => {
      scene.tweens.add({
        targets: state, tail: 0.88, fade: 0, grow: 1.09,
        duration: arc.double ? 330 : 270, ease: 'Quad.easeOut',
        onUpdate: draw, onComplete: destroy,
      });
    },
  });
  draw();
}

/** Shared golden Claw Wave strokes: no filled polygons or background tiles. */
export function drawClawWave(g, s = 1) {
  g.clear();
  g.lineStyle(18 * s, 0xffae24, 0.45);
  g.beginPath();
  g.arc(0, 0, 56 * s, -Math.PI * 0.48, Math.PI * 0.48, false);
  g.strokePath();
  g.lineStyle(10 * s, 0xffe87a, 0.92);
  g.beginPath();
  g.arc(4 * s, 0, 52 * s, -Math.PI * 0.45, Math.PI * 0.45, false);
  g.strokePath();
  g.lineStyle(4 * s, 0xffffff, 1);
  g.beginPath();
  g.arc(9 * s, 0, 48 * s, -Math.PI * 0.40, Math.PI * 0.40, false);
  g.strokePath();
}

/** High Time: rising golden claw trails on a fully transparent sprite. */
export function upwardClawSlash(scene, x, y, dir) {
  const img = scene.add.image(x, y, 'fxHighTimeClaw').setOrigin(48 / 200, 108 / 220)
    .setDepth(28).setDisplaySize(200, 220).setScale(dir * 200 / 400, 220 / 440);
  // Use the game clock so the full slash remains visible through the impact.
  const start = scene.clock;
  const hold = 260, fade = 180;
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    img.destroy();
    scene.events.off('postupdate', update);
    scene.events.off('shutdown', cleanup);
  };
  const update = () => {
    const elapsed = scene.clock - start;
    if (elapsed >= hold + fade) { cleanup(); return; }
    img.y = Math.min(y, y - Math.max(0, elapsed) / (hold + fade) * 12);
    img.setAlpha(elapsed <= hold ? 1 : Math.max(0, 1 - (elapsed - hold) / fade));
  };
  scene.events.on('postupdate', update);
  scene.events.once('shutdown', cleanup);
}

/** Tasteful crisp speed lines on the strongest hits & dashes (no clutter). */
export function speedLines(scene, x, y, dir, count = 6, color = 0xfff3c4) {
  for (let i = 0; i < count; i += 1) {
    const oy = (i - (count - 1) / 2) * 15 + (Math.random() - 0.5) * 6;
    const len = 52 + Math.random() * 58;
    const line = scene.add.rectangle(x - dir * (10 + Math.random() * 24), y + oy, len, 2.6, color, 0.85).setDepth(14);
    scene.tweens.add({
      targets: line,
      x: line.x + dir * (95 + Math.random() * 65),
      scaleX: 0.25,
      alpha: 0,
      duration: 135 + Math.random() * 45,
      ease: 'Cubic.easeOut',
      onComplete: () => line.destroy(),
    });
  }
}

/** Directional Dead Cells hit sparks. */
export function hitSpark(scene, x, y, dir, heavy = false, angleDeg = -8) {
  const g = scene.add.graphics().setDepth(14);
  const baseAng = (dir >= 0 ? angleDeg : 180 - angleDeg) * DEG;
  const count = heavy ? 9 : 5;
  const sparks = [];
  for (let i = 0; i < count; i += 1) {
    const spread = ((i / Math.max(1, count - 1)) - 0.5) * (heavy ? 1.2 : 0.85) + (Math.random() - 0.5) * 0.2;
    sparks.push({
      ang: baseAng + spread,
      speed: (heavy ? 58 : 38) + Math.random() * (heavy ? 40 : 22),
      len: (heavy ? 26 : 16) + Math.random() * 11,
      w: heavy ? 3.4 : 2.3,
      gold: i % 2 === 1,
    });
  }
  const state = { t: 0 };
  const draw = () => {
    g.clear();
    const t = state.t;
    const a = Math.max(0, 1 - t);
    if (t < 0.35) {
      const ca = (1 - t / 0.35);
      const cr = (heavy ? 20 : 12) * (0.6 + t);
      g.lineStyle(heavy ? 3.6 : 2.5, 0xffffff, 0.96 * ca);
      g.lineBetween(x - cr, y, x + cr, y);
      g.lineBetween(x, y - cr * 0.75, x, y + cr * 0.75);
      g.fillStyle(0xffe788, 0.88 * ca);
      g.fillCircle(x, y, (heavy ? 6.5 : 4) * ca);
    }
    for (const sp of sparks) {
      const dist = sp.speed * (1 - Math.pow(1 - t, 2.2));
      const curLen = sp.len * (1 - t * 0.78);
      const x0 = x + Math.cos(sp.ang) * dist;
      const y0 = y + Math.sin(sp.ang) * dist;
      const x1 = x0 + Math.cos(sp.ang) * curLen;
      const y1 = y0 + Math.sin(sp.ang) * curLen;
      g.lineStyle(sp.w * (1 - t * 0.5), sp.gold ? 0xffd25a : 0xffffff, a);
      g.lineBetween(x0, y0, x1, y1);
    }
  };
  scene.tweens.add({
    targets: state,
    t: 1,
    duration: heavy ? 230 : 165,
    ease: 'Quad.easeOut',
    onUpdate: draw,
    onComplete: () => g.destroy(),
  });
  draw();
}

/**
 * Mega Pounce Claw signature finisher burst:
 * 3 GIANT diagonal claw-mark slashes across the enemy + radial burst + warm flash!
 */
export function megaClawFx(scene, x, y, dir, full = true) {
  const g = scene.add.graphics().setDepth(35);
  const slashCount = full ? 3 : 2;
  const len = full ? 155 : 108;
  const state = { t: 0, fade: 1 };

  const draw = () => {
    g.clear();
    const u = state.t;
    const a = state.fade;
    if (a <= 0.01) return;
    // 3 parallel giant diagonal claw-mark slashes ripping across the target
    for (let i = 0; i < slashCount; i += 1) {
      const off = (i - (slashCount - 1) / 2) * (full ? 24 : 20);
      const ang = (dir >= 0 ? -34 : 214) * DEG;
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      const cx = x + nx * off;
      const cy = y + ny * off;
      const half = (len * 0.5) * u;
      const dx = Math.cos(ang) * half;
      const dy = Math.sin(ang) * half;
      const w = (full ? 11 : 8) * (1 - (1 - a) * 0.5);
      // Outer golden glow
      g.fillStyle(0xffb830, 0.42 * a);
      g.fillTriangle(cx - dx, cy - dy, cx + nx * w * 1.4, cy + ny * w * 1.4, cx + dx, cy + dy);
      g.fillTriangle(cx - dx, cy - dy, cx - nx * w * 1.4, cy - ny * w * 1.4, cx + dx, cy + dy);
      // Razor bright white-gold core
      g.fillStyle(0xfffef6, 0.98 * a);
      g.fillTriangle(cx - dx, cy - dy, cx + nx * w * 0.65, cy + ny * w * 0.65, cx + dx, cy + dy);
      g.fillTriangle(cx - dx, cy - dy, cx - nx * w * 0.65, cy - ny * w * 0.65, cx + dx, cy + dy);
    }
  };

  scene.tweens.add({
    targets: state,
    t: 1,
    duration: 55,
    ease: 'Cubic.easeOut',
    onUpdate: draw,
    onComplete: () => {
      scene.tweens.add({
        targets: state,
        fade: 0,
        duration: full ? 340 : 240,
        ease: 'Quad.easeIn',
        onUpdate: draw,
        onComplete: () => g.destroy(),
      });
    },
  });
  draw();

  // Radial shockwave burst ring
  const ring = scene.add.circle(x, y, full ? 26 : 18, 0xfff5cc, 0.35).setDepth(34);
  ring.setStrokeStyle(full ? 6 : 4, 0xffe482, 0.98);
  scene.tweens.add({
    targets: ring,
    scale: full ? 4.8 : 3.2,
    alpha: 0,
    duration: full ? 320 : 240,
    ease: 'Cubic.easeOut',
    onComplete: () => ring.destroy(),
  });

  // Radial starburst rays
  const rays = full ? 14 : 8;
  for (let i = 0; i < rays; i += 1) {
    const a = (i / rays) * Math.PI * 2;
    const r0 = 16;
    const r1 = (full ? 125 : 78) + Math.random() * 28;
    const ray = scene.add.rectangle(x + Math.cos(a) * r0, y + Math.sin(a) * r0, full ? 42 : 28, 3.2, i % 2 ? 0xffd25a : 0xffffff, 0.95)
      .setRotation(a).setDepth(34);
    scene.tweens.add({
      targets: ray,
      x: x + Math.cos(a) * r1,
      y: y + Math.sin(a) * r1,
      scaleX: 0.15,
      alpha: 0,
      duration: full ? 280 : 210,
      ease: 'Cubic.easeOut',
      onComplete: () => ray.destroy(),
    });
  }

  // Crisp warm screen flash + speed lines
  if (full) {
    scene.cameras.main.flash(55, 255, 232, 170, false);
    speedLines(scene, x, y, dir, 8, 0xfff8d6);
  }
}

/** A see-through copy of a sprite that fades away. */
export function afterimage(scene, view, tint = 0xbfe8ff, alpha = 0.38, life = 140) {
  if (view && view.ghost) return view.ghost(tint, alpha, life);
  const img = scene.add.image(view.x, view.y, view.texture.key, view.frame.name);
  img.setOrigin(view.originX, view.originY);
  img.setScale(view.scaleX, view.scaleY);
  img.setAngle(view.angle);
  img.setFlipX(view.flipX);
  img.setTintFill(tint);
  img.setAlpha(alpha);
  img.setDepth(24);
  img.isPaddyLayer = true;
  scene.tweens.add({
    targets: img,
    alpha: 0,
    duration: life,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy(),
  });
}

/** Small dust puffs at the feet on lunges & landings. */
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

/**
 * 3-stage Power Charge Aura around Paddy during Swipe Hold:
 * pulsing warm glow that grows each stage + inward-drawn sparkles + stage-up pop!
 */
export class ChargeRing {
  constructor(scene) {
    this.scene = scene;
    this.g = scene.add.graphics().setDepth(9.5);
    this.lastStage = 0;
    this.pulse = 0;
    this.sparkT = 0;
  }

  draw(x, y, amount, dt, stage = 0) {
    const g = this.g;
    g.clear();
    if (amount <= 0) return;
    this.pulse += dt * (10 + stage * 5);
    if (stage > this.lastStage) {
      this.lastStage = stage;
      this.flash(x, y, stage);
    }
    const baseR = 26 + stage * 12 + Math.sin(this.pulse) * (2.5 + stage * 1.5);
    const cols = [0xfff2c6, 0xffe07a, 0xffc83b, 0xfff8d8];
    const col = cols[Math.min(3, stage)];

    // Soft pulsing warm aura behind Paddy
    g.fillStyle(col, 0.14 + stage * 0.08 + Math.sin(this.pulse) * 0.04);
    g.fillCircle(x, y, baseR * 1.25);
    g.lineStyle(2.5 + stage * 1.2, col, 0.45 + stage * 0.18);
    g.strokeCircle(x, y, baseR);

    // Subtle ground energy ring
    g.lineStyle(2 + stage * 0.8, 0xfffef0, 0.55 + stage * 0.12);
    g.strokeEllipse(x, y + 28, baseR * 1.85, baseR * 0.42);

    // Inward-drawn sparkles!
    this.sparkT -= dt * 1000;
    if (this.sparkT <= 0 && stage >= 1) {
      this.sparkT = stage >= 3 ? 42 : (stage === 2 ? 70 : 105);
      const a = Math.random() * Math.PI * 2;
      const dist = 54 + stage * 16 + Math.random() * 20;
      const sp = this.scene.add.star(x + Math.cos(a) * dist, y + Math.sin(a) * dist, 4, 2.5, 6 + stage * 1.4, stage >= 3 ? 0xffffff : 0xffe37e, 0.95).setDepth(12);
      this.scene.tweens.add({
        targets: sp,
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        angle: 180,
        scale: 0.2,
        alpha: 0,
        duration: 240,
        ease: 'Cubic.easeIn',
        onComplete: () => sp.destroy(),
      });
    }
  }

  flash(x, y, stage = 1) {
    const col = stage >= 3 ? 0xfff7c2 : (stage === 2 ? 0xffd75e : 0xb8ffc8);
    const ring = this.scene.add.circle(x, y, 20 + stage * 4, col, 0.35).setDepth(11);
    ring.setStrokeStyle(3 + stage, 0xffffff, 0.95);
    this.scene.tweens.add({
      targets: ring,
      scale: 2.2 + stage * 0.4,
      alpha: 0,
      duration: 230,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  clear() {
    this.g.clear();
    this.lastStage = 0;
    this.sparkT = 0;
  }
}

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

export function starPoof(scene, x, y) {
  const puff = scene.add.circle(x, y, 18, 0xfff0c2, 0.75).setDepth(34);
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
