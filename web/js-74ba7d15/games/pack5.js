// Pack 5 — portages ligne à ligne d'Olive, Hammer, SuperKnight et Linea.
// Notes d'adaptation :
//  - Hammer : le CLICK par tête (MouseEvent sur les enfants $t0-17 du fond)
//    devient un hit-test rectangulaire autour du trou cliqué ;
//  - SuperKnight : jeu pix.* (spritesheet games_sheet.png, moteur de la carte
//    du monde) — les sprites/particules sont avancés par le jeu lui-même ;
//  - Linea : le BitmapData de la traînée est émulé par un canvas basse
//    résolution (setPixel32/scroll/colorTransform) ; les points du blow()
//    sont dessinés directement dans la couleur (Col.setColor n'agit pas sur
//    un graphics).
import { Game, Cs, Num, random, Phys, Sprite, shuffle } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, FxFlash, FxBlink, FxVanish } from '../lib.js';
import { WGeom } from './pack4.js';
import { Gfx } from '../gfx.js';
import { Element as PixElement, Sprite as PixSprite, Part as PixPart } from '../pix.js';

// ===== Olive (id 35) : éviter les cure-dents =====
export class Olive extends Game {
  static GL = Cs.omch - 24;
  static BG_COEF = 0.5;
  static SPEED = 20;
  static OL_RAY = 10;
  init(dif) {
    this.gameTime = 100 + dif * 20;
    super.init(dif);
    this.startTimer = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('olive_bg', 0);

    // NAPPE
    const nappe = this.dm.attach('mcOliveNappe', Game.DP_SPRITE);

    // PIQUES
    this.pList = [];
    const m = Cs.omcw * (1 - Olive.BG_COEF) * 0.5;
    const max = 3 + Math.trunc(this.dif * 10);
    for (let i = 0; i < max; i++) {
      const mc = this.dm.attach('mcOlivePique', Game.DP_SPRITE);
      let to = 0;
      do {
        mc.x = m + Math.random() * (Cs.omcw - 2 * m);
        if (to++ === 200) {
          mc.parent.removeChild(mc);
          return;
        }
      } while (this.touchOther(mc));

      mc.y = Cs.omch;
      mc.t = i * this.dif * 3;
      mc.step = 0;
      mc.scaleX = Olive.BG_COEF;
      mc.scaleY = -Olive.BG_COEF;
      mc.stop();
      this.pList.push(mc);
    }

    this.dm.over(nappe);

    // OLIVE SHADE
    this.os = this.dm.attach('mcOliveShade', Game.DP_SPRITE);
    this.os.x = Cs.omcw * 0.5;
    this.os.y = Olive.GL;

    // OLIVE
    this.ol = this.dm.attach('mcOlive', Game.DP_SPRITE);
    this.ol.x = Cs.omcw * 0.5;
    this.ol.y = Olive.GL - 14;
    this.ol.stop();
  }
  update() {
    switch (this.step) {
      case 1:
        this.moveOlive();
        if (this.startTimer++ > 15) this.movePiques();
        break;
      case 2:
        this.movePiques();
        break;
    }
    super.update();
  }
  movePiques() {
    let flWin = true;
    for (const mc of this.pList) {
      switch (mc.step) {
        case 0:
          mc.t--;
          if (mc.t < 0) {
            mc.y -= Olive.SPEED * Olive.BG_COEF;
            if (mc.y < -100) {
              const mil = Cs.omcw * 0.5;
              mc.x = mil + (mc.x - mil) / Olive.BG_COEF;
              mc.scaleX = 1;
              mc.scaleY = 1;
              mc.step = 1;
              this.dm.over(mc);
            }
          }
          flWin = false;
          break;

        case 1:
          mc.y += Olive.SPEED;
          if (mc.y > Olive.GL) {
            mc.y = Olive.GL;
            mc.step = 2;
            mc.gotoAndStop('2');

            const dx = Math.abs(mc.x - this.ol.x);
            if (dx < Olive.OL_RAY) {
              mc.y += dx * 0.75;
              this.step = 2;
              this.ol.y += 4;
              this.ol.gotoAndPlay('2');
              this.setWin(false, 24);
              mc.gotoAndStop(3);
            } else {
              mc.rotation = 5 + Math.random() * 2;
            }
          }
          flWin = false;
          break;

        case 2:
          mc.rotation = -mc.rotation * 0.92;
          if (Math.abs(mc.rotation) > 2) flWin = false;
          break;
      }
    }
    if (flWin) this.setWin(true);
  }
  moveOlive() {
    const ol = this.ol;
    const ox = ol.x;
    const dx = this.getMousePos().x - ol.x;
    ol.x += dx * 0.15;
    ol.rotation = dx * 0.3;

    // RECAL
    const m = 1;
    for (const mc of this.pList) {
      if (mc.step === 2) {
        if (mc.x > ol.x - Olive.OL_RAY && mc.x - m < ox - Olive.OL_RAY) ol.x = mc.x + Olive.OL_RAY;
        if (mc.x < ol.x + Olive.OL_RAY && mc.x + m > ox + Olive.OL_RAY) ol.x = mc.x - Olive.OL_RAY;
      }
    }
    ol.x = Num.mm(Olive.OL_RAY, ol.x, Cs.omcw - Olive.OL_RAY);

    // SHADE
    this.os.x = ol.x;
  }
  touchOther(mc) {
    for (const mco of this.pList) if (Math.abs(mco.x - mc.x) < 5) return true;
    return false;
  }
  outOfTime() {
    this.setWin(true);
  }
  // l'anim d'écrasement de l'olive n'a pas son stop de timeline
  specialMaj() {
    if (this.ol.__playing && this.ol.currentFrame >= this.ol.totalFrames) this.ol.stop();
  }
}

