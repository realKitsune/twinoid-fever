// Pack 8b — portages ligne à ligne de SquareNum, Train, Firewall, Window
// et Boxes (games3 pour SquareNum, white pour le reste).
// Notes d'adaptation :
//  - le BitmapData des traînées de Window est un canvas accumulé où les
//    segments sont dessinés directement ;
//  - mt.fx.Tween (échange des blocs de SquareNum) est un petit tween local ;
//  - hitTestObject(aim) de Firewall = intersection de boîtes englobantes (traînée incluse).
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, TextField, DepthManager } from '../engine.js';
import { Col, FxFlash } from '../lib.js';
import { WGeom } from './pack4.js';

// ===== SquareNum (id 97) : toutes les lignes doivent sommer 15 =====
export class SquareNum extends Game {
  static MARGIN = 88;
  static EC = 90;
  init(dif) {
    this.gameTime = 800;
    super.init(dif);

    const sums = 1 + Math.round(dif * 5);

    this.bg = this.dm.attach('BgSquareNum', 0);

    this.blocks = [];
    const nums = [];
    for (let i = 0; i < 9; i++) nums.push(i);
    // Arr.shuffle
    for (let i = nums.length - 1; i > 0; i--) {
      const j = random(i + 1);
      const t = nums[i]; nums[i] = nums[j]; nums[j] = t;
    }

    // GEN PUZZLE
    for (let i = 0; i < 9; i++) {
      const mc = this.dm.attach('McSquareNumBlock', 1);
      mc.px = i % 3;
      mc.py = Math.trunc(i / 3);
      mc.num = nums[i];
      mc.id = i;
      const red = i === 4;
      mc.gotoAndStop(red ? 2 : 1);
      if (mc.field) {
        mc.field.text = String(mc.num + 1);
        mc.field.filters = [{ type: 'glow', color: red ? 0xB91D59 : 0x672DB6, alpha: 1, blur: 8, strength: 1.7 }];
      }
      mc.x = SquareNum.MARGIN + mc.px * SquareNum.EC;
      mc.y = SquareNum.MARGIN + mc.py * SquareNum.EC;
      this.blocks.push(mc);
    }

    this.results = [];
    const ma = SquareNum.MARGIN;
    const ec = SquareNum.EC;
    for (let i = 0; i < sums; i++) {
      const mc = this.dm.attach('McSquareSum', 1);
      if (i < 3) {
        mc.x = ma + ec * 3 - 6;
        mc.y = ma + i * ec;
      } else {
        mc.x = ma + (i - 3) * ec;
        mc.y = ma + ec * 3 - 10;
      }
      if (mc.arr) mc.arr.gotoAndStop(i < 3 ? 1 : 2);
      this.results.push(mc);
    }

    this.coef = 0;
    this.swap = null;
    this.tweens = [];
    this.maj();
  }
  update() {
    super.update();

    // tweens d'échange (mt.fx.Tween, curveInOut, ~16 frames)
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const t = this.tweens[i];
      t.c = Math.min(t.c + 1 / 16, 1);
      const e = 0.5 - Math.cos(t.c * Math.PI) * 0.5;
      t.mc.x = t.fx + (t.tx - t.fx) * e;
      t.mc.y = t.fy + (t.ty - t.fy) * e;
      if (t.c === 1) {
        this.tweens.splice(i, 1);
        if (t.onFinish) t.onFinish();
      }
    }

