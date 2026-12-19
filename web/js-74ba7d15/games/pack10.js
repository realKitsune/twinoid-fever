// Pack 10a — portages ligne à ligne de Magnify, FlyingDeer, GemTurn, Chain
// et Acrobate (games3/games8).
// Notes d'adaptation :
//  - la loupe de Magnify (DisplacementMapFilter) est un cercle clippé qui
//    grossit réellement le niveau (pas de courbure sphérique) ;
//  - les CLICK par gemme/case deviennent des hit-tests.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';

// ===== Magnify (id 67) : retrouver la cellule cancéreuse =====

// loupe : cercle clippé montrant l'extrait du niveau (plein zoom) réduit 1/4
class LoupePlane extends DObj {
  constructor(level, size) {
    super();
    this.level = level;
    this.size = size;
    this.cv = document.createElement('canvas');
    this.cv.width = size;
    this.cv.height = size;
    this.ctx = this.cv.getContext('2d');
  }
  refresh(cx, cy) {
    const c = this.ctx;
    const size = this.size;
    c.clearRect(0, 0, size, size);
    c.save();
    c.beginPath();
    c.arc(size * 0.5, size * 0.5, size * 0.5, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = '#FE7F7F';
    c.fillRect(0, 0, size, size);
    // sémantique BitmapData.draw : le contenu du niveau SANS sa transform
    c.translate(size * 0.5, size * 0.5);
    c.scale(0.25, 0.25);
    c.translate(-cx, -cy);
    for (const ch of this.level.children) ch.render(c);
    c.restore();
  }
  draw(ctx) {
    ctx.drawImage(this.cv, 0, 0);
  }
}

export class Magnify extends Game {
  init(dif) {
    this.gameTime = 400 - 50 * dif;
    super.init(dif);
    this.zoom = 3 + dif * 3;
    if (this.zoom > 8) this.zoom = 8;
    this.ec = 200;
    this.size = 100;
    this.vmcw = Cs.mcw * this.zoom;

    this.cellMax = Math.trunc(Math.pow(this.vmcw * 0.003, 2));

    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('magnify_bg', 0);

    // LEVEL
    this.mcLvl = this.dm.empty(0);
    this.ldm = new DepthManager(this.mcLvl);
    this.mcLvl.scaleX = this.mcLvl.scaleY = 1 / this.zoom;

    // TEXTURE (tuiles répétées)
    const xmax = Math.ceil(this.vmcw / this.ec);
    for (let x = 0; x < xmax; x++) {
      for (let y = 0; y < xmax; y++) {
        const mc = this.ldm.attach('magnify_text', 0);
        mc.scaleX = mc.scaleY = this.ec * 0.01;
        mc.x = x * this.ec;
        mc.y = y * this.ec;
      }
    }

    // SCAN (la loupe)
    this.scan = this.dm.empty(1);
    const sdm = new DepthManager(this.scan);
    this.loupePlane = new LoupePlane(this.mcLvl, this.size);
    this.scan.addChild(this.loupePlane);
    Filt.glow(this.scan, 4, 4, 0xFFFFFF);
    Filt.glow(this.scan, 2, 4, 0);

    const loupe = sdm.attach('magnify_loupe', 0);
    loupe.x = this.size * 0.5;
    loupe.y = this.size * 0.5;

    // CELL
    this.cells = [];
    const dsi = random(this.cellMax);
    for (let i = 0; i < this.cellMax; i++) {
      const mc = this.ldm.attach('magnify_stain', 0);
      mc.px = random(xmax - 1);
      mc.py = random(xmax - 1);
      mc.gotoAndStop(random(mc.totalFrames) + 1);
      mc.x = mc.px * this.ec;
      mc.y = mc.py * this.ec;
      mc.blendMode = 'overlay';
      mc.alpha = 0.5;
      mc.scaleX = mc.scaleY = this.ec * 0.01;
      this.cells.push(mc);
      if (dsi === i) {
        this.cell = this.ldm.attach('magnify_cell', 0);
        this.cell.x = mc.x;
        this.cell.y = mc.y;
        this.cell.scaleX = this.cell.scaleY = this.ec * 0.01;
        this.cell.gotoAndStop(mc.currentFrame);
        this.cell.visible = false;
      }
    }

    this.px = Cs.mcw * 0.5;
    this.py = Cs.mch * 0.5;
    this.updateScan();
  }
  update() {
    const mp = this.getMousePos();
    this.px = mp.x;
    this.py = mp.y;
    this.updateScan();

    const smc = this.cell.smc || { x: 0, y: 0 };
    const dx = this.px * this.zoom - (this.cell.x + smc.x * this.ec * 0.01);
    const dy = this.py * this.zoom - (this.cell.y + smc.y * this.ec * 0.01);
    this.cell.visible = Math.sqrt(dx * dx + dy * dy) < 130;

    super.update();
  }
  updateScan() {
    const ma = this.size * 0.5;
    this.scan.x = this.px - ma;
    this.scan.y = this.py - ma;
    this.loupePlane.refresh(this.px * this.zoom, this.py * this.zoom);
  }
  // le CLICK sur la cellule (vue plate 1/zoom) devient un hit-test écran
  onClick() {
    if (this.win != null || !this.cell.visible) return;
    const smc = this.cell.smc || { x: 0, y: 0 };
    const sx = (this.cell.x + smc.x * this.ec * 0.01) / this.zoom;
    const sy = (this.cell.y + smc.y * this.ec * 0.01) / this.zoom;
    const mp = this.getMousePos();
    if (Math.abs(mp.x - sx) < 14 && Math.abs(mp.y - sy) < 14) this.splash();
  }
  splash() {
    this.setWin(true, 50);
    this.fxShake(8);
    const max = 30;
    const cr = 3;
    const smc = this.cell.smc || { x: 0, y: 0 };
    for (let i = 0; i < max; i++) {
      const a = Math.random() * 6.28;
      const sp = Math.random() * 12;
      const p = new Phys(this.ldm.attach('magnify_splash', 1));
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.x = this.cell.x + smc.x * this.ec * 0.01 + p.vx * cr;
      p.y = this.cell.y + smc.y * this.ec * 0.01 + p.vy * cr;
      p.root.gotoAndStop(random(p.root.totalFrames) + 1);
      if (p.root.smc) p.root.smc.gotoAndPlay(random(10) + 1);
      p.setScale(0.5 + Math.random() * 2);
      p.vr = (Math.random() * 2 - 1) * 16;
      p.root.rotation = Math.random() * 360;
      p.fr = 0.95;
      p.updatePos();
      Col.setPercentColor(p.root, 0.5 - (i / max) * 0.5, 0x440044);
      if (Math.abs(i / max - 0.3) < 0.2) Col.setPercentColor(p.root, 1, 0xFF0000);
    }
    this.cell.parent.removeChild(this.cell);
  }
}

// ===== FlyingDeer (id 50) : manier le cerf-volant sans sortir de l'écran =====
export class FlyingDeer extends Game {
  static RAY = 22;
  init(dif) {
    this.gameTime = 360;
    super.init(dif);
    this.angle = -1.57;
    this.speed = 2 + (dif * 3);
    this.cx = 0.5;
    this.attachElements();
    this.zoomOld();
    this.startTimer = 0;
  }
  attachElements() {
    this.bg = this.dm.attach('flyingDeer_bg', 0);

    // SHADE
    this.shade = this.dm.attach('mcKiteShade', Game.DP_SPRITE);
    this.shade.x = Cs.omcw * 0.5;
    this.shade.y = Cs.omch;

    // LIGNE
    this.line = this.dm.empty(Game.DP_SPRITE);

    // KITE
    this.kite = this.newPhys('mcKite');
    this.kite.x = Cs.omcw * 0.5;
    this.kite.y = Cs.omch - 30;
    this.kite.updatePos();
    this.kite.frict = 0.92;

    // KYTE FLY
    this.fList = [];
    for (let i = 0; i < 4; i++) {
      const mc = this.dm.attach('mcKyteFly', Game.DP_SPRITE);
      mc.gotoAndStop(i + 1);
      this.fList.push(mc);
    }
    this.posList = [];
    let last = { x: this.kite.x, y: this.kite.y + this.speed, r: -90.0 };
    while (this.posList.length < 50) {
      const pos = { x: last.x, y: last.y + this.speed, r: -90.0 };
      this.posList.push(pos);
      last = pos;
    }

    // HANDS
    this.hList = [];
    for (let i = 0; i < 2; i++) {
      const sp = this.newPhys('mcKiteHand');
      sp.x = Cs.omcw * 0.5;
      sp.y = Cs.omch;
      sp.frict = 0.92;
      sp.updatePos();
      sp.root.stop();
      this.hList.push(sp);
    }

    // CORDES
    this.cList = [];
    for (let i = 0; i < 2; i++) {
      const mc = this.dm.attach('mcKiteRope', Game.DP_SPRITE);
      this.cList.push(mc);
    }

    // CLOUDS
    this.cloudList = [];
    for (let i = 0; i < 3; i++) {
      const mc = this.bg['$c' + i];
      this.cloudList.push(mc);
    }
  }
  update() {
    this.startTimer++;
    this.kite.frict = Math.min((this.startTimer / 40), 1) * 0.92;

    this.speed *= 1.001;

    this.cx = this.getMousePos().x / Cs.omcw;
    this.moveHands();
    this.moveKite();
    this.moveClouds();

    super.update();
  }
  moveHands() {
    for (let i = 0; i < 2; i++) {
      const sp = this.hList[i];

      // MOVE
      const m = 8;
      const p = {
        x: m + this.cx * (Cs.omcw - 2 * m) + (i * 2 - 1) * 35,
        y: (Cs.omch + 20) - (1 - (this.kite.y / Cs.omch)) * 50,
      };
      sp.towardSpeed(p, 0.1, 0.5);

      // ANIM
      const a = sp.getAng(this.kite) + 1.57;
      const frame = 17 + Math.trunc(Num.mm(-1, a, 1) * 16);
      sp.root.gotoAndStop(frame);

      // CORDE
      const v = sp.root.v || { x: 0, y: 0 };
      const p0 = { x: sp.x + v.x, y: sp.y + v.y };

      const a2 = this.angle + 1.57 * (i * 2 - 1);
      const p1 = {
        x: this.kite.x + Math.cos(a2) * FlyingDeer.RAY,
        y: this.kite.y + Math.sin(a2) * FlyingDeer.RAY,
      };

      const rope = this.cList[i];
      rope.x = p0.x;
      rope.y = p0.y;

      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;

      const ang = Math.atan2(dy, dx);
      const dist = Math.sqrt(dx * dx + dy * dy);

      rope.rotation = ang / 0.0174;
      rope.scaleX = dist * 0.01;
    }
  }
  moveKite() {
    const lim = 0.5;

    if (this.step !== 2) this.angle += Num.mm(-lim, (this.cx * 2 - 1) * 0.1, lim);

    const sp = this.speed * (1 + (this.kite.y / Cs.omch) * 0.5);

    this.kite.root.rotation = this.angle / 0.0174;
    this.kite.vx = Math.cos(this.angle) * sp;
    this.kite.vy = Math.sin(this.angle) * sp;

    const px = this.kite.x + Math.cos(this.angle + 3.14) * 40;
    const py = this.kite.y + Math.sin(this.angle + 3.14) * 40;

    this.line.graphics.clear();
    this.line.graphics.lineStyle(1, 0xDDDDAA, 0.5);
    this.line.graphics.moveTo(px, py);
    let i = 0;
    for (const mc of this.fList) {
      const pos = this.posList[this.posList.length - (3 + i * 4)];
      mc.x = pos.x;
      mc.y = pos.y;
      mc.rotation = pos.r + 90;
      this.line.graphics.lineTo(pos.x, pos.y);
      i++;
    }

    this.posList.push({ x: px, y: py, r: this.kite.root.rotation });
    while (this.posList.length > 50) this.posList.shift();
    this.shade.x = this.kite.x;

    const m = 30;
    const g = 10;
    if (this.kite.x > Cs.omcw + m || this.kite.x < -m || this.kite.y < -m || this.kite.y > Cs.omch - g) {
      this.setWin(false, 5);
      this.step = 2;
      if (this.kite.y > Cs.omcw - g) {
        this.kite.vy *= -0.5;
        this.angle = Math.atan2(this.kite.vy, this.kite.vx);
      }
    }
  }
  moveClouds() {
    let i = 0;
    for (const mc of this.cloudList) {
      if (mc) mc.x += (0.3 - i * 0.1);
      i++;
    }
  }
  outOfTime() {
    this.setWin(true);
  }
}

// ===== GemTurn (id 63) : reconstituer une chaîne de pierres précieuses =====
export class GemTurn extends Game {
  init(dif) {
    this.gameTime = 500 - dif * 300;
    super.init(dif);
    this.dir = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
      { x: 1, y: -1 },
    ];