// ===== Hammer (id 31) : éclater toutes les têtes qui dépassent =====
export class Hammer extends Game {
  init(dif) {
    this.gameTime = 320;
    super.init(dif);
    this.clicked = 0;
    this.cSpeed = 0.3;
    this.flReady = true;
    this.blastTimer = null;
    this.once = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('hammer_bg', 0);

    // HOLES
    this.hList = [];
    for (let i = 0; i < 18; i++) {
      const mc = this.bg['$t' + i];
      mc.h.visible = false;
      mc.b.visible = false;
      this.hList.push(mc);
    }

    // BADS
    this.bList = [];
    const max = 1 + Math.trunc(this.dif * 8);
    for (let i = 0; i < max; i++) {
      const b = { hole: null, t: null, frame: random(8) + 1 };
      this.findHole(b);
      this.bList.push(b);
    }

    // HAMMER
    this.hammer = this.newSprite('mcHammer');
    this.hammer.x = Cs.mcw * 0.5;
    this.hammer.y = Cs.mch * 0.5;
    this.hammer.updatePos();
  }
  specialMaj() {
    for (let i = this.once.length - 1; i >= 0; i--) {
      const mc = this.once[i];
      if (mc.currentFrame >= mc.totalFrames) {
        mc.stop();
        if (mc !== this.hammer.root) mc.visible = false;
        this.once.splice(i, 1);
      }
    }
  }
  update() {
    switch (this.step) {
      case 1: {
        if (this.flReady) {
          const mp = this.getMousePos();
          this.hammer.toward({ x: mp.x, y: mp.y }, 0.5, null);
        }

        // BADS
        for (const b of this.bList) {
          if (b.hole == null) continue;
          const bad = b.hole.b;
          if (bad != null && b.t != null) {
            if (bad.y > 0) {
              bad.y *= this.cSpeed;
              if (bad.y < 1) bad.y = 0;
            } else {
              if (b.t > 0) {
                b.t--;
              } else {
                b.t = null;
              }
            }
          } else {
            bad.y += (20 + this.dif * 20);
            if (bad.y > 100) {
              this.freeHole(b);
              this.findHole(b);
            }
          }
        }
        break;
      }
    }
    if (this.blastTimer != null && this.blastTimer-- < 0) {
      this.blastTimer = null;
      this.readyToBlast();
    }
    super.update();
  }
  findHole(b) {
    const n = random(this.hList.length);
    const hole = this.hList[n];
    this.hList.splice(n, 1);
    const bad = hole.b;
    bad.visible = true;
    bad.y = 100;
    bad.gotoAndStop(b.frame);

    b.hole = hole;
    b.t = random(Math.round(15 + (80 * (1 - this.dif))));
  }
  // le CLICK par tête devient un hit-test autour des trous occupés
  onClick() {
    this.clicked++;
    if (this.step !== 1 || !this.flReady) return;
    const mp = this.getMousePos();
    // coordonnées « anciennes » (zoomOld) : les trous vivent dans le bg
    const c = Cs.omcw / Cs.mcw;
    const mx = mp.x, my = mp.y;
    for (const b of this.bList) {
      if (b.hole == null || b.t == null) continue;
      const h = b.hole;
      if (Math.abs(mx - h.x) < 16 && my > h.y - 24 && my < h.y + 12) {
        this.catchBad(b);
        return;
      }
    }
  }
  freeHole(b) {
    const bad = b.hole.b;
    bad.visible = false;
    this.hList.push(b.hole);
    b.hole = null;
  }
  catchBad(b) {
    if (this.flReady) {
      // HAMMER
      this.flReady = false;
      this.hammer.x = b.hole.x;
      this.hammer.y = b.hole.y;
      this.hammer.root.visible = false;

      b.hole.h.gotoAndPlay('2');
      b.hole.h.visible = true;
      this.once.push(b.hole.h);

      this.freeHole(b);

      const i = this.bList.indexOf(b);
      if (i >= 0) this.bList.splice(i, 1);
      if (this.bList.length === 0) {
        this.setWin(true, 10);
      }

      this.blastTimer = 8;
    }
  }
  readyToBlast() {
    if (this.win != null) return;
    this.flReady = true;
    this.hammer.root.visible = true;
    this.hammer.root.gotoAndPlay('2');
    this.once.push(this.hammer.root);
  }
}

