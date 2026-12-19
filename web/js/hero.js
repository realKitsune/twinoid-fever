// Portage de world/Hero.hx : le pingouin, ses déplacements de case en case
// (BFS de scores posé par Island.mapDistanceFrom) et la flèche de saut.
import { DObj } from './engine.js';
import { Num, Col, Filt } from './lib.js';
import { Sprite } from './pix.js';
import { Gfx } from './gfx.js';
import { Island, Cs, W } from './island.js';

export class Hero {
  static DX = 8;
  static DY = 12;
  static WALK_SPEED = 0.12;

  constructor(isl, sq) {
    this.island = isl;
    isl.respawn = sq;
    this.root = new Sprite();
    isl.dm.add(this.root, Island.DP_ELEMENTS);
    this.sprite = new Sprite();
    this.sprite.y = -5;
    this.root.addChild(this.sprite);
    this.dir = -1;
    this.step = 'WAIT';
    this.coef = 0;
    this.trg = null;
    this.arrow = null;
    this.arrows = null;
    this.arrowDir = null;
    this.face();
    this.setSquare(sq);
    this.wait();
  }

  setDir(di, force = false) {
    if (this.dir === di && !force) return;
    this.dir = di;
    const a = ['hero_right', 'hero_front', 'hero_left', 'hero_back'];
    this.sprite.setAnim(Gfx.hero.getAnim(a[di]));
    this.sprite.anim.goto(2);
  }
  face() {
    this.setDir(1, true);
    this.sprite.anim.goto(0);
    this.sprite.anim.play(0);
  }

  update() {
    switch (this.step) {
      case 'WAIT':
        break;
      case 'MOVE': {
        const coefSpeed = W.loader.have('Shoes') ? 1 : 0.5;
        this.coef = Math.min(this.coef + Hero.WALK_SPEED * coefSpeed, 1);
        this.sprite.anim.play(coefSpeed);
        const dx = this.trg.x - this.sq.x;
        const dy = this.trg.y - this.sq.y;
        const x = this.sq.x + dx * this.coef;
        const y = this.sq.y + dy * this.coef;
        this.setPos(x, y);
        if (this.coef === 1) {
          this.sq = this.trg;
          this.coef = 0;
          if (this.trg.score === 0) {
            this.wait();
            W.world.setControl(true);
          } else {
            this.chooseNextTarget();
          }
        }
        break;
      }
    }
  }

  setSquare(sq) {
    this.sq = sq;
    this.island.mapDistanceFrom(sq);
    this.setPos(sq.x, sq.y);
  }
  setPos(x, y) {
    this.root.x = Math.trunc(x * 16 + Hero.DX);
    this.root.y = Math.trunc(y * 16 + Hero.DY);
  }

  wait() {
    this.step = 'WAIT';
    this.island.mapDistanceFrom(this.sq);
    this.sprite.anim.goto(0);
    this.sprite.anim.play(0);
  }

  goto(trg) {
    this.removeArrow();
    this.island.mapDistanceFrom(trg);
    this.step = 'MOVE';
    this.coef = 0;
    this.chooseNextTarget();
    if (this.step === 'MOVE') {
      W.inter.hideHint();
      W.world.setControl(false);
    }
  }

  chooseNextTarget() {
    this.trg = this.sq.rnei[0];
    let lim = 999;
    for (const nsq of this.sq.rnei) {
      if (nsq.score > -1 && nsq.score < lim) {
        this.trg = nsq;
        lim = nsq.score;
      }
    }
    let di = 0;
    for (const nsq of this.sq.dnei) {
      if (nsq === this.trg) break;
      di++;
    }
    this.setDir(di);
    this.sprite.anim.play(1);
    if (this.trg.trigSide()) {
      this.wait();
    }
  }

  isWaiting() { return this.step === 'WAIT'; }

  // JUMP ARROW
  initJumpArrow(di) {
    this.arrowDir = di;
    this.arrow = new DObj();
    this.root.addChild(this.arrow);
    const d = Cs.DIR[di];
    this.arrow.x = d[0] * 16;
    this.arrow.y = d[1] * 16 - 8;
    Filt.glow(this.arrow, 2, 40, 0xFFFFFF);
    this.arrows = [];
    for (let i = 0; i < 3; i++) {
      const sp = new Sprite();
      this.arrow.addChild(sp);
      if (this.island.isSafe()) sp.drawFrame(Gfx.inter.get('classic_arrow'));
      else sp.setAnim(Gfx.inter.getAnim('rainbow_arrow'));
      if (i !== 2) {
        sp.tint = { coef: 0.7, color: 0 };
        sp.y += 2 - i;
      }
      sp.rotation = di * 90;
      this.arrows.push(sp);
    }
  }
  removeArrow() {
    if (this.arrow == null) return;
    for (const sp of this.arrows) sp.kill();
    this.root.removeChild(this.arrow);
    this.arrow = null;
    this.arrowDir = null;
  }
  getMouseDir() {
    let a = Math.atan2(this.root.mouseY, this.root.mouseX) + 0.77;
    a = Num.sMod(a, Math.PI * 2) / (Math.PI * 2);
    return Math.trunc(a * 4);
  }

  swapToIsland(isl) {
    this.island = isl;
    isl.dm.add(this.root, Island.DP_ELEMENTS);
  }
}
