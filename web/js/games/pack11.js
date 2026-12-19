// Pack 11a — portages ligne à ligne de Bibli, BossRound, CrossLazer,
// Rempart et Puzzle (atlas_games9).
// Notes d'adaptation :
//  - le mur de Rempart s'effondre en tuiles découpées d'un canvas
//    (beginBitmapFill par carré → drawImage slicé) ;
//  - les MOUSE_DOWN par pièce (Puzzle) deviennent des hit-tests.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';

// ===== Bibli (id 13) : rassembler les pions orange autour du violet =====
export class Bibli extends Game {
  static RAY = 9;
  init(dif) {
    this.gameTime = 480 - dif * 80;
    super.init(dif);

    this.speed = 1.2 + dif * 3;
    this.last = [];
    this.grid = [];
    for (let x = 0; x < 3; x++) {
      this.grid[x] = [];
      for (let y = 0; y < 3; y++) this.grid[x][y] = (x === 1 && y === 1);
    }
    this.flWillWin = false;

    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('bibli_bg', 0);
    // ATOMES
    this.aList = [];
    for (let i = 0; i < 9; i++) {
      const sp = this.newPhys('mcAtome');
      sp.x = Bibli.RAY + Math.random() * (Cs.omcw - 2 * Bibli.RAY);
      sp.y = Bibli.RAY + Math.random() * (Cs.omch - 2 * Bibli.RAY);
      sp.frict = 1;
      sp.pos = null;
      sp.t = null;
      if (i === 0) {
        sp.root.gotoAndStop('1');
        sp.pos = { x: 0, y: 0 };
      } else {
        sp.root.gotoAndStop('3');
        const a = Math.random() * 6.28;
        sp.vx = Math.cos(a) * this.speed;
        sp.vy = Math.sin(a) * this.speed;
      }
      sp.updatePos();
      this.aList.push(sp);
    }
  }
  update() {
    this.flWillWin = true;

    for (const sp of this.aList) {
      if (sp.x < Bibli.RAY || sp.x > Cs.omcw - Bibli.RAY) {
        sp.x = Num.mm(Bibli.RAY, sp.x, Cs.omcw - Bibli.RAY);
        sp.vx *= -1;
      }
      if (sp.y < Bibli.RAY || sp.y > Cs.omch - Bibli.RAY) {
        sp.y = Num.mm(Bibli.RAY, sp.y, Cs.omch - Bibli.RAY);
        sp.vy *= -1;
      }

      if (sp.t != null) {
        sp.t--;
        if (sp.t < 0) sp.t = null;
      }

      if (sp.pos != null) {
        const mp = this.getMousePos();
        const p = {
          x: mp.x + sp.pos.x * Bibli.RAY * 2,
          y: mp.y + sp.pos.y * Bibli.RAY * 2,
        };
        sp.toward(p, 0.15, null);

        let n = 0;
        for (const spo of this.aList) {
          if (spo.pos == null && spo.t == null) {
            const dist = sp.getDist(spo);
            if (dist < Bibli.RAY * 2) {
              const dx = spo.x - sp.x;
              const dy = spo.y - sp.y;
              let d;
              if (Math.abs(dx) < Math.abs(dy)) {
                d = { x: 0, y: Math.trunc(dy / Math.abs(dy)) };
              } else {
                d = { x: Math.trunc(dx / Math.abs(dx)), y: 0 };
              }
              const nx = sp.pos.x + d.x;
              const ny = sp.pos.y + d.y;

              let fit = true;
              const ins = this.isIn(nx + 1, ny + 1);
              if (ins && this.grid[nx + 1][ny + 1]) fit = false;

              if (fit) {
                if (ins) this.grid[nx + 1][ny + 1] = true;
                spo.pos = { x: nx, y: ny };
                spo.vx = 0;
                spo.vy = 0;
                this.last.push(n);
                if (Math.abs(nx) < 2 && Math.abs(ny) < 2) {
                  spo.root.gotoAndStop('2');
                } else {
                  spo.root.gotoAndStop('4');
                }
              }
            }
          }
          n++;
        }

        if (sp.root.currentFrame === 4) this.flWillWin = false;
      } else {
        this.flWillWin = false;
      }
    }

    if (this.flWillWin) {
      this.setWin(true, 20);
    }

    super.update();
  }
  isIn(x, y) {
    return x >= 0 && x < 3 && y >= 0 && y < 3;
  }
  onClick() {
    if (this.last.length === 0) return;

    let sp = null;
    let kn = null;
    for (const n of this.last) {
      const ls = this.aList[n];
      if (sp == null || sp.root.currentFrame === 2 || (sp.root.currentFrame === 4 && ls.root.currentFrame === 4)) {
        sp = ls;
        kn = n;
      }
    }

    if (kn != null) {
      const i = this.last.indexOf(kn);
      if (i >= 0) this.last.splice(i, 1);
    }

    if (this.isIn(sp.pos.x + 1, sp.pos.y + 1)) this.grid[sp.pos.x + 1][sp.pos.y + 1] = false;
    const a = Math.atan2(sp.pos.y, sp.pos.x);
    sp.vx = Math.cos(a) * this.speed;
    sp.vy = Math.sin(a) * this.speed;
    sp.pos = null;
    sp.t = 10;
    sp.root.gotoAndStop('3');
  }
}

