// Pack 9 — portages ligne à ligne de RainbowCircle, Intruder et CarCrash
// (McRainBall/RainbowCircleBg/FxRainbowSpark dans games3, Intruder sur le
// sheet pix games, Car* dans hiko).
// Notes d'adaptation :
//  - le plasma de RainbowCircle (BitmapData 0.2× à fondu alpha) est un canvas
//    accumulé avec destination-out ;
//  - les CLICK par balle/carte deviennent des hit-tests ;
//  - hiko est rebuildé avec --nostrip sélectif pour exposer c2 (jauge) et
//    sub (bras) de CarCrash.
import { Game, Cs, Num, random, Phys, Sprite, shuffle } from '../game.js';
import { Clip, Stage, DObj, SP, TextField, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash, FxBlink, FxVanish } from '../lib.js';
import { Gfx } from '../gfx.js';
import { Element as PixElement, Part as PixPart } from '../pix.js';

// ===== RainbowCircle (id 52) : remettre les couleurs dans l'ordre =====

// BitmapData 0.2× des traînées, fondu alpha -10/frame
class PlasmaPlane extends DObj {
  constructor(scale) {
    super();
    this.pscale = scale;
    this.cv = document.createElement('canvas');
    this.cv.width = Math.trunc(Cs.mcw * scale);
    this.cv.height = Math.trunc(Cs.mch * scale);
    this.ctx = this.cv.getContext('2d');
    this.scaleX = this.scaleY = 1 / scale;
    this.segs = [];
  }
  addSeg(x0, y0, x1, y1, col) {
    this.segs.push([x0, y0, x1, y1, col]);
  }
  refresh() {
    const c = this.ctx;
    // colorTransform alpha -10
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = 'rgba(0,0,0,0.04)';
    c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.globalCompositeOperation = 'source-over';
    c.save();
    c.scale(this.pscale, this.pscale);
    c.lineWidth = 38;
    c.lineCap = 'round';
    for (const [x0, y0, x1, y1, col] of this.segs) {
      c.strokeStyle = `rgb(${(col >> 16) & 255},${(col >> 8) & 255},${col & 255})`;
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
    c.restore();
    this.segs.length = 0;
  }
  draw(ctx) {
    ctx.drawImage(this.cv, 0, 0);
  }
}

class RCBall extends DObj {
  static CX = 200;
  static CY = 200;
  constructor(cid, game) {
    super();
    this.cid = cid;
    this.a = 0;
    this.sa = 0;
    this.ta = 0;
    this.h = 0;
    this.swap = false;
    this.ox = null;
    this.oy = 0;
    this.skin = new Clip(Stage.lib, 'McRainBall');
    this.addChild(this.skin);
    this.color = Col.getRainbow2(cid / game.ballMax);
    Col.setColor(this.skin.skin, this.color);
  }
  setPos(an, ray, plasma, game) {
    ray += this.h;
    this.x = RCBall.CX + Math.cos(an) * ray;
    this.y = RCBall.CY + Math.sin(an) * ray;

    if (plasma != null && this.ox != null && (this.swap || game.win)) {
      plasma.addSeg(this.ox, this.oy, this.x, this.y, this.color);
    }
    this.ox = this.x;
    this.oy = this.y;
  }
  light() {
    Filt.glow(this, 4, 8, 0xFFFFFF);
    Filt.glow(this, 12, 1, 0xFFFFFF);
  }
  unlight() {
    this.filters = [];
  }
}

export class RainbowCircle extends Game {
  static BALL_SPACE = 20;
  static SWAP_SPEED = 0.1;
  static PLASMA_SCALE = 0.2;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.ballMax = 5 + Math.round(Math.pow(dif, 1.5) * 8);

    this.turn = 0.2;

    const ballDiam = 38 + RainbowCircle.BALL_SPACE;
    const circ = ballDiam * this.ballMax;
    this.baseRay = circ / 6.28;

    // BG
    const bg = this.dm.attach('RainbowCircleBg', 0);

    // PLASMA (sous les balles, comme l'original)
    this.plasma = new PlasmaPlane(RainbowCircle.PLASMA_SCALE);
    this.dm.add(this.plasma, 0);

    // CIRCLES
    this.balls = [];
    const a = [];
    for (let id = 0; id < this.ballMax; id++) a.push((id / this.ballMax) * 6.28);
    shuffle(a);
    for (let id = 0; id < this.ballMax; id++) {
      const mc = new RCBall(id, this);
      this.dm.add(mc, 1);
      mc.a = a[id];
      this.balls.push(mc);
    }

