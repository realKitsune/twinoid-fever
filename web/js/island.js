// Portage de world/Square.hx, world/Island.hx, world/Ent.hx, world/ent/*,
// world/FeverHead.hx et world/gfx/Butterfly.hx.
// Espace logique : 200×218, tuiles de 16 px, île 32×32 tuiles.
import { DObj, DepthManager, Clip, Stage, random, mm } from './engine.js';
import { Num, Col, Filt, avm2Sort } from './lib.js';
import { Element, Sprite, Part } from './pix.js';
import { Rand } from './rand.js';
import { Gfx } from './gfx.js';
import { Data, R, isChest, Lang, ITEMS } from './data.js';
import { WorldData } from './worlddata.js';

export const Cs = {
  mcw: 400, mch: 400, mcrh: 436,
  DIR: [[1, 0], [0, 1], [-1, 0], [0, -1]],
  DDIR: [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]],
};

function shuffle(a, rnd = null) {
  const f = rnd ? (n) => rnd.random(n) : random;
  const b = [];
  while (a.length > 0) b.push(a.pop());
  while (b.length > 0) a.splice(f(a.length + 1), 0, b.pop());
}

// contexte global du monde (rempli par world.js pour éviter les cycles d'import)
export const W = {
  world: null,      // World
  loader: null,     // Loader
  inter: null,      // Inter
};