// ===== BossRound (id 14) : atteindre le boss Giga-pomme =====
export class BossRound extends Game {
  static SPEED = 3;
  static SRAY = 112;
  init(dif) {
    this.gameTime = 480;
    super.init(dif);
    this.sList = [];
    this.cooldown = 0;
    this.timer = null;
    this.density = 23 - dif * 12;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('bossRound_bg', 0);

    // BOSS
    this.boss = this.dm.attach('mcRoundBoss', Game.DP_SPRITE);
    this.boss.gotoAndStop(1);
    this.boss.x = Cs.omcw * 0.5;
    this.boss.y = Cs.omch * 0.5;

    // WAVES
    this.wList = [];
    this.dec = [];
    for (let i = 0; i < 2; i++) {
      this.wList[i] = [];
      this.dec[i] = 0;
      const ray = 44 + i * 28;
      const max = Math.trunc((6.28 * ray) / this.density);
      for (let n = 0; n < max; n++) {
        const sp = this.newSprite('mcBossRoundSmall');
        sp.a = (n / max) * 6.28;
        sp.x = this.boss.x + Math.cos(sp.a) * ray;
        sp.y = this.boss.y + Math.sin(sp.a) * ray;
        sp.ray = ray;
        sp.op = { x: sp.x, y: sp.y };
        sp.updatePos();
        this.wList[i].push(sp);
      }
    }

    // SHIP
    this.ship = this.dm.attach('mcBossRoundShip', Game.DP_SPRITE);
    this.ship.x = this.boss.x;
    this.ship.y = this.boss.y + BossRound.SRAY;
  }
  // l'anim death du boss se borne
  specialMaj() {
    if (this.boss.__playing && this.boss.currentFrame >= this.boss.totalFrames) this.boss.stop();
  }
  update() {
    this.moveWaves();
    this.moveShip();

    if (this.timer != null) {
      this.timer--;
      if (this.timer < 0) this.setWin(true);

      let i = 0;
      for (const a of this.wList) {
        for (const sp of a) {
          sp.ray += 10 - i * 3;
          sp.ray *= 1.1;
        }
        i++;
      }
    } else {
      for (const sp of this.sList) {
        if (sp.getDist({ x: this.boss.x, y: this.boss.y }) < 22) {
          this.boss.gotoAndPlay('death');
          this.timer = 16;
          this.timeProof = true;
          sp.kill();
        }
      }
    }

    super.update();
  }
  moveWaves() {
    let i = 0;
    while (i < this.wList.length) {
      const list = this.wList[i];
      const d = this.dec[i];
      this.dec[i] = (d + (BossRound.SPEED / (1 + i * 0.8)) * (i * 2 - 1)) % 628;
      let n = 0;
      while (n < list.length) {
        // DEPLACEMENT
        const sp = list[n];
        const a = sp.a + d / 100;
        sp.x = this.boss.x + Math.cos(a) * sp.ray;
        sp.y = this.boss.y + Math.sin(a) * sp.ray;

        let k = 0;
        while (k < this.sList.length) {
          const shot = this.sList[k];
          const dist = shot.getDist(sp);
          if (dist < 8) {
            // VIT
            const vx = sp.x - sp.op.x;
            const vy = sp.y - sp.op.y;

            // PARTS
            for (let b = 0; b < 10; b++) {
              const p = this.newPhys('partBossRoundSmall');
              const ang = Math.random() * 6.28;
              const ca = Math.cos(ang);
              const sa = Math.sin(ang);
              const r = 3;
              const speed = 0.2 + Math.random() * 1.5;
              p.x = sp.x + ca * r;
              p.y = sp.y + sa * r;
              p.vx = ca * speed + vx;
              p.vy = sa * speed + vy;
              p.vr = (Math.random() * 2 - 1) * 16;
              p.timer = 12 + random(12);
              p.frict = 0.97;
              p.fadeType = 0;
              p.updatePos();
              p.root.gotoAndStop(b + 1);
            }

            // CLEAN
            this.sList.splice(k--, 1);
            shot.kill();
            this.wList[i].splice(n--, 1);
            sp.kill();
            break;
          }
          k++;
        }
        // OLD POSITIONS
        if (list[n] === sp) sp.op = { x: sp.x, y: sp.y };
        n++;
      }
      i++;
    }
  }
  moveShip() {
    const mp = this.getMousePos();
    const c = Num.mm(0, mp.x / Cs.omcw, 1);
    let a = 1.57 - (c * 2 - 1) * 1.2;
    this.ship.x = this.boss.x + Math.cos(a) * BossRound.SRAY;
    this.ship.y = this.boss.y + Math.sin(a) * BossRound.SRAY;
    this.ship.rotation = a / 0.0174;

    if (this.cooldown > 0) {
      this.cooldown--;
    } else {
      if (this.click) {
        a -= 3.14;
        this.cooldown = 16;
        const sp = this.newPhys('mcBossRoundShot');
        sp.x = this.ship.x;
        sp.y = this.ship.y;
        const speed = 4;
        sp.vx = Math.cos(a) * speed;
        sp.vy = Math.sin(a) * speed;
        sp.updatePos();
        sp.root.rotation = a / 0.0174;
        this.sList.push(sp);
      }
    }
  }
}

