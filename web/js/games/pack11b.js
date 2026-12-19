// Pack 11b — portages ligne à ligne de SpaceScan, EscapeBug, Puissance4,
// Blocks et Racer (games3/white/hiko).
// Notes d'adaptation :
//  - le radar de SpaceScan et les traces de pneus de Racer sont des canvas
//    accumulés à fondu ;
//  - le hitTestPoint de la route (Racer) passe par clipAlphaAt ;
//  - les CLICK par bloc (Blocks) deviennent des hit-tests.
import { Game, Cs, Num, random, Phys, Sprite, shuffle } from '../game.js';
import { Clip, Stage, DObj, SP, TextField, DepthManager, clipAlphaAt } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';

// ===== SpaceScan (id 66) : repérer et ramasser les pépites =====

// radar 50×50 : pixels + fondu colorTransform négatif
class ScanPlane extends DObj {
  constructor() {
    super();
    this.cv = document.createElement('canvas');
    this.cv.width = 50;
    this.cv.height = 50;
    this.ctx = this.cv.getContext('2d');
    this.pts = [];
  }
  addPoint(x, y, r, g, b, a) {
    this.pts.push([x, y, r, g, b, a]);
  }
  refresh() {
    const c = this.ctx;
    // ColorTransform(1,1,1,1,-50,-10,-50,-20) approché : fondu vers le vert sombre
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = 'rgba(0,0,0,0.16)';
    c.fillRect(0, 0, 50, 50);
    c.globalCompositeOperation = 'source-over';
    for (const [x, y, r, g, b, a] of this.pts) {
      c.fillStyle = `rgba(${r},${g},${b},${a})`;
      c.fillRect(x, y, 1, 1);
    }
    this.pts.length = 0;
  }
  draw(ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.cv, 0, 0);
  }
}

