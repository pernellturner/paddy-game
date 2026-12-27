// Tiny synthesised swipe whoosh, hit thump and rank-up chime. Nothing plays until the first
// user tap or key, so iOS will actually allow the AudioContext to start.
// Phaser's own audio stays off; this uses the Web Audio API directly.

let ac = null;
let master = null;
let unlocked = false;

export const Sfx = {
  unlocked: false,
  whooshCount: 0,
  thumpCount: 0,
};

function ctx() {
  if (!ac) {
    const ACx = window.AudioContext || window.webkitAudioContext;
    if (!ACx) return null;
    ac = new ACx();
    master = ac.createGain();
    master.gain.value = 0.7;
    master.connect(ac.destination);
  }
  return ac;
}

export function unlock() {
  const c = ctx();
  if (!c) return;
  if (c.state !== 'running') {
    try {
      const p = c.resume();
      if (p && p.then) p.catch(() => {});
    } catch (_) { /* ignore */ }
  }
  unlocked = true;
  Sfx.unlocked = true;
}

export function attachUnlock() {
  const once = () => unlock();
  for (const ev of ['pointerdown', 'touchstart', 'keydown', 'click']) {
    window.addEventListener(ev, once, { capture: true, passive: true });
  }
}

function noiseBuffer(c, dur) {
  const n = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, n, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i += 1) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Swipe whoosh. pitch > 1 = higher and snappier, vol = loudness. */
export function whoosh(pitch = 1, vol = 1) {
  if (!unlocked) return;
  const c = ctx();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime;
  const dur = 0.11;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, dur);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(420 * pitch, t0);
  bp.frequency.exponentialRampToValueAtTime(2400 * pitch, t0 + dur);
  bp.Q.value = 0.85;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.32 * vol, t0 + 0.018);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bp);
  bp.connect(g);
  g.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
  Sfx.whooshCount += 1;
}

/** Hit thump. heavy = deeper and louder (finishers). */
export function thump(heavy = false) {
  if (!unlocked) return;
  const c = ctx();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(heavy ? 120 : 160, t0);
  osc.frequency.exponentialRampToValueAtTime(heavy ? 40 : 58, t0 + (heavy ? 0.16 : 0.1));
  const og = c.createGain();
  og.gain.setValueAtTime(0.0001, t0);
  og.gain.exponentialRampToValueAtTime(heavy ? 0.6 : 0.45, t0 + 0.008);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + (heavy ? 0.17 : 0.1));
  osc.connect(og);
  og.connect(master);
  osc.start(t0);
  osc.stop(t0 + 0.2);

  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 0.05);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t0);
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, t0);
  ng.gain.exponentialRampToValueAtTime(0.22, t0 + 0.004);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  src.connect(lp);
  lp.connect(ng);
  ng.connect(master);
  src.start(t0);
  src.stop(t0 + 0.06);
  Sfx.thumpCount += 1;
}

/** A tiny two-note chime when the style rank goes up. */
export function chime() {
  if (!unlocked) return;
  const c = ctx();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime;
  [880, 1320].forEach((f, i) => {
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = c.createGain();
    const st = t0 + i * 0.06;
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(0.12, st + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.18);
    o.connect(g);
    g.connect(master);
    o.start(st);
    o.stop(st + 0.2);
  });
}

/** A short bright click when a tap lands on the beat (higher for a pause branch). */
export function tick(branch = false) {
  if (!unlocked) return;
  const c = ctx();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime;
  const o = c.createOscillator();
  o.type = 'square';
  o.frequency.setValueAtTime(branch ? 1760 : 1320, t0);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + 0.06);
  Sfx.tickCount = (Sfx.tickCount || 0) + 1;
}

/** Tiny pitch-rising charge cue as Paddy powers up (stages 1, 2, 3). */
export function chargeTick(stage = 1) {
  if (!unlocked) return;
  const c = ctx();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime;
  const freqs = [360, 520, 740];
  const f = freqs[Math.max(0, Math.min(2, stage - 1))];
  const osc = c.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(f * 0.85, t0);
  osc.frequency.exponentialRampToValueAtTime(f * 1.18, t0 + 0.11);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.24, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + 0.16);
}

/** Big dramatic impact boom for Mega Pounce Claw. */
export function megaBoom() {
  thump(true);
  chime();
}