// ===== CrossLazer (id 38) : placer les deux lignes de tir =====
export class CrossLazer extends Game {
  static ALPHA = 0.7;
  init(dif) {
    this.gameTime = 200;
    super.init(dif);

    this.flTest = false;
    this.mdy = 0;
    this.decal = 0;
    this.timer = null;
    this.blackPrc = null;
    this.attachElements();
    this.bpList = [];
    this.lineList = [];
    this.lazerList = [];
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('crossLazer_bg', 0);

    const m = 50;
    this.bad = this.dm.attach('mcCrossBad', Game.DP_SPRITE2);
    this.bad.gotoAndStop(1);
    this.bad.x = m + Math.random() * (Cs.omcw - 2 * m);
    this.bad.y = m + Math.random() * (Cs.omch - 2 * m);
    this.bad.scaleX = 0.8 - this.dif * 0.5;
    this.bad.scaleY = this.bad.scaleX;

    this.hori = this.dm.attach('mcCrossHoriLine', Game.DP_SPRITE);
    this.hori.alpha = CrossLazer.ALPHA;
  }
  // l'anim death se borne
  specialMaj() {
    if (this.bad.__playing && this.bad.currentFrame >= this.bad.totalFrames) this.bad.stop();
  }
  update() {
    this.moveMonster();
    switch (this.step) {
      case 1:
        this.updateDecal();
        this.hori.y = (Math.cos(this.decal / 100) + 1) * Cs.omch * 0.5;
        if (this.hori.field) this.hori.field.text = 'y:' + this.getStringNum(this.hori.y);
        break;

      case 2:
        this.updateDecal();
        this.verti.x = (Math.cos(this.decal / 100) + 1) * Cs.omcw * 0.5;
        if (this.verti.field) this.verti.field.text = 'x:' + this.getStringNum(this.verti.x);

        this.mire.x = this.verti.x;
        this.mire.y = this.hori.y;
        break;

      case 3: {
        for (const mc of this.lazerList) {
          mc.t--;
          if (mc.t < 0) {
            mc.scaleX *= 0.8;
            mc.scaleY = mc.scaleX;
            if (mc.scaleX < 0.02 && !this.flTest) this.hit();
          }
        }

        if (this.timer != null) {
          this.timer--;
          if (this.timer < 0) {
            this.setWin(true, 20);
            this.timer = null;
          }
        }

        for (const p of this.bpList) {
          p.z *= p.cs;
          p.root.scaleX = p.scale * p.z;
          p.root.scaleY = p.scale * p.z;
          const prc = Num.mm(0, 100 - Math.pow(p.z, 1) * 100, 100);
          Col.setPercentColor(p.root, prc * 0.01, 0x333399);
        }

        // LINE
        for (const mc of this.lineList.slice()) {
          mc.rotation += mc.vr;
          mc.scaleY *= 0.75;
          if (mc.scaleY < 0.05) {
            mc.parent.removeChild(mc);
            this.lineList.splice(this.lineList.indexOf(mc), 1);
          }
        }

        // BLACK
        if (this.blackPrc != null) {
          Col.setPercentColor(this.bg, this.blackPrc * 0.01, 0x000000);
          this.blackPrc *= 0.5;
        }
        break;
      }
    }
    super.update();
  }
  moveMonster() {
    this.mdy = (this.mdy + 20) % 628;
    this.bad.y += Math.cos(this.mdy / 100) * this.bad.scaleX;

    this.bad.scaleX *= 1.003;
    this.bad.scaleY = this.bad.scaleX;
  }
  blastMonster() {
    // LINE
    for (let i = 0; i < 10; i++) {
      const mc = this.dm.attach('mcCrossRay', Game.DP_SPRITE2);
      mc.x = this.bad.x;
      mc.y = this.bad.y;
      mc.rotation = Math.random() * 360;
      mc.scaleY = 0.8 + Math.random() * 3;
      mc.vr = (Math.random() * 2 - 1) * 1.5;
      this.lineList.push(mc);
    }

    // PART
    const max = 28;
    for (let i = 0; i < max; i++) {
      const p = this.newPhys('mcCrossBadPart');
      p.x = this.bad.x;
      p.y = this.bad.y;
      p.z = 1;
      p.scale = this.bad.scaleX * (1 + (Math.random() * 2 - 1) * 0.2);

      const a = Math.random() * 6.28;
      const sp = 1 + Math.random() * 4;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;

      p.cs = 1 + ((i / max) * 2 - 1) * 0.05;
      p.weight = 0;

      p.updatePos();
      p.root.rotation = Math.random() * 500;
      const mc = p.root.p;
      if (mc != null) mc.gotoAndPlay(random(2) + 1);

      this.bpList.push(p);
    }

    // ONDE
    const onde = this.dm.attach('mcCrossOnde', Game.DP_SPRITE2);
    onde.x = this.bad.x;
    onde.y = this.bad.y;

    // DESTROY
    this.bad.gotoAndPlay('death');
    this.blackPrc = 100;

    this.hori.parent.removeChild(this.hori);
    this.verti.parent.removeChild(this.verti);
    this.mire.parent.removeChild(this.mire);
  }
  updateDecal() {
    const sp = 8 + this.dif * 16;
    this.decal = (this.decal + sp) % 628;
  }
  onClick() {
    switch (this.step) {
      case 1:
        this.step = 2;
        this.verti = this.dm.attach('mcCrossVertiLine', Game.DP_SPRITE);
        this.mire = this.dm.attach('mcCrossMire', Game.DP_SPRITE);
        this.verti.alpha = CrossLazer.ALPHA;
        this.mire.alpha = CrossLazer.ALPHA;
        break;

      case 2:
        this.step = 3;
        this.lazerList = [];
        for (let i = 0; i < 12; i++) {
          const x = this.verti.x + (Math.random() * 2 - 1) * 3;
          const y = this.hori.y + (Math.random() * 2 - 1) * 3;
          const rot = Math.random() * 360;
          for (let n = 0; n < 3; n++) {
            const mc = this.dm.attach('mcCrossLazer', Game.DP_SPRITE2);
            mc.x = x;
            mc.y = y;
            mc.rotation = rot;
            mc.t = n * 6;
            this.lazerList.push(mc);
          }
        }
        this.timeProof = true;
        break;
    }
  }
  hit() {
    this.flTest = true;
    if (this.shapeHitTest(this.verti.x, this.hori.y)) {
      this.blastMonster();
      this.timer = 20;
    } else {
      this.setWin(false, 20);
    }
  }
  shapeHitTest(x, y) {
    const dx = x - this.bad.x;
    const dy = y - this.bad.y;
    const ray = this.bad.scaleX * 30;
    const dist = Math.sqrt(dx * dx + dy * dy);
    return dist < ray;
  }
  getStringNum(n) {
    let base = String(Math.trunc(n));
    while (base.length < 3) base = '0' + base;
    return base + '.' + random(10);
  }
}

