// Pack 8a — portages ligne à ligne de Frog, Tubulo, Taquin, FlowerBounce
// et Umbrella (atlas_games8 + umbrella dans games3).
// Notes d'adaptation :
//  - les CLICK/ROLL_OVER par tuile (Tubulo, Taquin) deviennent des hit-tests ;
//  - le masque du parapluie (Umbrella) est un rect __clip ; le fx GotoAndStop de
//    l'impact des shurikens est réduit au gotoAndStop immédiat.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, FxFlash } from '../lib.js';

// ===== Frog (id 60) : faire sauter la grenouille dans le trou =====
export class Frog extends Game {
  init(dif) {
    this.gameTime = 360;
    super.init(dif);
    this.mancheSize = 30;
    this.canneSize = 80;
    this.tensionMax = 80;
    this.limit = 700;
    this.gl = Cs.omch - 10;
    this.cRot = -1.57;
    this.bRot = 0;
    this.nerveMax = 1000;
    this.nerve = this.nerveMax;
    this.flEat = false;
    this.looseTimer = null;
    this.camBox = { xMin: -9999.9, xMax: 9999.9, yMin: 0.0, yMax: 0.0, cx: 0.1, sp: 1.0 };
    this.attachElements();
    this.ob = { x: this.bait.x, y: this.bait.y };
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('frog_bg', 0);

    // FROG
    this.frog = this.newPhys('mcFrog');
    this.frog.x = this.limit - (50 + this.dif * 250);
    this.frog.y = this.gl;
    this.frog.updatePos();

    // CANNE
    this.canne = this.newSprite('mcCanne');
    this.canne.x = Cs.omcw * 0.5;
    this.canne.y = Cs.omch * 0.5;
    this.canne.root.rotation = this.cRot / 0.0174;
    this.canne.updatePos();
    this.canne.root.graphics = this.canne.root.graphics || null;

    // APPAT
    this.bait = this.newPhys('mcFrogBait');
    this.bait.x = Cs.omcw - 0.5;
    this.bait.y = Cs.omch - 0.5;
    this.bait.weight = 0.7;
    this.bait.updatePos();

    // FIL
    this.fil = this.dm.empty(Game.DP_SPRITE);

    // la canne dessine dans son propre graphics : un SP enfant fait l'affaire
    this.canneGfx = new SP();
    this.canne.root.addChild(this.canneGfx);

    // DECOR
    this.decor = this.dm.attach('mcFrogDecor', Game.DP_SPRITE);
    this.decor.y = this.gl;
  }
  // (les stop() de la timeline mcFrog — frames 1/20/42/60 — sont joués par le moteur)
  update() {
    super.update();

    switch (this.step) {
      case 1:
        this.moveCam();
        this.moveCanne();
        this.checkFrog();
        this.ob = { x: this.bait.x, y: this.bait.y };
        break;

      case 2:
        this.moveCam();
        this.moveCanne();
        if (this.flEat) {
          this.frog.x = this.bait.x;
          this.frog.y = this.bait.y;
          const dr = -90 - this.frog.root.rotation;
          this.frog.vr += dr * 0.01;
        } else {
          this.checkLand();
          if (this.frog.weight != null) {
            const a = Math.atan2(this.frog.vy, this.frog.vx);
            this.frog.root.rotation = a / 0.0174;
            this.checkEat();
          }
        }
        if (this.looseTimer != null) {
          this.looseTimer--;
          if (this.looseTimer < 0) {
            this.setWin(false, 30);
            this.looseTimer = 0;
          }
        }
        break;
    }
    this.canne.root.x = this.canne.x;
    this.canne.root.y = this.canne.y;
    this.bait.root.x = this.bait.x;
    this.bait.root.y = this.bait.y;
  }
  moveCam() {
    const cc = 0.6;
    const x = Cs.omcw * this.camBox.cx - this.frog.x;
    const y = Cs.omch * 0.5 - this.frog.y;

    const dx = x / cc - this.box.x;
    const dy = y / cc - this.box.y;

    const co = this.camBox.sp;
    this.box.x += dx * co;
    this.box.y += dy * co;

    this.box.x = Num.mm(this.camBox.xMin, this.box.x, this.camBox.xMax);
    this.box.y = Num.mm(this.camBox.yMin, this.box.y, this.camBox.yMax);
  }
  moveCanne() {
    // ROT
    let tr = -1.0;
    if (this.click) tr = -2.7;
    const drr = tr - this.cRot;
    this.cRot += drr * 0.2;
    this.canne.root.rotation = this.cRot / 0.0174;

    // MOVE (quirk d'origine : x en coords box, y en coords jeu)
    const mp = { x: this.box.mouseX, y: this.mouseY };
    this.canne.toward(mp, 0.5, null);

    // DRAW CANNE
    const cs = this.getCanneSize();
    this.canneGfx.graphics.clear();
    this.canneGfx.graphics.lineStyle(3, 0x8B6830, 1);
    this.canneGfx.graphics.moveTo(this.mancheSize, 0);
    const cx = Math.cos(this.bRot) * cs + this.mancheSize;
    const cy = Math.sin(this.bRot) * cs;
    this.canneGfx.graphics.curveTo(this.mancheSize + cs * 0.8, 0, cx, cy);

    const bx = this.canne.x + Math.cos(this.cRot) * this.mancheSize;
    const by = this.canne.y + Math.sin(this.cRot) * this.mancheSize;

    const px = bx + Math.cos(this.cRot + this.bRot) * (this.canneSize - Math.abs(this.bRot) * 10);
    const py = by + Math.sin(this.cRot + this.bRot) * (this.canneSize - Math.abs(this.bRot) * 10);

    // BAIT + TENSION
    const dx = px - this.bait.x;
    const dy = py - this.bait.y;

    const dist = Math.sqrt(dx * dx + dy * dy);
    const a = Math.atan2(dy, dx);
    let g = null;
    let pression = null;
    if (dist > this.tensionMax) {
      const c = (dist - this.tensionMax) / this.tensionMax;
      const p = 20;
      pression = { a, p: c * p };

      this.bait.vx += Math.cos(a) * c * p;
      this.bait.vy += Math.sin(a) * c * p;

      const lim = 0.2;
      if (c > lim) {
        this.bait.x = px - Math.cos(a) * this.tensionMax * (1 + lim);
        this.bait.y = py - Math.sin(a) * this.tensionMax * (1 + lim);
      }
    } else {
      g = (this.tensionMax - dist) * 0.5;
    }

    this.bait.vx *= 0.95;
    this.bait.vy *= 0.95;

    // TENSION BOIS
    if (pression != null) {
      const sa = pression.a - this.cRot;
      const pr = Math.sin(sa + 3.14) * pression.p;
      this.bRot += pr * 0.02 * (this.bait.weight + (this.flEat ? 2 : 0));
    }
    this.bRot *= 0.9;

    // DRAW
    this.fil.graphics.clear();
    this.fil.graphics.lineStyle(1, 0xFFFFFF, 1);
    this.fil.graphics.moveTo(px, py);
    if (g == null) {
      this.fil.graphics.lineTo(this.bait.x, this.bait.y);
    } else {
      const mx = (this.bait.x + px) * 0.5;
      const my = (this.bait.y + py) * 0.5 + g;
      this.fil.graphics.curveTo(mx, my, this.bait.x, this.bait.y);
    }
  }
  getCanneSize() {
    return this.canneSize - Math.abs(this.bRot) * 15;
  }
  checkFrog() {
    this.nerve = Math.min(this.nerve + 2, 1000);
    const d1 = this.frog.getDist(this.bait);
    const d2 = this.bait.getDist(this.ob);
    const c = Math.max(0, 180 - d1) / 180;
    this.nerve -= c * d2 * 8;

    if (this.nerve < 0) {
      this.initJump();
    } else {
      const frame = 20 - Math.round((this.nerve / this.nerveMax) * 10);
      this.frog.root.gotoAndStop(frame);
    }

    // EYES
    const a = this.frog.getAng(this.bait);
    const f = this.frog.root;
    if (f.h && f.h.h && f.h.h.o && f.h.h.o.p) {
      f.h.h.o.p.x = 1.8 * (1 - c) * Math.cos(a);
      f.h.h.o.p.y = 1.8 * (1 - c) * Math.sin(a);
    }
  }
  initJump() {
    this.step = 2;
    const a = this.frog.getAng(this.bait);
    const d = this.frog.getDist(this.bait);
    const p = 16 + d * 0.02;
    this.frog.vx += Math.cos(a) * p;
    this.frog.vy += Math.sin(a) * p;
    this.frog.weight = 1;
    this.frog.root.gotoAndPlay('jump');
    this.camBox.yMin = -200;
    this.camBox.yMax = 0;
    this.camBox.cx = 0.5;
    this.camBox.sp = 0.2;
    this.camBox.xMax = -this.frog.x;
    this.timeProof = true;
  }
  checkEat() {
    const d = this.frog.getDist(this.bait);
    if (d < 20) {
      this.flEat = true;
      this.bait.vx += this.frog.vx;
      this.bait.vy += this.frog.vy;
      this.bait.root.visible = false;
      this.frog.weight = null;
      this.frog.vx = 0;
      this.frog.vy = 0;
      this.frog.vr = 0;
      this.frog.root.gotoAndStop('eat');
      this.camBox.sp = 0;

      this.looseTimer = 12;
    }
  }
  checkLand() {
    let g = this.gl;
    if (this.frog.x > this.limit) g += 120;
    if (this.frog.y > g) {
      this.frog.y = g;
      this.frog.weight = null;
      this.frog.vx = 0;
      this.frog.vy = 0;
      if (g === this.gl) {
        this.frog.root.gotoAndStop('1');
        this.frog.root.rotation = 0;
        this.setWin(false, 20);
      } else {
        this.setWin(true, 20);
        this.frog.root.gotoAndPlay('impact');
        for (let i = 0; i < 20; i++) {
          const mc = this.newPhys('mcPartDirt');
          mc.x = this.frog.x;
          mc.y = this.frog.y;
          mc.vx = 5 * (Math.random() * 2 - 1);
          mc.vy = -(3 + Math.random() * 6);
          mc.setScale(0.3 + Math.random() * 0.6);
          mc.weight = 0.5;
          mc.updatePos();
        }
      }
    }
  }
}