// ===== Square =====
export class Square {
  constructor(x, y, isl) {
    this.island = isl;
    this.x = x;
    this.y = y;
    this.id = 0;
    this.floor = 0;
    this.nei = [];
    this.dnei = [];
    this.rnei = [];
    this.ints = [];
    this.elements = [];
    this.type = 0;
    this.score = 0;
    this.a = 0;
    this.swell = 0;
    this.tswell = 0;
    this.swellNoise = Math.random() * 2 - 1;
    this.playable = false;
    this.win = false;
    this.ent = null;
    this.oceans = null;
    this.feverHead = null;
    isl.grid[x][y] = this;
    isl.squares.push(this);
  }
  majRealNeighbours() {
    this.rnei = [];
    if (!this.isWalkable()) return;
    for (let di = 0; di < 4; di++) {
      const nsq = this.dnei[di];
      if (nsq == null || !nsq.isWalkable()) continue;
      if (this.type === 1 && nsq.type === 1 && this.floor !== nsq.floor) continue;
      if ((this.type === 3 || nsq.type === 3) && di % 2 === 0) continue;
      this.rnei.push(nsq);
    }
  }
  addElement(type, str, fr = 0, ec = 0) {
    const sp = new Element();
    sp.visible = false;
    sp.x = (this.x + 0.5) * 16;
    sp.y = (this.y + 0.5) * 16;
    sp.x += this.island.seed.random(ec * 2) - ec;
    sp.y += this.island.seed.random(ec * 2) - ec;
    sp.drawFrame(Gfx.world.get(fr, str));
    this.elements.push({ sp, type });
    this.island.dm.add(sp, Island.DP_ELEMENTS);
  }
  conquest() { this.win = true; }
  distTo(sq) {
    const dx = this.x - sq.x, dy = this.y - sq.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
  isReachable() { return this.score > 0; }
  isBlock() { return this.ent != null && this.ent.block; }
  isWalkable() { return this.type === 1 || this.type === 3; }
  isWide() {
    let free = null;
    let swap = 0;
    for (let di = 0; di < 9; di++) {
      const d = Cs.DDIR[di % 8];
      const sq = this.island.grid[this.x + d[0]] && this.island.grid[this.x + d[0]][this.y + d[1]];
      if (!sq) return false;
      const walk = sq.isWalkable();
      if (free != null && free !== walk) swap++;
      free = walk;
    }
    return swap <= 2;
  }
  getMonsterData() { return this.ent.data; }
  getCenter() { return { x: (this.x + 0.5) * 16, y: (this.y + 0.5) * 16 }; }
  pushOcean(oc) {
    if (this.oceans == null) this.oceans = [];
    this.oceans.push(oc);
  }
  // SWELL
  setSwell(c, init = false) {
    this.tswell = c;
    if (init) {
      this.swell = c;
      this.paint();
    }
  }
  updateSwell() {
    if (this.tswell === this.swell) return;
    const dif = this.tswell - this.swell;
    const lim = 0.005;
    this.swell += Num.mm(-lim, dif * 0.1, lim);
    if (Math.abs(dif) < 0.02) this.swell = this.tswell;
    this.paint();
  }
  paint() {
    let c = 1 - this.swell;
    if (c < 1) c = Num.mm(0, c + this.swellNoise * 0.02, 1);
    // quantifié pour borner le cache de teintes additives (invisible à l'œil)
    c = Math.round(c * 32) / 32;
    for (const oc of (this.oceans || [])) {
      const dark = 0xAA6644;
      const color = Col.mergeCol(Gfx.worldColor, dark, c);
      Col.overlay(oc, color);
    }
  }
  heroIn() { if (this.ent) this.ent.heroIn(); }
  trigSide() { return this.ent ? this.ent.trigSide() : false; }
  isTrig() { return this.ent ? this.ent.isTrig() : false; }
}

// ===== Ent =====
export class Ent extends DObj {
  constructor(island, sq) {
    super();
    this.island = island;
    this.sq = sq;
    this.type = { k: 'EOther' };
    this.block = false;
    sq.ent = this;
    if (this.depth == null) this.depth = Island.DP_ELEMENTS;
    island.dm.add(this, this.depth);
    this.x = (sq.x + 0.5) * 16;
    this.y = (sq.y + 0.5) * 16;
  }
  heroIn() {}
  trigSide() { return false; }
  isTrig() { return false; }
  destroy(anim) { this.kill(); }
  kill() {
    if (this.parent) this.parent.removeChild(this);
    this.sq.ent = null;
  }
  getProtectValue() { return 0; }
  onComplete() {}
}

// ===== JumpStone =====
export class JumpStone extends Ent {
  constructor(island, sq, di) {
    super(island, sq);
    this.type = { k: 'EJumpStone', di };
    this.dir = di;
    // l'original fixe depth=DP_GROUND avant super : on re-place après coup
    if (this.parent) this.parent.removeChild(this);
    this.sq.ent = this;
    island.dm.add(this, Island.DP_GROUND);
    this.el = new Element();
    this.el.drawFrame(Gfx.world.get(0, 'jump_stone'));
    this.addChild(this.el);
  }
  heroIn() {
    const data = W.loader.data;
    if (data._rainbows > 0 || this.island.isSafe()) {
      W.world.hero.initJumpArrow(this.dir);
    } else {
      W.inter.displayHint(Lang.NO_MORE_RAINBOW);
    }
  }
  getProtectValue() {
    const d = Cs.DIR[this.dir];
    const np = WorldData.getPos(this.island.px + d[0], this.island.py + d[1]);
    const data = WorldData.me.getIslandData(np.x, np.y);
    return (data.dif > this.island.data.dif) ? 3 : -3;
  }
  onComplete() {
    this.el.drawFrame(Gfx.world.get(1, 'jump_stone'));
  }
}

// ===== Monster =====
// ===== « +X [jeton] » au-dessus du monstre qui explose =====
// Les jetons sont crédités par le serveur à la prochaine sauvegarde ; le barème par
// monstre (réglable en administration) arrive par /load (W.loader.monsterTokens).
let tokenIco = null;
class TokenGainEl extends DObj {
  constructor(amount) {
    super();
    this.txt = '+' + amount;
    if (!tokenIco) { tokenIco = new Image(); tokenIco.src = 'img/site/token.png'; }
  }
  draw(ctx) {
    ctx.font = '8px "fv-nokia", monospace';
    ctx.textBaseline = 'top';
    const w = Math.ceil(ctx.measureText(this.txt).width);
    // contour sombre : le texte doit rester lisible sur l'herbe comme sur le sable
    ctx.fillStyle = '#1d100c';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillText(this.txt, dx, dy);
    ctx.fillStyle = '#ffe24a';
    ctx.fillText(this.txt, 0, 0);
    if (tokenIco.complete && tokenIco.naturalWidth) ctx.drawImage(tokenIco, w + 2, -1, 9, 9);
  }
}
class TokenGain {
  constructor(island, x, y, amount) {
    this.el = new TokenGainEl(amount);
    this.el.x = Math.round(x - 8);
    this.el.y = Math.round(y - 18);   // juste au-dessus de la tête du monstre
    // plan des effets, au-dessus des monstres et décors : un ennemi placé plus bas
    // sur l'île ne doit pas recouvrir le texte
    island.dm.add(this.el, Island.DP_FX);
    this.timer = 0;
    this.dead = false;
    W.world.fxs.push(this);
  }
  update() {
    this.timer++;
    this.el.y -= 0.5;                          // le texte s'élève doucement…
    if (this.timer > 30) this.el.alpha -= 0.07; // …puis s'estompe
    if (this.timer > 30 && this.el.alpha <= 0) {
      if (this.el.parent) this.el.parent.removeChild(this.el);
      const i = W.world.fxs.indexOf(this);
      if (i >= 0) W.world.fxs.splice(i, 1);
      this.dead = true;
    }
  }
}

export class Monster extends Ent {
  constructor(island, sq, mt) {
    super(island, sq);
    this.type = { k: 'EMonster' };
    this.block = true;
    island.monsters.push(this);
    this.data = Data.DATA._monsters[mt];

    this.sprite = new Sprite();
    this.sprite.setAnim(Gfx.monsters.getAnim(this.data._anim));
    this.sprite.anim.gotoRandom();
    this.addChild(this.sprite);

    // STAIN : tache de corruption dans le masque du sol
    this.stain = new Clip(Stage.lib, 'McStain');
    this.stain.x = this.x;
    this.stain.y = this.y;
    this.stain.scaleX = this.stain.scaleY = 3;
    island.dirtMask.addChild(this.stain);

    this.sprite.y = this.data._oy;
    this.y += 4;
  }
  playRandomAnim() {}
  kill() {
    this.sprite.kill();
    super.kill();
    const i = this.island.monsters.indexOf(this);
    if (i >= 0) this.island.monsters.splice(i, 1);
  }
  death() {
    this.kill();
    new CheckIslandGrow(this.island, this.stain, this.sq);
    this.island.onDestroyMonster();
  }
  destroy(anim = '_explode') {
    const p = new Sprite();
    p.x = this.x + this.sprite.x;
    p.y = this.y + this.sprite.y;
    this.island.dm.add(p, Island.DP_ELEMENTS);
    p.setAnim(Gfx.monsters.getAnim(this.data._anim + anim));
    p.anim.loop = false;
    p.anim.onFinish = () => p.kill();
    // jetons gagnés sur ce monstre : petit « +X [jeton] » au-dessus de l'explosion
    const bar = (W.loader && W.loader.monsterTokens) || null;
    const gain = bar ? (bar[this.data._id] ?? 10) : 10;
    if (gain > 0) new TokenGain(this.island, p.x, p.y, gain);
    this.death();
  }
  trigSide() {
    if (!W.world.sendReady()) {
      W.world.setControl(true);
      return true;
    }
    if (W.loader.havePlay()) {
      W.world.launchLevel(this.sq);
    } else {
      W.inter.displayHint(Lang.NO_MORE_ICECUBE);
      W.world.setControl(true);
    }
    return true;
  }
  isTrig() { return true; }
}

// ===== Reward =====
export class Reward extends Ent {
  constructor(island, sq, t) {
    super(island, sq);
    this.type = { k: 'EBonus' };
    this.rew = t;
    this.el = new Element();
    this.el.y = -2;
    this.addChild(this.el);
    this.majGfx();
  }
  majGfx() {
    let fr = Reward.getFrame(this.rew);
    this.el.filters = [];
    if (Reward.isSuperChest(this.rew, this.sq.id)) {
      fr = Gfx.world.get(this.isWin() ? 3 : 2, 'chest');
      this.block = true;
    } else if (isChest(this.rew)) {
      fr = Gfx.world.get(this.isWin() ? 1 : 0, 'chest');
      this.block = true;
    } else {
      Filt.glow(this.el, 2, 4, 0x550000);
    }
    this.el.drawFrame(fr);
    this.el.visible = !this.isWin() || this.block;
  }
  heroIn() {
    if (!W.world.sendReady() || this.isWin()) return;
    this.grab();
    if (Reward.isContainer(this.rew)) this.majGfx();
    else this.kill();
  }
  trigSide() {
    if (!Reward.isContainer(this.rew)) return false;
    if (!W.world.sendReady()) {
      W.world.setControl(true);
      return true;
    }
    let ok = false;
    if (isChest(this.rew)) {
      ok = W.loader.data._inv._key > 0;
      if (!ok) W.inter.displayHint(Lang.NEED_KEY);
    }
    if (Reward.isSuperChest(this.rew, this.sq.id)) {
      ok = W.loader.have('Wand');
      if (!ok) W.inter.displayHint(Lang.NEED_WAND);
    }
    if (ok && !this.isWin()) {
      this.grab();
      const fr = Reward.getFrame({ k: 'Key' });
      new OpenChest(this, fr);   // rend la main (setControl) à la fin de l'animation
    } else {
      W.world.setControl(true);
    }
    return true;
  }
  isTrig() { return Reward.isContainer(this.rew) && !this.isWin(); }
  grab() {
    W.world.send({ k: '_Grab', squareId: this.sq.id, rew: this.rew });
    this.sq.conquest();
    W.inter.majStatus();
  }
  kill() {
    super.kill();
    this.el.visible = false;
  }
  isWin() {
    const sta = this.island.getStatus();
    switch (sta.k) {
      case 'DONE': return true;
      case 'EXPLORE': return sta.rew == null;
      default: return false;
    }
  }
  static getFrame(rew) {
    switch (rew.k) {
      case 'Item': return Gfx.inter.get(rew.item, 'items');
      case 'IBonus': return Gfx.inter.get(rew.b, 'bonus_island');
      case 'Cartridge': return Gfx.inter.get(4, 'bonus_ground');
      case 'Heart': return Gfx.inter.get(3, 'bonus_ground');
      case 'IceBig': return Gfx.inter.get(2, 'bonus_ground');
      case 'Ice': return Gfx.inter.get(1, 'bonus_ground');
      case 'Key': return Gfx.inter.get(0, 'bonus_ground');
      case 'GBonus': return Gfx.inter.get(rew.b, 'bonus_game');
      case 'Portal': return Gfx.world.get(0, 'portal');
    }
    return null;
  }
  static isSuperChest(rew, sqid) {
    switch (rew.k) {
      case 'Item': {
        const supers = ['MagicRing', 'Windmill', 'Voodoo_Doll', 'Voodoo_Mask'];
        return supers.includes(ITEMS[rew.item]);
      }
      case 'IceBig': return sqid % 4 === 0;
      case 'Cartridge': return rew.id % 8 === 0;
      default: return false;
    }
  }
  static isContainer(rew) { return isChest(rew); }
  getProtectValue() { return 5; }
}

// fx/OpenChest.hx : la clé part de Pousty vers le coffre, le coffre s'ouvre,
// la récompense en sort (masquée sous le couvercle) puis blanchit et disparaît.
export class OpenChest {
  constructor(ent, fr) {
    this.ent = ent;
    const h = W.world.hero;
    this.sprite = new Sprite();
    this.sprite.drawFrame(fr);
    Filt.glow(this.sprite, 2, 4, 0x550000);
    h.island.dm.add(this.sprite, Island.DP_FX);
    this.sprite.x = h.root.x;
    this.sprite.y = h.root.y - 8;
    const end = ent.sq.getCenter();
    this.tw = { sx: this.sprite.x, sy: this.sprite.y, ex: end.x, ey: end.y };
    this.coef = 0;
    this.step = 0;
    this.vy = 0;
    this.dead = false;
    W.world.setControl(false);
    W.world.fxs.push(this);
  }
  update() {
    switch (this.step) {
      case 0: {
        this.coef = Math.min(this.coef + 0.05, 1);
        const tw = this.tw;
        const p = { x: tw.sx + (tw.ex - tw.sx) * this.coef, y: tw.sy + (tw.ey - tw.sy) * this.coef };
        const d = Cs.DIR[[1, 0, 1, 0][W.world.hero.dir]] || [0, 0];
        const dist = Math.sin(this.coef * 3.14) * 20;
        p.x += d[0] * dist;
        p.y += d[1] * dist;
        this.sprite.x = Math.round(p.x);
        this.sprite.y = Math.round(p.y);
        if (this.coef === 1) this.open();
        break;
      }
      case 1:
        this.coef = Math.min(this.coef + 0.04, 1);
        this.sprite.y += this.vy;
        this.vy *= 0.8;
        if (this.coef === 1) { this.step++; this.coef = 0; }
        break;
      case 2:
        this.coef = Math.min(this.coef + 0.05, 1);
        // Col.setColor(sprite, 0, coef*255) : décalage additif → blanchit
        this.sprite.tint = this.coef > 0 ? { coef: this.coef, color: 0xFFFFFF } : null;
        if (this.coef === 1) {
          this.sprite.filters = [];
          this.sprite.tint = null;
          this.sprite.__clip = null;
          this.sprite.setAnim(Gfx.fx.getAnim('bonus_vanish'));
          const sp = this.sprite;
          sp.anim.onFinish = () => sp.kill();
          this.kill();
          W.world.setControl(true);
          W.inter.majStatus();
        }
        break;
    }
  }
  open() {
    this.coef = 0;
    this.step++;
    this.vy = -2.5;
    const max = 16, cr = 1;
    for (let i = 0; i < max; i++) {
      const a = i / max * 6.28;
      const speed = 0.5 + Math.random() * 5;
      const p = new Part();
      p.setAnim(Gfx.fx.getAnim('spark_twinkle'));
      p.anim.gotoRandom();
      W.world.hero.island.dm.add(p, Island.DP_FX);
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.xx = this.sprite.x + p.vx * cr;
      p.yy = this.sprite.y + p.vy * cr;
      p.timer = 10 + random(10);
      p.frict = 0.8;
      p.updatePos();
    }
    this.ent.majGfx();
    this.sprite.drawFrame(Reward.getFrame(this.ent.rew));
    // masque 16×32 au-dessus du point d'ouverture (repère du parent : dm plan)
    this.sprite.__clip = { x: this.sprite.x - 8, y: this.sprite.y - 32, w: 16, h: 32 };
  }
  kill() {
    this.dead = true;
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
  }
}

// ===== Statue =====
export class Statue extends Ent {
  constructor(island, sq, id) {
    super(island, sq);
    this.id = id;
    this.block = true;
    this.base = new Element();
    this.base.drawFrame(Gfx.world.get('statue'), 0.5, 0.85);
    this.addChild(this.base);
  }
  trigSide() {
    W.world.setControl(true);
    if (!W.world.sendReady()) return true;
    W.world.send({ k: '_SavePos', id: this.id });
    const col = Col.getRainbow(this.id / Data.STATUE_MAX);
    W.inter.setWarning(Lang.rep(Lang.BLESS, Lang.GODS[this.id]), col);
    return true;
  }
  isTrig() { return true; }
}

// ===== Portal =====
export class Portal extends Ent {
  static RUNE_POS = [2, 6, 2, 9, 1, 12, 16, 6, 16, 9, 16, 12, 9, 2];
  static me = null;
  constructor(island, sq) {
    super(island, sq);
    Portal.me = this;
    this.block = true;

    const base = new Element();
    base.y -= 4;
    base.drawFrame(Gfx.world.get('portal'));
    this.addChild(base);

    this.pow = 0;
    const runes = W.loader.getRunes();
    for (const id of runes) {
      const rune = new Sprite();
      rune.setAlign(0, 0);
      rune.setAnim(Gfx.world.getAnim('portal_stone'));
      this.addChild(rune);
      rune.x = base.x + Portal.RUNE_POS[id * 2] - 10;
      rune.y = base.y + Portal.RUNE_POS[id * 2 + 1] - 8;
      rune.anim.gotoRandom();
      this.pow++;
    }
    const light = new Sprite();
    light.setAnim(Gfx.world.getAnim('portal_light'));
    light.x = base.x;
    light.y = base.y + 2;
    light.alpha = this.pow / 6;
    light.anim.playSpeed = light.alpha;
    this.addChild(light);
  }
  trigSide() {
    // Portal.hx : sans les 7 runes (ou si l'on n'arrive pas par le sud),
    // le portail reste une simple pierre
    if (this.pow < Data.RUNE_MAX || !W.world.sendReady()
        || W.world.hero.sq.y - this.sq.y !== 1) {
      W.world.setControl(true);
      return true;
    }
    import('./endgame.js').then((m) => { new m.EnterPortal(); });
    return false;
  }
  isTrig() { return this.pow === Data.RUNE_MAX; }
  heroIn() {
    if (!W.world.sendReady()) return;
    const h = W.world.hero;
    h.goto(h.sq.dnei[3]);
  }
  getProtectValue() { return 10; }
}

// ===== FeverHead =====
export class FeverHead extends DObj {
  constructor(island, sq, seed) {
    super();
    this.first = true;
    this.x = (sq.x + 1) * 16;
    this.y = sq.y * 16 + 1;
    this.base = new Element();
    this.base.drawFrame(Gfx.world.get(seed.random(4), 'fever_head'), 0.5, 1);
    this.addChild(this.base);
    for (let i = 0; i < 2; i++) {
      const msq = island.grid[sq.x + i] && island.grid[sq.x + i][sq.y];
      if (msq) msq.feverHead = this;
    }
    this.by = this.base.y;
    this.dec = seed.rand() * 6.28;
    this.sink = 0;
    this.tsink = 0;
  }
  // masque : la tête est coupée sous la ligne de flottaison
  render(ctx) {
    if (!this.visible || this.alpha <= 0) return;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha *= this.alpha;
    const bby = 8, hh = 56;
    ctx.beginPath();
    ctx.rect(-16, bby - hh, 32, hh);
    ctx.ellipse(0, bby - 8 + 8, 16, 8, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(this.base.x, this.base.y);
    this.base.draw(ctx);
    ctx.restore();
  }
  setSink(n) {
    this.tsink = n;
    if (this.first) {
      this.first = false;
      this.sink = this.tsink;
      if (this.sink === 1) this.visible = false;
    }
  }
  update() {
    const loop = 128;
    const c = (W.world.timer % loop) / loop;
    const dc = Math.cos(this.dec + c * 6.28);
    this.base.y = Math.trunc(this.by + dc * 4 + this.sink * 42);
    const ds = this.tsink - this.sink;
    this.sink += ds * 0.03;
    if (this.sink > 0.95) this.alpha -= 0.01;
    if (this.alpha <= 0) this.visible = false;
  }
}

// ===== Butterfly =====
export class Butterfly extends Sprite {
  constructor(isl, sq, coef) {
    super();
    this.island = isl;
    this.square = sq;
    this.sprite = new Sprite();
    this.h = this.th = 2;
    this.dx = 0;
    this.dy = 0;
    this.sprite.setAnim(Gfx.fx.getAnim('butterfly'));
    this.addChild(this.sprite);
    isl.dm.add(this, Island.DP_ELEMENTS);
    const p = sq.getCenter();
    this.x = p.x;
    this.y = p.y;
    Col.overlay(this.sprite, Col.getRainbow2(coef));
    this.sc = 0;
    this.sprite.scaleX = this.sprite.scaleY = 0;
  }
  draw(ctx) {
    // ombre au sol
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 2, 1, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  update() {
    super.update();
    this.sprite.update();
    if (random(20) === 0) this.th = 2 + Math.random() * 14;
    this.h += (this.th - this.h) * 0.1;
    this.sprite.y = -this.h;
    if (random(20) === 0 && this.square.rnei.length > 0) {
      const a = this.square.rnei.slice();
      shuffle(a);
      this.square = a[0];
    }
    const p = this.square.getCenter();
    const tx = p.x + this.dx, ty = p.y + this.dy;
    this.x += (tx - this.x) * 0.1;
    this.y += (ty - this.y) * 0.1;
    if (random(20) === 0) this.dx = random(16) - 8;
    if (random(20) === 0) this.dy = random(16) - 8;
    if (this.sc < 1) this.sc += 0.1;
    this.sprite.scaleX = this.sprite.scaleY = this.sc;
  }
}

// ===== CheckIslandGrow (fx) =====
// Révèle/cache les éléments décoratifs selon la corruption (masque de taches),
// et fait rétrécir la tache du monstre tué.
export class CheckIslandGrow {
  constructor(isl, stain = null, sq = null) {
    this.island = isl;
    this.stain = stain;
    this.sq = sq;
    this.elements = [];
    for (const s of isl.zone) for (const el of s.elements) this.elements.push(el);
    this.timer = 26;
    this.dead = false;
    W.world.fxs.push(this);
  }
  update() {
    const a = this.elements.slice();
    for (const el of a) {
      const touch = this.island.dirtHitTest(el.sp.x, el.sp.y);
      let vis = touch;
      if (el.type === 1) vis = !touch;
      if (el.sp.visible !== vis) {
        const fx = new Grow(el.sp, vis);
        const i = this.elements.indexOf(el);
        if (i >= 0) this.elements.splice(i, 1);
        if (this.stain == null) fx.coef = 1;
      }
    }
    if (this.stain == null) {
      this.kill();
      return;
    }
    this.timer--;
    if (this.timer > 0) return;
    this.stain.scaleX -= 0.01;
    this.stain.scaleX *= 0.95;
    this.stain.scaleY = this.stain.scaleX;
    this.island.maskDirty = true;
    if (this.stain.scaleX < 0.05) {
      if (this.stain.parent) this.stain.parent.removeChild(this.stain);
      this.island.maskDirty = true;
      this.kill();
    }
  }
  kill() {
    this.dead = true;
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
  }
}

// fx/Grow.hx : apparition/disparition par zoom
export class Grow {
  constructor(mc, fadeIn = true, spc = 0.1, sc = 1.0) {
    this.mc = mc;
    this.fadeIn = fadeIn;
    this.spc = spc;
    this.scale = sc;
    this.coef = 0;
    mc.scaleX = mc.scaleY = fadeIn ? 0 : sc;
    if (fadeIn) mc.visible = true;
    this.dead = false;
    W.world.fxs.push(this);
  }
  update() {
    this.coef = Math.min(this.coef + this.spc, 1);
    let c = this.coef;
    if (!this.fadeIn) c = 1 - c;
    this.mc.scaleX = this.mc.scaleY = c * this.scale;
    if (this.coef === 1) {
      this.mc.visible = this.fadeIn;
      this.dead = true;
      const i = W.world.fxs.indexOf(this);
      if (i >= 0) W.world.fxs.splice(i, 1);
    }
  }
}

// ===== Island =====
export class Island extends DObj {
  static XMAX = 32;
  static YMAX = 32;
  static SIZE = 16;
  static DP_BUTS = 10;
  static DP_FX = 5;
  static DP_ELEMENTS = 4;
  static DP_WAVES = 3;
  static DP_GROUND = 2;
  static DP_UNDERGROUND = 1;
  static DP_BG = 0;

