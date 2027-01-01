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
    this.load.image('paddyVeniceRoll', 'assets/paddy/venice-roll-norm.png');
    this.load.image('paddyVeniceAir', 'assets/paddy/venice-airswipe.png');
    this.load.image('paddyVeniceSlam', 'assets/paddy/venice-spinslam.png');
    // 5 new 8-frame Dead Cells-style Venice combo sheets (480x330 cells, scale 0.375)
    this.load.image('paddyComboSwipe', 'assets/paddy/venice-combo-pawswipe-ib.png');
    this.load.image('paddyComboRake', 'assets/paddy/venice-combo-risingrake-ib.png');
    this.load.image('paddyComboPounce', 'assets/paddy/venice-combo-pounce-ib.png');
    this.load.image('paddyComboAir', 'assets/paddy/venice-combo-airslash.png');
    this.load.image('paddyComboSlam', 'assets/paddy/venice-combo-spinslam-norm.png');
    // 5 new 8-frame power & cat-acrobatics Venice sheets (480x330 cells, scale 0.375)
    this.load.image('paddyPowerCharge', 'assets/paddy/venice-power-charge-norm.png');
    this.load.image('paddyPowerStrike', 'assets/paddy/venice-power-strike-ib.png');
    this.load.image('paddyTailFlip', 'assets/paddy/venice-tailwhip-flip-norm.png');
    this.load.image('paddyZoomies', 'assets/paddy/venice-zoomies-dash-ib.png');
    this.load.image('paddyBackspring', 'assets/paddy/venice-backspring-dodge-ib.png');
    // 4K Venice DMC dash-attack sheets, sliced at 0.194 onto the same 480x330 cells
    this.load.image('paddyDmcStinger', 'assets/paddy/venice-dmc-stinger-ib.png');
    this.load.image('paddyDmcTrickster', 'assets/paddy/venice-dmc-trickster-ib.png');
    this.load.image('paddyLungeSlam', 'assets/paddy/venice-lunge-slam-ib.png');
    // DMC combo expansion sheets (3 Venice + 3 built-in, all 480x330 cells, footY=285)
    this.load.image('paddyDmcMillion', 'assets/paddy/venice-dmc-million-ib.png');
    this.load.image('fxHighTimeClaw', 'assets/fx/hightime-claw.png');
    this.load.image('paddyDmcHighTime', 'assets/paddy/venice-dmc-hightime-ib.png');
    this.load.image('paddyDmcAirHike', 'assets/paddy/venice-dmc-airhike-ib.png');
    this.load.image('paddyDmcAerialRave', 'assets/paddy/venice-dmc-aerialrave-ib.png');
    this.load.image('paddyDmcMeteor', 'assets/paddy/venice-dmc-meteor-ib.png');
    this.load.image('paddyDmcRoundTrip', 'assets/paddy/venice-dmc-roundtrip-ib.png');
    this.load.image('paddyDmcClawWave', 'assets/paddy/venice-dmc-clawwave-ib.png');
    this.load.image('paddyDmcAcrobat', 'assets/paddy/venice-dmc-acrobat-ib.png');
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
