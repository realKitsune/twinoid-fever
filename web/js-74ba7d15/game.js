// Portage de clients/com/{Game,Sprite,Phys}.hx et run/src/Cs.hx.
// mt.flash.Volatile (anti-triche) est remplacé par des variables ordinaires.
import { DObj, SP, Clip, DepthManager, Stage, mm, random } from './engine.js';
import { Num, Filt, FxFlash } from './lib.js';

export const Cs = {
  mcw: 400,
  mch: 400,
  mcrh: 436,
  omcw: 240,
  omch: 240,
  DIR: [[1, 0], [0, 1], [-1, 0], [0, -1]],
  DDIR: [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]],
  GDIR: [[1, 1], [-1, 1], [-1, -1], [1, -1]],
  getAngleDir(a) {
    for (let di = 0; di < 4; di++) {
      const da = Num.hMod(a - di * 1.57, 3.14);
      if (Math.abs(da) < 0.785) return di;
    }
    return -1;
  },
};

// Arr.shuffle (mt.bumdum9.Lib)
export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = random(i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// ===== com/Sprite.hx =====
export class Sprite {
  static LIST = [];

  constructor(mc) {
    this.root = mc;
    if (mc) mc.obj = this;
    Sprite.LIST.push(this);
    this.x = mc ? mc.x : 0;
    this.y = mc ? mc.y : 0;
    if (mc && mc.x === 0 && mc.y === 0) {
      mc.x = -100;
      mc.y = -100;
      this.x = 0;
      this.y = 0;
    }
    this.scale = 1;
  }
  setScale(n) {
    this.scale = n;
    this.root.scaleX = n;
    this.root.scaleY = n;
  }
  update() { this.updatePos(); }
  kill() {
    if (this.root && this.root.parent) this.root.parent.removeChild(this.root);
    const i = Sprite.LIST.indexOf(this);
    if (i >= 0) Sprite.LIST.splice(i, 1);
  }
  updatePos() {
    this.root.x = this.x;
    this.root.y = this.y;
  }
  recalPos(n = 1) {
    this.root.x = Math.trunc(this.x / n) * n;
    this.root.y = Math.trunc(this.y / n) * n;
  }
  getDist(o) {
    const dx = o.x - this.x, dy = o.y - this.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
  getAng(o) { return Math.atan2(o.y - this.y, o.x - this.x); }
  toward(o, c, lim = Infinity, limY = null) {
    if (lim == null) lim = Infinity;   // l'original convertit null en 1/0
    const dx = o.x - this.x, dy = o.y - this.y;
    const nx = Num.mm(-lim, dx * c, lim);
    const ny = Num.mm(-lim, dy * c, lim);
    this.x += nx;
    this.y += (limY == null) ? ny : (this.y + ny >= limY ? 0 : ny);
  }
}

// ===== com/Phys.hx =====
export class Phys extends Sprite {
  constructor(mc) {
    super(mc);
    this.frict = null;
    this.vx = 0;
    this.vy = 0;
    this.vr = 0;
    this.fr = 1;
    this.vsc = null;
    this.sleep = null;
    this.timer = null;
    this.fadeLimit = 10;
    this.fadeType = 0;
    this.alpha = 100;
    this.weight = null;
    this.endFunc = null;
    this.gy = null;
    this.groundCol = null;
    this.bounceFrict = 0.5;
  }
  setAlpha(n) {
    this.alpha = n;
    this.root.alpha = n;
  }
  update() {
    if (this.sleep != null) {
      this.sleep--;
      if (this.sleep < 0) {
        this.sleep = null;
        this.root.visible = true;
        this.root.play();
      }
      return;
    }
    if (this.weight != null) this.vy += this.weight;
    if (this.frict != null) {
      this.vx *= this.frict;
      this.vy *= this.frict;
    }
    this.x += this.vx;
    this.y += this.vy;
    this.root.rotation += this.vr;
    this.vr *= this.fr;
    if (this.vsc != null) {
      this.root.scaleX *= this.vsc;
      this.root.scaleY = this.root.scaleX;
    }
    if (this.gy != null) {
      if (this.y > this.gy) {
        this.y = this.gy;
        this.vy *= -this.bounceFrict;
        if (this.groundCol != null) this.groundCol();
      }
    }
    if (this.timer != null) {
      this.timer--;
      if (this.timer < this.fadeLimit) {
        const c = this.timer / this.fadeLimit;
        switch (this.fadeType) {
          case -1: break;
          case 0:
            this.root.scaleX = c * this.scale;
            this.root.scaleY = c * this.scale;
            break;
          case 1:
            this.root.visible = Math.trunc(this.timer) % 4 > 1;
            break;
          case 2:
            this.root.play();
            break;
          case 3:
            this.root.scaleY = c * this.scale * 0.01;
            break;
          case 4: {
            const n = (1 - c) * 16;
            Filt.blur(this.root, n, 0);
            this.root.alpha = c * this.alpha;
            break;
          }
          case 5:
            this.root.scaleX = c * this.scale * 0.01;
            break;
          default:
            this.root.alpha = c * this.alpha;
        }
        if (this.timer <= 0) {
          if (this.endFunc != null) this.endFunc();
          this.kill();
        }
      }
    }
    super.update();
  }
  towardSpeed(o, c, lim = Infinity) {
    const dx = o.x - this.x, dy = o.y - this.y;
    this.vx += Num.mm(-lim, dx * c, lim);
    this.vy += Num.mm(-lim, dy * c, lim);
  }
}

// ===== com/Game.hx =====
export class Game extends DObj {
  static DP_BG = 0;
  static DP_SPRITE2 = 1;
  static DP_SPRITE = 2;
  static DP_PART = 3;
  static WIDTH = 400;
  static HEIGHT = 400;
  static MAX = 100;
  static me = null;

  constructor() {
    super();
    Game.me = this;
    this.timeProof = false;
    this.click = false;
    this.active = false;
    this.id = 0;
    this.win = null;
    this.endTimer = null;
    this.end = null;
    this.onSetWin = null;
    this.dif = 0;
    this.step = 0;
    this.gameTime = 20000;
    this.gameTimeMax = 200;
    this.bg = null;
    this.shk = null;
    this.shkFrict = 0.5;

    this.box = new SP();
    this.dm = new DepthManager(this.box);
    this.addChild(this.box);

    this.__mouseDown = (e) => this.mouseDown(e);
    this.__mouseUp = (e) => this.mouseUp(e);

    this.initDecor();
  }
  initDecor() {}

  init(dif) {
    this.dif = dif;
    this.step = 1;
    Stage.addEventListener('mouseDown', this.__mouseDown);
    Stage.addEventListener('mouseUp', this.__mouseUp);
    this.gameTimeMax = this.gameTime;
  }

  update() {
    const a = Sprite.LIST.slice();
    for (const sp of a) sp.update();
    this.specialMaj();
    if (this.gameTime-- < 0 && this.win == null) this.outOfTime();
    if (this.endTimer != null) {
      this.endTimer--;
      if (this.endTimer <= 0) {
        if (this.end != null) this.end();
      }
    }
    this.updateFxShake();
  }
  specialMaj() {}

  setWin(fl, t = 7) {
    if (this.win != null) return;
    if (!fl) new FxFlash(this, 0.15, 0xFF0000);
    this.win = fl;
    this.endTimer = t;
    if (this.onSetWin != null) this.onSetWin(fl);
  }

  outOfTime() {
    if (!this.timeProof) this.setWin(false, 8);
  }

  // MOUSE
  mouseUp(e) { this.click = false; }
  mouseDown(e) {
    if (!this.click && this.active) this.onClick();
    this.click = true;
  }
  onClick() {}

  // FX
  fxShake(sh, shf = 0.5) {
    this.shk = sh;
    this.shkFrict = shf;
    this.updateFxShake();
  }
  updateFxShake() {
    if (this.shk == null) return;
    this.box.y = this.shk;
    this.shk *= -this.shkFrict;
    if (Math.abs(this.shk) < 0.2) {
      this.box.y = 0;
      this.shk = null;
    }
  }

  // TOOLS
  getMousePos() {
    const mc = this.box;
    return {
      x: Num.mm(0, mc.mouseX, Cs.mcw),
      y: Num.mm(0, mc.mouseY, Cs.mch),
    };
  }

  // COMPATIBILITE MINI-FEVER
  newSprite(link) {
    return new Sprite(this.dm.attach(link, Game.DP_SPRITE));
  }
  newPhys(link) {
    const sp = new Phys(this.dm.attach(link, Game.DP_SPRITE));
    sp.frict = 0.99;
    return sp;
  }
  zoomOld() {
    this.box.scaleX = Cs.mcw / Cs.omcw;
    this.box.scaleY = Cs.mch / Cs.omch;
  }
  getSmc(mc) { return mc.smc; }
  getMc(mc, inst) { return mc[inst]; }

  isGod(n) { return true; }

  // KILL
  kill() {
    Stage.removeEventListener('mouseDown', this.__mouseDown);
    Stage.removeEventListener('mouseUp', this.__mouseUp);
    if (this.parent != null) this.parent.removeChild(this);
    // seuls les Sprite de CE jeu sont retirés : un autre jeu peut déjà exister
    for (const sp of Sprite.LIST.slice())
      if (sp.root && this.contains(sp.root)) sp.kill();
  }
}

export { Num, mm, random };