// ===== Rempart (id 39) : jeter des légumes sur les assaillants =====

// morceau du mur effondré : tuile 16×16 découpée du rendu du mur
class WallShard extends DObj {
  constructor(cv, sx, sy, side) {
    super();
    this.cv = cv;
    this.sx = sx;
    this.sy = sy;
    this.side = side;
  }
  draw(ctx) {
    const r = this.side * 0.5;
    ctx.drawImage(this.cv, this.sx, this.sy, this.side, this.side, -r, -r, this.side, this.side);
  }
}

export class Rempart extends Game {
  static SIDE = 16;
  static CLIMBER_RAY = 20;
  static VEGETABLE_SPEED = 8;
  init(dif) {
    this.gameTime = 500 + dif * 200;
    super.init(dif);
    this.cList = [];
    this.vList = [];
    this.shards = [];
    this.freq = 46 - dif * 20;
    this.delay = 10;
    this.cd = 0;
    this.frame = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('rempart_bg', 0);

    // HERO
    this.hero = this.dm.attach('mcRempartHero', Game.DP_SPRITE);
    this.hero.x = Cs.omcw * 0.5;
    this.hero.y = 68;
    this.hero.stop();

    // REMPART
    this.wall = this.dm.attach('mcRempart', Game.DP_SPRITE);
  }
  specialMaj() {
    // l'anim shoot se borne
    if (this.hero.__playing && this.hero.currentFrame >= this.hero.totalFrames) this.hero.stop();
    for (const p of this.shards.slice()) {
      p.update();
      if (p.root == null || p.root.parent == null) this.shards.splice(this.shards.indexOf(p), 1);
    }
  }
  update() {
    this.cd -= 0.05;
    switch (this.step) {
      case 1:
        this.moveHero();
        if (random(Math.trunc(this.freq)) === 0 || this.cList.length === 0) this.genClimber();
        this.updateShoot();
        this.moveClimber();
        break;
      case 2:
        break;
    }
    super.update();
  }
  genClimber() {
    const mc = this.dm.attach('mcRempartClimber', Game.DP_SPRITE + 1);
    const m = 20;
    mc.x = m + Math.random() * (Cs.omcw - 2 * m);
    mc.y = Cs.omch + 30;
    mc.step = 0;
    mc.t = 0;
    mc.vr = (Math.random() * 2 - 1) * 8;
    mc.weight = 0.5 + Math.random();
    this.cList.push(mc);
  }
  moveClimber() {
    for (const mc of this.cList.slice()) {
      switch (mc.step) {
        case 0:
          mc.t--;
          if (mc.t < 0) {
            mc.t = 6;
            mc.step = 1;
            mc.play();
          }
          break;
        case 1:
          mc.y -= 2;
          mc.t--;
          if (mc.t < 0) {
            mc.t = this.delay;
            mc.step = 0;
          }
          break;
        case 2:
          mc.y += 2;
          mc.t--;
          if (mc.t < 0) {
            mc.t = 5;
            mc.step = 0;
          }
          break;
      }
      this.checkCol(mc);
      if (mc.y < 70) this.initFall(mc.x, mc.y);

      const ma = 10;
      if (mc.x < -ma || mc.x > Cs.omcw) {
        mc.t = 5;
        mc.step = 2;
      }
    }
  }
  checkCol(mc) {
    for (const mco of this.cList) {
      if (mco === mc) continue;
      const dx = mc.x - mco.x;
      const dy = mc.y - mco.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < Rempart.CLIMBER_RAY * 2 && dist > 0) {
        const d = (Rempart.CLIMBER_RAY * 2 - dist) * 0.5;
        const a = Math.atan2(dy, dx);
        mc.x += Math.cos(a) * d;
        mc.y += Math.sin(a) * d;
        mco.x -= Math.cos(a) * d;
        mco.y -= Math.sin(a) * d;
      }
    }