    this.xMax = 7;
    this.yMax = 7;
    this.ray = 10;

    this.max = 9;
    this.cx = 0;
    this.tList = null;
    this.center = null;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('gemTurn_bg', 0);

    const hex = this.dm.attach('gemturn_hex', 0);
    hex.x = Cs.omcw * 0.5 - 5;
    hex.y = Cs.omch * 0.5;
    hex.scaleX = hex.scaleY = 1.3;
    hex.rotation = 30;

    this.grid = [];
    this.gList = [];
    for (let x = 0; x < this.xMax; x++) {
      this.grid[x] = [];
      for (let y = 0; y < this.yMax; y++) {
        const sum = Math.abs(x) + Math.abs(y);
        if (sum > 2 && sum < 10) {
          const mc = this.dm.attach('mcGem', Game.DP_SPRITE);
          mc.x = this.getX(x, y);
          mc.y = this.getY(x, y);
          mc.scaleX = this.ray * 0.022;
          mc.scaleY = this.ray * 0.022;
          mc.gotoAndStop('1');
          mc.gx = x;
          mc.gy = y;
          this.grid[x][y] = mc;
          this.gList.push(mc);
        } else {
          this.grid[x][y] = null;
        }
      }
    }

    let guard = 0;
    while (++guard < 1000) {
      const list = [];
      for (let i = 0; i < this.gList.length; i++) list.push(i);
      for (let i = 0; i < this.max; i++) {
        const index = random(list.length);
        const mc = this.gList[list[index]];
        list.splice(index, 1);
        mc.gotoAndStop('2');
      }

      if (!this.checkWin()) break;

      for (let x = 0; x < this.xMax; x++) {
        for (let y = 0; y < this.yMax; y++) {
          const mc = this.grid[x][y];
          if (mc != null) mc.gotoAndStop('1');
        }
      }
    }
  }
  update() {
    switch (this.step) {
      case 1:
        break;
      case 2: {
        const x = this.getX(this.center.x, this.center.y);
        const y = this.getY(this.center.x, this.center.y);

        let tx = (this.getMousePos().x - x) / Cs.omcw;
        tx = Math.round(tx * 10);
        this.cx = this.cx * 0.5 + tx * 0.5;

        for (let i = 0; i < this.tList.length; i++) {
          const a = ((i / this.tList.length) + ((this.cx + 0.5) / 6)) * 6.28;
          const mc = this.tList[i];
          mc.x = x + Math.cos(a) * this.ray * 2 * 1.1;
          mc.y = y + Math.sin(a) * this.ray * 2 * 1.1;
        }

        if (!this.click) {
          for (let i = 0; i < this.tList.length; i++) {
            const mc = this.tList[i];
            let index = i + tx;
            while (index < 0) index += 6;
            while (index > 5) index -= 6;
            const d = this.dir[Math.trunc(index)];
            const nx = this.center.x + d.x;
            const ny = this.center.y + d.y;
            if (!this.isIn(nx, ny)) continue;
            this.grid[nx][ny] = mc;
            mc.x = this.getX(nx, ny);
            mc.y = this.getY(nx, ny);
            mc.gx = nx;
            mc.gy = ny;
          }
          if (this.checkWin()) {
            this.setWin(true, 15);
          }

          this.gemTurner.parent.removeChild(this.gemTurner);
          this.step = 1;
        }
        break;
      }
    }
    super.update();
  }
  // le MOUSE_DOWN par gemme devient un hit-test au plus proche
  onClick() {
    if (this.step !== 1 || this.win != null) return;
    const mp = this.getMousePos();
    let best = null, bd = 1e9;
    for (const mc of this.gList) {
      const dx = mp.x - mc.x;
      const dy = mp.y - mc.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < this.ray * 1.2 && d < bd) {
        bd = d;
        best = mc;
      }
    }
    if (best) this.select(best.gx, best.gy);
  }
  select(x, y) {
    const list = [];
    for (const d of this.dir) {
      if (!this.isIn(x + d.x, y + d.y)) return;
      const mc = this.grid[x + d.x][y + d.y];
      if (mc == null) return;
      list.push(mc);
    }
    this.tList = list;
    this.center = { x, y };
    this.step = 2;
    this.gemTurner = this.dm.attach('mcGemTurner', Game.DP_SPRITE);
    this.gemTurner.x = this.getX(x, y);
    this.gemTurner.y = this.getY(x, y);
    this.gemTurner.scaleX = this.ray * 4 * 0.011;
    this.gemTurner.scaleY = this.ray * 4 * 0.011;
    this.dm.under(this.gemTurner);
    this.cx = 0;
  }
  checkWin() {
    let flWillWin = false;
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.grid[x][y];
        if (mc != null && mc.currentFrame > 1) {
          const n = this.getNeighbours(x, y, [mc]);
          if (n === this.max) flWillWin = true;
          if (flWillWin) mc.gotoAndStop('3');
        }
      }
    }
    return flWillWin;
  }
  getNeighbours(x, y, list) {
    let n = 0;
    for (const d of this.dir) {
      if (!this.isIn(x + d.x, y + d.y)) continue;
      const mc = this.grid[x + d.x][y + d.y];
      if (mc != null && mc.currentFrame > 1) {
        let flAdd = true;
        for (const g of list) if (g === mc) flAdd = false;
        if (flAdd) {
          list.push(mc);
          n += this.getNeighbours(x + d.x, y + d.y, list);
        }
      }
    }
    return n + 1;
  }
  isIn(x, y) {
    return x >= 0 && x < this.xMax && y >= 0 && y < this.yMax;
  }
  getX(x, y) {
    return 56 + x * this.ray * 2;
  }
  getY(x, y) {
    return 20 + (y * this.ray * 2 + x * 0.5 * this.ray * 2) * 1.1;
  }
}