    if (this.win) {
      this.coef = (this.coef + 0.05) % 1;
      let c = this.coef;
      for (const mc of this.blocks) {
        Col.setPercentColor(mc, 0.5, Col.getRainbow2(c));
        c += 0.05;
      }
      for (const mc of this.results) {
        Col.setPercentColor(mc, 0.5, Col.getRainbow2(c));
        c += 0.05;
      }
    }
  }
  // le CLICK par bloc devient un hit-test sur la grille
  onClick() {
    if (this.win != null) return;
    const mp = this.getMousePos();
    for (const mc of this.blocks) {
      if (mc.id === 4) continue;
      if (Math.abs(mp.x - mc.x) < SquareNum.EC * 0.45 && Math.abs(mp.y - mc.y) < SquareNum.EC * 0.45) {
        this.clickBlock(mc);
        return;
      }
    }
  }
  clickBlock(mc) {
    if (this.swap.length === 2) return;
    Col.setPercentColor(mc, 0.4, 0);   // light()
    this.swap.push(mc);
    if (this.swap.length === 2) {
      const a = [this.swap[1].id, this.swap[0].id];
      for (let i = 0; i < 2; i++) {
        const m = this.swap[i];
        this.dm.over(m);
        const other = this.swap[1 - i];
        const tw = { mc: m, fx: m.x, fy: m.y, tx: other.x, ty: other.y, c: 0, onFinish: i === 0 ? () => this.maj() : null };
        this.tweens.push(tw);
        m.id = a[i];
      }
      this.blocks.sort((x, y) => x.id < y.id ? -1 : 1);
    }
  }
  maj() {
    if (this.swap != null) for (const mc of this.swap) mc.tint = null;   // unlight()
    this.swap = [];

    let success = true;

    for (let i = 0; i < 2; i++) {
      for (let a = 0; a < 3; a++) {
        let sum = 0;
        for (let b = 0; b < 3; b++) {
          switch (i) {
            case 0: sum += this.blocks[a * 3 + b].num + 1; break;
            case 1: sum += this.blocks[b * 3 + a].num + 1; break;
          }
        }

        const ok = sum === 15;
        const mc = this.results[i * 3 + a];
        if (mc == null) continue;
        mc.gotoAndStop(ok ? 2 : 1);
        if (mc.field) mc.field.text = String(sum);
        if (!ok) success = false;
      }
    }

    if (success) this.setWin(true, 30);
  }
}

// ===== Train (id 79) : faire passer les canards =====
export class Train extends Game {
  static M1 = 70.0;
  static M2 = 200.0;
  static M3 = 330.0;
  static Y = 150;
  static BASE = 30;
  static UP = 420;
  static DOWN = 0;
  static BASE_SPEED = 3.0;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.trains = [];
    this.won = false;
    this.attachElements();
    this.timer = 10;