export class SpaceScan extends Game {
  static MCW = 1600;
  static MCH = 1600;
  init(dif) {
    this.gameTime = 600 - 100 * dif;
    super.init(dif);
    this.objects = [];
    this.parts = [];
    this.mmax = 1 + Math.trunc(dif * 7);
    this.msize = Math.ceil(100 / this.mmax);
    this.rnb = null;
    this.sco = 0;
    this.attachElements();
  }
  attachElements() {
    this.dm.attach('spaceScan_bg', 0);

    // SHIP
    this.ship = this.dm.attach('spaceScan_ship', 1);
    this.ship.x = Cs.mcw * 0.5;
    this.ship.y = Cs.mch * 0.5;
    this.px = SpaceScan.MCW * 0.5;
    this.py = SpaceScan.MCH * 0.5;
    this.vx = 0;
    this.vy = 0;
    this.a = 0;

    // STARS
    this.stars = [];
    const max = 200;
    for (let i = 0; i < max; i++) {
      const c = Math.pow(i / max, 2) * 0.5;
      const mc = this.dm.attach('spaceScan_star', 0);
      mc.x = Math.random() * Cs.mcw;
      mc.y = Math.random() * Cs.mch;
      mc.scaleX = mc.scaleY = 0.5 + c;
      mc.c = c;
      this.stars.push(mc);
    }

    // MINERALS
    this.minerals = [];
    for (let i = 0; i < this.mmax; i++) {
      const sp = this.newSprite('spaceScan_mineral');
      sp.x = Math.random() * SpaceScan.MCW;
      sp.y = Math.random() * SpaceScan.MCH;
      sp.setScale(0.8 + this.msize * 0.01);
      this.objects.push(sp);
      this.minerals.push(sp);
    }

    // SCAN
    this.scan = this.dm.attach('spaceScan_scan', 3);
    this.scan.x = Cs.mcw - 104;
    this.scan.y = Cs.mch - 104;
    this.scanPlane = new ScanPlane();
    this.scan.addChild(this.scanPlane);
    this.scan.scaleX = this.scan.scaleY = 2;

    // SCORE
    this.score = this.dm.attach('spaceScan_digital', 3);
    this.score.gotoAndStop(1);
    this.score.x = Cs.mcw * 0.5;
    this.score.y = Cs.mch * 0.5 - 30;
    const fh = this.score.field;
    this.field = fh && fh.field ? fh.field : fh;
    if (this.field) this.field.text = '0';
  }
  // le score joue son anim puis se rearme
  specialMaj() {
    if (this.score.__playing && this.score.currentFrame >= this.score.totalFrames) this.score.gotoAndStop(1);
  }
  update() {
    if (this.rnb == null) this.rnb = 0.0;
    this.rnb = Num.sMod(this.rnb + 0.05, 1);
    const n = Math.trunc(255 * this.rnb);
    this.colorN = n;

    this.move();
    this.scrollWorld();
    this.updateMinerals();
    super.update();
    this.updatePos();
    this.updateScan();
  }
  move() {
    const mp = this.getMousePos();
    const dx = mp.x - Cs.mcw * 0.5;
    const dy = mp.y - Cs.mch * 0.5;
    const da = Num.hMod(Math.atan2(dy, dx) - this.a, 3.14);
    const lim = 1;
    this.a += Num.mm(-lim, da * 0.5, lim);

    this.ship.rotation = this.a / 0.0174;

    if (this.ship.smc) this.ship.smc.visible = this.click;

    if (this.click) {
      const acc = 0.8;
      this.vx += Math.cos(this.a) * acc;
      this.vy += Math.sin(this.a) * acc;
    }
  }
  scrollWorld() {
    const fr = 0.99;
    this.vx *= fr;
    this.vy *= fr;
    this.px += this.vx;
    this.py += this.vy;

    // STARS
    const ma = 10;
    const lim = Cs.mcw + 2 * ma;
    for (const mc of this.stars) {
      mc.x -= this.vx * mc.c;
      mc.y -= this.vy * mc.c;
      if (mc.x < -ma) mc.x += lim;
      if (mc.x > Cs.mcw + ma) mc.x -= lim;
      if (mc.y < -ma) mc.y += lim;
      if (mc.y > Cs.mcw + ma) mc.y -= lim;
    }
  }
  updatePos() {
    for (const sp of this.objects.slice()) {
      const dx = Num.hMod(sp.x - this.px, SpaceScan.MCW * 0.5);
      const dy = Num.hMod(sp.y - this.py, SpaceScan.MCH * 0.5);
      sp.root.x = Cs.mcw * 0.5 + dx;
      sp.root.y = Cs.mch * 0.5 + dy;
      if (sp.root.parent == null) this.objects.splice(this.objects.indexOf(sp), 1);
    }
  }
  updateMinerals() {
    for (const sp of this.minerals.slice()) {
      // GLOW
      const c = 0.5 + Math.cos(this.rnb * 6.28) + 0.5;
      sp.root.filters = [];
      Filt.glow(sp.root, 2, 4, 0xFFFFFF);
      Filt.glow(sp.root, 4 + c * 10, 0.5 + c * 0.5, 0xFFFFFF);

      // COL
      const dx = Num.hMod(sp.x - this.px, SpaceScan.MCW * 0.5);
      const dy = Num.hMod(sp.y - this.py, SpaceScan.MCH * 0.5);
      if (Math.sqrt(dx * dx + dy * dy) < 50) {
        const cr = 3;
        for (let i = 0; i < this.msize; i++) {
          const speed = 3 + Math.random() * 12 + (this.msize * 0.2);
          const a = i / this.msize * 6.28;
          const p = this.newPhys('spaceScan_part');
          p.vx = Math.cos(a) * speed;
          p.vy = Math.sin(a) * speed;
          p.x = sp.x + p.vx * cr;
          p.y = sp.y + p.vy * cr;
          p.frict = 0.98;
          p.vr = (Math.random() * 2 - 1) * 8;
          p.root.gotoAndStop(random(p.root.totalFrames) + 1);
          p.cheat = 0;
          this.objects.push(p);
          this.parts.push(p);
        }

        sp.kill();
        this.objects.splice(this.objects.indexOf(sp), 1);
        this.minerals.splice(this.minerals.indexOf(sp), 1);
      }
    }

    const acc = 2;
    for (const sp of this.parts.slice()) {
      const dx = Num.hMod(this.px - sp.x, SpaceScan.MCW * 0.5);
      const dy = Num.hMod(this.py - sp.y, SpaceScan.MCH * 0.5);
      const a = Math.atan2(dy, dx);
      sp.vx += Math.cos(a) * acc;
      sp.vy += Math.sin(a) * acc;

      if (Math.sqrt(dx * dx + dy * dy) < 26) {
        if (this.sco < 100) this.sco++;
        this.score.gotoAndPlay(2);
        if (this.sco >= 100) this.setWin(true, 20);
        if (this.field) this.field.text = String(this.sco);
        new FxFlash(this.ship, 0.2);
        sp.kill();
        this.objects.splice(this.objects.indexOf(sp), 1);
        this.parts.splice(this.parts.indexOf(sp), 1);
        continue;
      }

      const ch = sp.cheat;
      sp.cheat = Math.min(ch + 0.002, 1);
      sp.x += dx * ch;
      sp.y += dy * ch;

      const ec = 5;
      if (random(3) === 0 && Sprite.LIST.length < 200) {
        const p = this.newPhys('pixiz_twinkle');
        p.root.gotoAndPlay(random(p.root.totalFrames) + 1);
        p.x = sp.x + (Math.random() * 2 - 1) * ec;
        p.y = sp.y + (Math.random() * 2 - 1) * ec;
        p.vx = sp.vx * 0.5;
        p.vy = sp.vy * 0.5;
        p.timer = 20;
        this.objects.push(p);
      }
    }
  }
  updateScan() {
    const cn = 25;
    const scx = 50 / SpaceScan.MCW;
    const scy = 50 / SpaceScan.MCH;

    this.scanPlane.addPoint(cn, cn, 255, 0, 0, 1);
    for (const sp of this.minerals) {
      const x = Math.trunc(cn + Num.hMod((sp.x - this.px), SpaceScan.MCW * 0.5) * scx);
      const y = Math.trunc(cn + Num.hMod((sp.y - this.py), SpaceScan.MCH * 0.5) * scy);
      this.scanPlane.addPoint(x, y, this.colorN, 255, this.colorN, 1);
    }
    for (const sp of this.parts) {
      const x = Math.trunc(cn + Num.hMod((sp.x - this.px), SpaceScan.MCW * 0.5) * scx);
      const y = Math.trunc(cn + Num.hMod((sp.y - this.py), SpaceScan.MCH * 0.5) * scy);
      this.scanPlane.addPoint(x, y, 0, 255, 0, 0.31);
    }
    this.scanPlane.refresh();
  }
}