// ===== Chain (id 58) : retrouver la chaîne =====
export class Chain extends Game {
  init(dif) {
    this.gameTime = 400 - dif;
    super.init(dif);
    this.chainLength = 8;
    this.idMax = 5;

    this.size = 50 - Math.round(dif * 20);
    if (this.size < 16) this.size = 16;

    this.str = null;
    this.attachElements();

    this.cList = [];

    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('chain_bg', 0);

    // TABLE
    this.slotList = [];
    this.xMax = Math.floor((Cs.omcw - 8) / this.size);
    this.xMargin = Cs.omcw - (this.xMax * this.size);
    this.yMax = Math.floor((Cs.omch - (60 + this.size)) / this.size);
    this.yMargin = Cs.omch - ((this.yMax + 1) * this.size);
    for (let x = 0; x < this.xMax; x++) {
      this.slotList[x] = [];
      for (let y = 0; y < this.yMax; y++) this.initTableSlot(x, y);
    }

    // ROW
    this.rowList = [];
    const dirList = [
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 0 },
      { x: 0, y: -1 },
    ];
    const list = [{ x: random(this.xMax), y: random(this.yMax) }];
    this.rowList.push({ id: this.slotList[list[0].x][list[0].y].id, mc: null });
    let t = 0;
    let guard = 0;
    while (list.length < this.xMax && ++guard < 100000) {
      const d = dirList[random(dirList.length)];
      const last = list[list.length - 1];

      const x = last.x + d.x;
      const y = last.y + d.y;

      let flIn = x >= 0 && x < this.xMax && y >= 0 && y < this.yMax;
      for (const p of list) {
        if (x === p.x && y === p.y) {
          flIn = false;
          break;
        }
      }

      if (flIn) {
        list.push({ x, y });
        this.rowList.push({ id: this.slotList[x][y].id, mc: null });
      }
      t++;
      if (t > 20) {
        t = 0;
        while (list.length > 1) {
          list.pop();
          this.rowList.pop();
        }
      }
    }

