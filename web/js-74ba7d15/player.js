// Portage de Player.hx, player/Adventure.hx et player/Jumper.hx : le combat
// contre un monstre — enchaînement de mini-jeux, cœurs, température, bonus
// C/V/B, transition mosaïque entre les jeux.
// Écarts assumés : FadeStar (masque étoile) rendu en fondu noir ; l'écran
// « game over » découpé en carreaux est réduit à l'anim du héros dans le
// monde ; la pétrification Méduse suit le même chemin que la défaite.
// Les mini-jeux non encore portés sont remplacés par un jeu porté (la liste
// du monstre reste générée fidèlement, graine comprise).
import { DObj, Clip, DepthManager, Stage, TextField, random, measureText } from './engine.js';
import { Game, Sprite as GSprite } from './game.js';
import { Element, Sprite, Part } from './pix.js';
import { Gfx } from './gfx.js';
import { Num, Col, Filt } from './lib.js';
import { Rand } from './rand.js';
import { Data, Lang } from './data.js';
import { W } from './island.js';

// registre des mini-jeux portés (id d'origine → classe)
import { PopBalloon } from './games/popballoon.js';
import { Clou, FallApple, Bomb, Tapette } from './games/pack1.js';
import { Dart, Source, PlatJump, Ghost, ColorBall, PullRope, Eclipse, Hedgehog, RopeJump, RobinHood } from './games/pack2.js';
import { Egg, Gobelet, Trampoline, Plate, SpaceDodge } from './games/pack3.js';
import { Pixiz, Orbital, Interwheel, XRay } from './games/pack4.js';
import { Olive, Hammer, SuperKnight, Linea } from './games/pack5.js';
import { Parachute, Pair, Colline, ShakeTree, Glass, Hamburger, Pilul, SplashPiou, Flower, Gather } from './games/pack6.js';
import { Mirror, Cliff, Brochette, Pierce, Rope, Asteroid, Tree, Sheep } from './games/pack7.js';
import { Zibal, JumpFish, Geyser, Scud, FlyEater, KiwiCut, Spot } from './games/pack7b.js';
import { Frog, Tubulo, Taquin, FlowerBounce, Umbrella } from './games/pack8.js';
import { SquareNum, Train, Firewall, Window as ParWindow, Boxes } from './games/pack8b.js';
import { RainbowCircle, Intruder, CarCrash } from './games/pack9.js';
import { Magnify, FlyingDeer, GemTurn, Chain, Acrobate } from './games/pack10.js';
import { JumpCar, Karate, Tunnel, FamilyMusic, Tangram } from './games/pack10b.js';
import { Bibli, BossRound, CrossLazer, Rempart, Puzzle } from './games/pack11.js';
import { SpaceScan, EscapeBug, Puissance4, Blocks, Racer } from './games/pack11b.js';
import { Ray, Chess, Slider, RollBlock } from './games/pack12.js';
import { BalloonKid, Kaskade, SpaceHunter, LabySlide } from './games/pack12b.js';
import { Stacker, Pachinko, LabyBall } from './games/pack13.js';
import { Noe, Toupie, Wheel } from './games/pack13b.js';
export const GAME_REGISTRY = new Map([
  [0, Parachute],
  [1, Egg],
  [2, Mirror],
  [3, Cliff],
  [4, Dart],
  [5, Ray],
  [6, Pair],
  [7, Source],
  [8, Puzzle],
  [9, Colline],
  [10, Tapette],
  [11, Brochette],
  [12, Pierce],
  [13, Bibli],
  [14, BossRound],
  [15, Rope],
  [16, Chess],
  [17, Pixiz],
  [18, Asteroid],
  [19, Tree],
  [20, ShakeTree],
  [22, Sheep],
  [21, Gobelet],
  [23, Glass],
  [24, PlatJump],
  [25, Clou],
  [26, Zibal],
  [27, PopBalloon],
  [28, JumpFish],
  [29, Trampoline],
  [30, Ghost],
  [31, Hammer],
  [32, Geyser],
  [33, Hamburger],
  [34, Bomb],
  [35, Olive],
  [36, Orbital],
  [37, Plate],
  [38, CrossLazer],
  [39, Rempart],
  [40, Pilul],
  [41, Slider],
  [42, RollBlock],
  [43, Toupie],
  [44, JumpCar],
  [45, FallApple],
  [46, Scud],
  [47, SplashPiou],
  [48, FlyEater],
  [49, BalloonKid],
  [50, FlyingDeer],
  [51, Acrobate],
  [52, RainbowCircle],
  [53, Wheel],
  [54, ColorBall],
  [55, Flower],
  [56, Gather],
  [57, SuperKnight],
  [58, Chain],
  [59, Tubulo],
  [60, Frog],
  [61, SpaceDodge],
  [62, Taquin],
  [63, GemTurn],
  [64, Umbrella],
  [65, KiwiCut],
  [66, SpaceScan],
  [67, Magnify],
  [68, Interwheel],
  [69, Kaskade],
  [70, Karate],
  [71, SpaceHunter],
  [72, Spot],
  [73, Stacker],
  [74, Pachinko],
  [75, PullRope],
  [76, EscapeBug],
  [77, Tunnel],
  [78, Eclipse],
  [80, FamilyMusic],
  [79, Train],
  [81, Firewall],
  [82, XRay],
  [83, Blocks],
  [84, LabyBall],
  [85, Noe],
  [86, Linea],
  [87, LabySlide],
  [88, ParWindow],
  [89, Boxes],
  [90, Tangram],
  [92, Hedgehog],
  [91, Puissance4],
  [93, FlowerBounce],
  [94, Racer],
  [95, RopeJump],
  [96, RobinHood],
  [97, SquareNum],
  [98, Intruder],
  [99, CarCrash],
]);