  constructor(px, py) {
    super();
    this.px = px;
    this.py = py;
    this.seed = new Rand(this.getSid());
    this.monsters = [];
    this.ocean = [];
    this.feverHeads = [];
    this.win = [];
    this.winAll = false;
    this.forceFlat = false;
    this.statueSquare = null;
    this.respawn = null;
    this.activeSquare = null;
    this.maskDirty = true;

    const status = this.getStatus();
    switch (status.k) {
      case 'DONE': this.winAll = true; break;
      case 'EXPLORE': for (const n of status.a) this.win.push(n); break;
    }

    this.data = WorldData.me.getIslandData(px, py);
    this.dm = new DepthManager(this);

    this.initGrid();
    this.gen();
    this.butterflyFreq = 1 + Math.trunc(Math.pow(this.seed.rand(), 0.5) * 70);

    if (this.winAll) {
      for (const sq of this.zone) sq.win = true;
    } else {
      // GARDE-FOU : `win` vient de la sauvegarde (cases déjà nettoyées) et
      // indexe `zone`. Un index hors bornes signale que l'île n'a pas été
      // régénérée à l'identique — on l'ignore au lieu de bloquer la partie,
      // et on le signale en console pour l'audit de fidélité de la carte.
      for (const id of this.win) {
        const sq = this.zone[id];
        if (sq == null) {
          console.warn(`[carte] île ${this.px},${this.py} : case nettoyée #${id} hors zone (${this.zone.length} cases) — génération divergente`);
          continue;
        }
        sq.win = true;
      }
    }
    for (const sq of this.squares) sq.majRealNeighbours();

    this.genElements();
    this.drawAll();
    // drawAll() ajoute le sol au MÊME plan (DP_GROUND) que les pierres de
    // saut, donc après elles : il les recouvrait entièrement. On les remonte
    // au-dessus du sol pour qu'elles restent repérables depuis l'île.
    for (const sq of this.squares)
      if (sq.ent != null && sq.ent.type.k === 'EJumpStone')
        this.dm.add(sq.ent, Island.DP_GROUND);
    this.genMonsters();
    for (const sq of this.squares) sq.majRealNeighbours();

    // SELECTOR
    this.selector = new Sprite();
    this.selector.setAnim(Gfx.world.getAnim('selector'));
    this.dm.add(this.selector, Island.DP_BUTS);
    this.selector.visible = false;
    Col.setPercentColor(this.selector, 1, 0xFFFFFF);

    new CheckIslandGrow(this);
    this.ssortElements();

    if (this.isSafe()) this.onComplete();
  }
  getStatus() { return W.loader.getIslandStatus(this.px, this.py); }
  getSid() { return this.px * WorldData.me.size + this.py; }