// ===== Tubulo (id 59) : colorier tous les tubes en vert =====
export class Tubulo extends Game {
  init(dif) {
    this.gameTime = 360;
    super.init(dif);
    this.xMax = 4;
    this.yMax = 4;
    this.size = 40;
    this.can = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ];
    this.decal = 0;
    this.flCheck = false;
    this.moveList = [];
    this.hover = null;
    this.initPuzzle();
    this.attachElements();
    this.zoomOld();
  }
  initPuzzle() {
    this.tubeList = [];
    for (let x = 0; x < this.xMax; x++) {
      this.tubeList[x] = [];
      for (let y = 0; y < this.yMax; y++) this.tubeList[x].push({ id: 0, mc: null, p: 100.0, tp: null });
    }
    this.shufflePuzzle();
  }
  shufflePuzzle() {
    const max = 1 + Math.round(this.dif * 8);
    for (let i = 0; i < max; i++) {
      const x = random(this.xMax);
      const y = random(this.yMax);
      for (const cn of this.can) {
        const cx = x + cn.x;
        const cy = y + cn.y;
        if (this.isIn(cx, cy)) {
          const info = this.tubeList[cx][cy];
          info.id = (info.id + 2) % 3;
        }
      }
    }
  }
  isIn(x, y) {
    return x >= 0 && x < this.xMax && y >= 0 && y < this.yMax;
  }
  attachElements() {
    this.dm.attach('tubulo_bg', 0);

    const bx = Cs.omcw * 0.5;
    const by = Cs.omch * 0.5 - this.size * (this.yMax + this.xMax) * 0.125;

    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.newSprite('mcTube');
        const slot = this.tubeList[x][y];
        mc.x = bx + x * this.size * 0.5 + y * (-this.size * 0.5);
        mc.y = by + x * this.size * 0.4 + y * this.size * 0.4;
        mc.root.scaleX = this.size * 0.01;
        mc.root.scaleY = this.size * 0.01;
        mc.root.tube.gotoAndStop(slot.id + 1);
        mc.updatePos();
        this.tubeList[x][y].mc = mc;
        slot.gx = x;
        slot.gy = y;
      }
    }
  }
  // le CLICK/ROLL_OVER par tube devient un hit-test iso au plus proche
  pickTube() {
    const mp = this.getMousePos();
    let best = null, bd = 1e9;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.tubeList[x][y].mc;
        const dx = Math.abs(mp.x - mc.x);
        const dy = Math.abs(mp.y - (mc.y - this.size * 0.15));
        const d = dx + dy * 2;
        if (dx < this.size * 0.5 && dy < this.size * 0.45 && d < bd) {
          bd = d;
          best = { x, y };
        }
      }
    }
    return best;
  }
  onClick() {
    const t = this.pickTube();
    if (t) this.select(t.x, t.y);
  }
  select(x, y) {
    if (this.step === 2) return;
    this.moveList = [];
    this.step = 2;
    this.decal = 0;
    this.flCheck = true;
    for (const cn of this.can) {
      const cx = x + cn.x;
      const cy = y + cn.y;
      if (!this.isIn(cx, cy)) continue;
      const info = this.tubeList[cx][cy];
      this.moveList.push(info.mc.root);
      info.id = (info.id + 1) % 3;
    }
  }
  setColorAround(x, y, p) {
    for (const cn of this.can) {
      const cx = x + cn.x;
      const cy = y + cn.y;
      if (this.isIn(cx, cy)) this.tubeList[cx][cy].tp = p;
    }
  }
  update() {
    super.update();

    // survol : éclaircit le groupe visé
    if (this.win == null) {
      const t = this.pickTube();
      if ((t && (!this.hover || t.x !== this.hover.x || t.y !== this.hover.y)) || (!t && this.hover)) {
        if (this.hover) this.setColorAround(this.hover.x, this.hover.y, 100);
        if (t) this.setColorAround(t.x, t.y, 70);
        this.hover = t;
      }
    }

    switch (this.step) {
      case 1:
        this.checkLight();
        break;
      case 2: {
        this.checkLight();
        this.decal += 40;
        if (this.decal > 314) {
          this.step = 1;
          this.decal = 314;
        }

        for (let i = 0; i < this.moveList.length; i++) {
          const mc = this.moveList[i];
          mc.tube.y = Math.sin(this.decal / 100) * this.size * 2;
        }
        if (this.flCheck && this.decal > 157) {
          this.checkColor();
          this.flCheck = false;
        }
        break;
      }
    }
  }
  checkLight() {
    for (let x = 0; x < this.tubeList.length; x++) {
      for (let y = 0; y < this.tubeList[x].length; y++) {
        const info = this.tubeList[x][y];
        if (info.tp != null) {
          const dif = info.tp - info.p;
          info.p += dif * 0.2;
          Col.setPercentColor(info.mc.root, 1 - info.p * 0.01, 0xFFFFFF);
        }
      }
    }
  }
  checkColor() {
    let win = true;
    for (let x = 0; x < this.tubeList.length; x++) {
      for (let y = 0; y < this.tubeList[x].length; y++) {
        const info = this.tubeList[x][y];
        info.mc.root.tube.gotoAndStop(info.id + 1);
        if (info.id !== 0) win = false;
      }
    }
    if (win) {
      this.setWin(true, 50);
      this.hover = null;
    }
  }
}