// Blank.hx : fond coloré seedé, clic = gagné (sert aussi de vignette)
class Blank extends Game {
  constructor(id) {
    super();
    this.id = id;
    const seed = new Rand(id);
    seed.rand();
    this.bgColor = seed.random(0xFFFFFF);
  }
  draw(ctx) {
    ctx.fillStyle = `rgb(${(this.bgColor >> 16) & 255},${(this.bgColor >> 8) & 255},${this.bgColor & 255})`;
    ctx.fillRect(0, 0, Game.WIDTH, Game.HEIGHT);
  }
  update() {
    super.update();
    if (this.click) this.setWin(true);
  }
}

export function getGameInstance(id) {
  const cls = GAME_REGISTRY.get(id);
  const game = cls ? new cls() : new Blank(id);
  game.id = id;
  return game;
}
// id jouable : remappe les jeux non portés vers le pool porté
function playableId(id) {
  if (GAME_REGISTRY.has(id)) return id;
  const pool = [...GAME_REGISTRY.keys()];
  return pool[id % pool.length];
}


// La mosaïque de transition entre deux mini-jeux affiche les 100 jeux
// pré-rendus. Les rendre au premier combat gelait la page ~4 s : on étale
// donc ce travail pendant l'exploration, par tranches de quelques
// millisecondes. Renvoie true quand tout est prêt.
export function preloadJumperMaps(budgetMs = 6) {
  if (Jumper.loadMapId >= Jumper.XMAX * Jumper.YMAX) return true;
  if (Jumper.maps == null) Jumper.initMaps();
  const t0 = performance.now();
  do {
    Jumper.loadMap();
  } while (Jumper.loadMapId < Jumper.XMAX * Jumper.YMAX
           && performance.now() - t0 < budgetMs);
  return Jumper.loadMapId >= Jumper.XMAX * Jumper.YMAX;
}

// ===== Player.hx =====
export class Player extends DObj {
  static WIDTH = 400;
  static HEIGHT = 436;
  static DP_INTER = 2;
  static DP_GAME = 1;
  static me = null;

  constructor() {
    super();
    Player.me = this;
    this.dm = new DepthManager(this);
    this.dif = 0;
    this.game = null;
    // fond opaque : sans lui, l'écran du monde figé transparaît sous les
    // jeux dont le décor ne couvre pas tout
    const bg = new DObj();
    bg.draw = (ctx) => {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, Player.WIDTH, Player.HEIGHT);
    };
    this.dm.add(bg, 0);
    Stage.root.addChild(this);
  }
  update() {
    for (const sp of Sprite.all.slice()) sp.update();
  }
  newGame(id) {
    this.game = getGameInstance(id);
    this.game.init(this.dif);
    this.game.onSetWin = (w) => this.onSetWin(w);
    this.game.end = () => this.endGame();
  }
  onSetWin(win) {}
  endGame() {}
  kill() {
    if (this.parent) this.parent.removeChild(this);
  }
}

// ===== player/Jumper.hx : mosaïque de transition entre deux jeux =====
class Jumper {
  // Jumper.hx : SPEED = 0.01 (100 images, 2,5 s de mosaïque entre deux jeux). Doublé
  // à la demande de l'utilisateur : la transition d'origine traînait.
  static SPEED = 0.02;
  static XMAX = 10;
  static YMAX = 10;
  static MAP_SIDE = 2000;
  static maps = null;
  static loadMapId = 0;

