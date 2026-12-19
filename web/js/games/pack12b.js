// Pack 12b — portages ligne à ligne de BalloonKid, Kaskade, SpaceHunter et
// LabySlide. PORTÉ PAR OPUS 5 — à revérifier par Fable 5.
// Notes d'adaptation :
//  - le Plasma de SpaceHunter (BitmapData scrollé + colorTransform) est un
//    canvas accumulé qui défile ;
//  - la bande coulissante de LabySlide (snapshot BitmapData masqué) est
//    rendue par un canvas répété deux fois sous un clip rectangulaire ;
//  - les CLICK par jeton/tuile deviennent des hit-tests.
import { Game, Cs, Num, random, Phys, Sprite, shuffle } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';
import { Gfx } from '../gfx.js';
import { Element as PixElement } from '../pix.js';
import { LabyGen, Laby } from '../laby.js';

// ===== BalloonKid (id 49) : éviter les picots =====
export class BalloonKid extends Game {
  static MOD = [120, 360, 480];
  init(dif) {
    this.gameTime = 360;
    super.init(dif);

    this.speed = 1 + dif * 2.2;
    this.sList = [];
    this.timer = 0;
    this.bal = 3 - Math.round(dif);
    this.attachElements();

    const max = Math.trunc(50 / this.speed);
    for (let i = 0; i < max; i++) this.moveSpikes();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('balloonKid_bg', 0);

    // CLOUD
    this.cList = [];
    for (let i = 0; i < 3; i++) {
      const mc = this.dm.attach('mcCloudBar', Game.DP_SPRITE);
      mc.x = 0;
      mc.y = Cs.omch;
      mc.gotoAndStop(3 - i);
      this.cList.push(mc);
    }

    // HERO
    this.hero = this.newPhys('mcBananaBalloon');
    this.hero.root.gotoAndStop(1);
    this.hero.weight = 0.1;
    this.hero.x = Cs.omcw * 0.8;
    this.hero.y = Cs.omch * 0.5;
    this.hero.vy = -3;
    this.hero.updatePos();
    this.updateBalloons();
  }
  // les anims throw/fall se bornent (stop fla non capturé)
  specialMaj() {
    const r = this.hero.root;
    if (r.__playing && r.currentFrame >= r.totalFrames) r.stop();
  }
  update() {
    this.moveClouds();
    this.moveSpikes();

    if (this.bal > 0) {
      if (this.hero.y > Cs.omch) this.drop();
      if (this.hero.y < 0) this.drop();
    }

    const mp = this.getMousePos();
    const dx = mp.x - this.hero.x;
    const lim = 1.5;
    this.hero.x += Num.mm(-lim, dx * 0.05, lim);

    super.update();
  }
  addSpike() {
    const sp = this.newSprite('mcBouletteKipic');
    const m = 20;
    sp.x = -20;
    sp.y = m + Math.random() * (Cs.omch - (2 * m));
    sp.updatePos();
    this.sList.push(sp);
  }
  moveSpikes() {
    // ADD
    this.timer--;
    if (this.timer < 0) {
      this.timer = 40 / this.speed;
      this.addSpike();
    }
    // MOVE
    for (const sp of this.sList.slice()) {
      sp.x += this.speed;
      let flDeath = sp.x > Cs.omcw + 16;
      if (this.bal > 0 && this.win == null) {
        let pos = { x: this.hero.x, y: this.hero.y - 22 };
        let dist = sp.getDist(pos);
        if (dist < 20) {
          flDeath = true;
          this.bal--;
          this.updateBalloons();
        }
        pos = { x: this.hero.x, y: this.hero.y + 10 };
        dist = sp.getDist(pos);
        if (dist < 16) {
          this.hero.vy = -6;
          this.hero.vr = 20;
          this.drop();
        }
      }

      if (flDeath) {
        this.sList.splice(this.sList.indexOf(sp), 1);
        sp.kill();
      } else {
        sp.updatePos();
      }
    }
  }
  drop() {
    for (let n = 0; n < this.bal; n++) {
      const p = this.newPhys('mcKidBalloon');
      p.x = this.hero.x + (n - 1) * 8;
      p.y = this.hero.y - 22;
      p.vx = this.hero.vx + ((Math.random() * 2 - 1) + (n - 1)) * 0.8;
      p.vy = this.hero.vy + (Math.random() * 2 - 1) * 0.3;
      p.updatePos();
      p.weight = -0.1;
    }
    this.bal = 0;
    this.updateBalloons();
  }
  moveClouds() {
    let i = 0;
    for (const mc of this.cList) {
      mc.x = (mc.x + (i + 0.5) * this.speed * 0.3) % BalloonKid.MOD[i];
      i++;
    }
  }
  updateBalloons() {
    if (this.bal > 0) {
      if (this.hero.root.bg) this.hero.root.bg.gotoAndStop(this.bal);
    } else {
      this.hero.root.gotoAndPlay('fall');
      this.setWin(false, 40);
    }
    this.hero.weight = 0.3 - this.bal * 0.08;
  }
  onClick() {
    if (this.bal > 0) {
      this.hero.vy -= 3;
      this.hero.root.gotoAndPlay('throw');
    }
  }
  outOfTime() {
    this.setWin(true);
  }
}