  initGrid() {
    this.grid = [];
    this.squares = [];
    for (let x = 0; x < Island.XMAX; x++) {
      this.grid[x] = [];
      for (let y = 0; y < Island.YMAX; y++) new Square(x, y, this);
    }
    for (const sq of this.squares) {
      for (const d of Cs.DIR) {
        const nx = sq.x + d[0];
        const ny = sq.y + d[1];
        if (this.isIn(nx, ny)) {
          const n = this.grid[nx][ny];
          sq.nei.push(n);
          sq.dnei.push(n);
        } else {
          sq.dnei.push(null);
        }
      }
    }
  }
  isIn(x, y) { return x >= 0 && x < Island.XMAX && y >= 0 && y < Island.YMAX; }

  // GENERATION A
  gen() {
    this.work = [];
    for (const sq of this.squares) {
      sq.floor = 0; sq.type = 0; sq.score = 0; sq.a = 0;
    }
    const mid = this.grid[Math.trunc(Island.XMAX * 0.5)][Math.trunc(Island.YMAX * 0.5)];
    this.paintSq(mid);
    for (let i = 0; i < this.data.geo.size; i++) this.expand();

    // FIRST RAISE
    this.work = [];
    for (const sq of this.squares) if (sq.type === 1) this.work.push(sq);
    this.raise(1);

    // SECOND RAISE
    for (let i = 0; i < 2; i++) {
      const a = this.getUpRect(this.work);
      for (const sq of this.work) sq.score = 0;
      for (const sq of a) sq.score = 1;
      const b = this.getUpRect(this.work);
      for (const sq of b) if (sq.score === 0) a.push(sq);
      this.work = a;
      this.raise(2 + i);
    }

    // ZONE
    this.zone = [];
    let id = 0;
    for (const sq of this.squares) if (sq.type === 1) {
      this.zone.push(sq);
      sq.id = id;
      for (let i = 0; i < 3; i++) sq.ints.push(this.seed.random(10000));
      id++;
    }
    if (!this.checkLevel()) this.gen();
  }
  expand() {
    for (const sq of this.work) {
      sq.score = 0;
      let di = 0;
      for (const n of sq.nei) {
        if (n.type === 1) sq.score += [4, 3, 4, 3][di];
        di++;
      }
    }
    avm2Sort(this.work, (a, b) => (a.score > b.score ? -1 : 1));
    const index = Math.trunc(Math.pow(this.seed.rand(), 3) * this.work.length);
    const sq = this.work[index];
    this.work.splice(index, 1);
    this.paintSq(sq);
  }
  paintSq(sq) {
    sq.type = 1;
    for (const n of sq.nei) if (n.a === 0) {
      n.a = 1;
      this.work.push(n);
    }
  }
  raise(f) {
    const a = [];
    for (const sq of this.work) {
      sq.type = 2;
      sq.floor = f - 1;
    }
    for (const sq of this.work) {
      if (sq.y === 0) return;
      const usq = this.grid[sq.x][sq.y - 1];
      a.push(usq);
      usq.type = 1;
      usq.floor = f;
    }
    for (const sq of a) {
      const i = this.work.indexOf(sq);
      if (i >= 0) this.work.splice(i, 1);
    }
    const b = this.work.slice();
    for (const sq of b) {
      const bot = sq.dnei[1];
      if (bot != null) {
        if (bot.type === 3) {
          this.work = [sq];
          break;
        }
        if (bot.type !== 1) {
          const i = this.work.indexOf(sq);
          if (i >= 0) this.work.splice(i, 1);
        }
      }
    }
    if (this.work.length > 0 && f > 1) {
      const sq = this.work[this.seed.random(this.work.length)];
      sq.type = 3;
    }
    this.work = a;
  }
  getZoneBounds(a) {
    const box = { xMin: 99, yMin: 99, xMax: -99, yMax: -99 };
    for (const sq of a) {
      if (sq.x < box.xMin) box.xMin = sq.x;
      if (sq.x > box.xMax) box.xMax = sq.x;
      if (sq.y < box.yMin) box.yMin = sq.y;
      if (sq.y > box.yMax) box.yMax = sq.y;
    }
    return box;
  }
  getUpRect(a) {
    const box = this.getZoneBounds(a);
    let width = box.xMax - box.xMin;
    const height = Math.trunc((box.yMax - box.yMin) * (0.1 + this.seed.rand() * 0.5));
    const mx = this.seed.random(width - 1);
    width -= mx;
    const start = this.seed.random(mx);
    box.xMin += start;
    box.xMax -= mx;
    box.yMax = box.yMin + height;
    const b = [];
    for (const sq of a) {
      if (sq.x >= box.xMin && sq.x <= box.xMax && sq.y >= box.yMin && sq.y <= box.yMax)
        b.push(sq);
    }
    return b;
  }
  checkLevel() {
    for (let i = 0; i < 2; i++) {
      for (const sq of this.squares) sq.majRealNeighbours();
      for (const sq of this.squares) sq.score = 0;
      this.work = [this.zone[0]];
      while (this.work.length > 0) this.explore();
      const a = [];
      for (const sq of this.zone) if (sq.score === 0) a.push(sq);
      if (a.length > 0) {
        if (i === 0) this.linkZone(a);
        if (i === 1) return false;
      }
    }
    return true;
  }
  explore() {
    const sq = this.work.shift();
    sq.score = 1;
    for (const nsq of sq.rnei) {
      if (nsq.score === 1) continue;
      this.work.push(nsq);
    }
  }
  linkZone(a) {
    for (const sq of this.zone) sq.score = 2;
    for (const sq of a) sq.score = 1;
    for (const sq of a) {
      for (let i = 0; i < 2; i++) {
        const di = [1, 3][i];
        const nsq = sq.dnei[di];
        if (nsq != null && nsq.floor > 0 && nsq.type === 2) {
          const nsq2 = nsq.dnei[di];
          if (nsq2 != null && nsq2.score === 2) {
            nsq.type = 3;
            return true;
          }
        }
      }
    }
    return false;
  }