// ===== EscapeBug (id 76) : fuir les popogos =====
export class EscapeBug extends Game {
  init(dif) {
    this.gameTime = 320;
    this.sortList = [];
    this.startCoef = 0;
    this.monsterMax = 2 + Math.trunc(dif * 11);
    super.init(dif);
    this.timeProof = true;
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('escapeBug_bg', 0);

    // BUG
    this.bug = this.newPhys('escapeBug_bug');
    this.bug.x = Cs.mcw * 0.5;
    this.bug.y = Cs.mch * 0.5;
    this.bug.wp = null;
    this.bug.updatePos();
    this.bug.root.stop();
    this.bug.setScale(0.8);
    this.sortList.push(this.bug.root);
    Filt.glow(this.bug.root, 2, 1, 0x4B2601);

    // WAYPOINTS
    this.waypoints = [];
    for (let i = 0; i < 10; i++) {
      const mc = this.dm.attach('escapeBug_wp', 0);
      let to = 0;
      while (true) {
        const ma = 30;
        const x = ma + Math.random() * (Cs.mcw - 2 * ma);
        const y = ma + Math.random() * (Cs.mch - 2 * ma);
        let flOk = true;
        for (const wp of this.waypoints) {
          const dx = x - wp.x;
          const dy = y - wp.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 50) {
            flOk = false;
            break;
          }
        }
        if (flOk || to++ > 100) {
          mc.x = x;
          mc.y = y;
          this.waypoints.push(mc);
          break;
        }
      }
    }