// ===== Kaskade (id 69) : détruire toutes les pièces =====
export class Kaskade extends Game {
  static DR = [[1, 0], [0, 1]];
  static SPEED_EXPLO = 0.25;
  static SPEED_FALL = 0.25;
  static SIZE = 8;
  static CS = 40;
  init(dif) {
    this.gameTime = 550 - 200 * dif;
    super.init(dif);
    this.attachElements();
    this.tmax = 10 + Math.trunc(dif * 25);
    this.coef = 0;
    this.branch = 0;
    this.fallType = 0;
    this.work = [];
    this.clickGroups = [];

    let guard = 0;
    while (++guard < 200) {
      this.grid = this.genPuzzle();
      this.branch = 0;
      if (this.getSoluce(this.grid) != null) {
        this.display(this.grid);
        this.initSelection();
        break;
      }
    }
  }
  attachElements() {
    this.bg = this.dm.attach('kaskade_bg', 0);
  }
  update() {
    switch (this.step) {
      case 1: {
        const grid = this.genPuzzle();
        this.branch = 0;
        if (this.getSoluce(grid) != null) {
          this.display(grid);
          this.initSelection();
        }
        break;
      }
      case 2: break;
      case 3: this.updateFall(); break;
      case 4: this.updateExplosion(); break;
    }
    super.update();
  }
  // GRID TOOL
  genPuzzle() {
    this.grid = this.getGrid(0);
    this.fill(this.grid, this.tmax);
    this.grav(this.grid);
    return this.grid;
  }
  getGrid(lvl) {
    const gr = [];
    for (let x = 0; x < Kaskade.SIZE; x++) gr.push([]);
    return { gr, lvl, count: 0 };
  }
  clone(o) {
    this.branch++;
    const gr = [];
    for (let x = 0; x < Kaskade.SIZE; x++) {
      gr.push([]);
      for (let y = 0; y < Kaskade.SIZE; y++) {
        const p = o.gr[x][y];
        if (p != null) gr[x][y] = { id: p.id, gid: p.gid };
      }
    }
    return { gr, lvl: o.lvl + 1, count: o.count };
  }
  grav(o) {
    // FALL Y
    for (let x = 0; x < Kaskade.SIZE; x++) {
      let fall = 0;
      for (let dy = 0; dy < Kaskade.SIZE; dy++) {
        const y = Kaskade.SIZE - (1 + dy);
        const n = o.gr[x][y];
        if (n == null) {
          fall++;
        } else if (fall > 0) {
          o.gr[x][y + fall] = n;
          o.gr[x][y] = null;
        }
      }
    }

    // FALL X
    for (let y = 0; y < Kaskade.SIZE; y++) {
      let fall = 0;
      for (let x = 0; x < Kaskade.SIZE; x++) {
        const n = o.gr[x][y];
        if (n == null) {
          fall++;
        } else if (fall > 0) {
          o.gr[x - fall][y] = n;
          o.gr[x][y] = null;
        }
      }
    }
  }
  fill(o, max) {
    const free = [];
    for (let x = 0; x < Kaskade.SIZE; x++) for (let y = 0; y < Kaskade.SIZE; y++) free.push({ x, y });
    for (let i = 0; i < max; i++) {
      const index = random(free.length);
      const p = free[index];
      free.splice(index, 1);
      o.gr[p.x][p.y] = { id: random(3), gid: null };
      o.count++;
    }
  }
  destroy(o, gid) {
    for (let x = 0; x < Kaskade.SIZE; x++) {
      for (let y = 0; y < Kaskade.SIZE; y++) {
        const gr = o.gr[x][y];
        if (gr != null && gr.gid === gid) {
          o.gr[x][y] = null;
          o.count--;
        }
      }
    }
  }
  getSoluce(o) {
    if (this.branch > 100) return null;

    const groups = this.getGroups(o);

    const a = [];
    let gid = 0;
    for (const gr of groups) {
      if (gr && gr.length > 1) a.push(gid);
      gid++;
    }

    for (const g of a) {
      const o2 = this.clone(o);
      this.destroy(o2, g);
      if (o2.count <= 0) {
        return o2.lvl;
      }
      if (o2.lvl < 10) {
        this.grav(o2);
        const sol = this.getSoluce(o2);
        if (sol != null) return sol;
      }
    }
    return null;
  }
  getGroups(o) {
    let gid = 0;
    const groups = [];
    for (let x = 0; x < Kaskade.SIZE; x++) for (let y = 0; y < Kaskade.SIZE; y++) {
      const gr = o.gr[x][y];
      if (gr != null) gr.gid = null;
    }

    for (let x = 0; x < Kaskade.SIZE; x++) {
      for (let y = 0; y < Kaskade.SIZE; y++) {
        const p = o.gr[x][y];
        if (p != null) {
          if (p.gid == null) {
            p.gid = gid;
            groups[gid] = [p];
            gid++;
          }
          for (const d of Kaskade.DR) {
            const nx = x + d[0];
            const ny = y + d[1];
            if (!this.isIn(nx, ny)) continue;
            const p2 = o.gr[nx][ny];
            if (p2 != null && p2.id === p.id) {
              if (p2.gid == null) {
                p2.gid = p.gid;
                groups[p.gid].push(p2);
              } else if (p2.gid !== p.gid) {
                const oid = p2.gid;
                while (groups[oid].length > 0) {
                  const p3 = groups[oid].pop();
                  p3.gid = p.gid;
                  groups[p.gid].push(p3);
                }
              }
            }
          }
        }
      }
    }
    return groups;
  }
  isIn(x, y) {
    return x >= 0 && x < Kaskade.SIZE && y >= 0 && y < Kaskade.SIZE;
  }
  // TOKENS
  display(o) {
    this.tgr = [];
    for (let x = 0; x < Kaskade.SIZE; x++) {
      this.tgr.push([]);
      for (let y = 0; y < Kaskade.SIZE; y++) {
        const n = o.gr[x][y];
        if (n != null) {
          const mc = this.dm.attach('kaskade_token', 2);
          mc.x = this.getX(x);
          mc.y = this.getY(y);
          mc.px = x;
          mc.py = y;
          mc.gotoAndStop(n.id + 1);
          mc.id = n.id;
          this.tgr[x][y] = mc;
        }
      }
    }
  }
  // SELECTION
  initSelection() {
    this.step = 2;
    const groups = this.getGroups(this.grid);

    if (groups.length === 0) this.setWin(true);

    let flLoose = true;
    this.clickGroups = [];

    const last = [];
    for (let x = 0; x < Kaskade.SIZE; x++) {
      for (let y = 0; y < Kaskade.SIZE; y++) {
        const p = this.grid.gr[x][y];
        if (p != null) {
          if (groups[p.gid] && groups[p.gid].length > 1) {
            flLoose = false;
            this.clickGroups.push({ x, y, gid: p.gid });
          }
          last.push({ x, y });
        }
      }
    }

    if (flLoose) {
      for (const p of last) {
        const mc = this.dm.attach('kaskade_goutte', 3);
        mc.x = this.getX(p.x);
        mc.y = this.getY(p.y);
      }
      this.setWin(false, 20);
    }
  }
  // le CLICK par jeton devient un hit-test sur la grille
  onClick() {
    if (this.step !== 2 || this.win != null) return;
    const mp = this.getMousePos();
    for (const z of this.clickGroups) {
      const cx = this.getX(z.x);
      const cy = this.getY(z.y);
      const dx = mp.x - cx;
      const dy = mp.y - cy;
      if (Math.sqrt(dx * dx + dy * dy) < 20) {
        this.destroyGroup(z.gid);
        return;
      }
    }
  }
  destroyGroup(gid) {
    this.work = [];
    this.clickGroups = [];
    for (let x = 0; x < Kaskade.SIZE; x++) {
      for (let y = 0; y < Kaskade.SIZE; y++) {
        const mc = this.tgr[x][y];
        if (mc == null) continue;
        const p = this.grid.gr[x][y];
        if (p && p.gid === gid) {
          this.work.push(mc);
          this.grid.gr[x][y] = null;
          this.tgr[x][y] = null;
        }
      }
    }
    this.destroy(this.grid, gid);
    this.step = 4;
    this.coef = 0;
  }
  // EXPLOSION
  updateExplosion() {
    this.coef = Math.min(this.coef + Kaskade.SPEED_EXPLO, 1);
    for (const mc of this.work) {
      Col.setPercentColor(mc, Math.pow(this.coef, 0.5), 0xFFFFFF);
      if (this.coef === 1 && mc.parent) mc.parent.removeChild(mc);
    }

    if (this.coef === 1) {
      this.fallType = 0;
      this.initFall();
      this.grav(this.grid);
    }
  }
  // FALL
  initFall() {
    this.step = 3;
    this.coef = 0;
    this.work = [];

    switch (this.fallType) {
      case 0:
        for (let x = 0; x < Kaskade.SIZE; x++) {
          let flFall = false;
          for (let dy = 0; dy < Kaskade.SIZE; dy++) {
            const y = Kaskade.SIZE - (1 + dy);
            if (this.tgr[x][y] == null) flFall = true;
            else if (flFall) this.work.push(this.tgr[x][y]);
          }
        }
        break;
      case 1:
        for (let y = 0; y < Kaskade.SIZE; y++) {
          let flFall = false;
          for (let x = 0; x < Kaskade.SIZE; x++) {
            if (this.tgr[x][y] == null) flFall = true;
            else if (flFall) this.work.push(this.tgr[x][y]);
          }
        }
        break;
    }

    if (this.work.length === 0) {
      if (this.fallType === 0) {
        this.fallType++;
        this.initFall();
      } else {
        this.initSelection();
      }
    }
  }
  updateFall() {
    this.coef = Math.min(this.coef + Kaskade.SPEED_FALL, 1);

    const d = [[0, 1], [-1, 0]][this.fallType];

    for (const mc of this.work) {
      mc.x = this.getX(mc.px + d[0] * this.coef);
      mc.y = this.getY(mc.py + d[1] * this.coef);
      if (this.coef === 1) {
        this.tgr[mc.px][mc.py] = null;
        mc.px += d[0];
        mc.py += d[1];
        this.tgr[mc.px][mc.py] = mc;
      }
    }

    if (this.coef === 1) this.initFall();
  }
  getX(x) { return 60 + x * 40; }
  getY(y) { return 60 + y * 40; }
}