    if (mc.x < -Rempart.CLIMBER_RAY || mc.x > Cs.omcw + Rempart.CLIMBER_RAY) {
      mc.x = Num.mm(-Rempart.CLIMBER_RAY, mc.x, Cs.omcw + Rempart.CLIMBER_RAY);
    }
  }
  onClick() {
    if (this.step === 2) return;

    if (this.cd < 0.5) {
      this.cd = 1;
      this.hero.gotoAndPlay('shoot');
      const sp = this.newPhys('mcRempartVegetable');
      sp.x = this.hero.x + 28;
      sp.y = 12;
      const a = sp.getAng(this.getMousePos());
      sp.vx = Math.cos(a) * Rempart.VEGETABLE_SPEED;
      sp.vy = Math.sin(a) * Rempart.VEGETABLE_SPEED - 2;
      sp.vr = 4 * (Math.random() * 2 - 1);
      sp.weight = 0;
      sp.updatePos();
      sp.root.gotoAndStop(random(sp.root.totalFrames) + 1);
      sp.root.rotation = Math.random() * 360;
      this.vList.push(sp);
    }
  }
  updateShoot() {
    for (const sp of this.vList.slice()) {
      for (const mc of this.cList) {
        const dist = sp.getDist({ x: mc.x, y: mc.y });
        if (dist < Rempart.CLIMBER_RAY) {
          mc.step = 2;
          mc.t = sp.vy * 10;
          sp.vy *= -1;
          sp.timer = 20;
          sp.weight = 0.5;
          sp.vr = (Math.random() * 2 - 1) * 36;
          this.vList.splice(this.vList.indexOf(sp), 1);
          break;
        }
      }
    }
  }
  moveHero() {
    if (this.step === 2) return;
    const dx = this.getMousePos().x - this.hero.x;
    if (this.cd < 0) {
      const lim = 4;
      const vx = Num.mm(-lim, dx * 0.1, lim);
      this.hero.x += vx;

      this.frame = (this.frame + Math.abs(vx * 0.5)) % 20;
      this.hero.gotoAndStop(Math.trunc(this.frame) + 1);
    }
  }
  // le mur s'effondre : rendu du mur découpé en tuiles 16×16 projetées
  initFall(cx, cy) {
    this.step = 2;
    this.setWin(false, 30);

    // rendu du mur dans un canvas (sémantique BitmapData.draw)
    const cv = document.createElement('canvas');
    cv.width = Cs.omcw;
    cv.height = Cs.omch;
    const c = cv.getContext('2d');
    const vis = this.wall.visible;
    this.wall.visible = true;
    this.wall.render(c);
    this.wall.visible = vis;

    const SIDE = Rempart.SIDE;
    const xmax = Math.ceil(Cs.omcw / SIDE);
    const ymax = Math.ceil(Cs.omch / SIDE);
    for (let x = 0; x < xmax; x++) {
      for (let y = 0; y < ymax; y++) {
        const shard = new WallShard(cv, x * SIDE, y * SIDE, SIDE);
        const p = new Phys(shard);
        p.x = (x + 0.5) * SIDE;
        p.y = (y + 0.5) * SIDE;
        p.updatePos();
        p.frict = 0.98;

        this.dm.add(p.root, Game.DP_SPRITE);

        const dx = p.x - cx;
        const dy = p.y - cy;
        const a = Math.atan2(dy, dx);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const cc = Math.abs(dist / 250);
        const speed = 0.25 + (1 - cc) * 1.5;
        p.vx = Math.cos(a) * speed;
        p.vy = Math.sin(a) * speed - 1;
        p.vr = (Math.random() * 2 - 1) * 3;
        p.fr = 0.97;

        p.weight = 0.05 + Math.random() * 0.15;
        p.timer = 40 + random(20);
        p.fadeType = -1;
      }
    }

    // FALLERS
    this.hero.gotoAndStop('faller');

    const a = [{ root: this.hero }].concat(this.cList.map(mc => ({ root: mc })));
    for (const o of a) {
      const p = new Phys(o.root);
      p.vr = (Math.random() * 2 - 1) * 8;
      p.weight = 0.25 + Math.random() * 0.5;
      if (o.root === this.hero) {
        p.vy -= 6;
        p.vr = 3;
        p.weight = 0.5;
      }
    }

    this.wall.parent.removeChild(this.wall);
  }
  outOfTime() {
    this.setWin(true);
  }
}