  constructor(from, to, adv) {
    this.adv = adv;
    this.gameId = to;
    this.node = new DObj();
    adv.dm.add(this.node, Player.DP_GAME);
    // les vignettes sont normalement déjà prêtes (préchargées pendant
    // l'exploration) ; ce filet ne coûte rien dans ce cas
    if (Jumper.maps == null) Jumper.initMaps();
    while (Jumper.loadMapId < Jumper.XMAX * Jumper.YMAX) Jumper.loadMap();

    this.coef = 0;
    const a = Jumper.getGamePos(from);
    const b = Jumper.getGamePos(to);
    this.bx = a.x;
    this.by = a.y;
    this.ddx = Num.hMod(b.x - a.x, 5);
    this.ddy = Num.hMod(b.y - a.y, 5);

    const jp = this;
    this.node.draw = (ctx) => jp.draw(ctx);
  }
  static initMaps() {
    Jumper.maps = [];
    for (let i = 0; i < 4; i++) {
      const cv = document.createElement('canvas');
      cv.width = Jumper.MAP_SIDE;
      cv.height = Jumper.MAP_SIDE;
      const c = cv.getContext('2d');
      c.fillStyle = '#ffff00';
      c.fillRect(0, 0, cv.width, cv.height);
      Jumper.maps.push(cv);
    }
  }
  static getGamePos(id) {
    return { x: id % Jumper.XMAX, y: Math.trunc(id / Jumper.XMAX) % Jumper.YMAX };
  }
  static drawGame(game) {
    const pos = Jumper.getGamePos(game.id);
    let mid = 0;
    const lim = 5;
    if (pos.x >= lim) { pos.x -= lim; mid++; }
    if (pos.y >= lim) { pos.y -= lim; mid += 2; }
    const c = Jumper.maps[mid].getContext('2d');
    const x = pos.x * Game.WIDTH;
    const y = pos.y * Game.HEIGHT;
    c.save();
    c.beginPath();
    c.rect(x, y, Game.WIDTH, Game.HEIGHT);
    c.clip();
    c.fillStyle = '#fff';
    c.fillRect(x, y, Game.WIDTH, Game.HEIGHT);
    c.translate(x, y);
    game.render(c);
    c.restore();
  }
  static drawGameId(id) {
    const game = getGameInstance(id);
    game.init(0);
    Jumper.drawGame(game);
    game.kill();
  }
  static loadMap() {
    if (Jumper.loadMapId === Jumper.XMAX * Jumper.YMAX) return false;
    Jumper.drawGameId(Jumper.loadMapId);
    Jumper.loadMapId++;
    return true;
  }
  update() {
    this.coef = Math.min(this.coef + Jumper.SPEED, 1);
    if (this.coef === 1) {
      if (this.node.parent) this.node.parent.removeChild(this.node);
      this.adv.initGame();
    }
  }
  draw(ctx) {
    const cc = Math.sin(this.coef * Math.PI);
    const scale = 1 / (1 + cc * 9);
    const x = this.bx + this.coef * this.ddx;
    const y = this.by + this.coef * this.ddy;
    const mx = (Game.WIDTH - Game.WIDTH * scale) * 0.5;
    const my = (Game.HEIGHT - Game.HEIGHT * scale) * 0.5;
    let gx = mx - x * (Game.WIDTH * scale);
    let gy = my - y * (Game.HEIGHT * scale);
    const side = (Jumper.MAP_SIDE * 2) * scale;
    gx = Num.sMod(gx, side) - side;
    gy = Num.sMod(gy, side) - side;
    gy += 18;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    // 4×4 tuiles de 4 cartes : couverture toroïdale de l'écran
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 4; i++) {
        const map = Jumper.maps[i];
        const sx = gx + ((i % 2) + (k % 2) * 2) * Jumper.MAP_SIDE * scale;
        const sy = gy + (Math.trunc(i / 2) + Math.trunc(k / 2) * 2) * Jumper.MAP_SIDE * scale;
        if (sx > 400 || sy > 436 || sx + side / 2 < 0 || sy + side / 2 < 0) continue;
        ctx.drawImage(map, sx, sy, Jumper.MAP_SIDE * scale, Jumper.MAP_SIDE * scale);
      }
    }
    ctx.restore();
  }
}

// ===== player/Adventure.hx =====
export class Adventure extends Player {
  static MARGIN = 18;
  static TIMEBAR_LENGTH = 97;

  constructor(data, seedNum) {
    super();
    this.data = data;
    this.gameList = Adventure.getMonsterGameList(data, seedNum).map(playableId);
    this.cid = -1;
    this.endFxId = 0;
    this.ingame = false;
    this.win = false;
    this.useMask = false;
    this.used = [];
    this.action = null;
    this.wait = null;
    this.step = 0;
    this.timer = 0;
    this.jumper = null;
    this.initInter();
    this.launch();

    this.__keys = (e) => {
      if (e.keyCode === 67) this.useBonus(0);        // C : Camembeurk
      else if (e.keyCode === 86) this.useJoker();    // V : Vol-o-vent / Masque
      else if (e.keyCode === 66) this.useBonus(2);   // B : Burilame
    };
    window.addEventListener('keydown', this.__keys);
  }
  launch() {
    let startDif = this.data._tempStart * 0.01;
    if (this.have('Cocktail')) startDif -= 0.1;
    if (startDif < 0) startDif = 0;
    this.setDif(startDif);
    this.jumpTo();
  }