    this.step = 1;
    this.speed = Train.BASE_SPEED + dif * 10;
    this.rad = 0.0;
  }
  attachElements() {
    this.bg = this.dm.attach('mcTrainBg', 0);
    this.rail1 = this.dm.attach('mcTrainRail', 1);
    this.rail1.x = 70;
    this.rail2 = this.dm.attach('mcTrainRail', 1);
    this.rail2.x = 200;
    this.rail3 = this.dm.attach('mcTrainRail', 1);
    this.rail3.x = 330;
    this.replace = this.dm.attach('mcTrainSection', 2);
    this.replace.x = Train.M2;
    this.replace.y = Train.Y;
  }
  update() {
    this.rad += 3;

    switch (this.step) {
      case 1: {
        this.moveSection();
        for (const t of this.trains.slice()) {
          this.hit(t);
          t.scaleX = 1 + Math.sin((this.rad + t.rad) * Math.PI / 180) * 0.05;
          if (t.up) {
            t.y -= this.speed;
            if (t.y + t.height < Train.DOWN) {
              this.trains.splice(this.trains.indexOf(t), 1);
              t.parent.removeChild(t);
            }
          } else {
            t.y += this.speed;
            if (t.y - t.height > Train.UP) {
              this.trains.splice(this.trains.indexOf(t), 1);
              t.parent.removeChild(t);
            }
          }
        }

        if (this.timer-- < 0 && !this.won) {
          this.initTimer();
          const pos = this.getPos();
          if (pos != null) {
            const train = this.dm.attach('mcTrainTrain', 3);
            switch (pos.pos) {
              case 0: train.x = Train.M1; break;
              case 1: train.x = Train.M2; break;
              case 2: train.x = Train.M3; break;
              case 3: train.x = Train.M1; break;
              case 4: train.x = Train.M2; break;
              case 5: train.x = Train.M3; break;
            }
            train.sector = pos.pos;
            if (pos.up) {
              train.y = Train.UP;
              train.up = true;
            } else {
              train.rotation = 180;
              train.y = Train.DOWN;
              train.up = false;
            }
            train.rad = random(270);
            train.dist = 0;
            this.trains.push(train);
          }
        }
        break;
      }
      case 2:
        for (const t of this.trains) {
          if ((t.dist -= this.speed) > -60) {
            if (t.up) t.y -= this.speed * 0.25;
            else t.y += this.speed * 0.25;
            continue;
          }
          t.scaleX -= this.speed * 0.005;
          t.scaleY = t.scaleX;

          if (t.scaleX < 0.5) {
            const f = this.dm.attach('mcTrainBlood', 10);
            f.x = t.x;
            f.y = t.y;
            new Phys(f);
            t.parent.removeChild(t);
            this.setWin(false, 10);
            this.step = 3;
          }
        }
        break;
      case 3:
        for (const t of this.trains) t.scaleX = t.scaleY = 1;
        break;
    }
    super.update();
  }
  initTimer() {
    this.timer = (Train.BASE + random(Train.BASE)) * (2.5 - this.dif * 1.5);
  }
  moveSection() {
    if (this.won) return;

    const x = this.getMousePos().x;
    const lim = 130;
    if (x <= lim) {
      this.replace.x = Train.M1;
      return;
    }
    if (x > lim && x <= Cs.mcw - lim) {
      this.replace.x = Train.M2;
      return;
    }
    this.replace.x = Train.M3;
  }
  getPos() {
    const available = [true, true, true, true, true, true];

    for (const t of this.trains) {
      available[t.sector] = false;
      if (t.up) {
        available[t.sector + 3] = false;
      } else {
        available[t.sector - 3] = false;
      }
    }

    const idx = [];
    for (let i = 0; i < available.length; i++) {
      if (!available[i]) continue;
      idx.push(i);
    }

    if (idx.length <= 0) return null;
    const id = idx[random(idx.length)];

    const up = id < 3;
    return { pos: id, up };
  }
  hit(t) {
    if (t.up) {
      if (t.y > Train.Y && t.y < Train.Y + this.replace.height) {
        const d = (t.y - (Train.Y + this.replace.height));
        switch (t.sector) {
          case 0: if (this.replace.x !== Train.M1) { this.step = 2; t.dist = d; } break;
          case 1: if (this.replace.x !== Train.M2) { this.step = 2; t.dist = d; } break;
          case 2: if (this.replace.x !== Train.M3) { this.step = 2; t.dist = d; } break;
        }
      }
      return;
    }

    if (t.y > Train.Y && t.y < Train.Y + this.replace.height) {
      const d = (t.y - (Train.Y + this.replace.height));
      switch (t.sector) {
        case 3: if (this.replace.x !== Train.M1) { this.step = 2; t.dist = d; } break;
        case 4: if (this.replace.x !== Train.M2) { this.step = 2; t.dist = d; } break;
        case 5: if (this.replace.x !== Train.M3) { this.step = 2; t.dist = d; } break;
      }
    }
  }
  outOfTime() {
    this.replace.parent.removeChild(this.replace);
    this.won = true;
    this.setWin(true);
  }
}