// ===== Puzzle (id 8) : reconstituer le puzzle =====
export class Puzzle extends Game {
  static DIR = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  static SIZE = 6;
  static EC = 12;
  init(dif) {
    this.gameTime = 600 - dif * 160;
    super.init(dif);
    this.pmax = 2 + Math.trunc(dif * 4);
    this.lvl = [];
    for (let x = 0; x < 20; x++) this.lvl[x] = [];
    this.timer = 0;
    this.anim = [];
    this.piece = null;
    this.genLevel();
    this.attachElements();
    this.zoomOld();
  }
  genLevel() {
    this.bg = this.dm.attach('puzzle_bg', 0);

    // PREPARE LA GRID
    const free = [];
    const grid = [];
    for (let x = 0; x < Puzzle.SIZE; x++) {
      grid[x] = [];
      for (let y = 0; y < Puzzle.SIZE; y++) {
        const e = { id: -1, x, y };
        grid[x][y] = e;
        free.push(e);
      }
    }

    // POSE MAX SOUCHES
    this.gList = [];
    for (let i = 0; i < this.pmax; i++) {
      const e = this.takeRandomElement(free);
      e.id = i;
      this.gList[i] = [e];
    }

    // ETEND LES SOUCHES
    let to = 0;
    while (free.length > 0 && to++ < 200) {
      for (let i = 0; i < this.pmax; i++) {
        const list = [];
        for (const e of free) {
          for (const d of Puzzle.DIR) {
            const nx = e.x + d.x;
            const ny = e.y + d.y;
            if (!this.isInGrid(nx, ny)) continue;
            const eo = grid[nx][ny];
            if (eo.id === i) {
              list.push(e);
              break;
            }
          }
        }
        if (list.length > 0) {
          const e = list[random(Math.max(1, list.length - 1))];
          e.id = i;
          free.splice(free.indexOf(e), 1);
          this.gList[i].push(e);
        }
      }
    }
  }
  takeRandomElement(list) {
    const index = random(list.length);
    const e = list[index];
    list.splice(index, 1);
    return e;
  }
  attachElements() {
    for (let i = 0; i < this.pmax; i++) {
      let x = 0, y = 0;
      let guard = 0;
      while (++guard < 10000) {
        const r = 1;
        x = r + random(20 - 2 * r);
        y = r + random(20 - 2 * r);
        if (this.fit(i, x, y)) break;
      }
      this.drawPiece(i, x, y);
    }
  }
  fit(i, x, y) {
    const list = this.gList[i];
    for (const e of list) {
      const nx = e.x + x;
      const ny = e.y + y;
      if (!this.isIn(nx, ny) || this.lvl[nx][ny] != null) return false;
    }
    return true;
  }
  isIn(x, y, m = 1) {
    return x >= m && x < 20 - m && y >= m && y < 20 - m;
  }
  isInGrid(x, y, m = 0) {
    return x >= m && x < Puzzle.SIZE - m && y >= m && y < Puzzle.SIZE - m;
  }
  // renommée : draw(ctx) est la méthode de rendu du moteur (DObj)
  drawPiece(i, dx, dy) {
    const list = this.gList[i];
    for (let n = 0; n < list.length; n++) {
      const e = list[n];
      const nx = e.x + dx;
      const ny = e.y + dy;

      const mc = this.dm.attach('mcPuzzlePiece', Game.DP_SPRITE2);
      mc.gotoAndStop(i + 1);
      mc.x = nx * Puzzle.EC;
      mc.y = ny * Puzzle.EC;
      this.lvl[nx][ny] = mc;
      mc.id = i;
    }

    for (let x = 0; x < 20; x++) {
      for (let y = 0; y < 20; y++) {
        const mc = this.lvl[x][y];
        if (mc != null) this.dm.over(mc);
      }
    }
  }
  // le MOUSE_DOWN par carré devient un hit-test sur la grille
  onClick() {
    if (this.step === 1) {
      const mp = this.getMousePos();
      const gx = Math.trunc(mp.x / Puzzle.EC);
      const gy = Math.trunc(mp.y / Puzzle.EC);
      if (gx >= 0 && gx < 20 && gy >= 0 && gy < 20) {
        const mc = this.lvl[gx][gy];
        if (mc != null) {
          // retrouve le coin (dx,dy) de la pièce : première case posée
          const num = mc.id;
          let ox = 999, oy = 999;
          for (let x = 0; x < 20; x++) {
            for (let y = 0; y < 20; y++) {
              const m = this.lvl[x][y];
              if (m != null && m.id === num) {
                // la case (e.x=0-based) d'origine minimale
                if (x < ox) ox = x;
                if (y < oy) oy = y;
              }
            }
          }
          // reconstruit l'offset : cherche e min de gList
          let ex = 999, ey = 999;
          for (const e of this.gList[num]) {
            if (e.x < ex) ex = e.x;
            if (e.y < ey) ey = e.y;
          }
          this.take(num, ox - ex, oy - ey);
        }
      }
    } else if (this.step === 3) {
      this.drop();
    }
  }
  take(num, dx, dy) {
    if (this.step !== 1) return;

    // SUMMON
    this.piece = this.summonPiece(num);
    this.piece.x += (this.piece.pdx + dx) * Puzzle.EC;
    this.piece.y += (this.piece.pdy + dy) * Puzzle.EC;
    this.dm.over(this.piece);

    // NETTOIE
    for (let x = 0; x < 20; x++) {
      for (let y = 0; y < 20; y++) {
        if (this.isIn(x, y)) {
          const mc = this.lvl[x][y];
          if (mc != null && mc.id === num) {
            mc.parent.removeChild(mc);
            this.lvl[x][y] = null;
          }
        }
      }
    }

    this.step = 2;
  }
  summonPiece(num) {
    const list = this.gList[num];
    const p = this.dm.empty(Game.DP_SPRITE);
    p.pdm = new DepthManager(p);
    p.id = num;

    // POS MIN/MAX
    const b = { xMin: 99.9, yMin: 99.9, xMax: -99.9, yMax: -99.9 };
    for (const e of list) {
      b.xMin = Math.min(b.xMin, e.x);
      b.yMin = Math.min(b.yMin, e.y);
      b.xMax = Math.max(b.xMax, e.x);
      b.yMax = Math.max(b.yMax, e.y);
    }

    p.pdx = Math.trunc((b.xMin + b.xMax) * 0.5);
    p.pdy = Math.trunc((b.yMin + b.yMax) * 0.5);

    // ORDONNE
    list.sort((a, c) => a.y > c.y ? 1 : (a.y < c.y ? -1 : 0));

    // CREE LES PETITS CARRES
    for (const e of list) {
      const mc = p.pdm.attach('mcPuzzlePiece', 1);
      mc.gotoAndStop(num + 1);
      mc.x = (e.x - p.pdx) * Puzzle.EC;
      mc.y = (e.y - p.pdy) * Puzzle.EC;
    }

    return p;
  }
  update() {
    switch (this.step) {
      case 1: // CHOIX
        break;
      case 2: // PIECE FLY
        this.movePiece();
        if (!this.click) this.step = 3;
        break;
      case 3:
        this.movePiece();
        break;
      case 4:
        for (const mc of this.anim) {
          if (mc.sleep > 0) {
            mc.sleep--;
          } else {
            mc.dec = (mc.dec + 30) % 628;
            mc.y = mc.by + (Math.cos(mc.dec / 100) - 1) * 3;
          }
        }
        this.timer--;
        if (this.timer < 0) this.setWin(true, 20);
        break;
    }
    super.update();
  }
  movePiece() {
    const mp = this.getMousePos();
    const dx = (mp.x - this.piece.x) - Puzzle.EC * 0.5;
    const dy = (mp.y - this.piece.y) - Puzzle.EC * 0.5;
    const c = 0.5;
    const lim = 18;
    this.piece.x += Num.mm(-lim, dx * c, lim);
    this.piece.y += Num.mm(-lim, dy * c, lim);
  }
  drop() {
    const mp = this.getMousePos();
    const dx = Math.round((mp.x / Puzzle.EC) - 0.5) - this.piece.pdx;
    const dy = Math.round((mp.y / Puzzle.EC) - 0.5) - this.piece.pdy;

    const dir = Puzzle.DIR.slice();
    dir.unshift({ x: 0, y: 0 });

    for (const d of dir) {
      const x = dx + d.x;
      const y = dy + d.y;

      if (this.fit(this.piece.id, x, y)) {
        this.drawPiece(this.piece.id, x, y);
        this.piece.parent.removeChild(this.piece);
        this.step = 1;
        this.checkWin();
        return;
      }
    }
  }
  checkWin() {
    this.anim = [];
    for (let x = 7; x < 13; x++) {
      for (let y = 7; y < 13; y++) {
        const mc = this.lvl[x][y];
        if (mc == null) return;
        mc.dec = 0;
        mc.by = mc.y;
        mc.sleep = ((x + y) - 14) * 1.5;
        this.anim.push(mc);
      }
    }

    this.timeProof = true;
    this.timer = 30;
    this.step = 4;
  }
}