  update() {
    super.update();
    if (this.action != null) this.action();
  }

  onSetWin(win) {
    this.win = win;
    if (win) {
      let damage = 1;
      const fork = this.have('Fork') && random(10) === 0;
      if (fork) damage++;
      this.incMonsterLife(-damage);
      const normal = Gfx.hero.getAnim('hero_front');
      if (fork) {
        this.hero.sprite.setAnims([Gfx.hero.getAnim('hero_fork'), normal]);
      } else {
        const jump = Gfx.hero.getAnim('hero_happy_jump');
        this.hero.sprite.setAnims([jump, Gfx.hero.getAnim('hero_happy_jump'), normal]);
      }
    } else {
      let damage = this.data._atk;
      if (this.have('MagicRing') && damage > 1) damage--;
      if (this.data._id === 9) this.endFxId = W.loader.have('Mirror') ? 2 : 1;
      else this.incHeroLife(-damage);
    }
  }
  endGame() {
    this.ingame = false;
    if (this.mon.life <= 0 || this.endFxId === 2) return this.endPlayer(true);
    if (this.hero.life <= 0 || this.endFxId === 1) return this.endPlayer(false);
    if (this.win || !this.have('Windmill')) this.setDif(this.dif + this.data._tempInc * 0.01);
    this.jumpTo();
  }

  endPlayer(success) {
    window.removeEventListener('keydown', this.__keys);
    this.action = null;
    // mid = id du monstre affronté : sert au détail des monstres vaincus (_fragsBy)
    W.world.send({ k: '_GameResult', win: success, a: this.used, mid: this.data._id });
    W.world.victory = success;
    W.inter.majStatus();
    // Adventure.hx : endFxId 0 → FadeStarOut (victoire) / GameOver (défaite) ;
    // 1,2 → Medusa. GameOver/Medusa restent rendus par le fondu noir.
    if (success && this.endFxId === 0) new FadeStarOut(this);
    else new EndTransition(this, success);
  }

  newGame(id) {
    super.newGame(id);
    this.game.y = Adventure.MARGIN;
  }
  initGame() {
    this.dm.add(this.game, Player.DP_GAME);
    this.action = () => this.updatePlay();
    this.ingame = true;
    this.game.active = true;

    // GRIMOIRE : le jeu désigné dans le livre est sauté
    if (this.have('Book') && this.game.id === Adventure.getNoEntry()) this.initNoEntry();

    if (this.have('Hourglass') && Data.DATA._games[this.game.id] && Data.DATA._games[this.game.id]._type === 1) {
      this.game.gameTime = Math.trunc(this.game.gameTime * 1.25);
      this.game.gameTimeMax = this.game.gameTime;
    }
  }
  updatePlay() {
    this.game.update();
    this.setTimeBar(this.game.gameTime / this.game.gameTimeMax);
  }

  // Adventure.hx : le jeu interdit affiche le panneau puis laisse la place
  // au suivant. ADAPTATION : McNoEntryAnim n'existe pas dans les SWF
  // archivés, le panneau `no_entry` de la barre d'inventaire le remplace.
  static getNoEntry() {
    const n = W.loader && W.loader.data ? W.loader.data._noEntry : null;
    return n == null ? -1 : n;
  }
  initNoEntry() {
    const el = new Element();
    el.drawFrame(Gfx.inter.get('no_entry'));
    el.x = Game.WIDTH * 0.5;
    el.y = Adventure.MARGIN + Game.HEIGHT * 0.5;
    el.setScale(4);
    this.dm.add(el, Player.DP_INTER);
    this.noEntrySign = el;
    this.timer = 0;
    this.action = () => this.majNoEntry();
  }
  majNoEntry() {
    if (this.timer++ === 12) {
      if (this.noEntrySign) {
        this.noEntrySign.kill();
        this.noEntrySign = null;
      }
      this.sideSlide();
    }
  }

  jumpTo() {
    const old = this.game;
    this.newGame(this.getNextGameId());
    this.initJumper(old);
    if (old != null) old.kill();
  }
  initJumper(from) {
    let fromId = random(Game.MAX);
    if (from != null) fromId = from.id;
    this.jumper = new Jumper(fromId, this.game.id, this);
    if (from == null) this.jumper.coef = 0.5;
    else Jumper.drawGame(from);
    Jumper.drawGame(this.game);
    this.action = () => this.jumper.update();
    this.jumper.update();
  }
  getNextGameId() {
    this.cid = (this.cid + 1) % this.gameList.length;
    return this.gameList[this.cid];
  }