    // MONSTERS
    this.monsters = [];
    for (let i = 0; i < this.monsterMax; i++) {
      const sp = this.newPhys('escapeBug_barbapapa');
      const a = Math.random() * 6.28;
      const dist = 200 + Math.random() * 200;
      const x = Cs.mcw * 0.5 + Math.cos(a) * dist;
      const y = Cs.mch * 0.5 + Math.sin(a) * dist;
      const ma = 30;
      sp.x = Num.mm(ma, x, Cs.mcw - ma);
      sp.y = Num.mm(ma, y, Cs.mcw - ma);
      sp.type = 0;
      sp.angle = a + 3.14;
      sp.wp = null;
      sp.eat = null;
      sp.setScale(1.2);
      sp.updatePos();
      sp.root.gotoAndPlay(random(10) || 1);

      this.sortList.push(sp.root);
      this.monsters.push(sp);
    }
  }
  onClick() {
    const mp = this.getMousePos();
    for (const mc of this.waypoints) {
      const dx = mc.x - mp.x;
      const dy = mc.y - mp.y;
      if (Math.sqrt(dx * dx + dy * dy) < 30) {
        this.gotoWaypoint(mc);
        return;
      }
    }
  }
  gotoWaypoint(mc) {
    if (this.bug == null) return;
    this.bug.wp = { x: mc.x, y: mc.y };

    for (let i = 0; i < 8; i++) {
      const p = this.newPhys('fxSpark');
      p.x = mc.x + (Math.random() * 2 - 1) * 20;
      p.y = mc.y + (Math.random() * 2 - 1) * 20;
      p.weight = -(0.05 + Math.random() * 0.3);
      p.timer = 15 + random(15);
      p.root.gotoAndPlay(random(9) + 1);
    }

    mc.parent.removeChild(mc);
    this.waypoints.splice(this.waypoints.indexOf(mc), 1);
  }
  update() {
    switch (this.step) {
      case 1:
        this.updateBug();
        if (this.gameTime === 0) this.setWin(true, 20);
        break;
      case 2:
        break;
    }

    this.updateMonsters();

    this.sortList.sort((a, b) => a.y > b.y ? 1 : -1);
    for (const mc of this.sortList) this.dm.over(mc);

    super.update();
  }
  updateBug() {
    const bug = this.bug;
    if (bug.wp == null) {
      const mp = this.getMousePos();
      const dx = mp.x - bug.x;
      const dy = mp.y - bug.y;
      const a = Math.atan2(dy, dx);
      this.face(a);
    } else {
      const dx = bug.wp.x - bug.x;
      const dy = bug.wp.y - bug.y;
      const a = Math.atan2(dy, dx);
      this.face(a);

      const dist = Math.sqrt(dx * dx + dy * dy);
      const speed = 10;
      const d = Num.mm(-speed, dist * 0.5, speed);

      bug.x += Math.cos(a) * d;
      bug.y += Math.sin(a) * d;

      if (dist < 1) bug.wp = null;
    }
  }
  updateMonsters() {
    this.startCoef += 0.05;

    for (let i = 0; i < this.monsters.length; i++) {
      const sp = this.monsters[i];
      if (sp.eat != null) {
        sp.eat--;
        if (sp.eat === 0) {
          sp.eat = null;
          sp.root.play();
        }
      } else {
        this.moveMonster(sp);
      }

      const ray = 14;
      for (let n = i + 1; n < this.monsters.length; n++) {
        const sp2 = this.monsters[n];
        const dx = sp2.x - sp.x;
        const dy = sp2.y - sp.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 2 * ray && dist > 0) {
          const rec = (2 * ray - dist) * 0.5;
          const a = Math.atan2(dy, dx);
          const ca = Math.cos(a) * rec;
          const sa = Math.sin(a) * rec;
          sp2.x += ca;
          sp2.y += sa;
          sp.x -= ca;
          sp.y -= sa;
        }
      }
    }
  }
  moveMonster(sp) {
    if (sp.wp == null) {
      let to = 0;
      while (true) {
        const ma = 20;
        const x = ma + Math.random() * (Cs.mcw - 2 * ma);
        const y = ma + Math.random() * (Cs.mch - 2 * ma);
        let flOk = true;
        for (const sp2 of this.monsters) {
          if (sp2.wp != null) {
            const dx = x - sp2.wp.x;
            const dy = y - sp2.wp.y;
            if (Math.sqrt(dx * dx + dy * dy) < 100) {
              flOk = false;
              break;
            }
          }
        }
        if (flOk || to++ > 50) {
          sp.wp = { x, y };
          break;
        }
      }
      if (this.bug != null && Math.random() * 3 < this.dif) {
        sp.wp = { x: this.bug.x, y: this.bug.y };
      }
    }
    const dx = sp.wp.x - sp.x;
    const dy = sp.wp.y - sp.y;
    const da = Num.hMod(Math.atan2(dy, dx) - sp.angle, 3.14);

    const lim = 0.1;
    sp.angle += Num.mm(-lim, da * 0.2, lim);

    let speed = 2.0;
    if (this.startCoef < 1) speed *= this.startCoef;
    sp.x += Math.cos(sp.angle) * speed;
    sp.y += Math.sin(sp.angle) * speed;
    const c = Num.sMod(sp.angle, 6.28) / 6.28;
    const smc = sp.root.smc;
    if (smc != null) smc.gotoAndStop(1 + Math.trunc(24 * c));

    if (Math.sqrt(dx * dx + dy * dy) < 25 || random(100) === 0) sp.wp = null;

    if (this.bug != null && sp.getDist(this.bug) < 17 && this.win == null) {
      this.step = 2;
      sp.eat = 13;
      this.bug.kill();
      this.sortList.splice(this.sortList.indexOf(this.bug.root), 1);
      this.setWin(false, 30);
      sp.root.gotoAndStop(1);
      const smc2 = sp.root.smc;
      if (smc2 != null) smc2.gotoAndPlay('eat');
      this.bug = null;
    }
  }
  face(a) {
    const c = Num.sMod(a, 6.28) / 6.28;
    this.bug.root.gotoAndStop(1 + Math.trunc(20 * c));
  }
}