    this.dec = 0;
    this.swap = [];
    this.coef = 0;
    this.swapSpeed = 0;
    this.balls.sort((x, y) => x.a < y.a ? -1 : 1);
    for (const b of this.balls) b.setPos(b.a, this.baseRay, null, this);
  }
  update() {
    this.dec = (this.dec + this.turn) % 628;

    // SWAP
    if (this.swap.length === 2) {
      this.coef = Math.min(this.coef + this.swapSpeed, 1);
      const c = 0.5 - Math.cos(this.coef * 3.14) * 0.5;

      let sens = 1;
      for (const b of this.swap) {
        const height = 3 / this.swapSpeed;
        const da = Num.hMod(b.ta - b.sa, 3.14);
        b.a = b.sa + da * c;
        b.h = Math.sin(c * 3.14) * sens * height;
        sens = -sens;
      }
      if (this.coef === 1) {
        for (const b of this.swap) {
          b.swap = false;
          b.unlight();
        }
        this.swap = [];
        this.checkEnd();
      }
    }

    if (this.win) {
      this.turn += 0.025;
      this.turn *= 1.15;
      this.baseRay += 2;
      this.baseRay *= 1.03;
    }

    // POS
    for (const b of this.balls) b.setPos(b.a + this.dec * 0.01, this.baseRay, this.plasma, this);
    this.plasma.refresh();

    // SPARKS
    for (const ball of this.balls) {
      for (const nei of this.balls) {
        if (Math.abs(Num.hMod(nei.cid - ball.cid, this.balls.length * 0.5)) !== 1 && this.win == null) continue;
        const dx = ball.x - nei.x;
        const dy = ball.y - nei.y;
        if (Math.sqrt(dx * dx + dy * dy) < 64) this.spark(ball, nei);
      }
    }

    super.update();
  }
  checkEnd() {
    for (const b of this.balls) b.a = Num.hMod(b.a, Math.PI);
    this.balls.sort((x, y) => x.a < y.a ? -1 : 1);
    for (let i = 0; i < 2; i++) if (this.checkBallRange(i * 2 - 1)) {
      for (const b of this.balls) new FxFlash(b);
      this.setWin(true, 32);
    }
  }
  checkBallRange(sens) {
    let ref = this.balls[this.balls.length - 1].cid;
    for (const b of this.balls) {
      const dif = b.cid - ref;
      if (dif !== sens && Num.sMod(dif, this.ballMax - 1) !== 0) return false;
      ref = b.cid;
    }
    return true;
  }
  spark(a, b) {
    const p = new Phys(new Clip(Stage.lib, 'FxRainbowSpark'));
    this.dm.add(p.root, 0);
    p.x = a.x;
    p.y = a.y;
    p.timer = 10;
    Col.overlay(p.root, a.color);

    const ec = 9;
    p.x += (Math.random() * 2 - 1) * ec;
    p.y += (Math.random() * 2 - 1) * ec;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    p.vx = dx / p.timer;
    p.vy = dy / p.timer;
    p.updatePos();
  }
  // le CLICK par balle devient un hit-test de distance
  onClick() {
    const mp = this.getMousePos();
    for (const b of this.balls) {
      const dx = mp.x - b.x;
      const dy = mp.y - b.y;
      if (Math.sqrt(dx * dx + dy * dy) < 20) {
        this.clickBall(b);
        return;
      }
    }
  }
  clickBall(b) {
    if (b.swap || this.swap.length === 2 || this.win != null) return;
    this.swap.push(b);
    b.light();
    if (this.swap.length === 2) {
      this.coef = 0;
      this.swap[0].ta = this.swap[1].a;
      this.swap[1].ta = this.swap[0].a;
      this.swap[0].sa = this.swap[0].a;
      this.swap[1].sa = this.swap[1].a;
      for (const bb of this.swap) bb.swap = true;
      const da = Num.hMod(this.swap[0].a - this.swap[1].a, 3.14);
      this.swapSpeed = (RainbowCircle.SWAP_SPEED * (1 + this.dif * 0.5)) / Math.abs(da);
      this.swapSpeed = Math.min(0.15, this.swapSpeed);
    }
  }
}