  // JOKER (V)
  useJoker() {
    if (!this.ingame || this.game.win != null) return;
    if (this.have('Voodoo_Mask') && !this.useMask) {
      this.useMask = true;
      this.sideSlide();
    } else if (this.haveBonus(1)) {
      this.spendBonus(1);
      this.sideSlide();
    }
  }
  // le jeu en cours glisse hors champ, le suivant entre (bitmap simplifié)
  sideSlide() {
    this.ingame = false;
    this.action = null;
    const oldGame = this.game;
    oldGame.active = false;
    this.newGame(this.getNextGameId());
    const next = this.game;
    next.x = 400;
    this.dm.add(next, Player.DP_GAME);
    let coef = 0;
    this.action = () => {
      coef = Math.min(coef + 0.05, 1);
      const c = 0.5 - Math.cos(coef * 3.14) * 0.5;
      oldGame.x = -400 * c;
      next.x = 400 * (1 - c);
      if (coef === 1) {
        oldGame.kill();
        next.x = 0;
        this.initGame();
      }
    };
  }

  // BONUS C / B
  useBonus(b) {
    if (this.ingame || !this.haveBonus(b) || this.wait != null) return;
    if (b === 0 && this.hero.life === this.hero.lifeMax) return;
    this.spendBonus(b);
    this.wait = this.action;
    this.step = 0;
    this.timer = 0;
    if (b === 0) this.action = () => this.updateCheese();
    else this.action = () => this.updateKnife();
  }
  updateCheese() {
    this.timer++;
    switch (this.step) {
      case 0:
        this.hero.sprite.setAnims([Gfx.hero.getAnim('hero_cheese'), Gfx.hero.getAnim('hero_front')]);
        this.step++;
        break;
      case 1:
        if (this.timer > 40) {
          this.step++;
          this.timer = 0;
          this.hero.life = this.hero.lifeMax;
          this.majHearts(this.hero);
        }
        break;
      case 2:
        if (this.timer++ > 10) {
          this.action = this.wait;
          this.wait = null;
        }
        break;
    }
  }
  updateKnife() {
    this.timer++;
    switch (this.step) {
      case 0:
        this.hero.sprite.setAnims([Gfx.hero.getAnim('hero_knife'), Gfx.hero.getAnim('hero_front')]);
        this.step++;
        break;
      case 1:
        if (this.timer === 20) {
          const knife = new Element();
          knife.drawFrame(Gfx.fx.get('knife'));
          this.bars[1].dm.add(knife, 5);
          knife.x = this.hero.sprite.x + 8;
          knife.y = this.hero.sprite.y;
          this.knife = knife;
          this.step++;
        }
        break;
      case 2: {
        // vol du couteau vers le monstre
        const trg = { x: this.mon.sprite.x - 4, y: this.mon.sprite.y };
        this.knife.x += (trg.x - this.knife.x) * 0.15;
        this.knife.y += (trg.y - this.knife.y) * 0.15;
        if (Math.abs(this.knife.x - trg.x) < 2) this.stab(this.knife, false);
        break;
      }
      case 3: {
        // Sargon renvoie le couteau
        const trg = { x: this.hero.sprite.x + 4, y: this.hero.sprite.y };
        this.knife.x += (trg.x - this.knife.x) * 0.15;
        this.knife.y += (trg.y - this.knife.y) * 0.15;
        if (Math.abs(this.knife.x - trg.x) < 2) this.stab(this.knife, true);
        break;
      }
    }
  }
  stab(knife, backfire) {
    if (!backfire && this.data._id === 11) {
      knife.scaleX = -1;
      this.mon.sprite.setAnims(Gfx.monsters.getAnims([this.data._anim + '_repel', this.data._anim]));
      this.step = 3;
      return;
    }
    knife.drawFrame(Gfx.fx.get(1, 'knife'));
    knife.kill();
    if (backfire) this.incHeroLife(-1);
    else this.incMonsterLife(-1);
    if (this.mon.life <= 0) this.endPlayer(true);
    else if (this.hero.life <= 0) this.endPlayer(false);
    else {
      this.action = this.wait;
      this.wait = null;
    }
  }