// ===== Taquin (id 62) : reconstituer le puzzle =====
export class Taquin extends Game {
  init(dif) {
    this.gameTime = 600 - dif * 100;
    super.init(dif);

    this.size = 320;
    this.side = 3;
    if (dif > 1) this.side++;

    this.free = { x: 0, y: 0 };

    this.attachElements();
    this.shufflePuzzle();
    for (const mc of this.sList) mc.mc.updatePos();
  }
  attachElements() {
    this.bg = this.dm.attach('taquin_bg', 0);
    this.cx = (Cs.mcw - this.size) * 0.5;
    this.cy = (Cs.mch - this.size) * 0.5;

    // CADRE
    let c = this.dm.attach('mcTaquinCadre', Game.DP_SPRITE);
    c.x = this.cx;
    c.y = this.cy;
    c.gotoAndStop(1);

    // SLOTS
    this.sList = [];
    this.ec = this.size / this.side;
    let id = 0;
    const picFrame = random(3) + 1;
    for (let x = 0; x < this.side; x++) {
      for (let y = 0; y < this.side; y++) {
        if (this.free.x !== x || this.free.y !== y) {
          const mc = this.newSprite('mcTaquinSlot');
          mc.x = this.cx + x * this.ec;
          mc.y = this.cy + y * this.ec;
          mc.root.scaleX = this.ec * 0.01;
          mc.root.scaleY = this.ec * 0.01;
          mc.updatePos();
          const pic = new DepthManager(mc.root.s).attach('mcTaquinPicture', 0);
          const cc = (100 / this.ec);
          pic.gotoAndStop(picFrame);
          pic.scaleX = cc;
          pic.scaleY = cc;
          pic.x = -x * this.ec * cc;
          pic.y = -y * this.ec * cc;
          const o = { mc, x, y, id };
          this.sList.push(o);
        }
        id++;
      }
    }

    // CADRE
    c = this.dm.attach('mcTaquinCadre', Game.DP_SPRITE + 1);
    c.x = this.cx;
    c.y = this.cy;
    c.gotoAndStop(2);
  }
  shufflePuzzle() {
    const max = Math.trunc(2 + (this.dif * 30));
    let i = 0;
    let guard = 0;
    while (i < max && ++guard < 100000) {
      const o = this.sList[random(this.sList.length)];
      const d = Math.abs(this.free.x - o.x) + Math.abs(this.free.y - o.y);
      if (d === 1) {
        this.swap(o);
        i++;
      }
    }
    if (this.checkWin()) {
      this.shufflePuzzle();
      return;
    }
    for (const o of this.sList) {
      o.mc.x = this.cx + o.x * this.ec;
      o.mc.y = this.cy + o.y * this.ec;
    }
  }
  update() {
    switch (this.step) {
      case 1:
        this.sList.sort((a, b) => a.mc.y < b.mc.y ? -1 : 1);
        for (const o of this.sList) {
          const pos = {
            x: this.cx + o.x * this.ec,
            y: this.cy + o.y * this.ec,
          };
          o.mc.toward(pos, 0.5, null);
          this.dm.over(o.mc.root);
        }
        break;
    }
    super.update();
  }
  // le CLICK par tuile devient un hit-test sur la grille
  onClick() {
    if (this.win != null) return;
    const mp = this.getMousePos();
    for (const o of this.sList) {
      if (mp.x >= this.cx + o.x * this.ec && mp.x < this.cx + (o.x + 1) * this.ec
        && mp.y >= this.cy + o.y * this.ec && mp.y < this.cy + (o.y + 1) * this.ec) {
        this.select(o);
        return;
      }
    }
  }
  select(o) {
    if (Math.abs(this.free.x - o.x) + Math.abs(this.free.y - o.y) === 1) {
      this.swap(o);
      if (this.free.x === 0 && this.free.y === 0 && this.checkWin()) {
        for (const oo of this.sList) {
          new FxFlash(oo.mc.root, 0.1);

          const ec = 150;
          for (let i = 0; i < 3; i++) {
            const p = this.newPhys('pixiz_twinkle');
            p.x = 200 + (Math.random() * 2 - 1) * ec;
            p.y = 200 + (Math.random() * 2 - 1) * ec;
            p.vx = 0;
            p.vy = 0;
            p.root.gotoAndPlay(random(10) + 1);
            p.weight = 0.05 + Math.random() * 0.1;
            p.timer = 16 + random(10);
            p.setScale(0.3 + Math.random() * 2);
            p.updatePos();
            this.dm.add(p.root, Game.DP_PART);
          }
        }
        this.setWin(true, 20);
      }
    }
  }
  swap(o) {
    const x = o.x;
    const y = o.y;
    o.x = this.free.x;
    o.y = this.free.y;
    this.free.x = x;
    this.free.y = y;
  }
  checkWin() {
    for (const o of this.sList) {
      if (o.id !== Math.round(o.y + o.x * this.side)) {
        return false;
      }
    }
    return true;
  }
}