// ===== Puissance4 (id 91) : faire une ligne de 4 pions rouges =====
export class Puissance4 extends Game {
  static XMAX = 7;
  static YMAX = 6;
  static SIZE = 50;
  init(dif) {
    this.gameTime = 600 - 100 * dif;
    super.init(dif);

    this.grid = this.getEmptyGrid();
    this.last = 3;
    this.cur = dif < 0.5 ? 0 : 1;
    this.tokens = [];
    this.timer = 0;
    this.px = 0;
    this.rpx = 0;
    this.py = 0;
    this.opx = -1;

    this.attachElements();
    this.nextTurn();
  }
  attachElements() {
    this.bg = this.dm.attach('P4Bg', 0);

    // PLAYGROUND
    this.playground = new DObj();
    this.addChild(this.playground);

    // BOARD
    const board = new DObj();
    this.addChild(board);
    for (let x = 0; x < Puissance4.XMAX; x++) {
      for (let y = 0; y < Puissance4.YMAX; y++) {
        const mc = new Clip(Stage.lib, 'P4Hole');
        board.addChild(mc);
        mc.x = this.getX(x);
        mc.y = this.getY(y);
      }
    }

    // BASE
    const base = new Clip(Stage.lib, 'P4Base');
    this.addChild(base);
    base.x = this.getX(0) - Puissance4.SIZE * 0.5;
    base.y = this.getY(Puissance4.YMAX - 1) + Puissance4.SIZE * 0.5;
  }
  update() {
    super.update();

    switch (this.step) {
      case 1: // CHOOSE
        this.px = Num.clamp(0, this.getPX(this.getMousePos().x), Puissance4.XMAX - 1);
        this.moveToken();

        if (this.click) {
          if (this.grid[this.px][0] === -1) this.initFall();
          else new FxFlash(this.bg, 0.1, 0xFF0000);
        }
        break;

      case 2: { // FALL
        this.py += 0.5;
        const ny = Math.ceil(this.py);
        this.token.y = this.getY(this.py);
        if (ny >= Puissance4.YMAX || this.grid[this.px][ny] !== -1) {
          const py = ny - 1;
          this.token.y = this.getY(py);
          this.token.gpos = this.px * 10 + py;
          this.grid[this.px][py] = this.cur;
          this.endTurn();
        }
        break;
      }
      case 3: // IA
        if (this.rpx !== this.px && random(8) === 0) {
          this.px = this.rpx;
          if (this.timer < 6) this.timer = 6;
        }
        this.moveToken();
        if (this.timer-- < 0) this.initFall();
        break;
    }
  }
  moveToken() {
    const free = this.grid[this.px][0] === -1;
    this.py = free ? -0.5 : -1;
    this.token.x += (this.getX(this.px) - this.token.x) * 0.6;
    const dif = this.getY(this.py) - this.token.y;
    this.token.y += dif * 0.4;
    if (dif < 25 && this.px !== this.opx) this.token.y = this.getY(-1);
    this.opx = this.px;
  }
  nextTurn() {
    this.token = new Clip(Stage.lib, 'P4Token');
    this.tokens.push(this.token);
    this.playground.addChild(this.token);
    this.token.x = this.getX(Math.trunc(Puissance4.XMAX * 0.5));
    this.token.y = -50;
    this.py = -0.5;
    this.token.gotoAndStop(this.cur + 1);

    if (this.cur === 0) {
      this.step = 1;
    } else {
      this.px = this.getIaMove();
      this.rpx = this.getIaMove();
      this.step = 3;
      this.timer = 8;
    }
  }
  endTurn() {
    const a = this.getLines(this.cur, this.grid);
    if (a.length >= 4) {
      this.step = 4;
      this.setWin(this.cur === 0, 20);
      const b = [];
      for (const to of this.tokens) for (const o of a) if (to.gpos === o.x * 10 + o.y) b.push(to);
      for (const mc of b) new FxFlash(mc, 0.1, 0xFFFFFF);
      return;
    }
    this.cur = 1 - this.cur;
    this.nextTurn();
  }
  getIaMove() {
    // PLAYABLE
    const a = [];
    for (let x = 0; x < Puissance4.XMAX; x++) if (this.grid[x][0] === -1) a.push(x);
    a.sort((x, y) => Math.abs(x - this.last) < Math.abs(y - this.last) ? -1 : 1);

    // VICTORY !
    if (this.dif > 0.2) {
      for (const x of a) {
        const fut = this.cloneGrid(this.grid);
        this.insert(fut, x, this.cur);
        const l = this.getLines(this.cur, fut);
        if (l.length === 4) return x;
      }
    }

    // BLOCK
    if (Math.random() < this.dif) {
      for (const x of a) {
        const fut = this.cloneGrid(this.grid);
        this.insert(fut, x, 1 - this.cur);
        const l = this.getLines(1 - this.cur, fut);
        if (l.length === 4) return x;
      }
    }

    // STANDARD
    let range = 3;
    if (range > a.length) range = a.length;
    return a[random(range)];
  }
  initFall() {
    this.last = this.px;
    this.token.x = this.getX(this.px);
    this.step = 2;
  }
  getEmptyGrid() {
    const grid = [];
    for (let x = 0; x < Puissance4.XMAX; x++) {
      grid[x] = [];
      for (let y = 0; y < Puissance4.YMAX; y++) grid[x][y] = -1;
    }
    return grid;
  }
  cloneGrid(gr) {
    const grid = this.getEmptyGrid();
    for (let x = 0; x < Puissance4.XMAX; x++) {
      grid[x] = [];
      for (let y = 0; y < Puissance4.YMAX; y++) grid[x][y] = gr[x][y];
    }
    return grid;
  }
  insert(gr, x, col) {
    for (let y = 0; y < Puissance4.YMAX; y++) {
      if (y + 1 >= Puissance4.YMAX || gr[x][y + 1] !== -1) {
        gr[x][y] = col;
        return;
      }
    }
  }
  getLines(col, grid) {
    let max = [];

    // COLONNES
    for (let x = 0; x < Puissance4.XMAX; x++) {
      let a = [];
      for (let y = 0; y < Puissance4.YMAX; y++) {
        if (grid[x][y] === col) {
          a.push({ x, y });
        } else {
          if (a.length > max.length) max = a;
          a = [];
        }
      }
      if (a.length > max.length) max = a;
    }

    // LINES
    for (let y = 0; y < Puissance4.YMAX; y++) {
      let a = [];
      for (let x = 0; x < Puissance4.XMAX; x++) {
        if (grid[x][y] === col) {
          a.push({ x, y });
        } else {
          if (a.length > max.length) max = a;
          a = [];
        }
      }
      if (a.length > max.length) max = a;
    }

    // DIAG 1
    let dg = [];
    for (let i = 0; i < Puissance4.XMAX + Puissance4.YMAX; i++) dg[i] = [];
    for (let x = 0; x < Puissance4.XMAX; x++) {
      for (let y = 0; y < Puissance4.YMAX; y++) {
        dg[x + y].push({ x, y, col: grid[x][y] });
      }
    }
    for (const b of dg) {
      let a = [];
      for (const o of b) {
        if (o.col === col) {
          a.push({ x: o.x, y: o.y });
        } else {
          if (a.length > max.length) max = a;
          a = [];
        }
      }
      if (a.length > max.length) max = a;
    }

    // DIAG 2
    dg = [];
    for (let i = 0; i < Puissance4.XMAX + Puissance4.YMAX; i++) dg[i] = [];
    for (let x = 0; x < Puissance4.XMAX; x++) {
      for (let y = 0; y < Puissance4.YMAX; y++) {
        dg[(Puissance4.YMAX - 1) + x - y].push({ x, y, col: grid[x][y] });
      }
    }
    for (const b of dg) {
      let a = [];
      for (const o of b) {
        if (o.col === col) {
          a.push({ x: o.x, y: o.y });
        } else {
          if (a.length > max.length) max = a;
          a = [];
        }
      }
      if (a.length > max.length) max = a;
    }

    return max;
  }
  getX(x) {
    return 50 + x * Puissance4.SIZE;
  }
  getY(y) {
    return 80 + y * Puissance4.SIZE;
  }
  getPX(x) {
    return Math.round((x - 50) / Puissance4.SIZE);
  }
}

