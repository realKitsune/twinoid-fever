// Pack 12a — portages ligne à ligne de Ray, Chess, Slider et RollBlock
// (atlas_games9). PORTÉ PAR OPUS 5 — à revérifier par Fable 5.
// Notes d'adaptation :
//  - les CLICK/MOUSE_DOWN par clip (miroirs de Ray, cases de Chess)
//    deviennent des hit-tests sur la grille ;
//  - mt.bumdum9.Tween est réimplémenté localement (interpolation linéaire).
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';

// Filt.glow empilés (Chess) : en Flash chaque GlowFilter entoure le résultat du
// précédent (blur 2 / strength 4 = contour quasi opaque de ~2 px). Le moteur ne rend
// qu'une ombre canvas douce par objet (le dernier glow gagne) : on reconstitue le
// double contour en dessinant l'objet plusieurs fois — halo extérieur d'abord (blur
// cumulé), puis contour intérieur, puis l'objet net par-dessus.
function stackGlow(mc, glows) {   // glows : [{col, bl}] dans l'ordre Flash (intérieur → extérieur)
  const base = Object.getPrototypeOf(mc).render;
  const passes = [];
  let bl = 0;
  for (const g of glows) {
    bl += g.bl;
    passes.push({ type: 'glow', color: g.col, alpha: 1, blur: bl, strength: 2, inner: false });
  }
  mc.filters = [];
  mc.render = function (ctx) {
    for (let i = passes.length - 1; i >= 0; i--) {
      this.filters = [passes[i]];
      for (let k = 0, n = i === 0 ? 6 : 4; k < n; k++) base.call(this, ctx);   // contour intérieur plus dense
    }
    this.filters = [];
    base.call(this, ctx);
  };
}

// mt.bumdum9.Lib.Tween : positions de départ/arrivée interpolées
class Tween {
  constructor(sx, sy, ex, ey) {
    this.sx = sx; this.sy = sy; this.ex = ex; this.ey = ey;
    this.coef = 0;
  }
  getPos(c = null) {
    if (c == null) c = this.coef;
    return { x: this.sx + (this.ex - this.sx) * c, y: this.sy + (this.ey - this.sy) * c };
  }
}

// ===== Ray (id 5) : éclairer la boite noire =====
class RayElement {
  constructor(x, y, id = 0) {
    this.x = x;
    this.y = y;
    this.id = id;
    this.mc = null;
    this.dl = [];
  }
}