    for (let x = 0; x < this.rowList.length; x++) this.initRowSlot(x);
  }
  initTableSlot(x, y) {
    const id = random(this.idMax);
    const mc = this.dm.attach('mcChainSlot', Game.DP_SPRITE);
    mc.x = this.xMargin * 0.5 + (x + 0.5) * this.size;
    mc.y = this.yMargin * 0.66 + (y + 1.5) * this.size;
    mc.scaleX = this.size * 0.01;
    mc.scaleY = this.size * 0.01;
    mc.gotoAndStop(id + 1);
    if (mc.bg) mc.bg.gotoAndStop('1');
    this.slotList[x][y] = { mc, id };
  }
  initRowSlot(x) {
    const id = this.rowList[x].id;
    const mc = this.dm.attach('mcChainSlot', Game.DP_SPRITE);
    mc.x = this.xMargin * 0.5 + (x + 0.5) * this.size;
    mc.y = this.yMargin * 0.33 + 0.5 * this.size;
    mc.scaleX = this.size * 0.01;
    mc.scaleY = this.size * 0.01;
    mc.gotoAndStop(id + 1);
    if (mc.bg) mc.bg.gotoAndStop('5');
    this.rowList[x].mc = mc;
  }
  // le CLICK par case devient un hit-test sur la grille
  onClick() {
    if (this.win) return;
    const mp = this.getMousePos();
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.slotList[x][y].mc;
        if (Math.abs(mp.x - mc.x) < this.size * 0.5 && Math.abs(mp.y - mc.y) < this.size * 0.5) {
          this.press(x, y);
          return;
        }
      }
    }
  }
  press(x, y) {
    if (this.win) return;
    if (this.cList.length === 0) {
      this.select(x, y);
      return;
    }

    const last = this.cList[this.cList.length - 1];
    const dx = last.x - x;
    const dy = last.y - y;
    const sum = Math.abs(dx) + Math.abs(dy);

    if (sum === 0) {
      this.cancel(x, y);
    } else if (sum === 1) {
      this.select(x, y);
    } else {
      this.deselect();
    }
  }
  cancel(x, y) {
    const mc = this.slotList[x][y].mc;
    Col.setPercentColor(mc, 0, 0xFFFFFF);
    this.cList.pop();
  }
  select(x, y) {
    for (const p of this.cList) {
      if (p.x === x && p.y === y) {
        this.deselect();
        return;
      }
    }

    const matchId = this.rowList[this.cList.length].id;
    const info = this.slotList[x][y];
    if (info.id === matchId) {
      this.cList.push({ x, y });
      Col.setPercentColor(info.mc, 0.8, 0xFFFFFF);
      if (this.cList.length === this.rowList.length) this.setWin(true, 20);
    } else {
      this.deselect();
    }
  }
  deselect() {
    while (this.cList.length > 0) {
      const p = this.cList.pop();
      const mc = this.slotList[p.x][p.y].mc;
      Col.setPercentColor(mc, 0, 0xFFFFFF);
    }
  }
  checkRowVanish() {
    for (let i = 0; i < this.rowList.length; i++) {
      let trg = this.size * 0.01;
      if (i < this.cList.length) trg = 0;
      const mc = this.rowList[i].mc;
      const dif = trg - mc.scaleX;
      mc.scaleX += dif * 0.5;
      mc.scaleY = mc.scaleX;
    }
  }
  update() {
    switch (this.step) {
      case 1:
        this.checkRowVanish();
        break;
    }
    this.glowLast();
    super.update();
  }
  glowLast() {
    if (this.str == null) this.str = 0;
    this.str = (this.str + 32) % 628;
    const o = this.rowList[this.cList.length];
    const p = 0.5 + Math.cos(this.str * 0.01) * 0.5;
    if (o == null) return;
    o.mc.filters = [];
    Filt.glow(o.mc, 3, p * 4, 0xFFFFFF);
    Filt.glow(o.mc, 20 * p, 1.5, 0xFFFF00);

    this.dm.over(o.mc);
  }
}