  // GENERATION B
  genElements() {
    // JUMP STONES : un par côté sans mur
    for (let di = 0; di < 4; di++) {
      if (!this.data.walls[di]) {
        const box = this.getZoneBounds(this.zone);
        const a = [];
        let k = 0;
        while (a.length === 0) {
          for (const sq of this.zone) {
            let ok = false;
            switch (di) {
              case 0: ok = sq.x === box.xMax - k; break;
              case 1: ok = sq.y === box.yMax - k; break;
              case 2: ok = sq.x === box.xMin + k; break;
              case 3: ok = sq.y === box.yMin + k; break;
            }
            if (sq.ent != null) ok = false;
            if (ok) a.push(sq);
          }
          k++;
        }
        const sq = a[this.seed.random(a.length)];
        new JumpStone(this, sq, di);
      }
    }
    this.genBonus();
    // GFX ELEMENTS
    for (const sq of this.zone) {
      if (sq.ent != null) continue;
      for (let type = 0; type < 2; type++) {
        switch (type) {
          case 0:
            if (this.seed.random(24) === 0) sq.addElement(type, 'elements_dirt_medium', this.seed.random(5), 4);
            else if (this.seed.random(8) === 0) sq.addElement(type, 'elements_dirt_small', this.seed.random(8), 8);
            break;
          case 1:
            for (let i = 0; i < 3; i++) sq.addElement(type, 'elements_grass_medium', this.seed.random(5), 7);
            break;
        }
      }
    }
  }
  genBonus() {
    const rew = this.data.rew;
    if (rew == null) return;
    if (rew.k === 'Portal') {
      new Portal(this, this.zone[8]);
      return;
    }
    const sq = this.getCornerSquare();
    new Reward(this, sq, rew);
    if (this.data.statue >= 0) this.statueSquare = this.getWideSquare();
  }
  genMonsters() {
    const a = [];
    for (const sq of this.zone) {
      sq.score = 0;
      if (sq.ent == null) a.push(sq);
    }
    for (const sq of a) {
      for (const nsq of sq.dnei) {
        sq.score += this.seed.random(3);
        if (nsq != null && nsq.ent != null) sq.score += nsq.ent.getProtectValue();
      }
    }
    shuffle(a, this.seed);
    avm2Sort(a, (u, v) => (u.score > v.score ? -1 : 1));

    const b = [];
    for (const mid of this.data.geo.monsters) {
      const sq = a.shift();
      b.push(sq);
      for (const nsq of sq.dnei) if (nsq) nsq.score -= 2;
      avm2Sort(a, (u, v) => (u.score > v.score ? -1 : 1));
      if (a.length === 0) break;
    }
    for (const mid of this.data.geo.monsters) {
      const sq = b.shift();
      if (sq == null) break;
      if (sq.win) continue;
      new Monster(this, sq, mid);
      if (b.length === 0) break;
    }
    if (this.data.rew && this.data.rew.k === 'Portal' && Portal.me && Portal.me.pow === Data.RUNE_MAX)
      new Monster(this, Portal.me.sq.dnei[1], 11);

    this.displayStatue(false);
  }
  getCornerSquare() {
    const a = [];
    for (const sq of this.zone) {
      if (sq.ent != null || sq.type !== 1) continue;
      a.push(sq);
    }
    shuffle(a, this.seed);
    avm2Sort(a, (u, v) => (u.rnei.length < v.rnei.length ? -1 : 1));
    return a[0];
  }
  getWideSquare() {
    const a = [];
    for (const sq of this.zone) if (sq.isWide()) a.push(sq);
    if (a.length === 0) return null;
    return a[this.seed.random(a.length)];
  }