export class Ray extends Game {
  init(dif) {
    this.gameTime = 500;
    super.init(dif);

    this.mDir = [
      [null, null, 1, 0],
      [1, null, null, 2],
      [3, 2, null, null],
      [null, 0, 3, null],
    ];
    this.dir = [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
    ];

    this.xMax = 8;
    this.yMax = 8;
    this.size = 22;
    this.rh = 15 * this.size / 100;
    this.mx = (Cs.omcw - this.xMax * this.size) * 0.5;
    this.my = (Cs.omch - this.yMax * this.size) * 0.5;

    this.iList = [];
    this.depthRun = 0;

    this.genLevel();
    this.shuffleLevel();

    this.attachElements();

    this.traceLight();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('ray_bg', 0);

    // DAMIER
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.dm.attach('mcRayCase', Game.DP_SPRITE);
        mc.x = this.getX(x);
        mc.y = this.getY(y);
        mc.scaleX = this.size * 0.01;
        mc.scaleY = this.size * 0.01;
        mc.gotoAndStop(random(mc.totalFrames) + 1);
      }
    }
    // RAY
    this.ray = this.dm.empty(Game.DP_SPRITE);

    // MIRROR
    this.grid = [];
    for (let x = 0; x < this.xMax; x++) {
      this.grid[x] = [];
      for (let y = 0; y < this.yMax; y++) this.grid[x][y] = null;
    }
    let i = 0;
    for (const o of this.mList) {
      const mc = this.getElement(o.x, o.y);
      mc.gotoAndStop(o.id + 1);
      mc.id = o.id;
      mc.gx = o.x;
      mc.gy = o.y;
      mc.clickable = true;
      this.mList[i].mc = mc;
      this.grid[o.x][o.y] = mc;
      i++;
    }

    // BALL
    this.mcBall = this.getElement(this.ball.x, this.ball.y);
    this.mcBall.gotoAndStop('5');
    this.mcBall.id = 5;
    this.grid[this.ball.x][this.ball.y] = this.mcBall;

    // BASE
    this.mcBase = this.getElement(this.baz.x, this.baz.y);
    this.mcBase.gotoAndStop('6');

    // REORDONNE
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        const mc = this.grid[x][y];
        if (mc != null) this.dm.over(mc);
      }
    }

    // RAY
    this.frontRay = this.dm.empty(Game.DP_SPRITE);
  }
  getElement(x, y) {
    const mc = this.dm.attach('McRayElement', Game.DP_SPRITE);
    mc.scaleX = this.size * 0.01;
    mc.scaleY = this.size * 0.01;
    mc.x = this.getX(x);
    mc.y = this.getY(y);
    return mc;
  }
  genLevel() {
    const a = random(4);
    let x = 0;
    let y = 0;
    switch (a) {
      case 0: x = random(this.xMax); y = this.yMax; break;
      case 1: x = -1; y = random(this.yMax); break;
      case 2: x = random(this.xMax); y = -1; break;
      case 3: x = this.xMax; y = random(this.yMax); break;
    }
    const re = new RayElement(x, y);
    this.mList = [re];

    this.getRange(a, Math.trunc(5 + this.dif * 10));

    const o = this.mList.pop();
    this.ball = { x: o.x, y: o.y, id: o.id };

    const o2 = this.mList.shift();
    this.baz = { x: o2.x, y: o2.y, id: o2.id };

    const m = this.mList[0];
    if (m) {
      for (let i = 0; i < o.dl.length; i++) m.dl.push(o.dl[i]);
      for (let i = 0; i < o2.dl.length; i++) m.dl.push(o2.dl[i]);
    }
  }
  shuffleLevel() {
    for (const o of this.mList) o.id = random(4);

    const free = this.getFreePosList();
    const max = Math.ceil(free.length * 0.2 * this.dif);
    for (let i = 0; i < max; i++) {
      const index = random(free.length);
      const p = free[index];
      free.splice(index, 1);
      this.mList.push(new RayElement(p.x, p.y, random(4)));
    }
  }
  getFreePosList() {
    const list = [];
    for (let x = 0; x < this.xMax; x++) {
      list[x] = [];
      for (let y = 0; y < this.yMax; y++) list[x][y] = true;
    }

    for (const o of this.mList) {
      if (this.inBound(o.x, o.y, 0)) list[o.x][o.y] = false;
      for (const p of o.dl) if (this.inBound(p.x, p.y, 0)) list[p.x][p.y] = false;
    }

    if (this.inBound(this.ball.x, this.ball.y, 0)) list[this.ball.x][this.ball.y] = false;

    const fl = [];
    for (let x = 0; x < this.xMax; x++) {
      for (let y = 0; y < this.yMax; y++) {
        if (list[x][y]) fl.push({ x, y });
      }
    }
    return fl;
  }
  getRange(a, max) {
    const last = this.mList[this.mList.length - 1];
    const cList = [];
    let n = 0;
    const d = this.dir[a];
    while (true) {
      n++;
      const c = { x: last.x + n * d.x, y: last.y + n * d.y };

      let flPush = true;
      let flBreak = c.x >= this.xMax || c.y >= this.yMax || c.x < 0 || c.y < 0;
      for (const m of this.mList) {
        if (m.x === c.x && m.y === c.y) {
          flBreak = true;
          break;
        }
        for (const dc of m.dl) {
          if (dc.x === c.x && dc.y === c.y) {
            flPush = false;
            break;
          }
        }
      }
      if (flBreak) break;
      else if (flPush) cList.push(c);

      if (n > 10) break;
    }

    if (cList.length === 0) return false;

    const pList = [];
    for (const p of cList) pList.push({ x: p.x, y: p.y });

    let t = 0;
    while (pList.length > 1) {
      const index = 1 + random(pList.length - 1);
      const dl = [];
      const c = pList[index];
      let im = 0;
      while (true) {
        dl.push(cList[im]);
        im++;
        if (!cList[im] || (cList[im].x === c.x && cList[im].y === c.y)) break;
      }

      pList.splice(index, 1);

      let ta = random(2);
      for (let i = 0; i < 2; i++) {
        if (i === 1) ta = 1 - ta;

        const o = new RayElement(c.x, c.y, this.getMod(a + ta + 1));
        o.dl = dl;

        this.mList.push(o);

        if (this.mList.length === max) {
          o.id = this.getMod(a + 2);
          return true;
        }
        if (this.getRange(this.getMod(a - (ta * 2 - 1)), max)) {
          return true;
        }
        this.mList.pop();
      }

      if (t++ > 10) return false;
    }

    return false;
  }
  getMod(id) {
    while (id < 0) id += 4;
    while (id >= 4) id -= 4;
    return id;
  }
  traceLight() {
    this.depthRun = 0;

    this.ray.graphics.clear();
    this.frontRay.graphics.clear();
    while (this.iList.length > 0) {
      const mc = this.iList.pop();
      if (mc.parent) mc.parent.removeChild(mc);
    }

    this.ray.graphics.lineStyle(4, 0xFFFFFF, 0.5);
    this.ray.graphics.moveTo(this.getX(this.ball.x + 0.5), this.getY(this.ball.y + 0.5) - this.rh);
    this.traceRay(this.ball.x, this.ball.y, this.ball.id, 0);
  }
  traceRay(x, y, di, depth) {
    if (depth > 40) return;
    const d = this.dir[di];
    do {
      x += d.x;
      y += d.y;
    } while (this.inBound(x, y, 0) && this.grid[x][y] == null);

    if (x === this.baz.x && y === this.baz.y) {
      const mc = this.mcBase;
      if (mc.smc != null) {
        mc.smc.play();
        this.setWin(true, 20);
      }
    } else if (!this.inBound(x, y, 0)) {
      x += d.x * 4;
      y += d.y * 4;
    }

    let px = this.getX(x + 0.5);
    let py = this.getY(y + 0.5) - this.rh;

    let link = this.ray;
    let ppr = di * 90 + 90;
    let ppxs = 20;
    let ppys = 20;

    let flCenter = false;

    if (di === 0) link = this.frontRay;

    let mc = null;
    if (this.inBound(x, y, 0)) mc = this.grid[x][y];
    let ndi = null;

    if (mc != null && mc.id < 4) {
      ndi = this.mDir[mc.id][di];
      if (ndi != null) {
        const indi = (ndi + 2) % 4;
        let dif = indi - di;

        if (dif > 2) dif -= 4;
        if (dif < -2) dif += 4;

        ppr += dif * 45;
        ppxs = 10;
        ppys = 50;
        flCenter = true;
        if (indi === 0) link = this.frontRay;
      }
    }

    if (!flCenter) {
      px -= (d.x * this.size * 0.5);
      py -= (d.y * this.size * 0.5);
    }
    this.ray.graphics.lineTo(px, py);

    const de = this.depthRun++;
    const p = new DepthManager(link).attach('mcLightImpact', de);
    p.x = px;
    p.y = py;
    p.scaleX = ppxs * 0.01;
    p.scaleY = ppys * 0.01;
    p.rotation = ppr;
    this.iList.push(p);

    if (ndi != null && !(x === this.ball.x && y === this.ball.y)) this.traceRay(x, y, ndi, depth + 1);
  }
  // le MOUSE_DOWN par miroir devient un hit-test sur la grille
  onClick() {
    if (this.win != null) return;
    const mp = this.getMousePos();
    const gx = Math.floor((mp.x - this.mx) / this.size);
    const gy = Math.floor((mp.y - this.my) / this.size);
    if (!this.inBound(gx, gy, 0)) return;
    const mc = this.grid[gx][gy];
    if (mc != null && mc.clickable) this.select(mc);
  }
  select(mc) {
    mc.id = (mc.id + 1) % 4;
    mc.gotoAndStop(mc.id + 1);
    this.traceLight();
  }
  inBound(x, y, m) {
    return x >= m && x < this.xMax - m && y >= m && y < this.yMax - m;
  }
  getX(x) { return this.mx + x * this.size; }
  getY(y) { return this.my + y * this.size; }
}

