// Portage de world/Inter.hx : barres haut/bas du HUD monde, glaçons/arcs-en-
// ciel/clé, nom d'île, avertissements, bulles d'aide et l'inventaire complet
// (sac : objets, bonus de jeu et d'île, abonnements, cœurs).
import { DObj, TextField, Stage, wrapText } from './engine.js';
import { DepthManager } from './engine.js';
import { Element, Sprite } from './pix.js';
import { Gfx } from './gfx.js';
import { Lang, Data, ITEMS } from './data.js';
import { Col } from './lib.js';
import { W } from './island.js';
import { WorldData } from './worlddata.js';

export class Inter {
  static BH = 13;
  static BGH = 74;
  static FADE = 60;
  static BLUE_DARK = 0x101f41;

  constructor() {
    W.inter = this;
    this.width = 200;                  // Cs.mcw * 0.5
    this.freeze = false;
    this.bagRollOver = false;
    this.warningTimer = null;
    this.statusIcons = [];
    this.lastIceCube = null;
    this.lastPinkIceCube = null;
    this.state = 'PLAY';
    this.step = 0;
    this.coef = 0;
    this.buts = [];
    this.currentIcon = null;
    this.mcInv = null;
    // voile d'assombrissement de l'île pendant l'inventaire
    this.veil = new DObj();
    this.veil.alpha = 0;
    this.veil.draw = (ctx) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 200, 218);
    };
    W.world.dm.add(this.veil, 1);
    this.__click = () => this.click();
    Stage.addEventListener('mouseDown', this.__click);

    // BARS
    this.bars = [];
    for (let i = 0; i < 2; i++) {
      const sp = new DObj();
      W.world.dm.add(sp, 2 /* DP_INTER */);
      if (i === 0) {
        const bg = new Element();
        bg.draw = (ctx) => {
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, this.width, Inter.BH);
        };
        sp.addChild(bg);
      }
      sp.y = (218 - Inter.BH) * i;     // Cs.mcrh*0.5 - BH
      this.bars.push({ bg: sp, dm: new DepthManager(sp) });
    }

    // INV (fond de la barre du bas)
    const inv = new Element();
    inv.drawFrame(Gfx.inter.get('inv'), 0, 0);
    this.bars[1].dm.add(inv, 0);

    // BAG
    this.bag = new Sprite();
    this.bag.setAnim(Gfx.inter.getAnim('bag'), false);
    this.bag.anim.play(0);
    this.bag.x = 8;
    this.bag.y = 6;
    this.bars[1].dm.add(this.bag, 0);

    // KEY (écart : l'original mettait le texte à key.x+5, ce qui colle la
    // clé au chiffre avec notre rendu nokia — on aère de 2px de chaque côté)
    const key = new Element();
    key.drawFrame(Gfx.inter.get(0, 'bonus_ground'));
    key.x = this.width - 16;
    key.y = 6;
    this.bars[1].dm.add(key, 0);

    this.fieldKey = new TextField();
    this.fieldKey.x = key.x + 7;
    this.fieldKey.y = 3;
    this.fieldKey.text = '0';
    this.bars[1].dm.add(this.fieldKey, 0);

    // ISLAND NAME (aligné vers le bas de la bande noire, comme l'original)
    this.field = new TextField();
    this.field.y = 3;
    this.field.filters = [{ type: 'glow', color: 0, alpha: 1, blur: 2, strength: 2 }];
    this.bars[1].dm.add(this.field, 0);

    this.majStatus();
  }

  majStatus() {
    const dm = this.bars[0].dm;
    const d = W.loader.data;
    while (this.statusIcons.length > 0) this.statusIcons.pop().kill();
    this.lastIceCube = null;
    this.lastPinkIceCube = null;

    // PLAYS — la bande tient 12 glaçons : les roses ne sont détaillés un par un que
    // s'ils tiennent avec les bleus (0 bleu → 12 roses max, 3 bleus → 9, 4 → 8…) ;
    // au-delà, un seul rose suivi du nombre (l'original s'arrêtait à 10 roses, fixe).
    let bx = 7;
    const a = [];
    const maxPink = 12 - (d._dailyPlays || 0);
    if (d._plays <= maxPink) {
      for (let i = 0; i < d._plays; i++) a.push(1);
    } else {
      const sp = this.getIceCube(1);
      sp.x = bx;
      const field = new TextField();
      field.text = String(d._plays);
      field.x = bx + 5;
      const el = new Element();
      el.addChild(field);
      dm.add(el, 0);
      this.statusIcons.push(el);
      this.lastPinkIceCube = sp;
      bx = Math.trunc(field.x + field.textWidth + 7);
    }
    for (let i = 0; i < d._dailyPlays; i++) a.push(0);

    let id = 0;
    for (const n of a) {
      const sp = this.getIceCube(n);
      sp.x = bx + id * 11;
      id++;
      this.lastIceCube = sp;
      if (n === 1) this.lastPinkIceCube = sp;
    }

    // RAINBOW
    this.lrx = this.width;      // borne gauche des arcs (Prisme s'y arrête)
    for (let i = 0; i < d._rainbows; i++) {
      const sp = new Element();
      dm.add(sp, 0);
      sp.drawFrame(Gfx.inter.get('rainbow'));
      sp.x = this.width - (10 + i * 11);
      sp.y = 7;
      this.lrx = sp.x;
      this.statusIcons.push(sp);
    }

    // KEY
    let n = d._inv._key;
    if (n > 9) n = 9;
    this.fieldKey.text = String(n);
  }
  getIceCube(fr) {
    const sp = new Element();
    this.bars[0].dm.add(sp, 0);
    sp.drawFrame(Gfx.inter.get(fr, 'icecube'));
    sp.y = 7;
    this.statusIcons.push(sp);
    return sp;
  }
  // Inter.hx : le Prisme fait glisser le dernier glaçon vers les arcs-en-ciel
  getLastIceCube() {
    let cube = this.lastIceCube;
    if (cube == null) {
      cube = this.getIceCube(1);
      cube.x = 7;
    }
    return cube;
  }
  getLastPinkIceCube() {
    return this.lastPinkIceCube;
  }

  majIslandName(name = null) {
    if (name == null) name = W.world.hero.island.getName();
    // les balises <font> de Lang sont ignorées (couleur gérée par textColor)
    this.field.text = String(name).replace(/<[^>]*>/g, '');
    const w = this.field.textWidth + 3;
    this.field.width = w;
    this.field.align = 2;
    this.field.x = Math.trunc((this.width - w) * 0.5);
  }

  update() {
    if (this.freeze) return;
    switch (this.state) {
      case 'PLAY': {
        const fl = W.world.control && this.mouseInBar();
        if (this.bagRollOver !== fl) {
          this.bagRollOver = fl;
          this.majIslandName(fl ? Lang.CHECK_INVENTORY : null);
          this.bag.anim.play(fl ? 1 : -1);
        }
        break;
      }
      case 'INVENTORY':
        this.updateInventory();
        if (this.clover) {
          const c = this.clover;
          c.t += 0.25;
          const k = (Math.sin(c.t) * 0.5 + 0.5) * c.power;
          c.el.alpha = 1 - k * 0.8;
          c.el.setScale(1 + k);
        }
        break;
    }
    if (this.bag.anim) this.bag.update();

    if (this.warningTimer != null) {
      this.field.visible = this.warningTimer % 10 < 7;
      if (this.warningTimer-- === 0) {
        this.warningTimer = null;
        this.field.textColor = 0xFFFFFF;
        this.cleanName();
        this.field.visible = true;
      }
    }
  }
  mouseInBar() {
    // comme l'original : bars[1].bg.mouseY > 0
    return this.bars[1].bg.mouseY > 0;
  }

  // ===== INVENTAIRE =====
  click() {
    if (this.freeze) return;
    switch (this.state) {
      case 'PLAY':
        if (this.bagRollOver && W.world.control && W.world.hero.isWaiting())
          this.openInventory();
        break;
      case 'INVENTORY':
        if (this.step === 1) {
          if (this.currentIcon != null && this.currentIcon.action != null) this.currentIcon.action();
          else if (this.bars[1].bg.mouseY < 0) {
            W.world.setControl(true);
            this.closeInventory();
          }
        }
        break;
    }
  }
  openInventory() {
    this.hideHint();
    this.step = 0;
    this.coef = 0;
    this.state = 'INVENTORY';
    W.world.setControl(false);
    this.cleanName();

    this.mcInv = new DObj();
    this.mcInv.y = 24;
    this.bars[1].dm.add(this.mcInv, 1);
    this.idm = new DepthManager(this.mcInv);
    this.buts = [];

    const data = W.loader.data;
    const inv = data._inv;
    const me = this;

    // BONUS JEU (utilisés en combat)
    const bg = [inv._cheese, inv._leaf, inv._knife];
    for (let i = 0; i < 3; i++) {
      const but = this.getBut(bg[i]);
      but.el.drawFrame(Gfx.inter.get(i, 'bonus_game'));
      but.box.x = 12;
      but.box.y = i * 16;
      but.name = Lang.BONUS_GAME_NAMES[i];
      but.desc = Lang.BONUS_GAME_DESC[i];
    }

    // BONUS ÎLE (sorcellerie)
    const bi = [inv._volt, inv._fireball, inv._tornado];
    for (let i = 0; i < 3; i++) {
      const but = this.getBut(bi[i]);
      but.el.drawFrame(Gfx.inter.get(i, 'bonus_island'));
      but.box.x = 36;
      but.box.y = i * 16;
      but.name = Lang.BONUS_ISLAND_NAMES[i];
      but.desc = Lang.BONUS_ISLAND_DESC[i];
      but.action = () => me.launchIslandBonus(i);
    }

    // ABONNEMENTS QUOTIDIENS
    for (let i = 0; i < 2; i++) {
      const ok = i === 0
        ? inv._cheese > 0 && inv._leaf > 0 && inv._knife > 0
        : inv._volt > 0 && inv._fireball > 0 && inv._tornado > 0;
      const but = this.getBut(1);
      but.el.drawFrame(Gfx.inter.get(i, 'bonus_daily'));
      but.box.x = 12 + i * 24;
      but.box.y = 48;
      but.name = Lang.BONUS_DAILY_NAMES[i];
      but.desc = ok ? Lang.BONUS_DAILY_DESC[i + 2] : Lang.BONUS_DAILY_DESC[i];
      if (!ok) but.box.alpha = 0.4;
    }

    // OBJETS (7 par ligne)
    const owned = [];
    for (let i = 0; i < 28; i++) owned.push(false);
    for (const item of data._items) owned[item] = true;
    for (let i = 0; i < 28; i++) {
      const but = this.getBut(owned[i] ? 1 : 0);
      but.el.drawFrame(Gfx.inter.get(i, 'items'));
      but.box.x = 60 + (i % 7) * 16;
      but.box.y = Math.trunc(i / 7) * 16;
      but.name = Lang.ITEM_NAMES[i];
      but.desc = Lang.ITEM_DESC[i];
      but.action = () => me.useItem(i);

      // TRÈFLE : son icône rayonne quand une cartouche non ramassée est
      // proche. ADAPTATION : mt.fx.Radiate (halo pulsé) devient une
      // pulsation d'échelle et d'alpha de l'icône, d'autant plus forte que
      // la cartouche est proche.
      if (i === 4 && owned[i]) {
        const n = this.getCartProximity();
        this.clover = n == null ? null
          : { el: but.el, power: [0.25, 0.1, 0.02][n], t: 0 };
      }
    }

    // CŒURS
    const h = this.getBut(1);
    const hn = data._hearts % 4;
    h.el.drawFrame(Gfx.inter.get(hn, 'big_heart'));
    h.box.x = 183;
    h.box.y = 6;
    h.name = Lang.HEARTS_DESC[0];
    h.desc = Lang.HEARTS_DESC[1];
    if (hn > 0) {
      h.name = hn + Lang.HEARTS_DESC[2];
      h.desc = Lang.HEARTS_DESC[3];
    }
    const hmax = W.loader.getLifeMax();
    for (let id = 0; id < Data.START_HEARTS + Data.EXTRA_HEARTS; id++) {
      const el = new Element();
      this.idm.add(el, 1);
      el.x = h.box.x - 9 + (id % 3) * 9;
      el.y = h.box.y + 21 + Math.trunc(id / 3) * 8;
      el.drawFrame(Gfx.inter.get(id < hmax ? 0 : 2, 'heart'));
    }
  }
  closeInventory() {
    this.step = 2;
    this.coef = 0;
    this.buts = [];
    this.unselect();
    if (this.mcInv && this.mcInv.parent) this.mcInv.parent.removeChild(this.mcInv);
    this.mcInv = null;
  }
  updateInventory() {
    const by = 218 - Inter.BH;
    switch (this.step) {
      case 0: {
        this.coef = Math.min(this.coef + 0.1, 1);
        const c = 0.5 - Math.cos(this.coef * 3.14) * 0.5;
        this.bars[1].bg.y = by - c * Inter.BGH;
        this.veil.alpha = (Inter.FADE * c) / 255;
        if (this.coef === 1) this.step++;
        break;
      }
      case 1: {
        const cur = this.getCurrentIcon();
        if (cur !== this.currentIcon) this.select(cur);
        if (this.currentIcon == null) {
          if (this.bars[1].bg.mouseY < 0) this.setNameSilent(Lang.BACK_TO_GAME);
          else this.cleanName();
        }
        break;
      }
      case 2: {
        this.coef = Math.min(this.coef + 0.1, 1);
        const c = 0.5 + Math.cos(this.coef * 3.14) * 0.5;
        this.bars[1].bg.y = by - c * Inter.BGH;
        this.veil.alpha = (Inter.FADE * c) / 255;
        if (this.coef === 1) {
          this.state = 'PLAY';
          this.bagRollOver = true;
        }
        break;
      }
    }
  }
  getCurrentIcon() {
    for (const b of this.buts) {
      const dist = Math.max(Math.abs(b.el.mouseX), Math.abs(b.el.mouseY));
      if (dist < b.el.width * 0.5) return b;
    }
    return null;
  }
  select(ico) {
    if (this.currentIcon != null) this.unselect();
    if (ico == null || !ico.active) return;
    this.setNameSilent(ico.name);
    this.currentIcon = ico;
    this.idm.over(ico.box);
    const pow = 2;
    ico.el.filters = [
      { type: 'glow', color: 0, alpha: 1, blur: 2, strength: pow },
      { type: 'glow', color: 0xFFFFFF, alpha: 1, blur: 2, strength: pow },
    ];
    this.displayHint(ico.desc);
  }
  unselect() {
    this.hideHint();
    this.cleanName();
    if (this.currentIcon == null) return;
    this.currentIcon.el.filters = [];
    this.currentIcon = null;
  }
  setNameSilent(str) {
    this.field.textColor = 0xFFFFFF;
    this.field.visible = true;
    this.warningTimer = null;
    this.majIslandName(str);
  }
  getBut(n) {
    const box = new DObj();
    const el = new Element();
    this.idm.add(box, 0);
    box.addChild(el);
    const o = { action: null, el, box, active: true, name: 'nom', desc: 'description' };
    if (n === 0) {
      Col.setPercentColor(el, 1, Inter.BLUE_DARK);
      o.active = false;
    } else if (n > 1) {
      const field = new TextField();
      field.x = 1;
      field.y = -1;
      field.text = String(n);
      field.filters = [{ type: 'glow', color: 0, alpha: 1, blur: 2, strength: 2 }];
      box.addChild(field);
    }
    this.buts.push(o);
    return o;
  }

  // ===== ACTIONS =====
  async launchIslandBonus(id) {
    const counts = [W.loader.data._inv._volt, W.loader.data._inv._fireball, W.loader.data._inv._tornado];
    if (counts[id] <= 0) return;
    const { Sorcery } = await import('./modules.js');
    const fx = new Sorcery(id);
    if (fx.ok) this.closeInventory();
    else this.setWarning(Lang.NO_MONSTER);
  }
  async useItem(i) {
    const name = ITEMS[i];
    const data = W.loader.data;
    const havePlay = data._plays + data._dailyPlays > 0;
    const mod = await import('./modules.js');
    switch (name) {
      case 'Prisme':
        if (data._rainbows > 3) this.setWarning(Lang.TOO_MUCH_RAINBOW);
        else if (!havePlay) this.setWarning(Lang.NO_MORE_ICECUBE);
        else {
          W.world.send({ k: '_Prism' });
          new mod.Prism();
        }
        break;
      case 'Dice':
        if (data._rainbows <= 0) this.setWarning(Lang.NO_MORE_RAINBOW);
        else new mod.Dice();
        break;
      case 'RainbowString': {
        const p = data._savePoint;
        if (p == null) this.setWarning(Lang.NO_STATUE);
        else {
          this.closeInventory();
          W.world.send({ k: '_Teleport' });
          new mod.TeleportFx();
          this.majStatus();
        }
        break;
      }
      case 'Radar':
        new mod.Radar();
        break;
      case 'Google': {
        // les lunettes lisent la liste de jeux du monstre voisin
        const { Adventure } = await import('./player.js');
        new mod.Google(Adventure);
        break;
      }
      case 'Book':
        new mod.Book();
        break;
      case 'FeverX':
        if (data._carts.length === 0) this.setWarning(Lang.NO_CARTRIDGE);
        else if (!W.loader.haveFeverXPlay()) this.setWarning(Lang.NO_MORE_ICECUBE);
        else {
          this.closeInventory();
          W.world.setControl(true);
          W.world.launchFeverX();
        }
        break;
      case 'Shoes':
      case 'Umbrella':
      case 'Voodoo_Doll':
      case 'ChromaX':
      case 'Cocktail':
      case 'Mirror':
      case 'Clover':
      case 'Voodoo_Mask':
      case 'Wand':
      case 'Windmill':
      case 'IceCream':
      case 'Hourglass':
      case 'MagicRing':
      case 'Fork':
        this.setWarning(Lang.PERMANENT_OBJECT);
        break;
      default:
        break;
    }
  }
  // Inter.hx : distance (Chebyshev, rayon 2) de la cartouche non ramassée
  // la plus proche ; null si aucune
  getCartProximity() {
    const ray = 2;
    const max = ray * 2 + 1;
    let min = null;
    const isl = W.world.hero.island;
    for (let dx = 0; dx < max; dx++) {
      for (let dy = 0; dy < max; dy++) {
        const ddx = dx - ray, ddy = dy - ray;
        const dist = Math.trunc(Math.max(Math.abs(ddx), Math.abs(ddy)));
        if (min != null && min <= dist) continue;
        const np = WorldData.getPos(isl.px + ddx, isl.py + ddy);
        const data = WorldData.me.getIslandData(np.x, np.y);
        if (data.rew == null) continue;
        if (data.rew.k === 'Cartridge' && !W.loader.haveCart(data.rew.id)) min = dist;
      }
    }
    return min;
  }

  setFreeze(fl) {
    this.freeze = fl;
    this.hideHint();
  }

  setName(str) {
    this.field.textColor = 0xFFFFFF;
    this.field.visible = true;
    this.warningTimer = null;
    this.majIslandName(str);
  }
  cleanName() { this.majIslandName(''); }
  setWarning(str, color = 0xFF0000) {
    // l'original colore le texte lui-même (Lang.col) ; ici la couleur est portée
    // par le champ, donc elle se pose après setName, qui repasse en blanc
    this.setName(str);
    this.field.textColor = color;
    this.warningTimer = 60;
  }

  getScreenHeight() {
    return this.bars[1].bg.y - Inter.BH;
  }

  // HINT
  displayHint(str) {
    const ma = 4;
    if (this.boxHint == null) {
      this.boxHint = new DObj();
      this.bars[1].dm.add(this.boxHint, 1);
      this.fieldHint = new TextField();
      this.fieldHint.multiline = true;
      this.fieldHint.x = ma + 1;
      this.fieldHint.y = ma;
      this.boxHint.addChild(this.fieldHint);
    }
    this.boxHint.visible = true;
    const txt = String(str).replace(/<[^>]*>/g, '');
    const lines = wrapText(txt, 172, this.fieldHint.size, this.fieldHint.font);
    this.fieldHint.text = lines.join('\n');
    const w = this.fieldHint.textWidth + 5;
    const h = this.fieldHint.textHeight + 2;
    this.fieldHint.width = w;
    this.fieldHint.height = h;
    const box = this.boxHint;
    box.draw = (ctx) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w + ma * 2, h + ma * 2);
    };
    box.x = Math.trunc((this.width - (w + ma * 2)) * 0.5);
    box.y = -(h + ma * 2 + ma);
  }
  hideHint() {
    if (this.boxHint == null) return;
    this.boxHint.visible = false;
  }
}