// ===== SuperKnight (id 57) : repousser les orcs =====
export class SuperKnight extends Game {
  static BASE_SPAWN = 30;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);

    // X2
    this.box.scaleX = this.box.scaleY = 2;

    // BG
    this.bg = new SP();
    this.bg.graphics.beginFill(0x555555);
    this.bg.graphics.drawRect(0, 0, Cs.mcw, Cs.mch);
    this.dm.add(this.bg, 0);

    const fr = Gfx.games.get(0, 'knight_tile');
    const g = document.createElement('canvas');
    g.width = Math.trunc(Cs.mcw * 0.5);
    g.height = Math.trunc(Cs.mch * 0.5);
    const gc = g.getContext('2d');
    gc.fillStyle = '#846131';
    gc.fillRect(0, 0, g.width, g.height);
    const max = 13;
    const path = 6;
    const a = [];
    for (let x = 0; x < max; x++) for (let y = 0; y < max; y++) {
      if (Math.abs(x - path) <= 1 || Math.abs(y - path) <= 1) fr.drawAt(gc, x * 16 - 3, y * 16 - 2);
      else a.push({ x, y });
    }
    shuffle(a);
    for (let i = 0; i < 32; i++) {
      const p = a.pop();
      switch (random(2)) {
        case 0: {
          const f = Gfx.games.get(random(3), 'knight_holes');
          f.drawAt(gc, p.x * 16 + random(8), p.y * 16 + random(8));
          break;
        }
        case 1: {
          const f = Gfx.games.get(4 + random(4), 'knight_holes');
          f.drawAt(gc, p.x * 16 + random(12), p.y * 16 + random(12));
          break;
        }
      }
    }
    const ground = new DObj();
    ground.draw = (ctx) => ctx.drawImage(g, 0, 0);
    this.dm.add(ground, 0);

    this.cex = Math.trunc(Cs.mcw * 0.25);
    this.cey = Math.trunc(Cs.mcw * 0.25);

    // KNIGHT
    this.knight = new PixElement();
    this.knight.drawFrame(Gfx.games.get(0, 'super_knight'));
    this.dm.add(this.knight, 1);
    this.knight.x = this.cex;
    this.knight.y = this.cey;

    this.strike = 0;
    this.timer = 0;
    this.speed = 0.5 + dif * 3;
    this.orcs = [];
    this.parts = [];
    this.chief = null;
    this.di = 0;
    this.step = 1;

    for (let i = 0; i < 3; i++) this.spawn(i);
    this.update();
  }
  update() {
    super.update();

    // les pix.Sprite/Part de CE jeu avancent ici (une seule fois par tick :
    // ils sont retirés de PixSprite.all, sinon Player.update les avancerait
    // une seconde fois — anims/particules ×2)
    for (const o of this.orcs) o.sp.update();
    for (let i = this.parts.length - 1; i >= 0; i--) {
      this.parts[i].update();
      if (this.parts[i].parent == null) this.parts.splice(i, 1);
    }

    switch (this.step) {
      case 1: {
        this.majKnight();

        // ORCS
        if (this.timer-- <= 0) this.spawn();
        const a = this.orcs.slice();
        for (const o of a) {
          o.dist -= this.speed;
          const d = Cs.DIR[o.di];
          o.sp.x = this.cex - d[0] * o.dist;
          o.sp.y = this.cey - d[1] * o.dist;
          SuperKnight.pxx(o.sp);
          if (o.dist < 18 && this.strike > 0 && this.di === (o.di + 2) % 4) {
            this.orcs.splice(this.orcs.indexOf(o), 1);
            o.sp.anim = null;
            o.sp.drawFrame(Gfx.games.get(0, 'orc_die'));
            const e = new FxBlink(o.sp, 12, 4, 4);
            e.onFinish = () => o.sp.kill();
          }
          if (o.dist < 8) {
            this.chief = o;
            this.setDir(this.chief, 0);
            this.explodeArmor();
            this.step++;
          }
        }
        if (this.step === 2) {
          for (const o of this.orcs) {
            o.di = -1;
            if (o.sp.anim) o.sp.anim.play(0);
          }
        }
        break;
      }
      case 2:
        this.timer++;
        if (this.timer === 12) {
          this.knight.visible = false;
          this.chief.di = -1;
          this.setDir(this.chief, 0);
          this.step++;
        }
        break;

      case 3: {
        for (const o of this.orcs) {
          let ang = 0.25;
          let sp = this.speed * 2;
          if (o === this.chief) {
            sp *= 0.75;
          } else {
            const dx = this.chief.sp.x - o.sp.x;
            const dy = this.chief.sp.y - o.sp.y;
            ang = Math.atan2(dy, dx);
          }
          o.sp.x += Math.cos(ang) * sp;
          o.sp.y += Math.sin(ang) * sp;
          SuperKnight.pxx(o.sp);
          this.setDir(o, Cs.getAngleDir(ang));
        }

        for (const o of this.orcs) {
          for (const o2 of this.orcs) {
            if (o === o2) continue;
            const dx = o.sp.x - o2.sp.x;
            const dy = o.sp.y - o2.sp.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const d = 12 - dist;
            if (d > 0) {
              const ang = Math.atan2(dy, dx);
              const ca = Math.cos(ang) * d * 0.5;
              const sa = Math.sin(ang) * d * 0.5;
              o.sp.x += ca;
              o.sp.y += sa;
              o2.sp.x -= ca;
              o2.sp.y -= sa;
              SuperKnight.pxx(o.sp);
              SuperKnight.pxx(o2.sp);
            }
          }
        }
        break;
      }
    }

    this.dm.ysort(1);
  }
  outOfTime() {
    this.setWin(true);
  }
  // pix.Element.pxx : position arrondie au pixel
  static pxx(sp) { sp.x = Math.round(sp.x); sp.y = Math.round(sp.y); }
  // sprite pix piloté par le jeu seul (retiré du registre global)
  static own(sp) {
    const i = PixSprite.all.indexOf(sp);
    if (i >= 0) PixSprite.all.splice(i, 1);
    return sp;
  }
  majKnight() {
    if (this.strike === 0) {
      const mp = this.getMousePos();
      const dx = mp.x - Cs.mcw * 0.25;
      const dy = mp.y - Cs.mch * 0.25;
      this.di = Cs.getAngleDir(Math.atan2(dy, dx));
      if (this.click) this.strike = Math.trunc(20 / this.speed);
    } else {
      this.strike--;
    }

    let fr = this.di;
    if (this.strike > 0) fr += 4;
    this.knight.drawFrame(Gfx.games.get(fr, 'super_knight'));
  }
  spawn(adv = 0) {
    const sp = SuperKnight.own(new PixSprite());
    this.dm.add(sp, 1);

    const o = { sp, di: -1, dist: 120.0 };
    this.setDir(o, random(4));
    this.orcs.push(o);
    this.timer = Math.trunc(SuperKnight.BASE_SPAWN / this.speed);
    o.dist -= adv * this.timer * this.speed;
  }
  explodeArmor() {
    this.setWin(false, 48);
    this.strike = 0;
    this.timer = 0;
    this.knight.drawFrame(Gfx.games.get(0, 'knight_naked'));

    const ec = 5;
    for (let i = 0; i < 7; i++) {
      const p = SuperKnight.own(new PixPart());
      p.drawFrame(Gfx.games.get(i, 'knight_armor'));
      p.setPos(this.knight.x + random(ec * 2) - ec, this.knight.y + random(ec * 2) - ec);
      p.weight = 0.1 + Math.random() * 0.1;
      p.vy = -(0.5 + Math.random() * 2);
      p.vx = (Math.random() - 0.5) * 2;
      p.frict = 0.95;
      p.setGround(this.knight.y + 4 + random(6), 0.8, 0.5);
      this.dm.add(p, 1);
      this.parts.push(p);
    }
  }
  setDir(orc, di) {
    if (orc.di === di) return;
    orc.di = di;
    let anim = ['orc_side', 'orc_front', 'orc_side', 'orc_back'][di];
    if (orc === this.chief && !this.knight.visible) anim = 'orc_carry';
    orc.sp.setAnim(Gfx.games.getAnim(anim));
    orc.sp.scaleX = (orc.di === 2) ? -1 : 1;
  }
}