// ===== Chess (id 16) : manger toutes les pièces noires =====
export class Chess extends Game {
  static SIZE = 8;
  static CS = 40;
  static KNIGHT = [[1, 2], [1, -2], [2, 1], [2, -1], [-1, 2], [-1, -2], [-2, 1], [-2, -1]];
  static PAWN = [[1, 1], [-1, 1]];
  init(dif) {
    this.gameTime = 560 - 100 * dif;
    super.init(dif);
    this.yl = [];
    this.parts = [];
    this.coef = 0;
    this.tw = null;
    this.att = null;
    this.clickZones = [];
    this.attachElements();
    this.initSelection();
  }
  attachElements() {
    this.bg = this.dm.attach('chess_bg', 0);

    // BOARD
    this.mx = (Cs.mcw - Chess.SIZE * Chess.CS) * 0.5;
    this.my = (Cs.mch - Chess.SIZE * Chess.CS) * 0.5;
    this.squares = [];
    for (let x = 0; x < Chess.SIZE; x++) {
      this.squares[x] = [];
      for (let y = 0; y < Chess.SIZE; y++) {
        const mc = this.dm.attach('chess_square', 0);
        mc.x = this.mx + x * Chess.CS;
        mc.y = this.my + y * Chess.CS;
        mc.gotoAndStop(1 + ((x + y) % 2));
        this.squares[x][y] = mc;
      }
    }

    // SHADE
    const shade = this.dm.empty(0);
    this.sdm = new DepthManager(shade);
    shade.alpha = 0.2;

    // PIECES
    this.genPieces();
  }
  update() {
    switch (this.step) {
      case 1: break;
      case 2: this.updateMove(); break;
      case 3: this.updateBlackMove(); break;
    }

    this.yl.sort((a, b) => a.y < b.y ? -1 : 1);

    super.update();

    for (const p of this.parts.slice()) {
      if (p.root.parent == null) {
        this.parts.splice(this.parts.indexOf(p), 1);
        if (p.shade.parent) p.shade.parent.removeChild(p.shade);
      } else {
        if (p.frict != null) p.vz *= p.frict;
        p.z += p.vz;

        p.vz += p.wz;
        if (p.z > 0) {
          p.z = 0;
          p.vz *= -0.75;
        }
        p.root.y += p.z;
        p.shade.x = p.x;
        p.shade.y = p.y;
        p.shade.scaleX = p.shade.scaleY = p.root.scaleX;
      }
    }
  }
  // SELECTION
  initSelection() {
    this.step = 1;
    const a = this.getZone(0, this.kn.px, this.kn.py);
    this.selection = [];
    this.clickZones = [];
    for (const p of a) {
      const mc = this.dm.attach('chess_sel', 0);
      mc.x = this.getX(p.x) - Chess.CS * 0.5;
      mc.y = this.getY(p.y) - Chess.CS;
      this.selection.push(mc);
      this.clickZones.push({ x: p.x, y: p.y });
    }
  }
  // le CLICK par case devient un hit-test sur les cases proposées
  onClick() {
    if (this.step !== 1) return;
    const mp = this.getMousePos();
    for (const z of this.clickZones) {
      const cx = this.mx + z.x * Chess.CS;
      const cy = this.my + z.y * Chess.CS;
      if (mp.x >= cx && mp.x < cx + Chess.CS && mp.y >= cy && mp.y < cy + Chess.CS) {
        this.select(z.x, z.y);
        return;
      }
    }
  }
  select(x, y) {
    this.clickZones = [];
    while (this.selection.length > 0) {
      const mc = this.selection.pop();
      mc.parent.removeChild(mc);
    }

    this.tw = new Tween(this.getX(this.kn.px), this.getY(this.kn.py), this.getX(x), this.getY(y));
    this.step = 2;
    this.coef = 0;
    this.kn.px = x;
    this.kn.py = y;
  }
  updateMove() {
    this.coef = Math.min(this.coef + 0.1, 1);
    const p = this.tw.getPos(this.coef);
    this.kn.mc.x = p.x;
    this.kn.mc.y = p.y - Math.sin(this.coef * 3.14) * 40;
    if (this.coef === 1) {
      for (const p2 of this.pieces) {
        if (p2.px === this.kn.px && p2.py === this.kn.py && p2 !== this.kn) {
          p2.mc.parent.removeChild(p2.mc);
          this.pieces.splice(this.pieces.indexOf(p2), 1);
          this.fxExplode(this.kn.px, this.kn.py, 1);
          this.fxShake(8);
          break;
        }
      }
      const map = this.genTrapMap();
      this.att = map[this.kn.px][this.kn.py];
      if (this.att == null) {
        if (this.pieces.length > 1) {
          this.initSelection();
        } else {
          this.step = 4;
          this.setWin(true, 30);
        }
      } else {
        this.step = 3;
        this.coef = 0;
        this.tw = new Tween(this.getX(this.att.px), this.getY(this.att.py), this.getX(this.kn.px), this.getY(this.kn.py));
      }
    }
  }
  genTrapMap() {
    const lgr = this.getLockZone();
    const map = [];
    for (let x = 0; x < Chess.SIZE; x++) map[x] = [];
    for (const p of this.pieces) {
      if (p !== this.kn) {
        const a = this.getZone(p.type, p.px, p.py, lgr);
        for (const pos of a) map[pos.x][pos.y] = p;
      }
    }
    return map;
  }
  updateBlackMove() {
    const dx = (this.tw.sx - this.tw.ex);
    const dy = (this.tw.sy - this.tw.ey);
    const c = 10 / Math.sqrt(dx * dx + dy * dy);

    this.coef = Math.min(this.coef + c, 1);
    const p = this.tw.getPos(this.coef);
    this.att.mc.x = p.x;
    this.att.mc.y = p.y;
    if (this.coef === 1) {
      this.fxExplode(this.kn.px, this.kn.py, 0);
      this.kn.mc.parent.removeChild(this.kn.mc);
      this.step = 4;
      this.setWin(false, 30);
    }
  }
  // GENERATION
  genPieces() {
    this.pieces = [];

    let x = random(Chess.SIZE);
    let y = random(Chess.SIZE);

    const types = [3, null, null, 3, null, 3, 3, null, 2, null, 1, null, 2, null, 1, 4, null];
    const max = types.length * Math.min(Math.max(0.1, this.dif), 1);
    while (types.length > max) types.pop();

    while (types.length > 0) {
      let last = null;
      const index = random(types.length);
      const t = types[index];
      types.splice(index, 1);
      if (t != null) last = this.genPiece(t, 1, x, y);

      const lgr = this.getLockZone();

      const b = this.getZone(0, x, y);
      const a = [];
      for (const p of b) if (lgr[p.x][p.y] == null) a.push(p);
      if (a.length === 0) {
        if (last != null) {
          const o = this.pieces.pop();
          o.mc.parent.removeChild(o.mc);
        }
        break;
      }

      const np = a[random(a.length)];
      x = np.x;
      y = np.y;
    }

    // CAVALIER
    this.kn = this.genPiece(0, 0, x, y);

    if (types.length > 1) {
      while (this.pieces.length > 0) {
        const o = this.pieces.pop();
        o.mc.parent.removeChild(o.mc);
      }
      this.genPieces();
    }
  }
  getZone(type, x, y, lgr = null) {
    const a = [];
    let dir = null;
    switch (type) {
      case 0: // KNIGHT
        for (const d of Chess.KNIGHT) {
          const nx = x + d[0];
          const ny = y + d[1];
          if (this.isIn(nx, ny)) a.push({ x: nx, y: ny });
        }
        break;
      case 1: dir = Cs.DIR; break;       // ROOK
      case 2: dir = Cs.GDIR; break;      // BISHOP
      case 3: // PAWN
        for (const d of Chess.PAWN) {
          const nx = x + d[0];
          const ny = y + d[1];
          if (this.isIn(nx, ny)) a.push({ x: nx, y: ny });
        }
        break;
      case 4: dir = Cs.DDIR; break;      // QUEEN
    }
    if (dir != null) {
      for (const d of dir) {
        let n = 1;
        while (n < Chess.SIZE) {
          const nx = x + d[0] * n;
          const ny = y + d[1] * n;
          if (this.isIn(nx, ny) && (!lgr || lgr[nx][ny] !== 0)) a.push({ x: nx, y: ny });
          else break;
          n++;
        }
      }
    }
    return a;
  }
  getLockZone() {
    const lgr = [];
    for (let x = 0; x < Chess.SIZE; x++) lgr[x] = [];
    const a = this.pieces.filter(p => p !== this.kn);

    for (const p of a) lgr[p.px][p.py] = 0;
    for (const p of a) {
      const z = this.getZone(p.type, p.px, p.py, lgr);
      for (const q of z) lgr[q.x][q.y] = 1;
    }

    return lgr;
  }
  genPiece(type, color, x, y) {
    const o = {
      mc: this.dm.attach('Chess_piece', 1),
      type, color, px: x, py: y,
    };
    if (o.mc.smc) o.mc.smc.gotoAndStop(type + 1);

    o.mc.x = this.getX(x);
    o.mc.y = this.getY(y);
    // Chess.hx : color 1 → glow blanc puis noir ; color 0 (cavalier blanc) → glow
    // noir puis blanc. Filtres empilés reproduits par stackGlow (voir en tête).
    const glows = [];
    if (color === 1) glows.push({ col: 0xFFFFFF, bl: 2 });
    glows.push({ col: 0, bl: 2 });
    if (color === 0) glows.push({ col: 0xFFFFFF, bl: 2 });
    stackGlow(o.mc, glows);
    this.pieces.push(o);
    this.yl.push(o.mc);

    return o;
  }
  // FX
  fxExplode(x, y, color) {
    const max = 20;
    const cr = 3;
    for (let i = 0; i < max; i++) {
      const p = new Phys(this.dm.attach('chess_part', 1));
      const a = i / max * 6.28;
      const sp = Math.random() * 3;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.vz = sp - 5;
      p.x = this.getX(x) + p.vx * cr;
      p.y = this.getY(y) + p.vy * cr;
      p.z = p.vz * cr;
      p.wz = 0.15 + Math.random() * 0.4;
      p.timer = 20 + random(40);
      p.fadeType = 0;
      p.root.gotoAndStop(color + 1);
      Filt.glow(p.root, 2, 4, [0, 0xFFFFFF][color]);
      this.yl.push(p.root);

      this.parts.push(p);

      p.shade = this.sdm.attach('chess_part', 0);
      p.shade.x = p.x;
      p.shade.y = p.y;
      p.shade.gotoAndStop(2);
    }
  }
  isIn(x, y) {
    return x >= 0 && x < Chess.SIZE && y >= 0 && y < Chess.SIZE;
  }
  getX(x) { return this.mx + (x + 0.5) * Chess.CS; }
  getY(y) { return this.my + (y + 1) * Chess.CS; }
}

