// Portage de World.hx + fx/IslandJump.hx : l'enveloppe du monde.
// Le monde vit dans un arbre détaché (this.root), rendu en 200×218 par
// pix.Screen puis affiché ×2 (pixel-art net, comme l'original).
import { DObj, DepthManager, Stage, Clip } from './engine.js';
import { Screen, Sprite, Sprite as PixSprite, Part, Element } from './pix.js';
import { Num, Col, Filt } from './lib.js';
import { Gfx } from './gfx.js';
import { Lang } from './data.js';
import { Island, Cs, W } from './island.js';
import { Hero } from './hero.js';
import { Inter } from './inter.js';
import { Loader } from './loader.js';
import { WorldData } from './worlddata.js';
import { FxManager } from './lib.js';

export class World {
  static DP_INTER = 2;
  static DP_MAP = 0;

  constructor() {
    W.world = this;
    this.control = false;
    this.timer = 0;
    this.root = new DObj();          // détaché : rendu via Screen
    // comme l'original : le root du monde est à l'échelle 2 — la conversion
    // souris écran→monde passe par cette transform ; le Screen rend les
    // enfants sans elle (sémantique de BitmapData.draw)
    this.root.scaleX = this.root.scaleY = 2;
    this.dm = new DepthManager(this.root);
    this.fxs = [];
    this.fxm = new FxManager();      // mt.fx (Flash…) du monde
    this.shk = null;
    this.shkFrict = 0.5;
    this.action = null;
    this.sendTimer = null;
    this.island = null;
    this.hero = null;
    this.inter = null;
    this.step = 'LOADING';

    this.loader = new Loader(0);
    W.loader = this.loader;
    this.loader.requestData();

    // écran de chargement (barre animée sur fond orange)
    this.loadBox = new DObj();
    Stage.root.addChild(this.loadBox);
    const bg = new DObj();
    bg.draw = (ctx) => {
      ctx.fillStyle = '#c07716';
      ctx.fillRect(0, 0, Cs.mcw, Cs.mcrh);
    };
    this.loadBox.addChild(bg);
    this.loadBar = new Sprite();
    this.loadBar.setAnim(Gfx.inter.getAnim('loading_bar'));
    this.loadBar.x = Cs.mcw * 0.5;
    this.loadBar.y = Cs.mcrh * 0.5;
    this.loadBar.scaleX = this.loadBar.scaleY = 2;
    this.loadBox.addChild(this.loadBar);

    this.__click = () => this.click();
    Stage.addEventListener('mouseDown', this.__click);
  }

  mouseX() { return Stage.mx / 2; }
  mouseY() { return Stage.my / 2; }

  update() {
    this.timer++;
    switch (this.step) {
      case 'LOADING':
        this.loader.update();
        // les vignettes des 100 mini-jeux (mosaïque de combat) sont préparées
        // ici, pendant que la barre tourne : rien ne vient plus saccader
        // l'exploration ni geler le premier combat.
        if (this.loader.ready && !this.jumperPret) {
          this.preloadJumper(12);
          this.__preloadFrames = (this.__preloadFrames || 0) + 1;
          // garde-fou : on n'attend pas indéfiniment si le module tarde
          if (this.__preloadFrames > 600) this.jumperPret = true;
        }
        this.loadBar.update();
        if (this.loader.ready && this.jumperPret) {
          Stage.root.removeChild(this.loadBox);
          this.initPlay();
        }
        break;
      case 'PLAY':
        if (this.action != null) this.action();
        if (this.player != null) this.player.update();
        this.inter.update();
        this.updateSendListener();
        if (this.action != null) this.screen.update();
        break;
    }
    for (const fx of this.fxs.slice()) fx.update();
    this.fxm.update();
    this.advanceClips(this.root);
  }
  // mt.fx.Shake : secousse verticale de l'île
  fxShake(sh = 8, shf = 0.5) {
    this.shk = sh;
    this.shkFrict = shf;
  }
  // les Clip (taches, icônes SWF) du monde détaché n'étant pas sous Stage.root,
  // leur timeline est avancée ici
  advanceClips(o) {
    if (o instanceof Clip && o.__playing) {
      o.__frame++;
      if (o.__frame > o.def.nframes) o.__frame = 1;
      o.__syncFrame();
    }
    for (const c of o.children) this.advanceClips(c);
  }

