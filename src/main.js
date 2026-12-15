import { GAME, MOVE } from './config.js';
import { BootScene } from './scenes/BootScene.js';
import { TestLevel } from './scenes/TestLevel.js';
import { attachUnlock } from './audio/Sfx.js';

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME.width,
  height: GAME.height,
  backgroundColor: GAME.backgroundColor,
  pixelArt: false,
  antialias: true,
  // Smooth sub-pixel drawing: whole-pixel snapping makes a scrolling,
  // scaled-up game shimmer and step.
  roundPixels: false,
  // Never let one long frame (a slow tab, a hiccup) jump the game ahead.
  fps: { min: 30, target: 60, smoothStep: true },
  audio: { noAudio: true },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: MOVE.gravity },
      debug: false,
      // Move by the real time each frame took (not a fixed 60Hz tick), so a
      // 120Hz iPhone, a 60Hz laptop and a slow frame all move him the same.
      fixedStep: false,
    },
  },
  scene: [BootScene, TestLevel],
  input: {
    activePointers: 3,
  },
};

const game = new Phaser.Game(config);
window.__game = game;
attachUnlock();