  // INTERFACE
  initInter() {
    this.bars = [];
    for (let i = 0; i < 2; i++) {
      const bar = new Element();
      bar.y = i * (436 - Adventure.MARGIN);
      bar.drawFrame(Gfx.inter.get(i, 'bar'), 0, 0);
      bar.scaleX = bar.scaleY = 2;
      this.dm.add(bar, Player.DP_INTER);
      this.bars.push({ bg: bar, dm: new DepthManager(bar) });
    }

    // TIME BAR
    this.timeBar = [];
    const bgt = new Element();
    this.bars[0].dm.add(bgt, 1);
    bgt.drawFrame(Gfx.inter.get('bg_timebar'), 0, 0);
    bgt.x = 30;
    bgt.width = Adventure.TIMEBAR_LENGTH;
    for (let i = 0; i < 3; i++) {
      const el = new Element();
      this.bars[0].dm.add(el, 1);
      el.drawFrame(Gfx.inter.get([0, 1, 0][i], 'timebar'), 0, 0);
      el.x = 30 + i;
      el.y = 1;
      this.timeBar.push(el);
    }
    this.setTimeBar(1);

    // COMPTEURS (température + couteau/fromage/feuille)
    this.counters = [];
    let x = 0;
    for (let i = 0; i < 4; i++) {
      const ico = new Element();
      ico.drawFrame(Gfx.inter.get(i, 'adv_icons'), 0, 0);
      this.bars[0].dm.add(ico, 1);
      ico.x = x;
      x += 9;
      const f = new TextField();
      this.bars[0].dm.add(f, 1);
      f.x = x;
      f.y = -1;
      f.text = '0';
      f.filters = [{ type: 'glow', color: 0x550000, alpha: 1, blur: 4, strength: 2 }];
      x += 15;
      if (i === 0) {
        this.temp = f;
        this.iconTemp = new Element();
        this.iconTemp.drawFrame(Gfx.inter.get('icon_temp'), 0, 0);
        this.bars[0].dm.add(this.iconTemp, 1);
        this.iconTemp.y = 0;
        x += 105;
      } else {
        this.counters.push(f);
      }
    }
    this.majCounters();

    // COMBATTANTS
    let monLifeMax = this.data._life;
    if (this.have('Voodoo_Doll')) monLifeMax--;
    const limit = 18 - monLifeMax;
    let hl = this.getHeroLife();
    if (hl > limit) hl = limit;

    this.hero = this.getContender(-1, hl);
    this.mon = this.getContender(1, monLifeMax);
    this.hero.sprite.setAnim(Gfx.hero.getAnim('hero_front'));
    this.mon.sprite.setAnim(Gfx.monsters.getAnim(this.data._anim));
    this.mon.sprite.y += this.data._oy + 4;
    this.incMonsterLife(0);
    this.incHeroLife(0);
  }
  getContender(side, lifeMax) {
    const sp = new Sprite();
    this.bars[1].dm.add(sp, 1);
    sp.x = 9;
    sp.y = 1;
    if (side === 1) sp.x = 200 - sp.x;
    const con = { sprite: sp, life: lifeMax, hearts: [], lifeMax };
    for (let i = 0; i < lifeMax; i++) {
      const h = new Element();
      h.drawFrame(Gfx.inter.get(0, 'heart'));
      h.y = 4;
      h.state = 0;
      this.bars[1].dm.add(h, 2);
      h.x = 21 + i * 9;
      if (side === 1) h.x = 200 - h.x;
      con.hearts.push(h);
    }
    return con;
  }
  incMonsterLife(inc) {
    this.mon.life += inc;
    if (this.mon.life < 0) this.mon.life = 0;
    this.majHearts(this.mon);
    if (inc < 0) {
      this.mon.sprite.setAnims([Gfx.monsters.getAnim(this.data._anim + '_hurt'), Gfx.monsters.getAnim(this.data._anim)]);
    }
  }
  incHeroLife(inc) {
    this.hero.life += inc;
    if (this.hero.life < 0) this.hero.life = 0;
    this.majHearts(this.hero);
    if (inc < 0) {
      this.hero.sprite.setAnims([Gfx.hero.getAnim('hero_hurt'), Gfx.hero.getAnim('hero_front')]);
    }
  }
  majHearts(con) {
    let id = 0;
    for (const el of con.hearts) {
      const k = id < con.life ? 0 : 1;
      if (el.state === 0 && k === 1) {
        const sp = new Sprite();
        sp.setAnim(Gfx.inter.getAnim('heart_explode'));
        this.bars[1].dm.add(sp, 2);
        sp.x = el.x;
        sp.y = el.y;
        sp.anim.loop = false;
        sp.anim.onFinish = () => sp.kill();
      }
      el.state = k;
      el.drawFrame(Gfx.inter.get(k, 'heart'));
      id++;
    }
  }
  setTimeBar(c) {
    c = Num.mm(0, c, 1);
    const ww = Adventure.TIMEBAR_LENGTH * c;
    this.timeBar[1].width = ww;
    this.timeBar[2].x = 30 + ww;
  }
  setDif(n) {
    if (n > this.data._tempMax * 0.01) n = this.data._tempMax * 0.01;
    this.dif = n;
    this.temp.text = Math.trunc(this.dif * 100) + '°';
    this.iconTemp.x = this.temp.x + measureText(this.temp.text) + 3;
  }
  majCounters() {
    const inv = W.loader.data._inv;
    for (let i = 0; i < 3; i++) {
      let n = [inv._knife, inv._cheese, inv._leaf][i];
      if (n > 99) n = 99;
      let str = String(n);
      while (str.length === 1) str = '0' + str;
      this.counters[i].text = str;
    }
  }