  initPlay() {
    this.step = 'PLAY';
    this.screen = new Screen(this.root, Cs.mcw, Cs.mcrh, 2);
    // l'original laissait un fond rouge (debug) ; la mer de base est plus sûre
    this.screen.bgFill = '#5a7ab5';
    Stage.root.addChild(this.screen);

    const data = this.loader.data;
    const cur = data._road[0];
    this.px = cur._x;
    this.py = cur._y;

    this.island = new Island(this.px, this.py);
    this.island.attachOcean();
    this.dm.add(this.island, World.DP_MAP);

    let pos = {
      x: Math.trunc(Island.XMAX * 0.5),
      y: Math.trunc(Island.YMAX * 0.5),
    };
    const prec = data._road[1];
    if (prec != null) {
      const di = getDir(this.island.px, this.island.py, prec._x, prec._y);
      const sq = this.island.seekJumpStone(di);
      if (sq != null) pos = { x: sq.x, y: sq.y };
    }

    this.inter = new Inter();
    this.inter.majIslandName(this.island.getName());

    this.hero = new Hero(this.island, this.island.get(pos.x, pos.y));
    this.action = () => this.updatePlay();
    this.setControl(true);

    // recharge quotidienne créditée par le serveur au chargement
    if (this.loader.daily) {
      const d = this.loader.daily;
      this.inter.setWarning(`+${d.plays} glaçons, +${d.rainbows} arcs-en-ciel !`, 0x88FFEE);
      this.inter.majStatus();
    }
  }

  updatePlay() {
    for (const sp of Sprite.all.slice()) sp.update();
    this.updateMouse();
    this.island.update();
    this.hero.update();
    this.mouseScroll();
    this.island.ssortElements();
  }

  updateMouse() {
    if (!this.control) return;
    if (this.island == null) return;
    // globalToLocal traverse le root (échelle 2) : coordonnées écran brutes
    const p = this.island.globalToLocal(Stage.mx, Stage.my);
    const x = Math.floor(p.x / 16);
    const y = Math.floor(p.y / 16);
    this.island.rollOver(x, y);
  }

  click() {
    if (this.step !== 'PLAY' || !this.control) return;
    if (this.hero.arrowDir != null && this.sendReady()) {
      // root.mouseY < Cs.mch*0.5 : en coordonnées monde, 400/2 = 200
      if (this.hero.getMouseDir() === this.hero.arrowDir && this.mouseY() < 200) {
        const p = this.island.getNextIslandPos(this.hero.arrowDir);
        this.send({ k: '_MoveTo', x: p.x, y: p.y });
        this.inter.majStatus();
        new IslandJump(this.hero.arrowDir);
        this.hero.removeArrow();
        return;
      }
    }
    const sq = this.island.activeSquare;
    if (!this.island.selector.visible) return;
    if (sq == null) return;
    this.hero.goto(sq);
  }

  mouseScroll() {
    const hx = this.hero.root.x;
    const hy = this.hero.root.y;
    const scw = 200;                       // Cs.mcw * 0.5
    const sch = this.inter.getScreenHeight();
    this.island.x = Math.trunc(scw * 0.5 - hx);
    this.island.y = Math.trunc(Inter.BH + sch * 0.5 - hy);
    if (this.shk != null) {
      this.island.y += Math.round(this.shk);
      this.shk *= -this.shkFrict;
      if (Math.abs(this.shk) < 0.2) this.shk = null;
    }
  }

  // prépare les vignettes des 100 mini-jeux, par petites tranches
  preloadJumper(budgetMs = 6) {
    if (this.__preload === undefined) {
      this.__preload = null;
      import('./player.js').then((m) => { this.__preload = m.preloadJumperMaps; });
      return;
    }
    if (this.__preload == null) return;      // module pas encore chargé
    if (this.__preload(budgetMs)) this.jumperPret = true;
  }

