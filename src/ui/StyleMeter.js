import { STYLE } from '../config.js';

/**
 * The small combo counter + style rank in the top-right corner.
 * It is plain HTML on top of the game so it stays sharp and never shakes.
 * Points go up with each hit (more for mixing moves up), drain when you
 * stop, and the whole thing fades away when the combo ends.
 */
export class StyleMeter {
  constructor() {
    this.el = document.getElementById('style-meter');
    this.hitsEl = document.getElementById('style-hits');
    this.letterEl = document.getElementById('style-letter');
    this.wordEl = document.getElementById('style-word');
    this.barEl = document.getElementById('style-bar-fill');
    this.points = 0;
    this.hits = 0;
    this.rankIndex = -1;
    this.lastHitAt = -99999;
    this.recent = [];
  }

  /** Called on every hit that connects. */
  addHit(now, moveKey, basePoints, airborne) {
    let pts = basePoints;
    const repeats = this.recent.filter((k) => k === moveKey).length;
    if (repeats >= 2) pts *= STYLE.repeatPenalty;
    if (airborne) pts *= STYLE.airBonus;
    this.recent.push(moveKey);
    if (this.recent.length > 2) this.recent.shift();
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
      this.letterEl.textContent = r.letter;
      this.wordEl.textContent = r.word;
      this.letterEl.style.color = r.color;
      this.wordEl.style.color = r.color;
      if (up) this._pop(this.letterEl);
    }
    if (bump) this._pop(this.hitsEl);
  }

  // Restart a short CSS "pop" animation.
  _pop(el) {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }

  state() {
    return { hits: this.hits, points: Math.round(this.points), rank: this.hits ? STYLE.ranks[this.rank()].letter : null };
  }
}