// ===== FlowerBounce (id 93) : ramasser toutes les fleurs =====
export class FlowerBounce extends Game {
  static RAY = 11;
  static FRAY = 15;
  static MRAY = 13;
  init(dif) {
    this.gameTime = 500 - Math.trunc(dif * 100);
    super.init(dif);
    this.gl = Cs.omch - 6;
    this.speed = 0;
    this.power = 20;
    this.pc = 1;
    this.scrx = 0.0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('flowerBounce_bg', 0);

    // FLOWER
    this.fList = [];
    for (let i = 0; i < 3; i++) {
      const mc = this.dm.attach('mcBallSeekerFlower', Game.DP_SPRITE);
      while (mc.x === 0 || Math.abs(mc.x - Cs.omcw * 0.5) < 30) mc.x = FlowerBounce.FRAY + Math.random() * (Cs.omcw * 2 - FlowerBounce.FRAY * 2);
      mc.y = FlowerBounce.FRAY + Math.random() * 100;
      mc.scaleX = 0.75;
      mc.scaleY = 0.75;
      mc.dec = Math.random() * 628;
      mc.rm = false;
      this.fList.push(mc);
    }

    // MONSTER
    this.mList = [];
    const max = Math.floor(this.dif * 7);
    for (let i = 0; i < max; i++) {
      const mc = this.dm.attach('mcBallSeekerBomb', Game.DP_SPRITE);
      while (mc.x === 0 || Math.abs(mc.x - Cs.omcw * 0.5) < 30) mc.x = FlowerBounce.MRAY + Math.random() * (Cs.omcw * 2 - FlowerBounce.MRAY * 2);
      mc.y = FlowerBounce.MRAY + Math.random() * (Cs.omch - FlowerBounce.MRAY * 3);
      this.mList.push(mc);
    }

    // SHADE
    this.shade = this.dm.attach('mcBallSeekerShade', Game.DP_SPRITE);
    this.shade.x = Cs.omcw * 0.5;
    this.shade.y = this.gl;

    // BALL
    this.ball = this.newPhys('mcBallSeeker');
    this.ball.x = Cs.omcw * 0.5;
    this.ball.y = Cs.omch * 0.5;
    this.ball.weight = 1;
    this.ball.updatePos();
    this.ball.root.stop();
    this.ball.frict = 1;
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        this.updateBall();
        this.updateFlower();

        for (const mc of this.mList.slice()) {
          const dist = this.ball.getDist({ x: mc.x, y: mc.y });
          if (dist < FlowerBounce.MRAY + FlowerBounce.RAY) {
            this.pc = 0.01;

            const p = this.newPhys('partSeekerPlouch');
            p.x = mc.x;
            p.y = mc.y;
            p.updatePos();
            p.timer = p.root.totalFrames;
            p.fadeType = -1;
            mc.parent.removeChild(mc);
            this.mList.splice(this.mList.indexOf(mc), 1);
          }
        }

        if (this.fList.length === 0) this.setWin(true, 10);

        // SCROLL
        const sx = Num.mm(-Cs.omcw, -(this.ball.x - Cs.omcw * 0.5), 0) - this.scrx;
        this.scrx += sx * 0.1;
        this.box.x = this.scrx * Cs.mcw / Cs.omcw;
        break;
      }
    }
  }
  updateBall() {
    const ball = this.ball;
    const dx = this.box.mouseX - ball.x;
    this.speed += dx * 0.01 * this.pc;
    this.speed *= 0.9;
    ball.root.rotation += this.speed * 8;

    this.pc = Math.min((this.pc + 0.003) * 1.008, 1);
    if (ball.y + FlowerBounce.RAY > this.gl) {
      ball.y = this.gl - FlowerBounce.RAY;
      ball.vy = -this.power * this.pc;
      ball.vx = this.speed;
    }

    const bound = -0.8;
    if (ball.x < FlowerBounce.RAY || ball.x > Cs.omcw * 2 - FlowerBounce.RAY) {
      ball.x = Num.mm(FlowerBounce.RAY, ball.x, Cs.omcw * 2 - FlowerBounce.RAY);
      ball.vx *= bound;
    }

    let frame = '1';
    if (this.pc < 0.5) {
      frame = '2';
      if (random(Math.trunc(20 * this.pc)) === 0) {
        const p = this.newPhys('partSeekerKofKof');
        p.x = ball.x + (Math.random() * 2 - 1) * FlowerBounce.RAY * 0.8;
        p.y = ball.y + (Math.random() * 2 - 1) * FlowerBounce.RAY * 0.8;
        p.weight = -(0.1 + Math.random() * 0.1);
        p.vx = (Math.random() * 2 - 1) * 1.5;
        p.updatePos();
        p.root.rotation = Math.random() * 360;
        p.frict = 1;
        p.timer = 20;
        p.fadeType = 1;
      }
    }
    ball.root.gotoAndStop(frame);

    const mc = ball.root.light;
    if (mc != null) mc.rotation = -ball.root.rotation;

    ball.root.x = ball.x;
    ball.root.y = ball.y;
    this.shade.x = ball.x;
  }
  updateFlower() {
    let flDone = true;
    for (const mc of this.fList.slice()) {
      const dist = this.ball.getDist({ x: mc.x, y: mc.y });

      mc.dec = (mc.dec + 40) % 628;
      if (mc.fleur) mc.fleur.rotation += 1.5;
      if (mc.ray) mc.ray.rotation++;

      if (mc.rm) {
        mc.scaleX *= 0.5;
        mc.scaleY = mc.scaleX;
        if (mc.scaleX < 0.02) {
          mc.parent.removeChild(mc);
          this.fList.splice(this.fList.indexOf(mc), 1);
        }
      } else {
        if (dist < FlowerBounce.FRAY + FlowerBounce.RAY) {
          mc.rm = true;
          if (mc.fleur) mc.fleur.visible = false;
          for (let n = 0; n < 8; n++) {
            const p = this.newPhys('partRayArc');
            p.x = mc.x;
            p.y = mc.y;
            p.vr = 0.5 + Math.random() * 4;
            p.fadeType = 3;
            p.timer = 10 + random(10);
            p.updatePos();
            p.root.rotation = Math.random() * 360;
            p.root.scaleX = 0.6 + Math.random() * 0.8;
          }
        }
        flDone = false;
      }
    }
    if (flDone) this.timeProof = true;
  }
}