  // LIENS MONDE
  have(it) { return W.loader.have(it); }
  getHeroLife() { return W.loader.getLifeMax(); }
  haveBonus(b) {
    const inv = W.loader.data._inv;
    return [inv._cheese, inv._leaf, inv._knife][b] > 0;
  }
  spendBonus(b) {
    this.used.push(b);
    W.loader.incGameBonus(b, -1);
    this.majCounters();
  }

  // getMonsterGameList : liste seedée fidèle (48 tirages pondérés, familles
  // g._acc + jeux spécifiques, doublons consécutifs retirés)
  static getMonsterGameList(data, k) {
    const gameList = [];
    const seed = new Rand(k);
    for (const str of String(data._gameFam).split(',')) {
      const id = parseInt(str);
      for (const g of Data.DATA._games) if (g._acc === id) gameList.push(g);
    }
    for (const str of String(data._gameSpecial).split(',')) {
      const g = Data.DATA._games[parseInt(str)];
      if (g) gameList.push(g);
    }
    let weightSum = 0;
    for (const g of gameList) weightSum += g._weight;
    const a = [];
    for (let i = 0; i < 48; i++) {
      const rnd = seed.random(weightSum);
      let sum = 0;
      for (const g of gameList) {
        sum += g._weight;
        if (sum > rnd) {
          a.push(g._id);
          break;
        }
      }
    }
    const b = [];
    let prec = -1;
    for (const id of a) {
      if (prec !== id) b.push(id);
      prec = id;
    }
    return b;
  }
}

// ===== fx/FadeStarIn.hx & fx/FadeStarOut.hx : volet en étoile =====
// Une étoile (McStar) grandit depuis le monstre et révèle le combat (masque),
// une étoile arc-en-ciel un peu plus grande dessine le liseré, et des
// contre-étoiles teintées arc-en-ciel (additives) traînent derrière.
function mainSquareGlobalPos() {
  const w = W.world;
  const ent = w.mainSquare && w.mainSquare.ent;
  const isl = w.island;
  const ex = ent ? ent.x : (w.mainSquare.x + 0.5) * 16;
  const ey = ent ? ent.y : (w.mainSquare.y + 0.5) * 16;
  return { x: (isl.x + ex) * 2, y: (isl.y + ey) * 2 };
}
class StarFx {
  constructor() {
    this.queue = [];
    this.step = 0;
    this.coef = 0;
    this.dead = false;
    this.shade = new DObj();
    this.shade.blendMode = 'add';
    W.world.fxs.push(this);
  }
  fadeQueue() {
    for (const q of this.queue.slice()) {
      q.alpha -= 0.1;
      if (q.alpha <= 0) {
        const i = this.queue.indexOf(q);
        if (i >= 0) this.queue.splice(i, 1);
        this.shade.removeChild(q);
      }
    }
  }
  pushTrail(link, s) {
    const sh = new Clip(Stage.lib, link);
    this.shade.addChild(sh);
    sh.x = s.x; sh.y = s.y;
    sh.rotation = s.rotation;
    sh.scaleX = s.scaleX; sh.scaleY = s.scaleY;
    Col.setPercentColor(sh, 1, Col.getRainbow2(this.coef));
    this.queue.push(sh);
  }
  // gl.width = s.width + ec (largeur en pixels de la scène → échelle)
  fitGlow(gl, s, ec) {
    const bb = s.def.bb;
    gl.scaleX = (bb[2] * s.scaleX + ec) / bb[2];
    gl.scaleY = (bb[3] * s.scaleY + ec) / bb[3];
  }
  removeFx() {
    this.dead = true;
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
  }
}
export class FadeStarIn extends StarFx {
  constructor(player) {
    super();
    this.player = player;
    const p = mainSquareGlobalPos();
    this.stars = [];
    for (let i = 0; i < 3; i++) {
      const star = new Clip(Stage.lib, 'McStar');
      this.stars.push(star);
      star.x = p.x; star.y = p.y;
      star.scaleX = star.scaleY = 0;
      star.gotoAndStop([1, 1, 2][i]);
    }
    const root = Stage.root;
    root.addChild(this.stars[2]);
    root.addChild(player);
    root.addChild(this.stars[0]);
    root.addChild(this.shade);
    root.addChild(this.stars[1]);
    this.shade.mask = this.stars[0];
    player.mask = this.stars[1];
  }
  update() {
    this.fadeQueue();
    switch (this.step) {
      case 0: {
        for (const star of this.stars) {
          star.scaleX += 0.03;
          star.scaleX *= 1.07;
          star.scaleY = star.scaleX;
          star.rotation += 4;
        }
        this.coef = (this.coef + 0.03) % 1;
        const s = this.stars[0];
        this.pushTrail('McCounterStar', s);
        this.fitGlow(this.stars[2], s, 12);
        if (this.stars[0].scaleX > 5) this.step++;
        break;
      }
      case 1:
        if (this.queue.length === 0) this.kill();
        break;
    }
  }
  kill() {
    this.player.mask = null;
    for (const star of this.stars) if (star.parent) star.parent.removeChild(star);
    if (this.shade.parent) this.shade.parent.removeChild(this.shade);
    this.removeFx();
  }
}
export class FadeStarOut extends StarFx {
  constructor(player) {
    super();
    this.player = player;
    const p = mainSquareGlobalPos();
    this.stars = [];
    for (let i = 0; i < 2; i++) {
      const star = new Clip(Stage.lib, 'McStar');
      this.stars.push(star);
      star.x = p.x; star.y = p.y;
      star.scaleX = star.scaleY = 3;
      star.gotoAndStop(i + 1);
    }
    const root = Stage.root;
    root.addChild(this.shade);
    root.addChild(this.stars[1]);
    root.addChild(player);
    root.addChild(this.stars[0]);
    player.mask = this.stars[0];
  }
  update() {
    this.fadeQueue();
    switch (this.step) {
      case 0: {
        for (const star of this.stars) {
          star.scaleX *= 0.95;
          star.scaleX -= 0.05;
          star.scaleY = star.scaleX;
          star.rotation -= 5;
        }
        this.coef = (this.coef + 0.03) % 1;
        const s = this.stars[0];
        this.pushTrail('McStar', s);
        this.fitGlow(this.stars[1], s, 12);
        if (this.stars[0].scaleX < 0.1) this.step++;
        break;
      }
      case 1:
        if (this.queue.length === 0) this.kill();
        break;
    }
  }
  kill() {
    this.player.mask = null;
    for (const star of this.stars) if (star.parent) star.parent.removeChild(star);
    if (this.shade.parent) this.shade.parent.removeChild(this.shade);
    this.removeFx();
    W.world.backIn(true);
  }
}