// ===== SpaceHunter (id 71) : survivre à l'assaut =====

// Plasma : BitmapData qui défile et s'estompe (traînée des tirs/explosions)
class PlasmaPlane extends DObj {
  constructor(w, h) {
    super();
    this.cv = document.createElement('canvas');
    this.cv.width = w;
    this.cv.height = h;
    this.ctx = this.cv.getContext('2d');
    this.dead = false;
    this.fade = { r: -20, g: -50, b: -60, a: -1 };
  }
  scroll(dx) {
    if (dx >= 0) return;
    const c = this.ctx;
    const img = c.getImageData(-dx, 0, this.cv.width + dx, this.cv.height);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.putImageData(img, 0, 0);
  }
  drawMc(mc) {
    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.translate(-mc.x, -mc.y);
    mc.render(c);
    c.restore();
  }
  // colorTransform négatif : estompe la traînée vers le bleu sombre
  refresh() {
    const c = this.ctx;
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = 'rgba(0,0,0,0.08)';
    c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.globalCompositeOperation = 'source-over';
  }
  draw(ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.cv, 0, 0);
  }
}

export class SpaceHunter extends Game {
  static SPEED = 6;
  static SHM = [
    [
      { x: -3, y: -6, a: -0.75, cad: 8 },
      { x: -5, y: -4, a: 0, cad: 8 },
      { x: -5, y: -2, a: 0, cad: 8 },
      { x: -5, y: 2, a: 0, cad: 8 },
      { x: -5, y: 4, a: 0, cad: 8 },
      { x: -3, y: 6, a: 0.75, cad: 8 },
    ],
    [
      { x: -3, y: -4, a: -0.75, cad: 8 },
      { x: -5, y: -2, a: 0, cad: 8 },
      { x: -5, y: 2, a: 0, cad: 8 },
      { x: -3, y: 4, a: 0.75, cad: 8 },
    ],
    [
      { x: -3, y: -4, a: -0.75, cad: 16 },
      { x: -5, y: -2, a: 0, cad: 8 },
      { x: -5, y: 2, a: 0, cad: 8 },
      { x: -3, y: 4, a: 0.75, cad: 16 },
    ],
    [
      { x: -5, y: -2, a: 0, cad: 8 },
      { x: -5, y: 2, a: 0, cad: 8 },
    ],
    [
      { x: -5, y: -2, a: 0, cad: 8 },
    ],
  ];
  init(dif) {
    this.gameTime = 320;
    super.init(dif);

    this.cadence = 6;
    this.freq = 5;
    if (dif > 0.8) this.freq--;
    if (dif > 1) this.freq--;
    if (dif > 1.3) this.freq--;

    this.counter = 40;
    this.coef = 0;

    this.bads = [];
    this.bshots = [];
    this.hshots = [];
    this.parts = [];
    this.bcd = 0;
    this.cd = 0;
    this.attachElements();
    this.initWeapons();
  }
  attachElements() {
    this.box.scaleX = this.box.scaleY = 4;
    this.bg = this.dm.attach('spacehunter_bg', 0);

    // PLASMA (sous les sprites)
    this.plasma = new PlasmaPlane(150, 100);
    this.dm.empty(0).addChild(this.plasma);

    // HERO
    this.hero = new Phys(this.dm.attach('spacehunter_hero', 1));
    this.hero.x = 20;
    this.hero.y = 50;
    this.hero.frict = 0.75;
    this.hero.updatePos();
    this.hero.root.stop();

    // STARS
    this.stars = [];
    const max = 30;
    for (let i = 0; i < max; i++) {
      const sp = new Sprite(this.dm.attach('spacehunter_star', 0));
      sp.x = Math.random() * 100;
      sp.y = Math.pow(Math.random(), 0.3) * 100;
      sp.c = 0.1 + i / max * 0.5;
      this.stars.push(sp);

      let prc = 20;
      if (sp.c < 0.4) prc = 50;
      if (sp.c < 0.2) prc = 100;
      Col.setPercentColor(sp.root, prc * 0.01, 0x386091);
    }
  }
  update() {
    switch (this.step) {
      case 1:
        if (this.counter-- < 0) {
          this.counter = this.freq + random(this.freq);
          this.addBad();
        }
        this.updateHero();
        break;
      case 3:
        this.coef = this.coef + 0.1;
        if (this.coef > 1) {
          this.step = 4;
          this.plasma.fade = { r: 5, g: 30, b: 5, a: -20 };
        }
        break;
      case 4:
        if (this.hero) {
          this.hero.vx += 3.5;
          this.plasma.drawMc(this.hero.root);
        }
        break;
    }

    this.updateBads();
    this.updateStars();
    this.updateShots();

    super.update();

    this.plasma.scroll(-SpaceHunter.SPEED);
    this.plasma.refresh();

    // traînée des débris
    const mc = this.dm.attach('spacehunter_explo', 0);
    for (const p of this.parts.slice()) {
      if (p.root.parent == null) {
        this.parts.splice(this.parts.indexOf(p), 1);
      } else {
        mc.x = p.root.x;
        mc.y = p.root.y;
        mc.scaleX = mc.scaleY = Math.min(p.timer / p.fadeLimit, 1) * (45 - p.root.currentFrame * 5) * 0.01;
        mc.rotation = p.root.rotation;
        this.plasma.drawMc(mc);
      }
    }
    mc.parent.removeChild(mc);
  }
  initWeapons() {
    this.weapons = [];
    const mod = SpaceHunter.SHM[Math.trunc(Math.min(this.dif, 0.99) * SpaceHunter.SHM.length)];
    for (const o of mod) {
      this.weapons.push({ x: o.x, y: o.y, cad: o.cad, a: o.a, cd: 0 });
    }
  }
  // BAD
  addBad() {
    if (this.win) return;

    const ma = 4;
    const b = new Sprite(this.dm.attach('spacehunter_bad', 1));
    b.x = 110;
    b.by = ma + Math.random() * (100 - 2 * ma);
    b.y = b.by;
    b.speed = 0.75 + Math.random() * 0.75;
    b.dec = Math.random();
    b.amp = 0.003 + Math.random() * 0.005;
    b.ec = 8 + Math.random() * 8;
    b.pv = 2;
    b.root.gotoAndStop(1);
    if (random(3) === 0 && this.dif > 0.3) {
      b.root.nextFrame();
      b.pv += 1;
      b.ec = 1;
      b.speed += 1;
    }

    this.bads.push(b);
  }
  updateBads() {
    const rw = 6;
    const rh = 2;

    for (const b of this.bads.slice()) {
      if (b.root.currentFrame === 1) {
        const inc = this.dif * 0.4;
        let dy = 0.0;
        if (this.hero != null) dy = b.by - this.hero.y;
        if (dy > 0) b.by -= inc;
        if (dy < 0) b.by += inc;
      }

      b.dec = (b.dec + b.amp) % 1;
      b.y = b.by + (0.5 + Math.cos(b.dec * 6.28) * 0.5) * b.ec;
      b.x -= b.speed;

      if (this.hero != null) {
        const dx = b.x - this.hero.x;
        const dy = b.y - (this.hero.y - 1);
        if (Math.abs(dx) < rw + 8 && Math.abs(dy) < rh + 4) {
          this.explode(b);
          this.collision();
        }
      }

      if (b.x < -20) {
        this.bads.splice(this.bads.indexOf(b), 1);
        b.kill();
      } else {
        b.updatePos();
      }
    }
  }
  damage(bad, n = 1) {
    bad.pv -= n;
    new FxFlash(bad.root, 0.1);
    if (bad.pv <= 0) this.explode(bad);
  }
  explode(bad) {
    // PARTS
    const cr = 3;
    for (let i = 0; i < 6; i++) {
      const sp = Math.random() * 4;
      const a = ((i + Math.random()) / 3) * 6.28;
      const p = this.newPhys('spacehunter_parts');
      p.vx = Math.cos(a) * sp - SpaceHunter.SPEED;
      p.vy = Math.sin(a) * sp;
      p.x = bad.x + p.vx * cr;
      p.y = bad.y + p.vy * cr;
      p.weight = 0.1;
      p.timer = 20;
      p.root.gotoAndStop(random(4) + 1);
      this.parts.push(p);
      p.updatePos();
      p.root.rotation = 90 * random(4);
      p.fadeType = 0;
    }

    // BOOM
    this.fxBoom(bad.x, bad.y);

    bad.kill();
    const i = this.bads.indexOf(bad);
    if (i >= 0) this.bads.splice(i, 1);
  }
  // SHOTS
  updateShots() {
    const ray = 2;
    for (const shot of this.hshots.slice()) {
      for (const b of this.bads.slice()) {
        const dx = shot.x - b.x;
        const dy = shot.y - b.y;
        if (Math.abs(dx) < (b.root.width * 0.5) + ray && Math.abs(dy) < (b.root.height * 0.5) + ray) {
          const i = this.hshots.indexOf(shot);
          if (i >= 0) this.hshots.splice(i, 1);
          shot.kill();
          this.damage(b, 1);
          break;
        }
      }

      if (shot.x > 110) {
        const i = this.hshots.indexOf(shot);
        if (i >= 0) this.hshots.splice(i, 1);
        shot.kill();
      }
    }
  }
  // HERO
  updateHero() {
    if (this.hero == null) return;
    const mp = this.getMousePos();

    // SHOOT
    if (this.cd > 0) this.cd--;
    if (this.bcd > 0) this.bcd--;
    if (this.cd === 0 && this.click) this.shoot();

    // MOVE
    const dx = mp.x - this.hero.x;
    const dy = mp.y - this.hero.y;
    const fr = Num.mm(1, 2 + dy * 0.1, 3);

    this.hero.vx += dx * 0.05;

    const nfr = Math.round(fr);
    if (nfr !== this.hero.root.currentFrame) {
      this.hero.root.gotoAndStop(nfr);
    }

    this.hero.vy += dy * 0.05;
    this.hero.root.x = Math.trunc(this.hero.x);
    this.hero.root.y = Math.trunc(this.hero.y);
  }
  shoot() {
    for (const wp of this.weapons) if (wp.cd > 0) wp.cd--;
    if (this.click) {
      const ssp = 6;
      for (const wp of this.weapons) {
        if (wp.cd === 0) {
          const shot = this.newPhys('spacehunter_laser');
          shot.x = this.hero.x + wp.x;
          shot.y = this.hero.y + wp.y;
          shot.vx = Math.cos(wp.a) * ssp;
          shot.vy = Math.sin(wp.a) * ssp;
          this.hshots.push(shot);
          if (wp.a < -0.3) shot.root.gotoAndStop(2);
          else if (wp.a > 0.3) shot.root.gotoAndStop(3);
          else shot.root.stop();
          wp.cd = wp.cad;
        }
      }
    }
  }
  collision() {
    this.fxBoom(this.hero.x, this.hero.y);
    this.setWin(false, 15);
    this.hero.kill();
    this.hero = null;
    this.step = 2;
  }
  updateStars() {
    const ma = 2;
    for (const sp of this.stars) {
      sp.x -= SpaceHunter.SPEED * sp.c;
      if (sp.x < -ma) sp.x += 100 + 2 * ma;
      sp.root.x = Math.trunc(sp.x);
      sp.root.y = Math.trunc(sp.y);
    }
  }
  fxBoom(x, y) {
    const mc = this.dm.attach('spacehunter_explo', 0);
    for (let i = 0; i < 3; i++) {
      mc.x = x + (Math.random() * 2 - 1) * 6;
      mc.y = y + (Math.random() * 2 - 1) * 6;
      mc.scaleX = mc.scaleY = 0.5 + i * 0.25;
      mc.rotation = Math.random() * 360;
      this.plasma.drawMc(mc);
    }
    mc.parent.removeChild(mc);
  }
  outOfTime() {
    this.setWin(true, 35);
    for (const b of this.bads.slice()) this.explode(b);
    this.coef = 0;
    this.step = 3;
  }
}