// ===== Linea (id 86) : franchir la ligne d'arrivée =====

// BitmapData minimal pour la traînée : setPixel32 / scroll / colorTransform
class LineaPlane extends DObj {
  constructor(w, h) {
    super();
    this.w = w;
    this.h = h;
    this.cv = document.createElement('canvas');
    this.cv.width = w;
    this.cv.height = h;
    this.ctx = this.cv.getContext('2d');
    this.im = this.ctx.createImageData(w, h);
  }
  setPixel32(x, y, col) {
    x = Math.trunc(x); y = Math.trunc(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    const d = this.im.data;
    d[i] = (col >> 16) & 0xFF;
    d[i + 1] = (col >> 8) & 0xFF;
    d[i + 2] = col & 0xFF;
    d[i + 3] = (col >>> 24) & 0xFF;
  }
  scroll(dx) {
    const d = this.im.data;
    if (dx < 0) {
      const s = -dx * 4;
      for (let y = 0; y < this.h; y++) {
        const o = y * this.w * 4;
        d.copyWithin(o, o + s, o + this.w * 4);
        d.fill(0, o + this.w * 4 - s, o + this.w * 4);
      }
    }
  }
  colorTransform(mult, alphaOffset) {
    const d = this.im.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.trunc(d[i] * mult);
      d[i + 1] = Math.trunc(d[i + 1] * mult);
      d[i + 2] = Math.trunc(d[i + 2] * mult);
      const a = d[i + 3] + alphaOffset;
      d[i + 3] = a > 255 ? 255 : a;
    }
  }
  draw(ctx) {
    this.ctx.putImageData(this.im, 0, 0);
    ctx.drawImage(this.cv, 0, 0);
  }
}