// ===== Firewall (id 81) : détruire les attaques sur le firewall =====
export class Firewall extends Game {
  static FWCYCLE = 20;
  static FWCOUNTER = 4;
  init(dif) {
    this.gameTime = 300;
    super.init(dif);
    this.speed = 4;
    this.ennemyCycleBase = 20;
    this.enemyCount = 1 + Math.floor(4 * dif);
    this.ennemyCycle = this.ennemyCycleBase;
    this.fwCycle = Firewall.FWCYCLE;
    this.fwCount = Firewall.FWCOUNTER;
    this.ennemys = [];
    this.procs = [];
    this.intrusion = false;
    this.won = false;
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.empty(0);
    this.bg.graphics.beginFill(0x000000, 1);
    this.bg.graphics.drawRect(0, 0, 400, 400);
    this.bg.graphics.endFill();

    this.firewall = this.dm.attach('mcFirewallWall', 2);
    this.firewall.x = 25;
    this.firewall.y = 340;
    this.firewall.gotoAndStop(1);

    this.aim = this.dm.attach('mcFirewallAim', 4);
    this.aim.x = Cs.mcw / 2;
    this.aim.y = Cs.mch / 2;
    this.aim.gotoAndStop(1);

    const color = 0x1D65C7;
    const rw = 4;
    const fwWidth = this.firewall.width;
    for (let i = 0; i < 5; i++) {
      const p = this.dm.attach('mcFirewallCPU', 2);
      p.y = 10;
      p.x = this.firewall.x + 12.5 + i * p.width;
      p.gotoAndStop(1);
      this.procs.push(p);

      const l = this.dm.empty(2);
      l.x = p.x + p.width / 2;
      l.y = this.firewall.y - rw;
      l.graphics.lineStyle(1, color, 1);
      const toY = 94;
      l.graphics.moveTo(0, 0);
      l.graphics.lineTo(0, -(this.firewall.y - toY - rw));

      const m = this.dm.empty(2);
      m.x = l.x - 2;
      m.y = l.y;
      m.graphics.lineStyle(1, color, 1);
      m.graphics.drawRect(0, 0, rw, rw);

      const n = this.dm.empty(2);
      n.x = l.x - 2;
      n.y = toY;
      n.graphics.lineStyle(1, color, 1);
      n.graphics.drawRect(0, 0, rw, rw);
    }

    const max = 60 + random(50);
    for (let i = 0; i < max - 1; i++) {
      const l = this.dm.empty(2);
      l.x = this.firewall.x + 12.5 + random(Math.trunc(fwWidth - 25));
      l.y = 80;
      l.graphics.lineStyle(1, color, 1);
      l.graphics.moveTo(0, 0);
      l.graphics.lineTo(0, 15);
    }

    for (let i = 0; i < 2; i++) {
      const t = this.dm.empty(2);
      t.x = this.firewall.x - 10;
      t.y = 90 + rw * (i + 1);
      t.graphics.lineStyle(1, color, 1);
      t.graphics.moveTo(0, 0);
      t.graphics.lineTo(fwWidth + 20, 0);
    }
  }
  update() {
    const mp = this.getMousePos();
    this.aim.x = mp.x;
    this.aim.y = mp.y;

    switch (this.step) {
      case 1:
        this.attackFirewall();
        this.blink();
        this.ennemy();
        break;
      case 2:
        this.mcEnd = this.dm.attach('mcFirewallEnd', 5);
        this.mcEnd.x = 0;
        this.mcEnd.y = Cs.mch / 2;
        this.mcEnd.gotoAndStop(this.won ? 2 : 3);
        this.step = 3;
        this.fwCycle = Firewall.FWCYCLE;
        break;
      case 3:
        if (this.fwCycle-- <= 0) {
          if (this.mcEnd.currentFrame === 1) this.mcEnd.gotoAndStop(this.won ? 2 : 3);
          else this.mcEnd.gotoAndStop(1);
          this.fwCycle = Firewall.FWCYCLE;
        }
        break;
    }
    super.update();

    this.aim.gotoAndStop(this.click ? 2 : 1);
  }
  ennemy() {
    for (const e of this.ennemys.slice()) {
      if (e.y <= e.targetY) {
        if (!e.done) {
          e.done = true;
          let end = true;
          for (let i = 0; i < this.procs.length; i++) {
            const p = this.procs[i];
            if (p.currentFrame >= 2) continue;
            if (i < this.procs.length - 1) end = false;

            p.gotoAndStop(2);
            this.fxShake(2);
            const ph = new Phys(e);
            ph.timer = 10;
            this.ennemys.splice(this.ennemys.indexOf(e), 1);
            break;
          }
          if (end) {
            this.step = 2;
            this.setWin(false, 20);
            this.fxShake(18);
          }
        }
        continue;
      }
      const x = 5;
      e.graphics.lineStyle(2, 0xFF0000, 0.7);
      e.graphics.moveTo(x, 8.66);
      e.graphics.lineTo(x, Math.abs(e.y - this.firewall.y));
      e.y -= e.speed;
      e.filters = [{ type: 'glow', color: 0xFFFFFF, alpha: 0.5, blur: 4, strength: 1 }];
    }

    if (this.ennemyCycle-- <= 0) {
      const already = new Set();
      for (let i = 0; i < this.enemyCount; i++) {
        this.intrusion = true;
        const idx = random(this.procs.length);
        if (already.has(idx)) continue;
        already.add(idx);
        const p = this.procs[idx];
        const e = this.dm.empty(3);
        const w = 10;
        // WGeom.drawTriangle
        const h = w * Math.sqrt(3) / 2;
        e.graphics.beginFill(0xFF0000, 0.5);
        e.graphics.lineStyle(1, 0xFF0000, 1);
        e.graphics.moveTo(w / 2, 0);
        e.graphics.lineTo(w, h);
        e.graphics.lineTo(0, h);
        e.graphics.lineTo(w / 2, 0);
        e.graphics.endFill();
        e.y = this.firewall.y + h;
        e.x = p.x + p.width / 2 - w / 2;
        e.targetY = 108 - h;
        e.done = false;
        e.speed = this.speed / 2 + random(Math.trunc(this.speed));
        this.ennemys.push(e);
      }
      this.ennemyCycle = Math.floor(this.ennemyCycleBase) / 3 + random(Math.trunc(this.ennemyCycleBase));
    }
  }
  attackFirewall() {
    const m = this.dm.empty(2);
    m.x = 25 + random(Math.trunc(this.firewall.width));
    m.y = Cs.mch;
    m.graphics.lineStyle(random(3) + 1, 0xFF0000, 1);
    m.graphics.moveTo(0, 0);
    m.graphics.lineTo(0, this.firewall.y + this.firewall.height - Cs.mch - 1);
    const p = new Phys(m);
    p.timer = 3 + random(5);
    p.fadeType = 4;

    const r = this.dm.attach('mcFirewallImpact', 3);
    r.x = m.x;
    r.y = this.firewall.y + this.firewall.height;
    r.scaleX = r.scaleY = 0.5 + Math.random() * 0.5;
    const p2 = new Phys(r);
    p2.timer = 10;
    p2.fadeType = 4;
    p2.sleep = p2.timer - 2;
  }
  blink() {
    const frame = this.intrusion ? 2 : 3;
    if (this.fwCycle-- <= 0) {
      if (this.firewall.currentFrame !== frame) this.firewall.gotoAndStop(frame);
      else this.firewall.gotoAndStop(1);
      this.fwCycle = Firewall.FWCYCLE;
      this.intrusion = false;
    }
  }
  // hitTestObject(aim) de Flash = intersection des boîtes englobantes :
  // celle de mcFirewallAim (41×41 centrée) et celle de la flèche, qui inclut
  // sa traînée rouge dessinée chaque tick jusqu'au firewall (y = 340). Cliquer
  // n'importe où sur la colonne d'une flèche la détruit donc (toutes celles de
  // la colonne dont la traînée passe sous le viseur).
  onClick() {
    const AH = 41 / 2 + 0.5;   // demi-boîte du viseur (bb ±20.5) + trait de la flèche
    const h = 10 * Math.sqrt(3) / 2;
    // itération à la Haxe : la suppression de l'élément courant saute le suivant
    let i = 0;
    while (i < this.ennemys.length) {
      const e = this.ennemys[i++];
      const bottom = Math.max(e.y + h, this.firewall.y) + 1;
      const hit = e.x - AH < this.aim.x && e.x + 10 + AH > this.aim.x
        && e.y - AH < this.aim.y && bottom + 20.5 > this.aim.y;
      if (hit) {
        const p = new Phys(e);
        p.timer = 3;
        p.fadeType = 3;
        this.ennemys.splice(this.ennemys.indexOf(e), 1);
      }
    }
  }
  outOfTime() {
    this.step = 2;
    this.won = true;
    this.setWin(true);
  }
}

