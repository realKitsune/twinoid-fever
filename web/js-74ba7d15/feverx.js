// Portage de player/FeverX.hx : la console de poche du jeu. On y insère une
// cartouche ramassée sur les îles pour rejouer un mini-jeu seul, à la
// difficulté de son choix, et battre son record.
//
// Écarts assumés :
//  - les CLICK/ROLL_OVER posés sur chaque cartouche et chaque bouton
//    deviennent des hit-tests sur leurs boites ;
//  - le masque de l'écran (Sprite.mask) devient un clip rectangulaire ;
//  - le fondu entre deux parties (BitmapData redessiné à l'échelle) est rendu
//    par une mise à l'échelle du canvas, sans la bascule 40×40 de l'original
//    qui n'était qu'une optimisation mémoire ;
//  - haxe.Timer.delay(2 s) devient un compteur de frames (80 à 40 fps).
import { DObj, SP, Clip, Stage, TextField, random } from './engine.js';
import { Element } from './pix.js';
import { Gfx } from './gfx.js';
import { Num, Col } from './lib.js';
import { Rand } from './rand.js';
import { Data, Lang } from './data.js';
import { W } from './island.js';
import { Player } from './player.js';

const MCW = 400;
const MCRH = 436;
const DISPLAY_TIME_LIMIT = 160;
const CARTRIDGE_HEIGHT = 100;

// mt.fx.Tween : déplacement amorti d'un objet vers une cible
class Tween {
  constructor(mc, tx, ty, speed = 0.15) {
    this.mc = mc;
    this.sx = mc.x; this.sy = mc.y;
    this.tx = tx; this.ty = ty;
    this.speed = speed;
    this.coef = 0;
    this.onFinish = null;
    this.dead = false;
  }
  update() {
    this.coef = Math.min(this.coef + this.speed, 1);
    // curveInOut : accélération puis décélération
    const c = 0.5 - Math.cos(this.coef * Math.PI) * 0.5;
    this.mc.x = this.sx + (this.tx - this.sx) * c;
    this.mc.y = this.sy + (this.ty - this.sy) * c;
    if (this.coef >= 1) {
      this.dead = true;
      if (this.onFinish) this.onFinish();
    }
  }
}

// barre du bas pendant une partie : chrono en 4 briques + palier atteint
class FVBar extends DObj {
  constructor() {
    super();
    this.scaleX = this.scaleY = 4;
    this.bricks = [];
    this.timerBox = new DObj();
    this.addChild(this.timerBox);
    for (let i = 0; i < 4; i++) {
      const el = new Element();
      el.x = i * 7;
      this.timerBox.addChild(el);
      this.bricks.push(el);
    }
    this.field = new TextField();
    this.field.size = 8;
    this.field.textColor = 0xFFFFFF;
    this.field.y = -1;
    this.field.visible = false;
    this.addChild(this.field);
  }
  setTemp(n) {
    this.field.text = String(n);
    this.field.visible = true;
    this.field.width = this.field.textWidth + 3;
    this.field.x = 100 - this.field.width;
  }
  displayTimer(t) {
    this.timerBox.visible = true;
    let k = t;
    for (let i = 0; i < 4; i++) {
      let fr = 2;
      if (k > 20) fr = 1;
      if (k > 40) fr = 0;
      k -= [40, 20, 0][fr];
      this.bricks[i].drawFrame(Gfx.mod.get(fr, 'timer_brick'), 0, 0);
    }
  }
  reset() { this.timerBox.visible = false; }
  hideTemp() { this.field.visible = false; }
}