// ===== Blocks (id 83) : maintenir l'échiquier =====
export class Blocks extends Game {
  init(dif) {
    this.gameTime = 200 + random(100);
    super.init(dif);

    const b1 = this.dm.attach('mcBlocksBand', 3);
    const b2 = this.dm.attach('mcBlocksBand2', 3);
    b2.x = Cs.mcw;

    this.alines = [];
    this.scroll = 1.2 + dif;
    this.lines = 5;

    const max = Cs.mcw / 40;
    this.scale = max / this.lines * 100;
    this.pieces = 5;
    this.rand = Math.ceil(dif * 5) + 1;
    this.w = 40 * this.scale / 100;

    this.bwin = true;
    this.delayed = [];

    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('mcEclipseBg2', 0);

    let pv = random(2) === 0;
    let sens = true;
    for (let i = 0; i < this.lines; i++) {
      const firstTrick = 3 + random(3);
      const b = [];
      let f = 0;
      if (sens) {
        f = pv ? 1 : 2;
        b.push(this.block(-this.w, i * this.w, f));
        pv = !pv;
        for (let j = 0; j < this.pieces; j++) {
          f = pv ? 1 : 2;
          if (j === firstTrick) {
            f = f === 1 ? 2 : 1;
          }
          const c = this.block(j * this.w, i * this.w, f);
          b.push(c);
          pv = !pv;
        }
        const last = f === 1 ? 2 : 1;
        this.alines.push({ v: this.scroll, pieces: b, last, stop: false, force: -1 });
      } else {
        pv = !pv;
        for (let j = 0; j < this.pieces; j++) {
          f = pv ? 1 : 2;
          b.push(this.block(j * this.w, i * this.w, f));
          pv = !pv;
        }
        f = pv ? 1 : 2;
        b.push(this.block(this.pieces * this.w, i * this.w, f));
        this.alines.push({ v: -this.scroll, pieces: b, last: f, stop: false, force: -1 });
      }
      sens = !sens;
    }
  }
  block(x, y, f) {
    const d = this.dm.attach('mcBlocksBlock', 2);
    d.gotoAndStop(f);
    d.scaleX = d.scaleY = this.scale * 0.01;
    d.x = x;
    d.y = y;
    return d;
  }
  // le CLICK par bloc devient un hit-test
  onClick() {
    if (this.win != null) return;
    const mp = this.getMousePos();
    for (const l of this.alines) {
      if (l.stop) continue;
      for (const p of l.pieces) {
        if (mp.x >= p.x && mp.x < p.x + this.w && mp.y >= p.y && mp.y < p.y + this.w) {
          p.gotoAndStop(p.currentFrame === 1 ? 2 : 1);
          return;
        }
      }
    }
  }
  update() {
    switch (this.step) {
      case 1:
        this.scrollPieces();
        break;
    }

    // haxe.Timer.delay du verdict
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      const d = this.delayed[i];
      if (--d.t <= 0) {
        this.delayed.splice(i, 1);
        d.f();
      }
    }