// ===== Intruder (id 98) : retrouver l'intrus =====
export class Intruder extends Game {
  static XMAX = 5;
  static YMAX = 3;
  static CARD_MIN = 3;
  static CARD_TYPE_MAX = 45;
  init(dif) {
    this.gameTime = 500 - 100 * dif;
    super.init(dif);

    // X2
    this.box.scaleX = this.box.scaleY = 2;

    // BG
    this.bg = new DObj();
    for (let i = 0; i < 2; i++) {
      const el = new PixElement();
      el.x = i * 200;
      el.drawFrame(Gfx.games.get(0, 'horde_bg'), 0, 0);
      this.bg.addChild(el);
      if (i === 0) el.scaleY *= -1;
      el.rotation = 90;
    }
    this.dm.add(this.bg, 0);

    // ids
    this.ids = [];
    const max = Intruder.XMAX * Intruder.YMAX;
    const pos = [];
    this.types = [];
    for (let i = 0; i < Intruder.CARD_TYPE_MAX; i++) this.types.push(i);
    for (let i = 0; i < max; i++) {
      this.ids.push(-1);
      pos.push(i);
    }
    shuffle(pos);
    shuffle(this.types);
    const cmax = Intruder.CARD_MIN + Math.round((max - Intruder.CARD_MIN) * Math.min(Math.pow(dif, 1.5), 1));
    const cpos = [];
    for (let i = 0; i < cmax; i++) {
      const id = pos.pop();
      cpos.push(id);
      this.ids[id] = this.types.pop();
    }
    this.swapId = cpos[random(cpos.length)];

    this.timer = Math.trunc(this.gameTime * 0.3);
    this.prec = 0;
    this.clickable = false;
    this.parts = [];

    this.displayCards();
  }
  update() {
    switch (this.step) {
      case 1: // SEE
        if (this.timer-- === 0) this.lightOut();
        break;
      case 2: // VANISH
        this.timer--;
        Col.setPercentColor(this.bg, (1 - this.timer / 30) * 0.5, 0);
        if (this.timer === 0) this.initCounter();
        break;
      case 3: { // COUNT
        this.timer--;
        const n = Math.ceil(this.timer / 40);
        this.field.text = String(n);
        this.field.x = Math.trunc((Cs.mcw * 0.5 - this.field.textWidth * 2) * 0.25) * 2;
        this.field.y = Math.trunc((Cs.mch * 0.5 - this.field.textHeight * 2) * 0.25) * 2;
        if (this.timer === 0) this.lightIn();
        break;
      }
      case 4: // FIND
        break;
    }

    // (les pix.Part sont avancés par Player.update, comme dans Intruder.hx)
    super.update();
  }
  displayCards() {
    this.cards = [];
    let id = 0;
    for (let x = 0; x < Intruder.XMAX; x++) {
      for (let y = 0; y < Intruder.YMAX; y++) {
        const card = this.getCard(this.ids[id]);
        this.cards.push(card);
        card.x = 48 + x * 26;
        card.y = 74 + y * 28;
        id++;
      }
    }
  }
  getCard(n) {
    const card = new PixElement();
    card.drawFrame(Gfx.games.get(0, 'horde_card'));
    this.dm.add(card, 1);
    if (n >= 0) {
      const icon = new PixElement();
      icon.drawFrame(Gfx.games.get(n, 'horde_toys'));
      card.addChild(icon);
    }
    return card;
  }
  lightOut() {
    while (this.cards.length > 0) {
      const card = this.cards.pop();
      new FxVanish(card, Math.trunc((card.x + card.y) * 0.2) - 20, 5);
    }
    this.step++;
    this.timer = 30;
  }
  initCounter() {
    this.step++;
    this.field = new TextField();
    this.field.font = 'fv-upheaval';
    this.field.size = 20;
    this.field.textColor = 0xFFFFFF;
    this.field.width = 100;
    this.field.height = 30;
    this.field.scaleX = this.field.scaleY = 2;
    this.timer = Math.trunc(this.gameTime * 0.35);
    this.dm.add(this.field, 2);
  }
  lightIn() {
    this.step++;
    this.field.visible = false;
    this.prec = this.ids[this.swapId];
    this.ids[this.swapId] = this.types.pop();
    Col.setPercentColor(this.bg, 0, 0);
    this.displayCards();
    this.clickable = true;
  }
  // le CLICK par carte devient un hit-test (coords box ×2)
  onClick() {
    if (!this.clickable || this.win != null) return;
    const mx = this.box.mouseX;
    const my = this.box.mouseY;
    for (let id = 0; id < this.cards.length; id++) {
      const card = this.cards[id];
      if (this.ids[id] < 0) continue;
      if (Math.abs(mx - card.x) < 13 && Math.abs(my - card.y) < 14) {
        this.choose(card, id);
        return;
      }
    }
  }
  choose(card, id) {
    if (this.win != null) return;
    this.setWin(id === this.swapId, 30);

    if (this.win) {
      this.ids[this.swapId] = this.prec;
      // FX
      const max = 12;
      const cr = 8;
      for (let i = 0; i < max; i++) {
        const a = i / max * 6.28;
        const speed = 0.1 + Math.random() * 3;
        const p = new PixPart();
        p.setAnim(Gfx.fx.getAnim('spark_twinkle'));
        p.anim.gotoRandom();
        p.vx = Math.cos(a) * speed;
        p.vy = Math.sin(a) * speed;
        p.xx = card.x + p.vx * cr * 0.5;
        p.yy = card.y + p.vy * cr;
        p.timer = 10 + random(20);
        p.frict = 0.94;
        p.weight = 0.05 + Math.random() * 0.1;
        p.updatePos();
        this.dm.add(p, 3);
        this.parts.push(p);
      }
      while (this.cards.length > 0) this.cards.pop().kill();
      this.displayCards();

      new FxFlash(this.cards[this.swapId]);
    } else {
      let cid = 0;
      for (const c of this.cards) {
        c.alpha = 0.25;
        if (cid === this.swapId) {
          c.alpha = 1;
          const blink = this.getCard(this.prec);
          blink.x = c.x;
          blink.y = c.y;
          new FxBlink(blink, 1000, 6, 6);
        }
        cid++;
      }
      this.clickable = false;
    }
  }
}