// bouton de l'écran : libellé, survol (fondu ou flèche) et action
class FVBut extends DObj {
  static HH = 10;
  constructor(fx, str, color = 0, textColor = 0xFFFFFF) {
    super();
    this.fx = fx;
    this.color = color;
    this.textColor = textColor;
    this.rollOverType = 0;
    this.rollOverColor = null;
    this.action = null;
    this.arrow = null;
    this.over = false;

    this.field = new TextField();
    this.field.size = 8;
    this.field.textColor = textColor;
    this.field.text = str;
    this.field.y = -2;
    this.field.width = this.field.textWidth + 3;
    this.ww = this.field.width;
    this.hh = FVBut.HH;
    this.addChild(this.field);

    fx.buts.push(this);
    fx.pdm.addChild(this);
  }
  draw(ctx) {
    if (this.color == null) return;
    ctx.fillStyle = `rgb(${(this.color >> 16) & 255},${(this.color >> 8) & 255},${this.color & 255})`;
    ctx.fillRect(0, 0, this.ww, this.hh);
  }
  setAction(ac) { this.action = ac; }
  // le survol est testé par le parent (pas d'événement par objet)
  contient(mx, my) {
    return mx >= this.x && mx <= this.x + this.ww && my >= this.y && my <= this.y + this.hh;
  }
  setOver(fl) {
    if (this.over === fl) return;
    this.over = fl;
    if (this.rollOverColor != null) this.field.textColor = fl ? this.rollOverColor : this.textColor;
    if (this.rollOverType === 0) {
      this.alpha = fl ? 0.5 : 1;
    } else {
      if (this.arrow == null) {
        this.arrow = new Element();
        this.arrow.drawFrame(Gfx.mod.get('arrow'));
        this.arrow.x = -4;
        this.arrow.y = 6;
        this.addChild(this.arrow);
      }
      this.arrow.visible = fl;
    }
  }
  kill() {
    if (this.parent) this.parent.removeChild(this);
    const i = this.fx.buts.indexOf(this);
    if (i >= 0) this.fx.buts.splice(i, 1);
  }
}

export class FeverX extends Player {
  static me = null;

  constructor(carts) {
    super();
    FeverX.me = this;
    this.carts = carts;
    this.currentCart = null;
    this.mcCart = null;
    this.cartridges = [];
    this.buts = [];
    this.tweens = [];
    this.step = -1;
    this.coef = 0;
    this.temp = 0;
    this.timer = 0;
    this.cid = 0;
    this.click = null;
    this.page = null;
    this.pdm = null;
    this.bar = null;
    this.game = null;
    this.attente = 0;

    this.initInter();
    this.initSelector();

    this.__down = () => this.clickBg();
    Stage.addEventListener('mouseDown', this.__down);
  }

  // ===== interface : le boitier et son écran =====
  initInter() {
    this.bg = new SP();
    this.bg.graphics.beginFill(0);
    this.bg.graphics.drawRect(0, 0, MCW, MCRH);
    this.addChild(this.bg);

    this.console = new DObj();
    this.console.x = MCW * 0.5;
    this.console.y = MCRH * 0.5;
    this.addChild(this.console);

    const back = new Element();
    back.drawFrame(Gfx.mod.get('fever_x_back'));
    back.scaleX = back.scaleY = 2;
    back.y -= 168;
    this.console.addChild(back);

    const face = new Element();
    face.drawFrame(Gfx.mod.get('fever_x'));
    face.scaleX = face.scaleY = 2;
    this.console.addChild(face);

    this.ball = new Element();
    this.ball.drawFrame(Gfx.mod.get('fever_x_click'), 0, 0);
    this.ball.scaleX = this.ball.scaleY = 2;
    this.ball.x = -40;
    this.ball.y = 72;
    this.ball.visible = false;
    this.console.addChild(this.ball);

    this.screen = new DObj();
    this.screen.x = -100;
    this.screen.y = -148;
    this.screen.scaleX = this.screen.scaleY = 0.5;
    this.screenBg = new SP();
    this.screen.addChild(this.screenBg);
    this.sdm = new DObj();
    this.screen.addChild(this.sdm);
    // masque de l'écran : le clip est appliqué par le parent, donc exprimé
    // dans le repère de la console (l'écran y occupe 200×200 à sa position)
    this.screen.__clip = { x: this.screen.x, y: this.screen.y, w: 200, h: 200 };
    this.console.addChild(this.screen);

    this.console.y = MCRH + 168;      // la console entre par le bas
    this.setScreenBg(0x333333);
  }