  // FEVER X : la console de poche, lancée depuis l'inventaire
  async launchFeverX() {
    this.cacheSprites();
    const { FeverX } = await import('./feverx.js');
    this.player = new FeverX(this.loader.data._carts);
    this.action = null;
    this.setControl(false);
    this.inter.majStatus();
    this.screen.update();
  }
  leaveFeverX() {
    this.player = null;
    this.action = () => this.updatePlay();
    this.uncacheSprites();
    this.setControl(true);
    this.inter.majStatus();
  }

  // LAUNCH LEVEL : le combat (player/Adventure.hx)
  async launchLevel(sq) {
    // un autre onglet a peut-être bougé depuis : ne pas engager de glaçon pour rien.
    // L'île reste manœuvrable le temps que le message s'affiche, avant rechargement.
    if (!(await this.loader.estAJour())) { this.setControl(true); return; }
    this.mainSquare = sq;
    this.cacheSprites();
    const { Adventure, FadeStarIn } = await import('./player.js');
    this.player = new Adventure(sq.getMonsterData(), sq.ints[0]);
    new FadeStarIn(this.player);
    this.action = null;
    this.setControl(false);
    this.send({ k: '_Play', squareId: sq.id });
    this.inter.majStatus();
    this.screen.update();
  }
  backIn(success) {
    this.action = () => this.updatePlay();
    if (this.player) this.player.kill();
    this.player = null;
    this.uncacheSprites();
    this.victory = success;
    this.setControl(true);
    if (success && this.mainSquare && this.mainSquare.ent) this.mainSquare.ent.destroy();
    this.island.mapDistanceFrom(this.hero.sq);
    this.inter.majStatus();
    this.inter.majIslandName();
  }
  // les sprites pix du monde sont gelés pendant le combat
  cacheSprites() {
    this.spriteCache = PixSprite.all.slice();
    PixSprite.all.length = 0;
  }
  uncacheSprites() {
    PixSprite.all.push(...this.spriteCache);
    this.spriteCache = [];
  }

  setControl(fl) {
    if (this.control === fl) return;
    this.control = fl;
    if (this.control) {
      this.island.mapDistanceFrom(this.hero.sq);
      this.hero.sq.heroIn();
    } else {
      this.island.selector.visible = false;
      this.hero.removeArrow();
    }
  }

  // "PROTOCOLE" local : application immédiate, confirmation au tick suivant
  send(ac) {
    this.sendTimer = 10;
    this.loader.majAction(ac, this.island);
    setTimeout(() => { this.sendTimer = null; }, 50);
  }
  updateSendListener() {
    if (this.sendTimer == null) return;
    this.sendTimer--;
  }
  sendReady() { return this.sendTimer == null; }
}

function getDir(sx, sy, ex, ey) {
  let dx = ex - sx;
  let dy = ey - sy;
  const half = WorldData.me.size >> 1;
  dx = Math.trunc(Num.hMod(dx, half));
  dy = Math.trunc(Num.hMod(dy, half));
  let di = 0;
  for (const d of Cs.DIR) {
    if (dx === d[0] && dy === d[1]) return di;
    di++;
  }
  return -1;
}

// ===== fx/IslandJump.hx : saut d'arc-en-ciel vers l'île voisine =====
export class IslandJump {
  static RAINBOW_MARGIN = 0.1;