    super.update();
  }
  scrollPieces() {
    for (const l of this.alines) {
      if (l.stop) continue;

      const firstx = l.pieces[0].x;
      const lastx = l.pieces[l.pieces.length - 1].x;
      for (const p of l.pieces.slice()) {
        p.x += l.v;
        if (l.v > 0 && p.x >= Cs.mcw) {
          if (l.force > 0) {
            p.gotoAndStop(l.force);
            l.force = -1;
            l.last = p.currentFrame === 1 ? 2 : 1;
          } else {
            const t = random(10) < this.rand;
            if (t) {
              const f = l.last === 1 ? 2 : 1;
              p.gotoAndStop(f);
              l.force = f;
            } else {
              p.gotoAndStop(l.last === 1 ? 2 : 1);
              l.last = p.currentFrame;
            }
          }

          l.pieces.splice(l.pieces.indexOf(p), 1);
          p.x = firstx + l.v - this.w;
          l.pieces.push(p);
        } else if (l.v < 0 && (p.x + this.w) <= 0) {
          if (l.force > 0) {
            p.gotoAndStop(l.force);
            l.force = -1;
            l.last = p.currentFrame === 1 ? 2 : 1;
          } else {
            const t = random(10) < this.rand;
            if (t) {
              const f = l.last === 1 ? 2 : 1;
              p.gotoAndStop(f);
              l.force = f;
            } else {
              p.gotoAndStop(l.last === 1 ? 2 : 1);
              l.last = p.currentFrame;
            }
          }

          l.pieces.splice(l.pieces.indexOf(p), 1);
          p.x = lastx + this.w;
          l.pieces.unshift(p);
        }
      }
    }
  }
  outOfTime() {
    for (const l of this.alines) {
      if (l.stop) continue;
      l.stop = true;

      const a = l.pieces.slice();
      for (let i = 0; i < a.length; i++) {
        const p = a[i];
        if (p.x < 0 || p.x + this.w > Cs.mcw || p.x > Cs.mcw) {
          p.parent.removeChild(p);
          a[i] = null;
        }
      }

      let last = null;
      let attached = false;
      for (let i = 0; i < a.length; i++) {
        const p = a[i];
        if (p == null) continue;

        if (last != null && p.currentFrame === last && !attached) {
          const b = this.dm.attach('mcBlocksBad', 2);
          b.x = 0;
          b.y = p.y;
          b.scaleX = p.scaleX;
          b.scaleY = p.scaleY;
          attached = true;
          this.bwin = false;
        } else {
          last = p.currentFrame;
        }
      }
    }
    if (!this.bwin) {
      this.delayed.push({ t: 8, f: () => this.setWin(false) });
      return;
    }
    this.delayed.push({ t: 40, f: () => this.setWin(true) });
  }
}

// ===== Racer (id 94) : arriver le premier =====

// traces de pneus : canvas accumulé
class TirePlane extends DObj {
  constructor() {
    super();
    this.cv = document.createElement('canvas');
    this.cv.width = Cs.mcw;
    this.cv.height = Cs.mch;
    this.ctx = this.cv.getContext('2d');
  }
  drawSeg(x0, y0, x1, y1, alpha) {
    const c = this.ctx;
    c.strokeStyle = `rgba(20,20,20,${Math.min(1, alpha)})`;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  }
  draw(ctx) {
    ctx.drawImage(this.cv, 0, 0);
  }
}

// Décor statique (RacerBg : herbe + route, 1 frame) rendu UNE fois dans un
// canvas hors écran à la résolution du Stage : le redessiner à chaque frame
// depuis l'atlas hiko (2048x15964) coûtait ~10 ms/frame en rendu logiciel.
class BgCache extends DObj {
  constructor(src) {
    super();
    const z = Stage.scale;
    this.cv = document.createElement('canvas');
    this.cv.width = Math.ceil(Cs.mcw * z);
    this.cv.height = Math.ceil(Cs.mch * z);
    const c = this.cv.getContext('2d');
    c.setTransform(z, 0, 0, z, 0, 0);
    src.render(c);
  }
  draw(ctx) {
    ctx.drawImage(this.cv, 0, 0, Cs.mcw, Cs.mch);
  }
}