  setScreenBg(color) {
    this.screenBg.graphics.clear();
    this.screenBg.graphics.beginFill(color);
    this.screenBg.graphics.drawRect(0, 0, 400, 400);
  }

  tween(mc, tx, ty, speed = 0.15, onFinish = null) {
    const t = new Tween(mc, tx, ty, speed);
    t.onFinish = onFinish;
    this.tweens.push(t);
    return t;
  }

  // ===== boucle =====
  update() {
    super.update();
    this.timer++;
    for (const t of this.tweens.slice()) {
      t.update();
      if (t.dead) this.tweens.splice(this.tweens.indexOf(t), 1);
    }
    if (this.attente > 0 && --this.attente === 0 && this.apresAttente) {
      const f = this.apresAttente;
      this.apresAttente = null;
      f();
    }
    this.majSurvol();

    switch (this.step) {
      case 11: break;                       // sélecteur, en attente
      case 12: {                            // défilement des cartouches
        this.coef = Math.min(this.coef + 0.15, 1);
        let c = 0.5 - Math.cos(this.coef * Math.PI) * 0.5;
        if (this.coef === 1) {
          this.cid = Math.trunc(Num.sMod(this.cid - this.sens, this.carts.length));
          this.paintCarts();
          c = 0;
          this.step = 11;
        }
        let id = 0;
        for (const o of this.cartridges) o.bg.x = this.getCartPos(id++ + c * this.sens);
        break;
      }
      case 13: {                            // insertion de la cartouche
        this.coef = Math.min(this.coef + 0.1, 1);
        const c = Math.pow(this.coef, 2);
        const cart = this.cartridges[2];
        cart.bg.x = this.tw.sx + (this.tw.tx - this.tw.sx) * c;
        cart.bg.y = this.tw.sy + (this.tw.ty - this.tw.sy) * c;
        for (let i = 0; i < 2; i++) {
          const co = this.cartridges[1 + i * 2];
          const sens = i * 2 - 1;
          co.bg.x = MCW * 0.5 + sens * (180 + c * 180);
        }
        if (this.coef === 1) {
          for (const ca of this.cartridges) {
            if (ca.bg === this.mcCart) continue;
            if (ca.bg.parent) ca.bg.parent.removeChild(ca.bg);
          }
          this.step = -1;
          this.tween(this.console, MCW * 0.5, MCW * 0.5 + 20, 0.15, () => this.reset());
        }
        break;
      }
      case 0:                               // allumage de l'écran
        this.coef = Math.min(this.coef + 0.025, 1);
        Col.setPercentColor(this.screen, Math.pow(this.coef, 2), 0xFFFFFF);
        if (this.coef === 1) {
          this.step++;
          this.coef = 0;
          this.logo = new Clip(Stage.lib, 'FeverLogo');
          this.logo.x = 200;
          this.logo.y = 200;
          this.logo.scaleX = this.logo.scaleY = 2;
          this.sdm.addChild(this.logo);
          Col.setPercentColor(this.screen, 0, 0);
          this.setScreenBg(0xFFFFFF);
        }
        break;
      case 1:
        this.coef = Math.min(this.coef + 0.01, 1);
        if (this.coef === 1) { this.coef = 0; this.step++; }
        break;
      case 2:
        this.coef = Math.min(this.coef + 0.09, 1);
        this.screen.colAdd = -Math.trunc(this.coef * 255);
        if (this.coef === 1) {
          if (this.logo && this.logo.parent) this.logo.parent.removeChild(this.logo);
          this.displayTitleScreen();
        }
        break;
      case 3: break;                        // écran titre
      case 4:                               // partie en cours
        if (this.game) {
          if (this.game.gameTime < DISPLAY_TIME_LIMIT) this.bar.displayTimer(this.game.gameTime);
          this.ball.visible = this.game.click;
          this.game.update();
        }
        break;
      case 5: this.updateFader(); break;
    }
  }