// ===== Window (id 88) : éviter les collisions =====

// BitmapData des traînées : canvas accumulé, segments dessinés directement
class TrailPlane extends DObj {
  constructor(w, h) {
    super();
    this.cv = document.createElement('canvas');
    this.cv.width = w;
    this.cv.height = h;
    this.ctx = this.cv.getContext('2d');
  }
  drawSeg(x0, y0, x1, y1, col, alpha) {
    const c = this.ctx;
    c.strokeStyle = `rgba(${(col >> 16) & 255},${(col >> 8) & 255},${col & 255},${alpha})`;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  }
  draw(ctx) {
    ctx.drawImage(this.cv, 0, 0);
  }
}

export class Window extends Game {
  init(dif) {
    this.gameTime = 350;
    super.init(dif);
    this.baseCycle = Math.ceil(Math.max(10, 70 - 25 * dif));
    this.cycle = 10;
    this.count = 2;
    this.speed = 2;
    this.ms = [];
    this.ms2 = [];
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('mcParBg', 1);
    this.trail = new TrailPlane(Cs.mcw, Cs.mch);
    this.bg.addChild(this.trail);
    this.window = this.dm.attach('mcParWindow', 3);
    this.window.filters = [{ type: 'shadow', color: 0, alpha: 0.6, dx: 3, dy: 3, blur: 3 }];
    this.top = this.dm.attach('mcParTop', 4);
    this.dm.attach('mcParTopTop', 6);
    this.line = this.dm.attach('mcParLine', 5);
    this.line.filters = [{ type: 'shadow', color: 0, alpha: 0.6, dx: 3, dy: 3, blur: 3 }];
    this.line.y = 200;
  }
  update() {
    switch (this.step) {
      case 1: {
        const mx = this.getMousePos().x;
        const smc = this.line.smc || this.line;
        const dif = mx - smc.x;
        smc.x = mx;

        for (const m of this.ms.slice()) {
          m.refX += dif;
          const r = Math.atan2(m.refY - m.y, m.refX - m.x);
          const yf = Math.sin(r) * m.speed;
          const xf = Math.cos(r) * m.speed * 4;

          m.y -= yf;
          m.x -= xf;
          m.refY -= yf;

          this.drawLine(m.x, m.y, xf, yf);

          if (m.speed < 0 && m.y + m.height < 0) {
            this.ms.splice(this.ms.indexOf(m), 1);
            m.parent.removeChild(m);
            continue;
          }
        }

        for (const m of this.ms2.slice()) {
          m.refX -= dif;
          const r = Math.atan2(m.refY - m.y, m.refX - m.x);
          const yf = Math.sin(r) * m.speed;
          const xf = Math.cos(r) * m.speed * 4;

          m.y += yf;
          m.x += xf;
          m.refY += yf;

          this.drawLine(m.x, m.y, xf, yf, true);

          if (m.speed > 0 && m.y + m.height > Cs.mch) {
            this.ms2.splice(this.ms2.indexOf(m), 1);
            if (m.parent != null) m.parent.removeChild(m);
            continue;
          }

          if (m.y >= 380 || m.y <= 20) continue;

          for (const mm of this.ms) {
            if (mm.y >= 380 || mm.y <= 20) continue;

            const dx = m.x - mm.x;
            const dy = m.y - mm.y;
            if (Math.sqrt(dx * dx + dy * dy) < mm.width) {
              this.fxShake(4);
              new FxFlash(this.bg);
              this.cycle = this.baseCycle;
              this.blow(m.x, m.y);
              this.blow(mm.x, mm.y);
              const p = new Phys(random(2) === 0 ? mm : m);
              p.vsc = 2;
              p.fadeType = 4;
              p.timer = 6;
              this.setWin(false, 20);
              this.step = 3;
            }
          }
        }

        // spawn
        if (this.cycle-- <= 0 && this.gameTime > 80) {
          for (let i = 0; i < this.count; i++) {
            let m = this.dm.attach('mcParM', 4);
            m.gotoAndStop(1);
            m.y = Cs.mch + m.height;
            m.x = m.refX = random(Cs.mcw);
            m.refY = 200;
            m.speed = -this.speed;
            m.filters = [{ type: 'shadow', color: 0, alpha: 0.9, dx: 1.5, dy: 1.5, blur: 2 }];
            this.ms.push(m);

            m = this.dm.attach('mcParM', 4);
            m.gotoAndStop(2);
            m.y = -m.height;
            m.x = m.refX = random(Cs.mcw);
            m.refY = 200;
            m.speed = this.speed;
            m.filters = [{ type: 'shadow', color: 0, alpha: 0.9, dx: 1.5, dy: 1.5, blur: 2 }];
            this.ms2.push(m);
          }
          this.cycle = this.baseCycle;
        }
        break;
      }
    }
    super.update();
  }
  drawLine(x, y, xf, yf, opp = false) {
    const col = opp ? 0xF54949 : 0xB1D22D;
    this.trail.drawSeg(x + xf, y + yf, x, y, col, (50 + random(50)) / 100);
  }
  outOfTime() {
    this.setWin(true);
  }
  blow(x, y, max = 20) {
    const r = 2;
    const a = 360 / max;
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < max; i++) {
        const o = this.dm.empty(3);
        const col = random(2) === 0 ? 0xF54949 : 0xB1D22D;
        o.graphics.lineStyle(1, col, 1);
        o.graphics.moveTo(0, 0);
        o.graphics.lineTo(0, 1);
        const an = a * i;
        o.x = x + WGeom.cos(an) * (r * j);
        o.y = y + WGeom.sin(an) * (r * j);
        o.scaleX = o.scaleY = 1 + Math.random() * 3;
        const p = new Phys(o);
        p.timer = 20;
        p.vx = WGeom.cos(an) * (8 / (j + 1));
        p.vy = WGeom.sin(an) * (8 / (j + 1));
      }
    }
  }
}