  ssortElements() { this.dm.ysort(Island.DP_ELEMENTS); }

  // DRAW : sol en deux couches (dirt masquée par les taches + grass)
  drawAll() {
    const S = Island.SIZE;
    this.dirtCv = document.createElement('canvas');
    this.grassCv = document.createElement('canvas');
    this.dirtCv.width = this.grassCv.width = Island.XMAX * S;
    this.dirtCv.height = this.grassCv.height = Island.YMAX * S;
    this.maskCv = document.createElement('canvas');
    this.maskCv.width = this.dirtCv.width;
    this.maskCv.height = this.dirtCv.height;
    this.compCv = document.createElement('canvas');
    this.compCv.width = this.dirtCv.width;
    this.compCv.height = this.dirtCv.height;

    // conteneur des taches (rendu dans maskCv à la demande)
    this.dirtMask = new DObj();

    const ground = new DObj();
    const island = this;
    ground.draw = function (ctx) {
      ctx.drawImage(island.grassCv, 0, 0);
      island.composeDirt();
      ctx.drawImage(island.compCv, 0, 0);
    };
    this.dm.add(ground, Island.DP_GROUND);

    this.getMap(0, this.dirtCv);
    this.getMap(1, this.grassCv);
  }
  composeDirt() {
    // les taches bougent (anim 31 frames + rétrécissement) : on recompose
    // chaque frame tant qu'il y a des taches
    if (!this.maskDirty && this.dirtMask.children.length === 0) return;
    const mc = this.maskCv.getContext('2d');
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.clearRect(0, 0, this.maskCv.width, this.maskCv.height);
    this.dirtMask.render(mc);
    const cc = this.compCv.getContext('2d');
    cc.setTransform(1, 0, 0, 1, 0, 0);
    cc.globalCompositeOperation = 'source-over';
    cc.clearRect(0, 0, this.compCv.width, this.compCv.height);
    cc.drawImage(this.dirtCv, 0, 0);
    cc.globalCompositeOperation = 'destination-in';
    cc.drawImage(this.maskCv, 0, 0);
    cc.globalCompositeOperation = 'source-over';
    this.maskDirty = this.dirtMask.children.length > 0;
    this.maskData = null;
  }
  dirtHitTest(x, y) {
    // opacité de la couche dirt composée au point (coords île)
    if (!this.maskData) {
      // Le premier CheckIslandGrow (init de l'île) tourne AVANT le premier rendu du
      // sol : la composition terre×taches n'avait pas encore eu lieu, compCv était
      // vide, aucun point ne « touchait » la terre — fleurs visibles et taches de
      // terre cachées sous les monstres, jusqu'au premier monstre tué. Dans Flash le
      // hitTestPoint lisait le bitmap masqué à jour ; on compose donc ici au besoin.
      this.composeDirt();
      const cc = this.compCv.getContext('2d');
      this.maskData = cc.getImageData(0, 0, this.compCv.width, this.compCv.height);
    }
    const xi = Math.trunc(x), yi = Math.trunc(y);
    if (xi < 0 || yi < 0 || xi >= this.compCv.width || yi >= this.compCv.height) return false;
    return this.maskData.data[(yi * this.compCv.width + xi) * 4 + 3] > 0;
  }
  getMap(style, cv) {
    const S = Island.SIZE;
    const ctx = cv.getContext('2d');
    for (const sq of this.squares) {
      switch (sq.type) {
        case 0: break;
        case 1: {
          let n = 0;
          let id = 1;
          for (const nsq of sq.dnei) {
            if (nsq != null && (nsq.type === 1 || nsq.type === 2) && nsq.floor >= sq.floor)
              n += Math.pow(2, id);
            id = (id + 1) % 4;
          }
          const fr = Gfx.world.get(n, style === 0 ? 'dirt' : 'grass');
          fr.drawAtWithAlpha(ctx, sq.x * S, sq.y * S);
          sq.score = n;
          break;
        }
        case 2:
        case 3: {
          if (style === 1) {
            sq.score = sq.dnei[3].score;
            const fr = Gfx.world.get(sq.score, 'cliff');
            if (sq.floor === 0) {
              for (let i = 0; i < 2; i++) {
                const el = new Element();
                el.drawFrame(fr, 0, 0);
                el.x = sq.x * 16;
                el.y = (sq.y + i) * 16;
                this.dm.add(el, Island.DP_BG);
              }
              continue;
            }
            fr.drawAtWithAlpha(ctx, sq.x * S, sq.y * S);
            if (sq.type === 3) {
              const ladder = Gfx.world.get('ladder');
              ladder.drawAtWithAlpha(ctx, sq.x * S, sq.y * S);
            }
          }
          break;
        }
      }
    }
  }