  majSurvol() {
    if (this.page == null || this.buts.length === 0) return;
    // coordonnées souris dans le repère de la page (console → écran → page)
    const p = this.page.globalToLocal(Stage.mx, Stage.my);
    for (const b of this.buts) b.setOver(b.action != null && b.contient(p.x, p.y));
  }

  clickBg() {
    // un bouton survolé l'emporte sur l'action de fond
    for (const b of this.buts) {
      if (b.over && b.action) { b.action(); return; }
    }
    if (this.step === 11) {
      const mx = Stage.mx / 2;
      for (let i = 0; i < this.cartridges.length; i++) {
        const c = this.cartridges[i];
        if (Math.abs(mx - c.bg.x) > 40) continue;
        if (i === 2) this.selectCart();
        else if (i === 1 || i === 3) this.moveCart(2 - i);
        return;
      }
    }
    if (this.click) this.click();
  }

  // ===== sélecteur de cartouches =====
  reset() {
    this.step = 0;
    this.coef = 0;
    this.setScreenBg(0x333333);
    this.click = () => this.initSelector();
  }

  initSelector() {
    this.click = null;
    this.screenBg.graphics.clear();
    Col.setPercentColor(this.screen, 0, 0);
    this.screen.colAdd = 0;
    while (this.sdm.children.length > 0) this.sdm.removeChild(this.sdm.children[0]);
    this.page = null;
    this.pdm = null;
    while (this.buts.length > 0) this.buts.pop().kill();

    this.step = -1;
    this.tween(this.console, MCW * 0.5, 364, 0.15, () => this.initCartridges());
  }

  initCartridges() {
    if (this.mcCart != null) { this.removeCartridge(); return; }
    this.click = () => this.leave();
    this.step = 11;
    this.cid = 0;
    for (let id = 0; id < this.carts.length; id++)
      if (this.carts[id] === this.currentCart) { this.cid = id; break; }

    this.cartridges = [];
    const ray = 2;
    for (let dd = 0; dd < 2 * ray + 1; dd++) {
      const cart = new Element();
      cart.scaleX = cart.scaleY = 2;
      cart.drawFrame(Gfx.mod.get('cart'));
      cart.x = this.getCartPos(dd);
      cart.y = CARTRIDGE_HEIGHT;
      const art = gameIcon(0, 38);
      if (art) { art.x = -11; art.y = -31; art.alpha = 0.8; cart.addChild(art); }
      this.addChild(cart);
      this.cartridges.push({ bg: cart, art });
    }
    this.paintCarts();
  }

  removeCartridge() {
    this.step = -1;
    const mc = this.mcCart;
    this.tween(mc, this.getCartPos(2) - this.console.x, CARTRIDGE_HEIGHT - this.console.y, 0.15, () => {
      if (mc.parent) mc.parent.removeChild(mc);
      this.mcCart = null;
      this.initCartridges();
    });
  }

  getCartPos(dd) { return MCW * 0.5 + (dd - 2) * 180; }

  paintCarts() {
    for (let dd = 0; dd < 5; dd++) {
      const o = this.cartridges[dd];
      const id = Math.trunc(Num.sMod(this.cid + dd - 2, this.carts.length));
      if (o.art) o.art.setJeu(this.carts[id]._id);
    }
  }

  selectCart() {
    if (this.step !== 11) return;
    this.step = 13;
    this.coef = 0;
    this.currentCart = this.carts[this.cid];
    const cart = this.cartridges[2];
    if (cart.bg.parent) cart.bg.parent.removeChild(cart.bg);
    this.console.addChildAt(cart.bg, 0);
    cart.bg.x -= this.console.x;
    cart.bg.y -= this.console.y;
    this.tw = { sx: cart.bg.x, sy: cart.bg.y, tx: 0, ty: -116 };
    this.mcCart = cart.bg;
  }

  moveCart(sens) {
    if (this.step !== 11) return;
    this.sens = sens;
    this.coef = 0;
    this.step = 12;
  }