const DOTCOLORS = [
  [0x7DC622, 0x00AABD, 0xF3C200, 0xE20078],
  [0xF5D300, 0x2CB431, 0x9681B7, 0xCF0226],
  [0xBFB1D3, 0xBBDB88, 0xF9F400, 0xBF0222],
  [0xBBDB88, 0xF5D300, 0xF1AF00, 0xCF0226],
  [0x00B1AE, 0x5EBD47, 0xD45521, 0xFEF886],
  [0x70C7D4, 0xFFD572, 0xFA7236, 0xCDD00A],
  [0xDC97A1, 0xC56B23, 0xA11135, 0xA32F75],
];
const OBJECTCOLORS = DOTCOLORS.map(a => [...a, 0xFFFFFF]);

export class Linea extends Game {
  init(dif) {
    this.gameTime = 240;
    super.init(dif);
    this.camper = 0;

    // SCROLLER (fond défilant mcLineaBg)
    this.layerTiles = [];
    this.layerMargin = 0;

    // DOTTER (traînée pixel)
    const dotRoot = this.dm.empty(1);
    this.plane = new LineaPlane(Cs.mcw, Cs.mch);
    dotRoot.addChild(this.plane);
    this.sinct = 0;
    // Linea.hx : new Dotter(root, 400, 400, 0, 0, Std.int(Cs.mch/2), 5) → startPos=200,
    // startAim=5 (la ligne devient pilotable dès x>=5, ~6 ticks ; pas width/6=66)
    this.startAim = 5;
    this.dots = [];
    this.uid = 0;

    this.scroll = Math.ceil(dif * 2 + 5);
    this.theme = 0;   // Haxe : int non initialisé = 0 (theme est réaffecté plus bas)
    this.addDot(this.getRandomColor(true));
    this.objects = [];
    this.baseCount = 8 - Math.trunc(2 * dif);
    this.count = this.baseCount;
    this.finish = this.dm.attach('mcLineaFinish', 1);
    this.finish.gotoAndStop(1);
    this.finish.y = Cs.mcw / 2;
    this.frontier = Math.min(Cs.mcw / 2 + dif * (Cs.mcw / 3) - 10, Cs.mcw - this.finish.width);
    this.finish.x = this.frontier;
    this.theme = random(DOTCOLORS.length);
    this.line = this.dm.empty(1);
    this.line.graphics.lineStyle(1, this.getRandomColor(true), 0.7);
    this.line.graphics.moveTo(this.frontier, 0);
    this.line.graphics.lineTo(this.frontier, Cs.mch);
    this.line.filters = [{ type: 'glow', color: 0xFFFFFF, alpha: 1, blur: 2, strength: 1 }];
    this.arma = false;
    this.step = 1;
    this.gameOver = 10;
    this.xSpeed = 0;
    this.ySpeed = 0;

    this.addScrollTile(0);
  }
  // --- Scroller (une couche mcLineaBg) ---
  addScrollTile(x) {
    const m = this.dm.attach('mcLineaBg', 1);
    this.dm.under(m);
    m.x = x;
    if (!this.gotInfo) {
      const h = m.height;
      this.layerMargin = Math.abs(h - Cs.mch) / 2;
      this.gotInfo = true;
    }
    m.y = -this.layerMargin;
    m.created = false;
    this.layerTiles.push(m);
  }
  scrollerUpdate(xSpeed, xMod) {
    for (const s of this.layerTiles.slice()) {
      if (s.x <= 0 && !s.created) {
        this.addScrollTile(s.x + s.width);
        s.created = true;
      }
      if (s.x + s.width <= 0) {
        this.layerTiles.splice(this.layerTiles.indexOf(s), 1);
        s.parent.removeChild(s);
      }
      s.x -= xSpeed + ((xMod < 0 && Math.abs(xMod) > xSpeed) ? 0 : xMod);
    }
  }
  // --- Dotter (une seule ligne dans cette version du jeu) ---
  addDot(color) {
    const dot = {
      x: 0, y: Math.trunc(Cs.mch / 2), color, color32: 0xFFFFFFFF | 0,
      a: 0, idx: 0, uid: this.uid++,
      started: false, ready: false, stopped: false, merged: false,
    };
    this.plane.setPixel32(0, dot.y, dot.color32);
    this.dots.push(dot);
  }
  getFirst() { return this.dots[0]; }
  removeDot(uid) {
    for (const d of this.dots.slice()) if (d.uid === uid) this.dots.splice(this.dots.indexOf(d), 1);
  }
  dotterUpdate(sx, scr) {
    this.plane.scroll(-scr);
    this.sinct += 5;
    const varsin = 0.5 * WGeom.sin(this.sinct);
    this.plane.colorTransform(0.98 + varsin / 50, 128);

    for (const dot of this.dots) {
      if (!dot.started) {
        if (dot.x < this.startAim) {
          this.moveDot(dot, sx, 0, scr);
          continue;
        }
        dot.started = true;
        dot.ready = true;
        this.moveDot(dot, 0, 0, scr);
        continue;
      }
      if (dot.stopped) {
        this.moveDot(dot, 0, 0, scr);
        continue;
      }
      // bornes verticales (marge 0 dans cette version)
      let dy = 0;
      const yMargin = 0, mt = 1;
      if ((dot.y <= yMargin + mt && this.ySpeed > 0)
        || (dot.y >= Cs.mch - yMargin - mt && this.ySpeed < 0)
        || (dot.y < Cs.mch - yMargin - mt && dot.y > yMargin)) {
        dy = this.ySpeed;
      }
      let dx = 0;
      if ((dot.x <= 0 && this.xSpeed > 0)
        || (dot.x >= Cs.mch && this.xSpeed < 0)
        || (dot.x > 0 && dot.x < Cs.mch)) {
        dx = this.xSpeed;
      }
      this.moveDot(dot, dx, dy, scr);
    }
  }
  moveDot(dot, dx, dy, scr) {
    const x = dot.x, y = dot.y;
    const col = dot.ready ? dot.color32 : 0x60888888;

    if (dy === 0) {
      for (let i = 0; i < scr + dx; i++) this.plane.setPixel32(x + i, y, col);
      dot.x += dx;
      return;
    }
    const x1 = x + scr;
    const y1 = y + dy;
    this.plane.setPixel32(x, y, col);
    // WGeom.drawBitmapLine (Bresenham)
    let x0 = x, y0 = y, ddy = y1 - y0, ddx = x1 - x0, stepx, stepy;
    if (ddy < 0) { ddy = -ddy; stepy = -1; } else stepy = 1;
    if (ddx < 0) { ddx = -ddx; stepx = -1; } else stepx = 1;
    ddy <<= 1; ddx <<= 1;
    this.plane.setPixel32(x0, y0, col);
    if (ddx > ddy) {
      let fraction = ddy - (ddx >> 1);
      while (x0 !== x1) {
        if (fraction >= 0) { y0 += stepy; fraction -= ddx; }
        x0 += stepx;
        fraction += ddy;
        this.plane.setPixel32(x0, y0, col);
      }
    } else {
      let fraction = ddx - (ddy >> 1);
      while (y0 !== y1) {
        if (fraction >= 0) { x0 += stepx; fraction -= ddy; }
        y0 += stepy;
        fraction += ddx;
        this.plane.setPixel32(x0, y0, col);
      }
    }
    if (dy > 0) {
      this.plane.setPixel32(x + 2, y + 1, col);
      this.plane.setPixel32(x + 3, y + 1, col);
      this.plane.setPixel32(x + 2, y + 2, 0x60000000);
    }
    dot.y += dy;
  }
  // --- Jeu ---
  update() {
    switch (this.step) {
      case 1: {
        this.scrollObjects();
        const first = this.getFirst();
        const pos = this.getMousePos();
        let dy = 0;
        if (first != null) dy = Math.trunc((pos.y - first.y) / 5);
        if (dy === 0) this.camper++;
        const dx = 3;
        this.xSpeed = dx;
        this.ySpeed = dy;
        this.scrollerUpdate(1, 1);
        this.dotterUpdate(1, 1);
        break;
      }
      case 2:
        if (this.gameOver-- < 0) this.setWin(false, 4);
        break;
    }
    super.update();
  }
  scrollObjects() {
    if (this.camper > 30) this.addObject();
    if (this.objects.length <= 0) this.addObject();
    if (this.count-- < 0) {
      this.count = this.baseCount;
      this.addObject();
    }

    const first = this.getFirst();
    if (first.x > this.frontier) {
      this.setWin(true, 15);
      if (!this.arma) {
        new FxFlash(this.line);
        this.finish.gotoAndStop(2);
        this.arma = true;
      }
      while (this.objects.length > 0) {
        const obj = this.objects.pop();
        new FxVanish(obj, 10 + random(8));
      }
      return;
    }

    for (const p of this.objects.slice()) {
      if (p == null) {
        this.objects.splice(this.objects.indexOf(p), 1);
        continue;
      }
      if (!p.stopped) {
        p.x -= (this.scroll + p.vscroll);
      }
      // disparition des blocks
      if (p.x + p.width < 0) {
        p.parent.removeChild(p);
        this.objects.splice(this.objects.indexOf(p), 1);
        continue;
      }
      if ((p.x - first.x) <= 1 && first.x <= p.x + p.width) {
        if (this.hit(p, first.x, first.y)) {
          this.fxShake(3);
          new FxFlash(p);
          this.removeDot(first.uid);
          this.step = 2;
          this.blow(first.x, first.y, 0xFFFFFF);
          p.stopped = true;
        }
      }
    }
  }
  blow(x, y, color, max = 15) {
    const r = 2;
    const a = 360 / max;
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < max; i++) {
        const o = this.dm.empty(3);
        const col = this.getRandomColor();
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
  getRandomColor(o = false) {
    if (!o) return OBJECTCOLORS[this.theme][random(4)];
    return DOTCOLORS[this.theme][random(4)];
  }
  hit(mc, x, y) {
    if (x < mc.x) return false;
    if (x > mc.x + mc.width) return false;
    return y >= mc.y && y <= mc.y + mc.height;
  }
  addObject() {
    const o = this.dm.attach('mcLineaSquare', 1);
    o.x = Cs.mcw - 3;
    o.vscroll = 0;
    if (this.camper > 30) {
      const y = this.getFirst().y;
      o.y = y - o.height / 2;
      o.vscroll = 1.5;
      this.camper = 0;
    } else {
      const cdif = random(Math.trunc(this.scroll * 10)) * (random(2) === 0 ? 1 : -1);
      o.scaleX = o.scaleY = 1 + cdif * 0.01;
      o.vscroll += cdif / 20;
      o.y = random(Cs.mch);
    }
    const col = this.getRandomColor();
    Col.setColor(o, col);
    o.color = col;
    o.stopped = false;
    this.objects.push(o);
  }
  outOfTime() {
    this.setWin(false);
    this.step = 2;
  }
}