  // UPDATE
  update() {
    for (const h of this.feverHeads) h.update();
    this.updateOcean();
  }

  mapDistanceFrom(sq) {
    for (const s of this.squares) s.score = -1;
    sq.score = 0;
    this.work = [sq];
    while (this.work.length > 0) {
      const s = this.work.shift();
      for (const nsq of s.rnei) {
        if (nsq.score > -1) continue;
        nsq.score = s.score + 1;
        if (nsq.isBlock()) {
          nsq.score = nsq.isTrig() ? 99 : -1;
        } else {
          this.work.push(nsq);
        }
      }
    }
  }
  seekJumpStone(dir) {
    for (const sq of this.zone) {
      if (sq.ent == null) continue;
      if (sq.ent.type.k === 'EJumpStone' && sq.ent.type.di === dir) return sq;
    }
    return null;
  }

  // OCEAN
  attachOcean() {
    // HEADS
    this.feverHeads = [];
    const seed = new Rand(this.getSid());
    seed.random(2000);
    const max = 12 + seed.random(50);
    for (let i = 0; i < max; i++) {
      const x = seed.random(Island.XMAX - 1);
      const y = seed.random(Island.YMAX);
      const sq = this.grid[x][y];
      if (sq.type !== 0) continue;
      let ok = true;
      for (let dx = -2; dx < 2 && ok; dx++) {
        for (let dy = -4; dy < 4; dy++) {
          const nx = x + dx, ny = y + dy;
          if (this.isIn(nx, ny)) {
            const nsq = this.grid[nx][ny];
            if (nsq.feverHead != null || nsq.type !== 0) { ok = false; break; }
          }
        }
      }
      if (!ok) continue;
      const h = new FeverHead(this, sq, seed);
      this.dm.add(h, Island.DP_BG);
      this.feverHeads.push(h);
    }
    // WAVES
    for (let x = 0; x < Island.XMAX; x++) {
      for (let y = 0; y < Island.YMAX; y++) {
        const sq = this.grid[x][y];
        if (sq.type !== 0) continue;
        this.ocean.push(sq);
        const el = new Element();
        el.drawFrame(Gfx.world.get('waves_3'), 0, 0);
        el.x = sq.x * 16;
        el.y = sq.y * 16;
        sq.pushOcean(el);
        this.dm.add(el, Island.DP_BG);
      }
    }
    this.dm.ysort(Island.DP_BG);
    // l'eau prend d'emblée sa teinte définitive (init = true) : le fondu
    // progressif est réservé aux CHANGEMENTS en cours de partie (mort d'un
    // monstre), pas à l'arrivée sur l'île.
    this.paintOcean(true);
  }
  static getSynchro(x, y) { return x * 2 + y; }
  paintOcean(init = false) {
    // gradient blanc autour de chaque monstre, rendu 1 px par tuile
    const cv = document.createElement('canvas');
    cv.width = Island.XMAX;
    cv.height = Island.YMAX;
    const c = cv.getContext('2d');
    // l'original peint dans un BitmapData OPAQUE noir : sur un canvas
    // transparent, un blanc à 10 % d'alpha ressort quand même à 255 dans le
    // canal rouge qu'on relit — toute l'eau effleurée virait alors au marron
    // plein, d'où la frontière nette au lieu d'un dégradé.
    c.fillStyle = '#000';
    c.fillRect(0, 0, Island.XMAX, Island.YMAX);
    for (const mon of this.monsters) {
      const g = c.createRadialGradient(mon.sq.x + 2, mon.sq.y, 0, mon.sq.x + 2, mon.sq.y, 12);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, Island.XMAX, Island.YMAX);
    }
    const data = c.getImageData(0, 0, Island.XMAX, Island.YMAX).data;
    for (let x = 0; x < Island.XMAX; x++) {
      for (let y = 0; y < Island.YMAX; y++) {
        const v = data[(y * Island.XMAX + x) * 4] / 255;
        const cc = 1 - v;
        const sq = this.grid[x][y];
        if (sq.oceans != null) {
          if (sq.feverHead != null) sq.feverHead.setSink(cc);
          sq.setSwell(1 - cc, init);
        }
      }
    }
  }
  updateOcean() {
    const speed = 40;
    const dec = (W.world.timer % speed) / speed;
    for (const sq of this.ocean) {
      sq.updateSwell();
      const freq = 48 - sq.swell * 24;
      const c = (Island.getSynchro(sq.x, sq.y) % freq) / freq + dec;
      for (const oc of (sq.oceans || [])) {
        const amp = 1 + sq.swell * 7;
        oc.y = sq.y * 16 + Math.round(Math.cos(c * 6.28) * amp);
      }
    }
  }