  constructor(dir) {
    this.dir = dir;
    W.world.setControl(false);
    this.coef = 0;
    this.dead = false;

    const island = W.world.island;
    const d = Cs.DIR[dir];
    const p = island.getNextIslandPos(dir);

    this.nextIsland = new Island(p.x, p.y);
    this.nextIsland.attachOcean();
    W.world.dm.add(this.nextIsland, World.DP_MAP);

    const ww = Island.XMAX, hh = Island.YMAX;
    this.nextIsland.x = island.x + d[0] * ww * 16;
    this.nextIsland.y = island.y + d[1] * hh * 16;

    this.h = W.world.hero;
    this.h.swapToIsland(this.nextIsland);
    this.trg = this.h.island.seekJumpStone((dir + 2) % 4);
    this.h.setPos(this.h.sq.x - d[0] * ww, this.h.sq.y - d[1] * hh);
    this.h.setDir(dir, true);
    this.h.sprite.anim.play(2);

    this.sx = this.h.root.x;
    this.sy = this.h.root.y;
    this.ex = (this.trg.x + 0.5) * 16;
    this.ey = (this.trg.y + 1) * 16;

    this.prevIsland = island;
    W.world.island = this.nextIsland;
    this.oldPos = this.getPos(0);

    this.star = new Clip(Stage.lib, 'FxRainbowStar');
    this.star.scaleX = this.star.scaleY = 0.1;
    this.nextIsland.dm.add(this.star, Island.DP_FX);
    Filt.glow(this.star, 2, 10, 0xFFFFFF);

    W.world.fxs.push(this);
  }
  getPos(c) {
    const x = this.sx + (this.ex - this.sx) * c;
    let y = this.sy + (this.ey - this.sy) * c;
    y -= Math.sin(c * 3.14) * 100;
    return { x, y };
  }
  update() {
    this.coef = Math.min(this.coef + 0.015, 1);
    const p = this.getPos(this.coef);
    this.h.root.x = Math.trunc(p.x);
    this.h.root.y = Math.trunc(p.y);

    // recale l'île précédente
    const d = Cs.DIR[this.dir];
    this.prevIsland.x = W.world.island.x - d[0] * Island.XMAX * 16;
    this.prevIsland.y = W.world.island.y - d[1] * Island.YMAX * 16;

    // traînée arc-en-ciel
    if (this.oldPos != null) {
      const cc = this.coef + IslandJump.RAINBOW_MARGIN;
      const np = this.getPos(Math.min(cc, 1));
      const dx = np.x - this.oldPos.x;
      const dy = np.y - this.oldPos.y;
      const part = new Part();
      part.drawFrame(Gfx.fx.get('rainbow'), 0, 0.5);
      part.setPos(this.oldPos.x, this.oldPos.y);
      part.rotation = Math.atan2(dy, dx) / 0.0174;
      part.scaleX = (Math.sqrt(dx * dx + dy * dy) + 2) / 16;
      part.timer = 50;
      part.snapPix = false;
      part.fadeType = 4;
      part.fadeLimit = 5;
      const dp = (this.h.dir !== 3) ? Island.DP_UNDERGROUND : Island.DP_WAVES;
      W.world.island.dm.add(part, dp);
      this.oldPos = np;

      this.star.x = np.x;
      this.star.y = np.y;
      this.star.rotation += 4;

      if (cc > 0.99) {
        this.oldPos = null;
        if (this.star.parent) this.star.parent.removeChild(this.star);
        const max = 32, cr = 3;
        for (let i = 0; i < max; i++) {
          const dust = this.getDust();
          const a = (i / max) * 6.28;
          const speed = Math.random() * 3;
          dust.vx = Math.cos(a) * speed;
          dust.vy = Math.sin(a) * speed - 1.5;
          dust.setPos(this.star.x + dust.vx * cr, this.star.y + dust.vy * cr);
        }
      }
    }

    if (this.coef === 1) {
      this.h.setSquare(this.trg);
      this.h.island.respawn = this.trg;
      this.prevIsland.kill();
      W.inter.majIslandName(this.h.island.getName());
      this.h.sprite.anim.goto(0);
      this.h.sprite.anim.stop();
      this.kill();
      W.world.setControl(true);
    }
  }
  getDust() {
    const p = new Part();
    p.setAnim(Gfx.fx.getAnim('twinkle_gray'));
    Col.overlay(p, Col.getRainbow2(Math.random()));
    p.frict = 0.95;
    p.weight = 0.05 + Math.random() * 0.05;
    p.timer = 12 + Math.trunc(Math.random() * 12);
    p.anim.gotoRandom();
    this.nextIsland.dm.add(p, Island.DP_FX);
    return p;
  }
  kill() {
    this.dead = true;
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
  }
}