// ===== Umbrella (id 64) : protéger le chat =====
export class Umbrella extends Game {
  static GY = 340;
  init(dif) {
    this.gameTime = 320;
    super.init(dif);

    this.catSpeed = 1 + dif * 4;
    this.shurikenSpeed = 60;
    this.ray = 110 - dif * 40;
    this.freq = 0.25 + dif * 0.25;
    this.wind = (Math.random() * 2 - 1) * 0.25;

    this.startCoef = 0;

    this.shurikens = [];
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('umbrella_bg', 0);

    // SHADE
    this.shade = this.dm.attach('umbrella_shade', 0);
    this.shade.y = Umbrella.GY;

    // GROUND
    this.ground = this.dm.empty(Game.DP_SPRITE);

    // DEPTHS
    this.depths = [];
    for (let i = 0; i < 400; i++) if (i < 200 || i > 202) this.depths.push(i);

    this.gdm = new DepthManager(this.ground);

    // CAT
    this.cat = this.gdm.attach('umbrella_cat', 200);
    this.cat.x = Cs.mcw * 0.5;
    this.cat.y = Umbrella.GY;
    this.cat.wait = 20 + random(20);
    this.cat.tx = null;
    this.cat.stop();

    // UMB
    this.umb = new Phys(this.gdm.attach('umbrella_tool', 201));
    this.umb.x = Cs.mcw * 0.5;
    this.umb.y = Cs.mch * 0.5;
    this.umb.setScale(this.ray * 0.02);
    this.umb.frict = 0.95;
  }
  // (timeline umbrella_cat : frame 11 gotoAndStop(1) = boucle de marche, frame 98 stop —
  //  jouée par le moteur)
  update() {
    super.update();
    this.startCoef = Math.min(this.startCoef + 0.01, 1);

    this.freq += 0.001;
    if (Math.random() < this.freq * Math.pow(this.startCoef, 4) && this.gameTime < 380) this.addShuriken();

    switch (this.step) {
      case 1:
        this.moveUmb();
        this.moveCat();
        break;
      case 2:
        this.moveUmb();
        break;
      case 3:
        break;
    }
    this.moveShurikens();
  }
  moveCat() {
    if (this.cat.wait-- > 0) return;
    if (this.cat.tx == null) {
      const ma = 30;
      this.cat.tx = ma + random(Cs.mcw - 2 * ma);
    }
    const dx = this.cat.tx - this.cat.x;
    this.cat.x += Num.mm(-this.catSpeed, dx * 0.5, this.catSpeed);
    this.cat.scaleX = (dx > 0) ? 1 : -1;

    if (Math.abs(dx) < 1) {
      this.cat.tx = null;
      this.cat.wait = 10 + random(30);
    }
    this.cat.play();
  }
  moveUmb() {
    const mp = this.getMousePos();
    const dx = mp.x - this.umb.x;
    const dy = mp.y + 40 * (this.ray * 0.02) - this.umb.y;

    let lim = 30;
    this.umb.x += Num.mm(-lim, dx * 0.25, lim);
    this.umb.y += Num.mm(-lim, dy * 0.25, lim);

    lim = 320;
    if (this.umb.y > lim) {
      const ddx = this.cat.x - this.umb.x;
      if (Math.abs(ddx) < 28 && (this.umb.vy > 5 || (dy > 80 && this.gameTime < 300)) && this.step === 1) {
        this.cat.gotoAndPlay('shuriken');
        this.setWin(false, 20);
        this.step = 3;
        this.umb.vy = 14;
        this.umb.frict = 0.7;
        this.cat.x = this.umb.x;
        // masque : le parapluie s'enfonce derrière le sol
        const mask = new Clip(Stage.lib, 'umbrella_mask');
        const b = mask.localBounds();
        this.umb.root.__clip = { x: this.umb.x + b.x, y: Umbrella.GY - 5 + b.y, w: b.w, h: b.h };
      } else {
        this.umb.vy *= 0.5;
        this.umb.y = lim;
        this.umb.updatePos();
      }
    }

    this.shade.x = this.umb.x;
  }
  addShuriken() {
    const di = random(this.depths.length);
    const d = this.depths[di];
    this.depths.splice(di, 1);
    const sp = new Phys(this.gdm.attach('umbrella_shuriken', d));
    sp.x = Math.random() * Cs.mcw;
    sp.y = -(10 + Math.random() * 80);
    const a = 1.57 + this.wind;
    sp.vx = Math.cos(a) * this.shurikenSpeed;
    sp.vy = Math.sin(a) * this.shurikenSpeed;
    sp.ggy = Umbrella.GY + (d - 200) * 0.07;
    sp.state = 0;
    const smc = sp.root.smc && sp.root.smc.smc ? sp.root.smc.smc : sp.root.smc;
    if (smc) smc.stop();
    if (sp.root.queue) {
      sp.root.queue.scaleY = this.shurikenSpeed * 0.02;
      sp.root.queue.rotation = this.wind / 0.0174;
    }
    this.shurikens.push(sp);
  }
  moveShurikens() {
    for (const sp of this.shurikens.slice()) {
      switch (sp.state) {
        case 0: {
          const lim = this.umb.y - this.ray * 1.5;
          if (sp.y > lim) {
            sp.state = 1;
            const dx = this.umb.x - sp.x;
            if (Math.abs(dx) < this.ray) {
              sp.state = 2;
              sp.y = lim;
              sp.vx = (dx * 0.3);
              sp.vy = -(4 + Math.random() * 10);
              sp.weight = 0.3;
              sp.vr = (Math.random() * 2 - 1) * 60;
              sp.updatePos();
              if (sp.root.queue) sp.root.queue.visible = false;
              if (this.step === 1) this.umb.vy += 3 + this.dif * 2;

              // FX
              const fx = this.dm.attach('fx_roundImpact', Game.DP_PART);
              fx.x = sp.x;
              fx.y = sp.y;
              fx.rotation = Math.random() * 360;
              fx.blendMode = 'add';
            }
          }
          break;
        }
      }

      // GROUND
      if (sp.y > sp.ggy) {
        const dx = this.cat.x - sp.x;
        if (Math.abs(dx) < 30 && this.step === 1 && sp.state === 1) {
          this.cat.gotoAndPlay('shuriken');
          this.setWin(false, 20);
          this.step = 2;
        } else {
          sp.root.y = sp.ggy;
          const mcc = sp.root.smc && sp.root.smc.smc ? sp.root.smc.smc : sp.root.smc;
          if (mcc) {
            mcc.gotoAndStop(2);
            // mt.fx.GotoAndStop(mcc,"smc",Std.random(3)) : pose au sol tirée au hasard
            // (sinon la sous-timeline de 3 frames boucle une fois le shuriken planté)
            if (mcc.smc) mcc.smc.gotoAndStop(random(3));
          }
          if (sp.root.queue) sp.root.queue.play();
          sp.root = null;
        }
        sp.kill();
        this.shurikens.splice(this.shurikens.indexOf(sp), 1);
      }
    }
  }
  outOfTime() {
    this.setWin(true);
  }
}