// ===== LabySlide (id 87) : reconstruire le chemin =====

// bande coulissante : instantané du décor répété deux fois, clippé
class SlideStrip extends DObj {
  constructor(cv, horiz, side) {
    super();
    this.cv = cv;
    this.horiz = horiz;
    this.tot = side * 16;
  }
  draw(ctx) {
    ctx.save();
    ctx.beginPath();
    if (this.horiz) ctx.rect(0, 0, this.tot, 16);
    else ctx.rect(0, 0, 16, this.tot);
    ctx.clip();
    // deux copies décalées : défilement cyclique
    if (this.horiz) {
      ctx.drawImage(this.cv, this.off, 0);
      ctx.drawImage(this.cv, this.off - this.tot, 0);
    } else {
      ctx.drawImage(this.cv, 0, this.off);
      ctx.drawImage(this.cv, 0, this.off - this.tot);
    }
    ctx.restore();
  }
}

export class LabySlide extends Game {
  init(dif) {
    this.gameTime = 600;
    super.init(dif);

    this.side = 5;

    this.box.scaleX = this.box.scaleY = 2;

    this.mx = Math.trunc((Cs.mcw * 0.5 - this.side * 16) * 0.5);
    this.my = Math.trunc((Cs.mch * 0.5 - this.side * 16) * 0.5);

    // l'original appelle lbg.run() (bloquant) ; notre portage découpe la
    // génération en launch() + update() jusqu'à épuisement des étapes
    const lbg = new LabyGen(this.side, this.side, random(400));
    lbg.snakeCoef = 0;
    lbg.launch();
    let genGuard = 0;
    while (lbg.stepFunc != null && ++genGuard < 200) lbg.update();
    const laby = new Laby(lbg);

    // BG
    const g = this.box.graphics;
    g.beginFill(0x442211, 1);
    g.drawRect(0, 0, Cs.mcw >> 1, Cs.mch >> 1);
    g.endFill();

    g.beginFill(0x331100, 1);
    g.drawRect(this.mx, this.my, (Cs.mcw >> 1) - 2 * this.mx, (Cs.mch >> 1) - 2 * this.my);
    g.endFill();

    // GRID
    this.grid = [];
    this.blocks = [];
    for (let x = 0; x < this.side; x++) {
      this.grid[x] = [];
      for (let y = 0; y < this.side; y++) {
        const data = laby.getRoom(x, y);
        const el = new PixElement();
        const pos = this.getPos(x, y);
        el.x = pos.x;
        el.y = pos.y;
        this.dm.add(el, 1);
        const bl = { el, walls: data.walls.slice(), ball: null, x, y, tag: 0 };
        this.grid[x][y] = bl;
        this.blocks.push(bl);
      }
    }

    // OPEN
    let open = Math.trunc((1 - dif) * 24);
    let guard = 0;
    while (open > 0 && ++guard < 5000) {
      const bl = this.blocks[random(this.blocks.length)];
      const dirs = [0, 1, 2, 3];
      shuffle(dirs);
      for (const di of dirs) {
        if (bl.walls[di]) {
          bl.walls[di] = false;
          open--;
          break;
        }
      }
    }

    // DRAW ALL
    for (const bl of this.blocks) this.drawBlock(bl);

    // BALLS
    this.first = this.setBall(0, 0);
    this.last = this.setBall(this.side - 1, this.side - 1);

    // SHUFFLE
    let sh = 10;
    guard = 0;
    while (sh > 0 && ++guard < 5000) {
      this.pivot = this.blocks[random(this.blocks.length)];
      const di = random(2);
      if (this.getDirBall(di) == null) {
        this.slideAll(di, random(this.side));
        sh--;
      }
      if (this.checkEnd()) sh++;
    }

    this.coef = 0;
    this.sdir = 0;
    this.strip = null;
  }
  drawBlock(bl) {
    let id = 0;
    for (let i = 0; i < 4; i++) if (!bl.walls[i]) id += Math.trunc(Math.pow(2, i));
    bl.el.drawFrame(Gfx.games.get(id, 'laby_slide_tiles'), 0, 0);
  }
  update() {
    super.update();

    switch (this.step) {
      case 1: break;
      case 2: {
        const mp = this.getMousePos();
        const dx = mp.x - this.base.x;
        const dy = mp.y - this.base.y;
        if (Math.sqrt(dx * dx + dy * dy) > 2) {
          this.sdir = Cs.getAngleDir(Math.atan2(dy, dx)) % 2;
          this.initStrip();
        }
        if (!this.click) this.step = 1;
        break;
      }
      case 3: this.updateSlide(); break;
      case 4: this.updateEndSequence(); break;
    }
  }
  // le MOUSE_DOWN par tuile devient un hit-test sur la grille (box ×2)
  onClick() {
    if (this.step !== 1) return;
    const mp = this.getMousePos();
    const gx = Math.floor((mp.x - this.mx) / 16);
    const gy = Math.floor((mp.y - this.my) / 16);
    if (!this.isIn(gx, gy)) return;
    this.startSlide(this.grid[gx][gy]);
  }
  startSlide(bl) {
    if (this.step !== 1) return;
    this.pivot = bl;
    this.base = this.getMousePos();
    this.step++;
  }
  initStrip() {
    const bl = this.getDirBall(this.sdir);
    if (bl != null) {
      new FxFlash(bl.el, 0.1, 0xFF0000);
      this.step = 1;
      return;
    }

    this.step++;

    // SNAPSHOT du décor (sémantique BitmapData.draw)
    const w = this.sdir === 0 ? this.side * 16 : 16;
    const h = this.sdir === 0 ? 16 : this.side * 16;
    const sx = this.sdir === 0 ? this.mx : this.pivot.el.x;
    const sy = this.sdir === 0 ? this.pivot.el.y : this.my;

    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d');
    c.translate(-sx, -sy);
    for (const ch of this.box.children) ch.render(c);

    this.strip = new SlideStrip(cv, this.sdir === 0, this.side);
    this.strip.x = sx;
    this.strip.y = sy;
    this.strip.off = 0;
    this.dm.add(this.strip, 2);
    this.slidePos = 0;
  }
  updateSlide() {
    const mp = this.getMousePos();
    const tot = this.side * 16;

    let dc = 0;
    let t = 0;
    if (this.sdir === 0) {
      const dx = mp.x - this.base.x;
      dc = Math.round(dx / 16);
      t = dc * 16;
    } else {
      const dy = mp.y - this.base.y;
      dc = Math.round(dy / 16);
      t = dc * 16;
    }

    const d = Num.hMod(t - this.slidePos, tot * 0.5);
    this.slidePos += d * 0.5;
    this.slidePos = Num.sMod(this.slidePos, tot);
    this.strip.off = this.slidePos;

    if (!this.click) {
      this.strip.parent.removeChild(this.strip);
      this.strip = null;

      this.slideAll(this.sdir, dc);

      if (this.checkEnd()) this.initEndSequence();
      else this.step = 1;
    }
  }
  slideAll(di, dc) {
    if (di === 0) {
      for (let x = 0; x < this.side; x++) {
        const bl = this.grid[x][this.pivot.y];
        bl.x = Math.trunc(Num.sMod((bl.x + dc), this.side));
      }
    } else {
      for (let y = 0; y < this.side; y++) {
        const bl = this.grid[this.pivot.x][y];
        bl.y = Math.trunc(Num.sMod((bl.y + dc), this.side));
      }
    }

    for (const bl of this.blocks) {
      this.grid[bl.x][bl.y] = bl;
      const pos = this.getPos(bl.x, bl.y);
      bl.el.x = pos.x;
      bl.el.y = pos.y;
    }
  }
  getLine(di) {
    const a = [];
    if (di === 0) for (let x = 0; x < this.side; x++) a.push(this.grid[x][this.pivot.y]);
    else for (let y = 0; y < this.side; y++) a.push(this.grid[this.pivot.x][y]);
    return a;
  }
  setBall(x, y) {
    const bl = this.grid[x][y];
    bl.ball = new PixElement();
    bl.ball.drawFrame(Gfx.games.get(0, 'laby_slide_ball'));
    bl.ball.x = bl.ball.y = 8;
    bl.el.addChild(bl.ball);
    return bl;
  }
  checkEnd() {
    this.step = 1;
    for (const bl of this.blocks) bl.tag = -1;
    this.first.tag = 0;
    this.paint(this.first);
    return this.last.tag >= 0;
  }
  paint(bl) {
    const a = this.getNeighbours(bl);
    for (const nbl of a) if (nbl.tag === -1) {
      nbl.tag = bl.tag + 1;
      this.paint(nbl);
    }
  }
  initEndSequence() {
    this.path = [];
    this.step = 4;
    let bl = this.last;
    let guard = 0;
    while (++guard < 500) {
      this.path.push(bl);
      const a = this.getNeighbours(bl);
      for (const nbl of a) if (nbl.tag < bl.tag) bl = nbl;
      if (bl.tag === 0) {
        this.path.push(bl);
        break;
      }
    }

    this.balls = [];
    const a = [this.last, this.first];
    for (let i = 0; i < 2; i++) {
      const b = a[i];
      const ball = b.ball;
      this.dm.add(ball, 2);
      ball.x = b.el.x + 8;
      ball.y = b.el.y + 8;
      this.balls.push({ el: ball, bl: b, next: i * (this.path.length - 1) });
    }

    this.coef = 1.0;
    this.timeProof = true;
  }
  updateEndSequence() {
    this.coef = Math.min(this.coef + 0.1, 1);
    let sens = 1;
    let ttx = 0;
    let tty = 0;
    for (const b of this.balls) {
      const next = this.path[b.next] || b.bl;
      const pos = this.getPos(b.bl.x + (next.x - b.bl.x) * this.coef, b.bl.y + (next.y - b.bl.y) * this.coef);
      b.el.x = pos.x + 8;
      b.el.y = pos.y + 8;
      if (this.coef === 1) {
        b.bl = next;
        b.next = b.next + sens;
      }
      ttx += Math.trunc(b.el.x * sens);
      tty += Math.trunc(b.el.y * sens);
      sens *= -1;
    }

    if (this.coef === 1) this.coef = 0;

    if (Math.abs(ttx) + Math.abs(tty) === 0) {
      this.step++;
      const ba = this.balls[1].el;
      this.setWin(true, 20);
      new FxFlash(ba, 0.05);
    }
  }
  getNeighbours(bl) {
    const a = [];
    for (let di = 0; di < 4; di++) {
      if (bl.walls[di]) continue;
      const d = Cs.DIR[di];
      const nx = bl.x + d[0];
      const ny = bl.y + d[1];
      if (!this.isIn(nx, ny)) continue;
      const nbl = this.grid[nx][ny];
      if (!nbl.walls[(di + 2) % 4]) a.push(nbl);
    }
    return a;
  }
  getPos(x, y) {
    return { x: this.mx + x * 16, y: this.my + y * 16 };
  }
  isIn(x, y) {
    return x >= 0 && x < this.side && y >= 0 && y < this.side;
  }
  getDirBall(di) {
    const a = this.getLine(di);
    for (const bl of a) if (bl.ball != null) return bl;
    return null;
  }
}