  onDestroyMonster() {
    this.paintOcean();
    if (this.isSafe()) {
      this.onComplete();
      this.displayStatue(true);
    }
  }
  onComplete() {
    this.spawnButterflies();
    for (const sq of this.zone) if (sq.ent != null) sq.ent.onComplete();
  }
  displayStatue(anim) {
    if (this.monsters.length > 0 || this.statueSquare == null) return;
    new Statue(this, this.statueSquare, this.data.statue);
  }
  isSafe() { return this.monsters.length === 0; }
  spawnButterflies() {
    const colors = 10;
    for (const sq of this.zone)
      if (sq.isWalkable() && sq.ints[0] % this.butterflyFreq === 0)
        new Butterfly(this, sq, (sq.ints[1] % colors) / colors);
  }

  // INTERFACE
  rollOver(x, y) {
    if (!this.isIn(x, y)) return;
    const sq = this.grid[x][y];
    if (this.activeSquare === sq) return;
    this.unselectSquare();
    this.selectSquare(sq);
  }
  selectSquare(sq) {
    this.selector.x = (sq.x + 0.5) * 16;
    this.selector.y = (sq.y + 0.5) * 16;
    this.selector.visible = sq.isReachable();
    this.activeSquare = sq;
    Col.setPercentColor(this.selector, 1, 0xFFFFFF);
  }
  unselectSquare() {
    if (this.selector != null) this.selector.visible = false;
    this.activeSquare = null;
  }

  get(x, y) {
    if (!this.isIn(x, y)) return null;
    return this.grid[x][y];
  }
  getName() {
    return Lang.ISLAND + ' [' + Math.trunc(this.px - WorldData.me.size * 0.5) + ',' + Math.trunc(this.py - WorldData.me.size * 0.5) + ']';
  }
  getNextIslandPos(di) {
    const d = Cs.DIR[di];
    const nx = Math.trunc(Num.sMod(this.px + d[0], WorldData.me.size));
    const ny = Math.trunc(Num.sMod(this.py + d[1], WorldData.me.size));
    return { x: nx, y: ny };
  }

  kill() {
    if (this.selector != null) this.selector.kill();
    while (this.monsters.length > 0) this.monsters.pop().kill();
    // détache les Sprites pix appartenant à cette île du registre global
    for (const sp of Sprite.all.slice())
      if (this.contains(sp)) sp.kill();
    if (this.parent != null) this.parent.removeChild(this);
  }
}