  // ===== pages de l'écran =====
  newPage() {
    this.step = 3;
    this.timer = 0;
    if (this.page != null) this.cleanPage();
    this.buts = [];
    this.page = new DObj();
    this.page.scaleX = this.page.scaleY = 4;
    this.sdm.addChild(this.page);
    this.pdm = this.page;
  }
  cleanPage() {
    if (this.page && this.page.parent) this.page.parent.removeChild(this.page);
    this.page = null;
    this.pdm = null;
    while (this.buts.length > 0) this.buts.pop().kill();
  }

  displayTitleScreen() {
    if (!this.havePlay()) { this.leave(); return; }
    this.click = () => this.initSelector();
    Col.setPercentColor(this.screen, 0, 0);
    this.screen.colAdd = 0;
    this.setScreenBg(0);

    this.newPage();
    this.setCartTitle(Data.DATA._games[this.currentCart._id]._name);

    const a = Lang.FEVER_X_LABELS || ['Jouer', 'Choisir le niveau'];
    for (let i = 0; i < 2; i++) {
      const but = new FVBut(this, a[i]);
      but.x = 36;
      but.y = 64 + i * 12;
      but.rollOverType = 1;
      but.setAction(i === 0 ? () => this.launchGame() : () => this.displayStage());
    }
  }

  setCartTitle(str) {
    const bg = new SP();
    bg.y = 8;
    bg.graphics.beginFill(0);
    bg.graphics.drawRect(0, 0, 100, 16);
    bg.graphics.beginFill(0xFFFFFF);
    bg.graphics.drawRect(0, 1, 100, 1);
    bg.graphics.drawRect(0, 14, 100, 1);
    this.pdm.addChild(bg);

    // dégradé de fond, teinté par une couleur tirée de l'id de la cartouche
    const seed = new Rand(this.currentCart._id * 1000);
    const col = Col.getRainbow(seed.rand());
    for (let i = 0; i < 2; i++) {
      const color = i === 0 ? Col.brighten(col, -100) : col;
      this.getGrad(color, 30 - i * 15);
    }

    const field = new TextField();
    field.size = 20;
    field.font = 'fv-upheaval';
    field.textColor = 0xFFFFFF;
    field.text = str;
    field.y = 4;
    field.width = field.textWidth + 3;
    field.x = (100 - field.width) * 0.5;
    this.pdm.addChild(field);
  }

  getGrad(color, ymax) {
    const grad = new DObj();
    this.pdm.addChildAt(grad, 0);
    for (let x = 0; x < 25; x++) {
      for (let y = 0; y < ymax; y++) {
        const c = y / ymax;
        let n = Math.trunc(c * 7) + random(3) - 1;
        n = Num.mm(0, n, 6);
        if (n < 6) {
          const p = new Element();
          p.drawFrame(Gfx.mod.get(n, 'gradient_blocks'), 0, 0);
          p.x = x * 4;
          p.y = y * 4;
          grad.addChild(p);
        }
      }
    }
    Col.setColor(grad, color);      // teinte pleine, comme Col.setColor d'origine
  }

  setTitle(str) {
    const field = new TextField();
    field.size = 8;
    field.textColor = 0xFFFFFF;
    field.text = str;
    field.y = 6;
    field.width = field.textWidth + 3;
    field.x = (100 - field.width) * 0.5;
    this.pdm.addChild(field);
    return field;
  }

  // choix du palier de difficulté : 20 crans de 5, seuls les atteints sont actifs
  displayStage() {
    this.newPage();
    this.setTitle(Lang.SELECT_STEP || 'niveau ?');
    const ec = 5;
    for (let i = 0; i < 20; i++) {
      const active = i * ec <= this.currentCart._lvl;
      let str = String(i * ec);
      while (str.length < 2) str = '0' + str;
      const but = new FVBut(this, str, 0, active ? 0xAAAAAA : 0x333333);
      but.x = 10 + (i % 5) * 16;
      but.y = 36 + Math.trunc(i / 5) * 14;
      if (active) {
        but.setAction(() => this.selectLevel(i));
        but.rollOverColor = 0xFFFFFF;
        but.rollOverType = -1;
      }
    }
  }
  selectLevel(id) {
    this.temp = id * 5;
    this.launchGame();
  }