// ===== Boxes (id 89) : détruire les boîtes indiquées =====
export class Boxes extends Game {
  init(dif) {
    this.gameTime = 320;
    super.init(dif);
    this.clicked = false;
    this.reverseClicked = false;
    this.speed = -3 - Math.ceil(dif * 6);
    this.ocycle = this.cycle = this.baseCycle = 35 - Math.ceil(dif * 20);
    this.elements = [];
    this.boxes = [];
    this.tempo = 2;
    this.choice = 1;
    this.attachElements();
  }
  // getSmc(mc) de Game.hx : mc.smc vaut null en Flash si l'instance « smc »
  // n'existe pas sur la frame courante (mcBoxesBox écrasé = frame 2 sans smc) ;
  // le moteur, lui, garde l'enfant → on vérifie sa présence sur la frame.
  getSmc(mc) {
    const m = mc && mc.smc;
    if (!m) return null;
    if (m.__frames && !m.__frames.includes(mc.currentFrame - 1)) return null;
    return m;
  }
  smc2(mc) {
    const m = this.getSmc(mc);
    return m ? this.getSmc(m) : null;
  }
  attachElements() {
    this.bg = this.dm.attach('mcBoxesClouds', 1);
    const bg2 = this.dm.attach('mcBoxesBg', 3);
    const bg2ss = this.smc2(bg2);

    this.choice = random(bg2ss ? bg2ss.totalFrames : 4) + 1;
    if (bg2ss) bg2ss.gotoAndStop(this.choice);
    this.chain1 = this.dm.attach('mcBoxesChain', 5);
    this.chain1.alpha = 0.8;
    this.crusher = this.dm.attach('mcBoxesCrusher', 5);
    this.chain2 = this.dm.attach('mcBoxesChain', 5);
    this.chain1.scaleY = 0.6;
    this.chain1.x = 0;
    this.chain2.x = 400;
    this.chain1.y = 3;
    this.chain2.y = 12;
    this.crusher.gotoAndStop(1);
    const tapis = this.dm.attach('mcBoxesTapis', 3);
    tapis.y = 370;
  }
  update() {
    if (!this.clicked) {
      const pos = this.getMousePos().x;
      const dif = (this.crusher.x - pos) * 0.7;
      this.chain1.x -= dif;
      this.chain2.x += dif;
      this.crusher.x = this.getMousePos().x;
    }

    switch (this.step) {
      case 1: {
        for (const b of this.boxes.slice()) {
          if (b.root.x + b.root.width < -2) {
            const mcc = this.smc2(b.root);
            if (mcc != null && mcc.currentFrame === this.choice) {
              this.setWin(false, 20);
            }
            b.kill();
            this.boxes.splice(this.boxes.indexOf(b), 1);
          }
        }

        if (this.cycle-- < 0) {
          const mc = this.dm.attach('mcBoxesBox', 5);
          mc.x = Cs.mcw;
          mc.y = 376 + random(5) * (random(2) === 0 ? 1 : -1);
          mc.gotoAndStop(1);
          const mcc = this.smc2(mc);
          if (mcc) {
            const c = random(2) === 0 ? this.choice : random(mcc.totalFrames) + 1;
            mcc.gotoAndStop(c);
          }
          const a = new Phys(mc);
          a.vx = this.speed;
          this.boxes.push(a);
          this.cycle = this.baseCycle;

          if (random(5) === 0) {
            const mce = this.dm.attach('mcBoxesElements', 3);
            mce.gotoAndStop(random(mce.totalFrames) + 1);
            mce.x = mc.x + mc.width + 15;
            mce.y = 366;
            const a2 = new Phys(mce);
            a2.vx = this.speed;
            this.elements.push(a2);
            this.ocycle = random(5);
          }
        }

        if (this.clicked) {
          const cur = this.crusher.currentFrame;
          if (!this.reverseClicked) this.crusher.gotoAndStop(cur + 4);

          const crux = this.crusher.x - 45;
          if (cur >= this.crusher.totalFrames) {
            if (!this.reverseClicked) {
              this.reverseClicked = true;
              for (const b of this.boxes) {
                if (b.x + b.root.width >= crux && (b.x + b.root.width < this.crusher.x + 70)) {
                  const mcc = this.smc2(b.root);
                  if (mcc != null && mcc.currentFrame !== this.choice && b.root.currentFrame === 1) {
                    this.setWin(false);
                  }
                  b.root.gotoAndStop(2);
                }
                this.addShadow(this.crusher.x);
              }
            }
          }
          if (this.reverseClicked) {
            if (this.tempo-- <= 0) {
              this.crusher.gotoAndStop(cur - 6);
              if (cur <= 6) {
                this.tempo = 2;
                this.reverseClicked = false;
                this.clicked = false;
                this.crusher.gotoAndStop(1);
              }
            }
          }
        }
        break;
      }
    }

    this.xSortAll();

    super.update();
  }
  xSortAll() {
    const a = [];
    for (const o of this.boxes) a.push(o.root);
    a.push(this.crusher);
    a.sort((x, y) => x.x > y.x ? 1 : -1);
    for (const mc of a) this.dm.over(mc);
  }
  addShadow(x) {
    const mce = this.dm.attach('mcBoxesShadow', 3);
    mce.x = x;
    mce.y = 365;
    const a = new Phys(mce);
    a.vx = this.speed;
    this.elements.push(a);
    this.fxShake(5);
  }
  outOfTime() {
    this.setWin(true);
  }
  onClick() {
    if (this.clicked) return;
    this.clicked = true;
  }
}