// ===== Slider (id 41) : marquer un but =====
export class Slider extends Game {
  static RAY = 12;
  static BRAY = 8;
  static WALL = 20;
  static GRAY = 80;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.timeProof = false;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('slider_bg', 0);

    // BALL
    this.ball = this.newPhys('mcSliderBall');
    this.ball.x = Cs.omcw * 0.5;
    this.ball.y = Cs.omcw * 0.5;
    this.ball.updatePos();
    this.ball.frict = 0.92;

    // SLIDER
    this.pList = [];
    const max = 2 + Math.trunc(this.dif * 9);
    for (let i = 0; i < max; i++) {
      const sl = this.newPhys('mcSlider');
      if (i < 2) {
        sl.x = Cs.omcw * 0.5 + (i * 2 - 1) * 40;
        sl.y = Cs.omch * 0.5;
      } else {
        sl.x = Cs.omcw - (Slider.RAY + Slider.WALL);
        sl.y = 40 + ((i - 2) / (max - 2)) * (Slider.GRAY * 2) + ((Slider.GRAY * 2) / (max - 1)) * 0.5;
      }

      sl.angle = 0;
      sl.cd = 0;
      sl.updatePos();
      const frame = (i === 0) ? '1' : '2';
      if (sl.root.b) sl.root.b.gotoAndStop(frame);
      this.pList.push(sl);

      sl.shadow = this.dm.attach('mcSliderShadow', Game.DP_SPRITE2);
      sl.shadow.x = sl.x;
      sl.shadow.y = sl.y;
      sl.frict = 0.92;
    }
  }
  update() {
    super.update();
    switch (this.step) {
      case 1:
        this.moveSliders();
        this.moveBall();
        break;
    }
  }
  moveSliders() {
    for (let i = 0; i < this.pList.length; i++) {
      const sl = this.pList[i];
      sl.cd--;
      {
        const mp = this.getMousePos();
        let a = sl.getAng(mp);
        let dist = sl.getDist(mp);

        switch (i) {
          case 0:
            break;
          case 10: case 6: {
            // CORNER
            const p = {
              x: Cs.omcw - (Slider.RAY + Slider.WALL) * 1.0,
              y: Num.mm(Cs.omcw * 0.5 - Slider.GRAY, this.ball.y, Cs.omcw * 0.5 + Slider.GRAY),
            };
            a = sl.getAng(p);
            dist = sl.getDist(p);

            if (sl.cd < 0 && this.ball.x > Cs.omcw - (Slider.RAY * 2 + Slider.WALL + 6)
              && Math.abs(this.ball.y - Cs.omch * 0.5) < Slider.GRAY) {
              sl.cd = 30;
              const lm = 22;
              sl.vy += Num.mm(-lm, (this.ball.y - sl.y) * 0.5, lm);
            }
            break;
          }
          case 8: case 3: {
            // ATTAQUANT
            sl.cd--;
            a = sl.getAng(this.ball);
            dist = sl.getDist(this.ball);
            if (Math.abs(a) > 1.7) {
              if (this.ball.x > 100 && Math.random() < 0.02 && sl.cd < 0) {
                sl.angle = a;
                sl.cd = 30;
                const sp = 16;
                sl.vx += Math.cos(sl.angle) * sp;
                sl.vy += Math.sin(sl.angle) * sp;
              }
            } else {
              const gp = { x: Cs.omcw, y: Cs.omch * 0.5 };
              const p = {
                x: this.ball.x * 0.8 + gp.x * 0.2,
                y: this.ball.y * 0.8 + gp.y * 0.2,
              };
              a = sl.getAng(p);
              dist = sl.getDist(p);
            }
            break;
          }
          default: {
            // GARDIEN
            const gp = { x: Cs.omcw, y: Cs.omch * 0.5 };
            const p = {
              x: (this.ball.x + gp.x) * 0.5,
              y: (this.ball.y + gp.y) * 0.5,
            };
            a = sl.getAng(p);
            dist = sl.getDist(p);
          }
        }

        const da = Num.hMod(a - sl.angle, 3.14);
        const la = 0.5;

        sl.angle += Num.mm(-la, da * 0.3, la);
        sl.root.rotation = sl.angle / 0.0174;

        const speed = Num.mm(0, (dist - 5) * 0.006 - Math.abs(da), 0.7);

        sl.vx += Math.cos(sl.angle) * speed;
        sl.vy += Math.sin(sl.angle) * speed;

        if (i === 0 && sl.cd < 0 && this.click) {
          sl.cd = 30;
          const ba = sl.getAng(this.ball);
          sl.angle = ba;
          const sp = 22;
          sl.vx += Math.cos(sl.angle) * sp;
          sl.vy += Math.sin(sl.angle) * sp;
        }

        sl.root.gotoAndStop(Math.trunc(speed * 40) + 1);
      }

      // COL SLIDER
      for (const slo of this.pList) {
        if (slo !== sl) {
          const dist = sl.getDist(slo);
          if (dist < Slider.RAY * 2) {
            const a = sl.getAng(slo);
            const d = Slider.RAY * 2 - dist;
            sl.x -= Math.cos(a) * d * 0.5;
            sl.y -= Math.sin(a) * d * 0.5;
            slo.x += Math.cos(a) * d * 0.5;
            slo.y += Math.sin(a) * d * 0.5;
          }
        }
      }

      // COL BALL
      const dist = sl.getDist(this.ball);
      if (dist < Slider.RAY + Slider.BRAY) {
        const a = sl.getAng(this.ball);
        const d = (Slider.RAY + Slider.BRAY) - dist;
        this.ball.x += Math.cos(a) * d;
        this.ball.y += Math.sin(a) * d;

        const cyn1 = Math.sqrt(Math.pow(sl.vx, 2) + Math.pow(sl.vy, 2));
        const cyn2 = Math.sqrt(Math.pow(this.ball.vx, 2) + Math.pow(this.ball.vy, 2));
        const cyn = cyn1 + cyn2;

        const c = cyn2 / (cyn1 + cyn2 || 1);

        const a2 = Math.atan2(sl.vy, sl.vx);
        const da = Num.hMod(a - a2, 3.14);
        const a3 = (a2 + da * c);

        this.ball.vx += Math.cos(a3) * cyn;
        this.ball.vy += Math.sin(a3) * cyn;

        const r = (i === 0) ? 0.75 : 0.1;

        sl.vx -= Math.cos(a3) * cyn * r;
        sl.vy -= Math.sin(a3) * cyn * r;
      }

      // BORDS
      if (sl.x < Slider.RAY) {
        sl.x = Slider.RAY;
        sl.vx = Math.abs(sl.vx);
      }
      if (sl.x > Cs.omcw - (Slider.RAY + Slider.WALL)) {
        sl.x = Cs.omcw - (Slider.RAY + Slider.WALL);
        sl.vx = -Math.abs(sl.vx);
      }
      if (sl.y < Slider.RAY || sl.y > Cs.omch - Slider.RAY) {
        sl.y = Num.mm(Slider.RAY, sl.y, Cs.omch - Slider.RAY);
        sl.vy *= -1;
      }

      if (sl.cd > 0) {
        const a = this.dm.attach('mcSliderShade', Game.DP_SPRITE2);
        a.x = sl.x;
        a.y = sl.y;
        if (a.h) a.h.gotoAndStop((i === 0) ? '1' : '2');
        // (mcSliderShade se retire seul à sa frame 11 : script de timeline joué par le moteur)
      }

      // SHADOW
      sl.shadow.x = sl.x + 5;
      sl.shadow.y = sl.y + 5;

      // ACTU
      sl.root.x = sl.x;
      sl.root.y = sl.y;
    }
  }
  moveBall() {
    const ball = this.ball;
    // BORDS
    if (this.timeProof) {
      if (Math.abs(ball.y - Cs.omch * 0.5) > Slider.GRAY - Slider.BRAY) {
        ball.y = Num.mm(Cs.omcw * 0.5 - Slider.GRAY, ball.y, Cs.omcw * 0.5 + Slider.GRAY);
        ball.vy *= -1;
      }

      ball.vx += 0.5;

      if (ball.x > Cs.omcw + Slider.BRAY) this.setWin(true);
    } else {
      if (ball.x < Slider.BRAY) {
        ball.x = Slider.BRAY;
        ball.vx *= -1;
      }

      if (ball.x > Cs.omcw - (Slider.BRAY + Slider.WALL)) {
        if (Math.abs(ball.y - Cs.omch * 0.5) > Slider.GRAY - Slider.BRAY) {
          ball.x = Num.mm(Slider.BRAY, ball.x, Cs.omcw - (Slider.BRAY + Slider.WALL));
          ball.vx *= -1;
        } else {
          this.timeProof = true;
        }
      }

      if (ball.y < Slider.BRAY || ball.y > Cs.omch - Slider.BRAY) {
        ball.y = Num.mm(Slider.BRAY, ball.y, Cs.omcw - Slider.BRAY);
        ball.vy *= -1;
      }
    }

    // RECALAGE DE LA VITESSE
    let speed = Math.sqrt(Math.pow(ball.vx, 2) + Math.pow(ball.vy, 2));
    const a = Math.atan2(ball.vy, ball.vx);
    speed = Math.min(speed, 20);
    ball.vx = Math.cos(a) * speed;
    ball.vy = Math.sin(a) * speed;

    // ACTU
    ball.root.x = ball.x;
    ball.root.y = ball.y;
  }
}

