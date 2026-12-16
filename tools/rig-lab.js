// Dev tool: shows Paddy's puppet rig big, on a plain background, so poses can
// be checked frame by frame (used by the screenshot tests). Not part of the game.
import { Animator } from '../src/player/rig/Animator.js';
import { MOVE, MOVES, DODGE } from '../src/config.js';

class Lab extends Phaser.Scene {
  constructor() { super('Lab'); }
  preload() {
    this.load.image('paddyRig', '../assets/paddy/rig.png');
    this.load.json('paddyRigMeta', '../assets/paddy/rig.json');
  }
  create() {
    const scale = Number(new URLSearchParams(location.search).get('s') || 1.6);
    // Speeds below are given in game pixels; the lab draws him bigger.
    this.k = scale / MOVE.spriteScale;
    MOVE.spriteScale = scale;
    this.add.rectangle(0, 300, 100000, 200, 0x6a9a4a).setOrigin(0, 0);
    this.marks = this.add.graphics().setDepth(50);
    // ground ticks every 40px so sliding is easy to see
    const g = this.add.graphics();
    g.lineStyle(2, 0x2c4c1c, 1);
    for (let x = 0; x < 100000; x += 40) g.lineBetween(x, 300, x, 312);
    const fake = { scene: this, facing: 1 };
    this.anim = new Animator(fake);
    this.st = { x: 300, y: 300, vx: 0, vy: 0, onFloor: true, facing: 1, crouching: false, lean: 0, skidding: false, lastVy: 0,
      jumping: false, jumpAge: 9, djAge: null, dodge: { active: false, air: false, progress: 0 },
      combat: { state: null, key: null, elapsed: 0, serial: 0, charge: 0 }, snapTurn: false };
    this.cameras.main.setScroll(0, 0);
    window.labScene = this;
    window.labMoves = MOVES;
    window.labDodge = DODGE;
    window.labReady = true;
  }
  stepLab(dt, patch) {
    Object.assign(this.st, patch || {});
    const st = { ...this.st, vx: this.st.vx * this.k, vy: this.st.vy * this.k, gameVx: this.st.vx };
    this.st.x += st.vx * dt;
    if (!this.st.onFloor) this.st.y += st.vy * dt;
    st.x = this.st.x;
    st.y = this.st.y;
    const F = this.anim.update(dt, st);
    this.cameras.main.scrollX = this.st.x - 400;
    this.cameras.main.scrollY = -50;
    // toe markers for planted feet
    this.marks.clear();
    for (const [n, l] of Object.entries(this.anim.legs)) {
      if (l.mode === 'stance' && this.st.onFloor) {
        this.marks.fillStyle(n[0] === 'n' ? 0xff2060 : 0x2060ff, 1);
        this.marks.fillRect(l.toeW - 2, 316, 4, 6);
      }
    }
    const cam = this.cameras.main;
    return { legs: Object.fromEntries(Object.entries(this.anim.legs).map(([k, v]) => [k, v.mode])),
      slip: { ...this.anim.slip },
      dbg: this.anim.dbg ? { ...this.anim.dbg } : null,
      toes: Object.fromEntries(Object.entries(this.anim.legs).map(([k, v]) => [k, Math.round((v.toeW - this.st.x) * 10) / 10])) };
  }
}

const game = new Phaser.Game({ type: Phaser.WEBGL, parent: 'labroot', width: 800, height: 400, backgroundColor: '#bfe0e8', scene: [Lab], fps: { target: 60 }, render: { preserveDrawingBuffer: true } });
window.__labgame = game;