// ===== fin de combat : fondu noir puis retour au monde =====
// (remplace FadeStarOut / GameOver / Medusa — la défaite joue l'anim
// hurt/explode du héros dans le monde puis le respawn)
class EndTransition {
  constructor(player, success) {
    this.player = player;
    this.success = success;
    this.coef = 0;
    this.step = 0;
    this.veil = new DObj();
    this.veil.alpha = 0;
    this.veil.draw = (ctx) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 400, 436);
    };
    Stage.root.addChild(this.veil);
    this.dead = false;
    W.world.fxs.push(this);
  }
  update() {
    switch (this.step) {
      case 0:
        this.coef = Math.min(this.coef + 0.04, 1);
        this.veil.alpha = this.coef;
        if (this.coef === 1) {
          W.world.backIn(this.success);
          // la défaite reprend la main tout de suite (comme GameOver.hx)
          if (!this.success) new DefeatFx();
          this.step = 1;
          this.coef = 0;
        }
        break;
      case 1:
        this.coef = Math.min(this.coef + 0.04, 1);
        this.veil.alpha = 1 - this.coef;
        if (this.coef === 1) {
          Stage.root.removeChild(this.veil);
          this.dead = true;
          const i = W.world.fxs.indexOf(this);
          if (i >= 0) W.world.fxs.splice(i, 1);
        }
        break;
    }
  }
}

// défaite : le héros encaisse, explose puis réapparaît au point d'arrivée
class DefeatFx {
  constructor() {
    this.h = W.world.hero;
    this.step = 0;
    this.coef = 0;
    W.world.setControl(false);
    this.h.sprite.setAnim(Gfx.hero.getAnim('hero_hurt'));
    this.dead = false;
    W.world.fxs.push(this);
  }
  update() {
    switch (this.step) {
      case 0:
        if (this.coef++ > 20) {
          this.coef = 0;
          this.step++;
          this.h.sprite.setAnim(Gfx.hero.getAnim('hero_explode'), false);
        }
        break;
      case 1:
        if (this.coef++ > 120) {
          this.h.setSquare(this.h.island.respawn);
          this.h.face();
          W.world.setControl(true);
          this.dead = true;
          const i = W.world.fxs.indexOf(this);
          if (i >= 0) W.world.fxs.splice(i, 1);
        }
        break;
    }
  }
}