  // ===== partie =====
  launchGame() {
    if (W.world != null) {
      W.world.send({ k: '_FeverXPlay' });
      W.inter.majStatus();
      W.world.screen.update();
    }
    this.click = null;
    this.cleanPage();

    this.bar = new FVBar();
    this.sdm.addChild(this.bar);

    this.newGame(this.currentCart._id);
    this.step = 4;
  }

  newGame(id) {
    this.dif = this.temp * 0.01;
    super.newGame(id);
    this.sdm.addChildAt(this.game, Math.max(0, this.sdm.children.length - 1));
    this.game.active = true;
  }

  initFader() {
    this.step = 5;
    this.coef = 0;
    this.game.visible = false;
    this.switchGame = true;
    this.timer = 0;
    this.updateFader();
  }
  updateFader() {
    if (this.timer % 2 !== 0) return;
    this.coef = Math.min(this.coef + 0.04, 1);
    if (this.coef > 0.5 && this.switchGame) {
      this.switchGame = false;
      if (this.game) this.game.kill();
      this.newGame(this.currentCart._id);
      this.game.visible = false;
      this.bar.reset();
      this.bar.setTemp(this.temp);
    }
    let c = Math.sin(this.coef * Math.PI);
    c = Math.pow(c, 0.5);
    const lim = 0.01;
    const sc = lim + (1 - c) * (1 - lim);
    if (this.game) {
      this.game.visible = true;
      this.game.scaleX = this.game.scaleY = sc;
      this.game.x = (400 - 400 * sc) * 0.5;
      this.game.y = (400 - 400 * sc) * 0.5;
    }
    if (this.coef === 1) {
      this.game.scaleX = this.game.scaleY = 1;
      this.game.x = this.game.y = 0;
      this.step = 4;
      this.bar.hideTemp();
    }
  }

  endGame() {
    if (!this.game.win) { this.gameOver(); return; }
    this.temp++;
    this.initFader();
  }

  gameOver() {
    this.game.kill();
    this.game = null;
    if (this.bar && this.bar.parent) this.bar.parent.removeChild(this.bar);
    this.bar = null;

    this.newPage();
    const field = this.setTitle('game over');
    field.y = 42;

    // record de la cartouche
    if (this.temp > this.currentCart._lvl) {
      this.currentCart._lvl = this.temp;
      if (W.world != null) W.world.send({ k: '_MajCartridge', cart: this.currentCart });
    }
    // haxe.Timer.delay(2 s) → 80 frames
    this.attente = 80;
    this.apresAttente = () => this.displayTitleScreen();
  }

  leave() {
    this.step = -1;
    this.click = null;
    this.tween(this.console, MCW * 0.5, MCRH + 168, 0.05, () => this.kill());
    for (const ca of this.cartridges) this.tween(ca.bg, ca.bg.x, -80, 0.15);
  }

  kill() {
    Stage.removeEventListener('mouseDown', this.__down);
    super.kill();
    if (W.world != null && W.world.leaveFeverX) W.world.leaveFeverX();
  }

  havePlay() {
    if (W.loader == null) return true;
    return W.loader.haveFeverXPlay ? W.loader.haveFeverXPlay()
      : (W.loader.havePlay() || (W.loader.data._rainbows > 0 && W.loader.have('ChromaX')));
  }
}

// vignette de mini-jeu (McGameIcon de com.swf), redimensionnée et re-cadrable
function gameIcon(id, size) {
  let mc;
  try { mc = new Clip(Stage.lib, 'McGameIcon'); } catch (e) { return null; }
  const box = new DObj();
  box.addChild(mc);
  box.setJeu = (n) => {
    mc.gotoAndStop(n + 1);
    const fr = mc.frameRect ? mc.frameRect() : null;
    if (fr && fr.w > 0) {
      const z = mc.zoom || 2;
      const s = size / (fr.w / z);
      mc.scaleX = mc.scaleY = s;
      mc.x = -(fr.ox / z) * s;
      mc.y = -(fr.oy / z) * s;
    }
  };
  box.setJeu(id);
  return box;
}