// ===== RollBlock (id 42) : amener la bille dans le trou =====
export class RollBlock extends Game {
  static EC = 12;
  static XMAX = 21;
  static YMAX = 21;
  static CX = -6;
  static CY = -6;
  static EMPTY = 0;
  static PATH = 1;
  static SEA = 2;
  static BLOCK = 3;
  static OUT = 4;
  static DIR = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.cmax = 4 + Math.trunc(dif * 12);
    this.gtry = 0;
    this.coef = 0;
    this.cd = 0;
    this.zoomOld();

    this.genLevelFinal();
    this.step = 2;
    this.attachElements();
  }
  genLevelFinal() {
    for (let i = 0; i < 5; i++) {
      this.genLevel();
      const b = this.bestPath();
      if (b >= this.cmax * 0.6) break;
    }
  }
  genLevel() {
    this.bg = this.dm.attach('rollBlock_bg', 0);

    // GRILLE
    this.grid = [];
    for (let x = 0; x < RollBlock.XMAX; x++) {
      this.grid[x] = [];
      for (let y = 0; y < RollBlock.YMAX; y++) {
        this.grid[x][y] = (x === 0 || x === RollBlock.XMAX - 1 || y === 0 || y === RollBlock.YMAX - 1)
          ? RollBlock.SEA : RollBlock.EMPTY;
      }
    }

    // SORTIE + GENERATION
    {
      const m = 4;
      const sx = m + random(RollBlock.XMAX - 2 * m);
      const sy = m + random(RollBlock.YMAX - 2 * m);
      this.grid[sx][sy] = RollBlock.OUT;

      this.nList = [{ x: sx, y: sy, d: random(4) }];
      this.getRange();

      const last = this.nList[this.nList.length - 1];
      this.mx = last.x;
      this.my = last.y;
    }

    // PARASITES
    let bList = [];
    // FALSE PATH
    for (let i = 0; i < 8; i++) {
      const m = 4;
      let x = m + random(RollBlock.XMAX - 2 * m);
      let y = m + random(RollBlock.YMAX - 2 * m);
      const d = RollBlock.DIR[random(4)];
      while (true) {
        x += d.x;
        y += d.y;
        if (x < 0 || y < 0 || x >= RollBlock.XMAX || y >= RollBlock.YMAX) break;
        const sq = this.grid[x][y];
        if (sq === RollBlock.EMPTY) this.grid[x][y] = RollBlock.PATH;
        if (sq === RollBlock.SEA) break;
      }
    }

    // LINE
    let max = Math.trunc(Math.min(this.dif * 20, 8));
    for (let i = 0; i < max; i++) {
      const m = 4;
      let x = m + random(RollBlock.XMAX - 2 * m);
      let y = m + random(RollBlock.YMAX - 2 * m);
      const d = RollBlock.DIR[random(4)];
      while (true) {
        x += d.x;
        y += d.y;
        if (x < 0 || y < 0 || x >= RollBlock.XMAX || y >= RollBlock.YMAX) break;
        const sq = this.grid[x][y];
        if (sq === RollBlock.EMPTY) {
          this.grid[x][y] = RollBlock.BLOCK;
          bList.push({ x, y });
        }
        if (sq === RollBlock.SEA) break;
      }
    }

    // HOLE
    bList = this.shuffleArr(bList);
    for (let i = 0; i < max; i++) {
      if (bList.length === 0) break;
      const p = bList.pop();
      this.grid[p.x][p.y] = RollBlock.EMPTY;
    }

    // ALONE
    max = Math.floor(this.dif * 10);
    for (let i = 0; i < max; i++) {
      const m = 1;
      const x = m + random(RollBlock.XMAX - 2 * m);
      const y = m + random(RollBlock.YMAX - 2 * m);
      if (this.grid[x][y] === RollBlock.EMPTY) this.grid[x][y] = RollBlock.BLOCK;
    }
  }
  getRange() {
    if (this.nList.length >= this.cmax) return true;

    const last = this.nList[this.nList.length - 1];
    const d = RollBlock.DIR[last.d];

    // distances accessibles
    let dList = [];
    let n = 0;
    while (true) {
      n++;
      const nx = last.x + n * d.x;
      const ny = last.y + n * d.y;
      if (nx < 0 || ny < 0 || nx >= RollBlock.XMAX || ny >= RollBlock.YMAX) break;
      const sq = this.grid[nx][ny];
      if (sq === RollBlock.EMPTY) dList.push(n);
      else if (sq !== RollBlock.PATH) break;
    }

    dList = this.shuffleArr(dList);

    while (dList.length > 0) {
      const dist = dList.pop();

      const nx = last.x + dist * d.x;
      const ny = last.y + dist * d.y;
      for (let i = 1; i < dist + 1; i++) {
        const px = last.x + i * d.x;
        const py = last.y + i * d.y;
        this.grid[px][py] = RollBlock.PATH;
      }

      let dir = [(last.d + 1) % 4, (last.d + 3) % 4];
      dir = this.shuffleArr(dir);

      while (dir.length > 0) {
        const nd = dir.pop();
        const od = (nd + 2) % 4;
        const bx = nx + RollBlock.DIR[od].x;
        const by = ny + RollBlock.DIR[od].y;
        if (bx < 0 || by < 0 || bx >= RollBlock.XMAX || by >= RollBlock.YMAX) continue;
        const sq = this.grid[bx][by];
        if (sq === RollBlock.EMPTY || sq === RollBlock.BLOCK) {
          this.grid[bx][by] = RollBlock.BLOCK;
          this.nList.push({ x: nx, y: ny, d: nd });

          if (this.getRange()) return true;

          this.nList.pop();
          this.grid[bx][by] = sq;
        }
      }

      for (let i = 1; i < dist + 1; i++) {
        const px = last.x + i * d.x;
        const py = last.y + i * d.y;
        this.grid[px][py] = RollBlock.EMPTY;
      }
    }

    return false;
  }
  attachElements() {
    // BLOCK AND HOLE
    for (let x = 0; x < RollBlock.XMAX; x++) {
      for (let y = 0; y < RollBlock.YMAX; y++) {
        const sq = this.grid[x][y];
        if (sq === RollBlock.BLOCK || sq === RollBlock.OUT) {
          const mc = this.dm.attach('mcRollSquare', Game.DP_SPRITE);
          mc.x = this.getX(x);
          mc.y = this.getY(y);
          mc.gotoAndStop((sq === RollBlock.BLOCK) ? '1' : '2');
        }
      }
    }

    this.ball = this.dm.attach('mcRollSquare', Game.DP_SPRITE);
    this.ball.x = this.getX(this.mx);
    this.ball.y = this.getY(this.my);
    this.ball.gotoAndStop('3');

    // CROSS
    this.cross = this.dm.attach('mcRollSquare', Game.DP_SPRITE);
    this.cross.x = this.ball.x;
    this.cross.y = this.ball.y;
    this.cross.gotoAndStop('4');
  }
  update() {
    super.update();
    switch (this.step) {
      case 2: {
        // CROSS
        const mp = this.getMousePos();
        const dx = mp.x - (this.ball.x + RollBlock.EC * 0.5);
        const dy = mp.y - (this.ball.y + RollBlock.EC * 0.5);
        let a = Math.atan2(dy, dx) + 0.77;
        if (a < 0) a += 6.28;
        const d = Math.floor((a / 6.28) * 4);
        const mc = this.cross.d;
        if (mc != null) mc.gotoAndStop(d + 1);

        // PRESS
        if (this.click) {
          this.cross.visible = false;
          this.cd = d;
          const nd = RollBlock.DIR[this.cd];
          this.mx -= nd.x;
          this.my -= nd.y;
          this.coef = 1;
          this.step = 3;
        }
        break;
      }
      case 3: {
        this.coef += 0.66;
        const d = RollBlock.DIR[this.cd];
        while (this.coef > 1) {
          this.coef--;

          this.mx += d.x;
          this.my += d.y;

          const sq = (this.grid[this.mx] || [])[this.my];
          if (sq === RollBlock.OUT) {
            this.setWin(true, 15);
            if (this.ball.o) this.ball.o.visible = false;
            this.step = 4;
            this.coef = 0;
            this.timeProof = true;
            break;
          }

          if (sq === RollBlock.SEA || sq == null) {
            this.setWin(false, 15);
            if (this.ball.o) this.ball.o.visible = false;
            this.step = 4;
            this.coef = 0;
            break;
          }

          // PROCHAINE CASE
          const nx = this.mx + d.x;
          const ny = this.my + d.y;
          const nsq = (this.grid[nx] || [])[ny];
          if (nsq === RollBlock.BLOCK) {
            this.initMove();
            this.coef = 0;
            break;
          }
        }

        this.ball.x = this.getX(this.mx + this.coef * d.x);
        this.ball.y = this.getY(this.my + this.coef * d.y);
        break;
      }
      case 4: {
        const mc = this.ball.b;
        if (mc) {
          mc.scaleX *= 0.85;
          mc.scaleY = mc.scaleX;
          mc.y += 0.35;
          if (mc.scaleX < 0.1) {
            if (mc.parent) mc.parent.removeChild(mc);
            this.step = 5;
          }
        } else this.step = 5;
        break;
      }
    }
  }
  initMove() {
    this.step = 2;
    this.cross.visible = true;
    this.cross.x = this.getX(this.mx);
    this.cross.y = this.getY(this.my);
  }
  // CHECK BEST PATH
  bestPath() {
    let best = 100;
    for (let d = 0; d < 4; d++) {
      const g = this.go(this.mx, this.my, d, 2, [], 0);
      best = Math.trunc(Math.min(best, g == null ? 999 : g));
    }
    return best;
  }
  go(x, y, di, result, pl, depth) {
    if (depth > 40) return 999;
    const d = RollBlock.DIR[di];
    let n = 0;
    while (true) {
      x += d.x;
      y += d.y;
      if (x < 0 || y < 0 || x >= RollBlock.XMAX || y >= RollBlock.YMAX) return 999;
      const sq = this.grid[x][y];
      switch (sq) {
        case RollBlock.BLOCK: {
          if (n === 0) return 999;
          result++;
          const nx = x - d.x;
          const ny = y - d.y;
          for (const p of pl) {
            if (p.x === nx && p.y === ny && result >= p.r) return 999;
          }
          pl.push({ x: nx, y: ny, r: result });

          const dirs = [(di + 1) % 4, (di + 3) % 4];
          let bw = 999;
          for (const ndi of dirs) {
            const g = this.go(nx, ny, ndi, result, pl, depth + 1);
            bw = Math.trunc(Math.min(bw, g == null ? 999 : g));
          }
          return bw;
        }
        case RollBlock.SEA:
          return 999;
        case RollBlock.OUT:
          return result;
      }
      n++;
    }
  }
  shuffleArr(a) {
    const b = [];
    while (a.length > 0) {
      const index = random(a.length);
      b.push(a[index]);
      a.splice(index, 1);
    }
    return b;
  }
  getX(gx) { return RollBlock.CX + gx * RollBlock.EC; }
  getY(gy) { return RollBlock.CY + gy * RollBlock.EC; }
}