// ===== CarCrash (id 99) : casser la voiture =====
export class CarCrash extends Game {
  init(dif) {
    this.gameTime = 300;
    super.init(dif);

    this.carBg = new Clip(Stage.lib, 'CarBg');
    this.dm.add(this.carBg, 0);

    this.car = new Clip(Stage.lib, 'Car');
    this.dm.add(this.car, 0);

    this.fighter = new Clip(Stage.lib, 'CarFighter');
    this.dm.add(this.fighter, 0);
    this.fighter.gotoAndStop('stand');

    this.maxLife = Math.trunc(50 + dif * 120);
    this.life = this.maxLife;

    this.degats = 9;
    this.timer = 0;
    this.car.c2.gotoAndStop(Math.trunc(this.life * this.car.c2.totalFrames / this.maxLife));
  }
  // Dans le fla, CarFighter place deux clips nommés « sub » à la même
  // profondeur : le bras au repos (TankaRespire2Windamorti, frames stand) et
  // le bras de frappe (TankaRespire2WindpunchLight, frames punch). L'atlas
  // porte les deux enfants (frames disjointes) ; le moteur expose sous
  // fighter.sub le dernier construit — celui de la frappe, le seul que le
  // code manipule (nextFrame/prevFrame/play). Flash recrée l'instance à
  // chaque passage sur « punch » : on la remet donc en lecture à la frame 1.
  update() {
    super.update();

    if (this.fighter.sub == null) return;

    switch (this.step) {
      case 1:
        if (this.click && this.win == null) {
          this.fighter.gotoAndStop('punch');
          this.fighter.sub.gotoAndPlay(1);
          this.timer = 0;
          this.step++;
        }
        break;

      case 2:
        if (this.click) this.fighter.sub.nextFrame();
        else this.fighter.sub.prevFrame();

        if (this.fighter.sub.currentFrame === 1) this.back();
        if (this.fighter.sub.currentFrame === 11) {
          this.car.play();
          this.life -= this.degats;
          this.step = 5;
          this.timer = 0;
          this.car.c2.gotoAndStop(Math.trunc(this.life * this.car.c2.totalFrames / this.maxLife));
          this.fighter.sub.play();
          if (this.car.c2.currentFrame === 1 && this.win == null) {
            // frame 1 de la jauge = épave : le clip explode qui n'y est posé
            // que là est instancié à cet instant dans Flash → on le relance
            if (this.car.c2._a1) this.car.c2._a1.gotoAndPlay(1);
            this.setWin(true, 24);
            this.fxShake(8, 0.75);
            this.fxExplode();
          } else {
            this.fxImpact();
          }
        }
        break;

      case 5:
        if (this.timer++ >= 8 && !this.click) this.back();
        break;
    }
  }
  back() {
    this.step = 1;
    this.fighter.gotoAndStop('stand');
  }
  fxImpact() {
    for (let i = 0; i < 9; i++) {
      const p = this.getPart();
      p.vx = 1 + Math.random() * 4;
      p.vy = -Math.random() * 5;
    }
  }
  fxExplode() {
    for (let i = 0; i < 64; i++) {
      const p = this.getPart();
      const speed = Math.random() * 8;
      p.vx *= speed;
      p.vy *= speed;
    }
  }
  getPart() {
    const r = { x: 183, y: 217, width: 95, height: 39 };

    const p = this.newPhys('PartCarCrash');
    p.x = r.x + Math.random() * r.width;
    p.y = r.y + Math.random() * r.height;
    p.root.gotoAndStop(random(4) + 1);
    p.weight = 0.25 + Math.random() * 0.25;
    p.vr = (Math.random() * 2 - 1) * 8;
    p.fr = 0.97;
    p.setScale(1 + Math.random());
    p.gy = 270 + Math.random() * 20;
    p.timer = 10 + random(50);
    p.groundCol = () => { p.vx *= 0.75; };

    const dx = r.x + r.width * 0.5 - p.x;
    const dy = r.y + r.height * 0.5 - p.y;
    const a = 3.14 + Math.atan2(dy, dx);

    p.vx = Math.cos(a);
    p.vy = Math.sin(a);

    return p;
  }
}