export class Racer extends Game {
  static DEC = 15;
  init(dif) {
    this.gameTime = 700;
    super.init(dif);
    this.attachElements();
  }
  attachElements() {
    // main n'est pas affiché directement : son rendu figé (BgCache) le
    // remplace ; il reste la référence pour le hitTest de la route (main.road).
    this.main = new Clip(Stage.lib, 'RacerBg');

    // PATH (timeline du curseur : 46 checkpoints)
    this.path = [];
    this.main.path.visible = false;
    for (let fr = 1; fr < this.main.path.totalFrames; fr++) {
      this.main.path.gotoAndStop(fr);
      const cur = this.main.path.cursor;
      this.path.push({ x: this.main.path.x + cur.x, y: this.main.path.y + cur.y, an: (cur.rotation + 90) * 0.0174 });
    }
    this.addChild(new BgCache(this.main));

    // TRACES
    this.liner = new TirePlane();
    this.addChild(this.liner);

    // CARS
    this.cars = [];
    for (let i = 0; i < 3; i++) {
      const car = new Clip(Stage.lib, 'RacerCar');
      car.id = i;
      this.cars.push(car);
      this.addChild(car);
      car.dec = i - 1;
      car.next = 1;
      car.control = false;
      car.speed = 0;
      car.an = 0;
      car.dist = 0;
      car.invincible = 0;
      car.acc = 0.1;
      car.brake = 0.2;
      car.turn = 0.1;
      car.speedCoef = 1;
      car.pop = [];
      car.tireTimer = 0;
      car.tireTrace = 0;
      const pos = this.getPos(0, car.dec);
      car.x = pos.x;
      car.y = pos.y;
      car.rotation = -18;   // an reste 0 (RacerLCar.new) : la voiture s'oriente au 1er tick
      if (car.skin) car.skin.gotoAndStop(i + 1);

      if (i === 1) {
        car.control = true;
        car.turn = 0.07;
      } else {
        car.speedCoef = 0.4 + this.dif * 0.75;
      }
    }
  }
  update() {
    super.update();
    switch (this.step) {
      case 1:
        this.updateCars();
        break;
    }
  }
  updateCars() {
    for (const car of this.cars) {
      if (car.invincible > 0) car.invincible--;

      // ORIENT
      const trg = this.getPos(car.next, car.dec);
      const dx = trg.x - car.x;
      const dy = trg.y - car.y;
      const ta = Math.atan2(dy, dx);
      const da = Num.hMod(ta - car.an, 3.14);
      const lim = 0.1;
      if (da > lim) car.an += car.turn;
      else if (da < -lim) car.an -= car.turn;
      else car.an = ta;

      // SPEED
      let spd = (4 - Math.abs(da * 2)) * car.speedCoef;
      if (car.control) {
        spd = 0;
        if (this.click) spd = 7;
      }
      if (car.speed < spd) car.speed += car.acc;
      if (car.speed > spd) car.speed -= car.brake;

      // GROUND (hitTestPoint vectoriel → alpha de l'atlas)
      const road = this.main.road;
      if (!clipAlphaAt(road, car.x - this.main.x - road.x, car.y - this.main.y - road.y)) {
        car.speed *= 0.8;
      }

      // MOVE
      car.x += Math.cos(car.an) * car.speed;
      car.y += Math.sin(car.an) * car.speed;
      car.rotation = car.an / 0.0174;

      // PNEU
      car.tireTimer++;
      car.tireTrace = Math.max(car.tireTrace * 0.95, Math.abs(da) * 0.1);
      if (car.tireTimer > 2) {
        car.tireTimer = 0;
        const wheels = [car._w1, car._w2, car._w3, car._w4];
        let id = 0;
        for (const mc of wheels) {
          if (!mc) continue;
          // position monde de la roue (rotation de la voiture appliquée)
          const cs = Math.cos(car.an), sn = Math.sin(car.an);
          const p = { x: car.x + mc.x * cs - mc.y * sn, y: car.y + mc.x * sn + mc.y * cs };
          const op = car.pop[id];
          car.pop[id] = p;
          id++;
          if (op == null) continue;
          this.liner.drawSeg(op.x, op.y, p.x, p.y, car.tireTrace);
        }
      }

      // NEXT
      car.dist = Math.sqrt(dx * dx + dy * dy);
      const nn = (car.next + 1) % this.path.length;
      if (car.dist < 10 || this.getCarDist(car, nn) < car.dist) {
        if (car.next === 0) this.endRace(car.id);
        car.next = nn;
        car.dec += (Math.random() * 2 - 1) * 0.2;
        car.dec = Num.mm(-1, car.dec, 1);
        car.dist = 100;
      }
    }

    // COLLISION
    const ray = 6;
    for (const car of this.cars) {
      for (const car2 of this.cars) {
        if (car === car2) continue;
        const dx = car.x - car2.x;
        const dy = car.y - car2.y;
        const dif = ray * 2 - Math.sqrt(dx * dx + dy * dy);
        if (dif > 0) {
          const a = Math.atan2(dy, dx);
          const ddx = Math.cos(a) * dif * 0.5;
          const ddy = Math.sin(a) * dif * 0.5;
          car.x += ddx;
          car.y += ddy;
          car2.x -= ddx;
          car2.y -= ddy;

          const ra = this.getRank(car);
          const rb = this.getRank(car2);
          const bump = ra < rb ? car2 : car;
          const save = ra < rb ? car : car2;
          if (car.invincible === 0) bump.speed *= 0.6;
          // source : new mt.fx.Flash(bump, 0xFF0000) → 0xFF0000 est le paramètre
          // sp (vitesse), la couleur reste null : flash blanc additif d'un tick
          new FxFlash(bump, 0xFF0000);
          save.invincible = 10;
        }
      }
    }
  }
  getRank(car) {
    return car.next * 1000 - car.dist;
  }
  getCarDist(car, n) {
    const pos = this.getPos(n, car.dec);
    const dx = car.x - pos.x;
    const dy = car.y - pos.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
  endRace(id) {
    if (this.win != null) return;
    this.setWin(id === 1, 10);
    new FxFlash(this);
  }
  getPos(n, dec) {
    const cp = this.path[n];
    const x = cp.x + Math.cos(cp.an) * dec * Racer.DEC;
    const y = cp.y + Math.sin(cp.an) * dec * Racer.DEC;
    return { x, y };
  }
}
