import { STYLE } from '../config.js';

/**
 * Small, family-friendly DMC-style rank in the top-right corner.
 * Rises when you mix different moves, drops if you repeat one move
 * or stop attacking, and pops cleanly when the rank climbs.
 */
export class StyleMeter {
  constructor() {
    this.el = document.getElementById('style-meter');
    this.wordEl = document.getElementById('style-word');
    this.hitsEl = document.getElementById('style-hits');
    this.barEl = document.getElementById('style-bar-fill');
    this.points = 0;
    this.hits = 0;
    this.recent = [];
    this.lastHitAt = -99999;
    this.rankIndex = -1;
  }

  addHit(now, moveKey, basePoints, airborne) {
    let pts = basePoints;
    const repeats = this.recent.filter((k) => k === moveKey).length;
    if (repeats === 0 && this.recent.length > 0) {
      pts *= (STYLE.varietyBonus || 1.25);
    } else if (repeats === 1) {
      pts *= 0.65;
    } else if (repeats >= 2) {
      pts *= STYLE.repeatPenalty;
      this.points = Math.max(0, this.points - (STYLE.repeatDrop || 12));
    }
    if (airborne) pts *= STYLE.airBonus;
    this.recent.push(moveKey);
    if (this.recent.length > 3) this.recent.shift();
    this.points = Math.min(STYLE.max, this.points + pts);
    this.hits += 1;
    this.lastHitAt = now;
    this._render(true);
  }

  update(now, dt) {
    if (this.hits === 0) return;
    const idle = now - this.lastHitAt;
    if (idle > STYLE.dropAfter) {
      this.points = 0;
      this.hits = 0;
      this.recent = [];
      this.rankIndex = -1;
      if (this.el) this.el.classList.remove('show');
      return;
    }
    if (idle > STYLE.decayDelay) {
      this.points = Math.max(0, this.points - STYLE.decayPerSec * dt);
    }
    this._render(false);
  }

  rank() {
    let idx = 0;
    STYLE.ranks.forEach((r, i) => { if (this.points >= r.at) idx = i; });
    return idx;
  }

  _render(bump) {
    if (!this.el) return;
    const idx = this.rank();
    const r = STYLE.ranks[idx];
    const next = STYLE.ranks[idx + 1];
    const into = next ? (this.points - r.at) / (next.at - r.at) : 1;
    this.el.classList.add('show');
    this.hitsEl.textContent = this.hits === 1 ? '1 hit' : this.hits + ' hits';
    this.barEl.style.width = Math.round(Math.max(0, Math.min(1, into)) * 100) + '%';
    this.barEl.style.background = r.color;
    if (idx !== this.rankIndex) {
      const up = idx > this.rankIndex;
      this.rankIndex = idx;
      this.wordEl.textContent = r.word;
      this.wordEl.style.color = r.color;
      if (up) this._pop(this.wordEl);
    }
    if (bump) this._pop(this.hitsEl);
  }

  _pop(el) {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  state() {
    return { hits: this.hits, points: Math.round(this.points), rank: this.hits ? STYLE.ranks[this.rank()].word : null };
  }
}
