import { POLISH } from '../player/rig/PolishData.js';
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    const { width, height } = this.scale;
    const barBg = this.add.rectangle(width / 2, height / 2, 220, 10, 0x1c3a4e, 0.8);
    const bar = this.add.rectangle(width / 2 - 110, height / 2, 4, 8, 0xf4f0e4).setOrigin(0, 0.5);
    this.load.on('progress', (p) => {
      bar.width = 220 * p;
    });
    this.load.on('complete', () => {
      bar.destroy();
      barBg.destroy();
    });

    this.load.atlas('paddy', 'assets/paddy/paddy.png', 'assets/paddy/paddy.json');
    // Paddy's puppet pieces (cut from his own art by scripts/make-rig.py)
    this.load.image('paddyRig', 'assets/paddy/rig.png');
    this.load.json('paddyRigMeta', 'assets/paddy/rig.json');
    // Pernell's own gallop drawings, used while he runs fast
    this.load.image('paddyVenice', 'assets/paddy/venice-gallop.png');
    this.load.image('paddyVeniceJump', 'assets/paddy/venice-jump.png');
    this.load.image('paddyVeniceSwipe', 'assets/paddy/venice-swipe-flowing.png');
    this.load.image('paddyVeniceRoll', 'assets/paddy/venice-roll-clean.png');
    this.load.image('paddyVeniceAir', 'assets/paddy/venice-airswipe.png');
    this.load.image('paddyVeniceSlam', 'assets/paddy/venice-spinslam.png');
    // Clean normalized drawn combo sheets (480x330 cells, zero optical flow)
    this.load.image('paddyComboSwipe', 'assets/paddy/venice-combo-pawswipe-clean.png');
    this.load.image('paddyComboRake', 'assets/paddy/venice-combo-risingrake-clean.png');
    this.load.image('paddyComboPounce', 'assets/paddy/venice-combo-pounce-clean.png');
    this.load.image('paddyComboAir', 'assets/paddy/venice-combo-airslash.png');
    this.load.image('paddyComboSlam', 'assets/paddy/venice-combo-spinslam-clean.png');
    // Clean normalized power & cat-acrobatics sheets
    this.load.image('paddyPowerCharge', 'assets/paddy/venice-power-charge-clean.png');
    this.load.image('paddyPowerStrike', 'assets/paddy/venice-power-strike-clean.png');
    this.load.image('paddyTailFlip', 'assets/paddy/venice-tailwhip-flip-clean.png');
    this.load.image('paddyZoomies', 'assets/paddy/venice-zoomies-dash-clean.png');
    this.load.image('paddyBackspring', 'assets/paddy/venice-backspring-dodge-clean.png');
    // Clean DMC dash-attack & expansion sheets (zero optical flow)
    this.load.image('paddyDmcStinger', 'assets/paddy/venice-dmc-stinger-clean.png');
    this.load.image('paddyDmcTrickster', 'assets/paddy/venice-dmc-trickster-clean.png');
    this.load.image('paddyLungeSlam', 'assets/paddy/venice-lunge-slam-clean.png');
    this.load.image('paddyDmcMillion', 'assets/paddy/venice-dmc-million-clean.png');
    this.load.image('fxHighTimeClaw', 'assets/fx/hightime-claw.png');
    this.load.image('paddyDmcHighTime', 'assets/paddy/venice-dmc-hightime-clean.png');
    this.load.image('paddyDmcAirHike', 'assets/paddy/venice-dmc-airhike-clean.png');
    this.load.image('paddyDmcAerialRave', 'assets/paddy/venice-dmc-aerialrave-clean.png');
    this.load.image('paddyDmcMeteor', 'assets/paddy/venice-dmc-meteor-clean.png');
    this.load.image('paddyDmcRoundTrip', 'assets/paddy/venice-dmc-roundtrip-clean.png');
    this.load.image('paddyDmcClawWave', 'assets/paddy/venice-dmc-clawwave-clean.png');
    this.load.image('paddyDmcAcrobat', 'assets/paddy/venice-dmc-acrobat-clean.png');
    for (const sheet of POLISH.sheets) this.load.image(sheet.tex, 'assets/paddy/' + sheet.file);
    // Family-friendly enemies (Grumpy Bulldog & Cheeky Possum)
    const enemyActs = ['idle', 'wind', 'atk', 'hurt', 'air', 'ko'];
    for (const [kind, dir] of [['bulldog', 'bulldog'], ['possum', 'possum']]) {
      for (const act of enemyActs) {
        for (let i = 0; i < 4; i += 1) {
          const k = 'en_' + kind + '_m_' + act + '_0' + i;
          this.load.image(k, 'assets/enemies/' + dir + '/' + k + '.png');
        }
      }
    }
  }

  create() {
    this.scene.start('TestLevel');
  }
}