// ===== Acrobate (id 51) : faire une colonne d'acrobates =====
export class Acrobate extends Game {
  static INTERVAL = 48;
  static GL = 220;
  static RAY = 10;
  static DX = 70;
  static DRAY = 17;
  static RUN = 3;
  static POWER = 8;
  init(dif) {
    this.gameTime = 500;
    super.init(dif);
    this.aList = [];
    this.timer = 0;
    this.qdec = 0;
    this.decal = 0;
    this.last = null;
    this.arrow = null;
    this.objectif = 1 + Math.floor(dif * 8.5);
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('acrobate_bg', 0);

    this.dalle = this.bg.dalle;

    // DALLE
    this.dalle.x = Acrobate.DX;
    let y = -18;
    const d = new DepthManager(this.dalle);
    for (let i = 0; i < this.objectif; i++) {
      const mc = d.attach('mcAcrobateShade', Game.DP_SPRITE);
      mc.y = y;
      y -= 2 * Acrobate.RAY;
    }
  }
  // (les stop()/gotoAndStop(46) de la timeline de mcRunningApple sont joués
  // par le moteur : course en boucle 1-40, fly/prepare s'arrêtent, $animN
  // reviennent sur baseEnd — plus de rustine specialMaj)
  update() {
    super.update();

    this.timer--;
    if (this.timer < 0) {
      this.timer = Acrobate.INTERVAL;
      this.genApple();
    }
    this.moveApple();
    if (this.last === this.objectif - 1) this.setWin(true, 20);
  }
  genApple() {
    const sp = this.newPhys('mcRunningApple');
    sp.x = Cs.omcw + Acrobate.RAY;
    sp.y = Acrobate.GL - Acrobate.RAY;
    sp.step = 0;
    sp.sens = -1;
    sp.side = 1;
    sp.pos = null;
    sp.flReject = false;
    sp.updatePos();
    this.aList.push(sp);
  }
  moveApple() {
    let flSeekJumper = this.step === 1;
    const list = [];
    for (const sp of this.aList.slice()) {
      switch (sp.step) {
        case 0: { // RUNNING
          sp.x += sp.sens * Acrobate.RUN;

          const m = 30;
          if (sp.sens === -1 && sp.side === 1 && sp.x < Acrobate.DX + Acrobate.DRAY + Acrobate.RAY) {
            sp.x = Acrobate.DX + Acrobate.DRAY + Acrobate.RAY;
            sp.sens = 1;
            sp.root.scaleX = -1;
          }

          // CHECK JUMP
          if (flSeekJumper && this.click && sp.sens === -1 && sp.x > Acrobate.DX + m && sp.x < Cs.omcw - m) {
            this.step = 2;
            sp.step = 1;
            this.decal = 314;
            this.arrow = this.dm.attach('mcAcrobateOrient', Game.DP_SPRITE);
            this.arrow.x = sp.x;
            this.arrow.y = sp.y;
            this.arrow.rotation = -180;
            flSeekJumper = false;
            sp.root.gotoAndPlay('prepare');
            sp.vx = -Acrobate.RUN;
          }

          if (sp.x + Acrobate.RAY < 0 || sp.x > Cs.omcw + Acrobate.RAY + 10) {
            sp.kill();
            this.aList.splice(this.aList.indexOf(sp), 1);
          }
          break;
        }
        case 1: { // PREPARE JUMP
          sp.vx *= 0.8;
          this.decal = (this.decal + 12) % 628;
          const angle = 3.14 + (0.77 + Math.cos(this.decal / 100) * 0.77);
          this.arrow.x = sp.x;
          this.arrow.y = sp.y;
          this.arrow.rotation = angle / 0.0174;
          if (!this.click) {
            sp.root.gotoAndPlay('fly');
            this.step = 1;
            sp.step = 2;
            sp.weight = 0.5;
            let p = Acrobate.POWER * 1.0;
            if (this.last != null) p += this.last * 1.5;
            sp.vx += Math.cos(angle) * p;
            sp.vy += Math.sin(angle) * p;
            this.arrow.parent.removeChild(this.arrow);
            this.arrow = null;
          }
          break;
        }
        case 2: { // FLYING
          // ORIENT
          sp.root.rotation = (Math.atan2(sp.vy, sp.vx) / 0.0174) + 180 * (sp.sens - 1) * 0.5;

          // CHECK GROUND
          if (sp.y > Acrobate.GL - Acrobate.RAY) {
            sp.y = Acrobate.GL - Acrobate.RAY;
            sp.vx = 0;
            sp.vy = 0;
            sp.weight = null;
            sp.flReject = false;
            sp.step = 0;
            sp.side = (sp.x < Acrobate.DX) ? -1 : 1;
            sp.root.gotoAndPlay('1');
            sp.root.rotation = 0;
          }

          // CHECK COLLIDE
          if (this.last == null) {
            if (sp.vy > 0 && Math.abs(Acrobate.DX - sp.x) < Acrobate.DRAY && sp.y > Acrobate.GL - ((2 * Acrobate.RAY) + 4)) {
              this.land(sp);
            }
          } else {
            for (const spo of this.aList) {
              if (spo.pos != null) {
                const dist = sp.getDist(spo);
                if (dist < (2 * Acrobate.RAY * 1.2)) {
                  if (this.last === spo.pos && sp.y < spo.y) {
                    this.land(sp);
                    break;
                  } else {
                    if (!sp.flReject) {
                      sp.sens *= -1;
                      sp.vx *= -1;
                      const a = spo.getAng(sp);
                      const d = 2 * Acrobate.RAY - dist;
                      sp.x += Math.cos(a) * d;
                      sp.y += Math.sin(a) * d;
                      sp.flReject = true;
                      sp.root.scaleX = -sp.sens;
                    }
                    break;
                  }
                }
              }
            }
          }
          break;
        }
        case 3: // QUEUE
          list[sp.pos] = sp;

          if (!sp.flReject && Math.random() < 0.02) {
            if (sp.pos === 0) {
              // rien
            } else {
              sp.root.gotoAndPlay('$anim' + random(6));
              sp.flReject = true;
            }
          }
          break;
      }

      sp.root.x = sp.x;
      sp.root.y = sp.y;
    }

    // QUEUE
    this.qdec = (this.qdec + 8) % 628;
    const next = { x: Acrobate.DX * 1.0, y: Acrobate.GL - 23.0 };
    let a = Math.cos(this.qdec / 100) * 0.05;
    let angle = -1.57;
    for (const sp of list) {
      if (sp == null) continue;
      sp.x = next.x;
      sp.y = next.y;
      sp.root.rotation = angle / 0.0174 + 90;
      next.x += Math.cos(angle) * 2 * Acrobate.RAY;
      next.y += Math.sin(angle) * 2 * Acrobate.RAY;
      angle += a;
      a *= 1.23;
    }
  }
  land(sp) {
    let frame = 2;
    if (this.last == null) {
      this.last = 0;
      frame = 1;
    } else {
      this.last++;
    }
    sp.pos = this.last;
    sp.step = 3;
    sp.vx = 0;
    sp.vy = 0;
    sp.weight = null;
    sp.root.gotoAndPlay('base');
    if (sp.root.shoes) sp.root.shoes.gotoAndStop(frame);
  }
}
