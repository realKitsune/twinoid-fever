// Portage de world/Mod.hx, world/mod/{Radar,Dice}.hx et des effets
// fx/{Prism,Teleport,Sorcery}.hx — les objets utilisables de l'inventaire.
// Écarts assumés : traînée du dé simplifiée en particules, éclair du Volt
// redessiné procéduralement (formes identiques, sans les filtres Flash).
import { DObj, SP, Clip, Stage, random, cssCol } from './engine.js';
import { Sprite, Part, Element } from './pix.js';
import { Gfx } from './gfx.js';
import { Num, Col, Filt, FxFlash } from './lib.js';
import { Island, W, Cs, Monster } from './island.js';
import { WorldData } from './worlddata.js';
import { Lang } from './data.js';
import { Hero } from './hero.js';

// ===== world/Mod.hx : panneau modal (fermé au clic) =====
export class Mod extends DObj {
  constructor(ww, hh) {
    super();
    this.ww = ww;
    this.hh = hh;
    W.inter.setFreeze(true);
    W.world.dm.add(this, 2 /* DP_INTER */);
    this.centerAll();
    this.dead = false;
    W.world.fxs.push(this);
    this.__click = () => this.click();
    // le clic d'ouverture est encore en cours : n'écoute qu'au tick suivant
    setTimeout(() => { if (!this.dead) Stage.addEventListener('mouseDown', this.__click); }, 50);
  }
  centerAll() {
    this.x = Math.trunc((200 - this.ww) * 0.5);
    this.y = Math.trunc((218 - this.hh) * 0.5);
  }
  center() {
    const mch = W.inter.getScreenHeight();
    this.x = Math.trunc((200 - this.ww) * 0.5);
    this.y = Math.trunc(13 + (mch - this.hh) * 0.5);
  }
  click() { this.kill(); }
  update() {}
  // Mod.hx : fond plein de la fenêtre (Google, Book et Radar s'en servent)
  drawBg(color) { this.bgColor = color; }
  draw(ctx) {
    if (this.bgColor == null) return;
    ctx.fillStyle = cssCol(this.bgColor);
    ctx.fillRect(0, 0, this.ww, this.hh);
  }
  getDust() {
    const p = new Part();
    p.setAnim(Gfx.fx.getAnim('spark_twinkle'));
    p.frict = 0.95;
    p.weight = 0.05 + Math.random() * 0.05;
    p.timer = 12 + random(12);
    p.anim.gotoRandom();
    return p;
  }
  kill() {
    if (this.dead) return;
    this.dead = true;
    Stage.removeEventListener('mouseDown', this.__click);
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
    if (this.parent) this.parent.removeChild(this);
    W.inter.setFreeze(false);
  }
}

// ===== world/mod/Radar.hx : carte des îles alentour =====
const RADAR_EXPLORE = 0x008800;
const RADAR_BG = 0x004400;

export class Radar extends Mod {
  constructor() {
    super(128, 128);
    this.y -= 27;
    this.island = W.world.hero.island;
    this.blinkT = 0;
    this.buildMap();
  }
  buildMap() {
    // la carte est pré-rendue dans un canvas (comme le Sprite d'origine)
    const cv = document.createElement('canvas');
    cv.width = this.ww; cv.height = this.hh;
    const g = cv.getContext('2d');
    g.fillStyle = cssCol(RADAR_BG);
    g.fillRect(0, 0, this.ww, this.hh);

    // grille
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 1;
    for (let x = 0; x < this.ww / 4; x++) {
      g.beginPath(); g.moveTo(2 + x * 4, 0); g.lineTo(2 + x * 4, this.hh); g.stroke();
    }
    for (let y = 0; y < this.hh / 4; y++) {
      g.beginPath(); g.moveTo(0, 2 + y * 4); g.lineTo(this.ww, 2 + y * 4); g.stroke();
    }

    const ray = 4;
    const max = 1 + 2 * ray;
    const center = (x, y) => ({ x: this.ww * 0.5 + x * 12, y: this.hh * 0.5 + y * 12 });
    for (let dx = 0; dx < max; dx++) {
      for (let dy = 0; dy < max; dy++) {
        const pp = WorldData.getPos(this.island.px + dx - ray, this.island.py + dy - ray);
        const status = W.loader.getIslandStatus(pp.x, pp.y);
        const data = WorldData.me.getIslandData(pp.x, pp.y);
        const p = center(dx - ray, dy - ray);
        const rr = 5;

        // chemins vers les voisines connues
        for (let di = 0; di < 2; di++) {
          const d = Cs.DIR[di];
          const np = WorldData.getPos(pp.x + d[0], pp.y + d[1]);
          const nsta = W.loader.getIslandStatus(np.x, np.y);
          if (!data.walls[di] && (status.k !== 'UNKNOWN' || nsta.k !== 'UNKNOWN')) {
            g.strokeStyle = cssCol(RADAR_EXPLORE);
            g.lineWidth = 4;
            const n = 2;
            g.beginPath();
            g.moveTo(p.x + d[0] * (rr - n), p.y + d[1] * (rr - n));
            g.lineTo(p.x + d[0] * (rr * 2 - n), p.y + d[1] * (rr * 2 - n));
            g.stroke();
          }
        }

        // île + points des monstres restants
        let pmax = data.geo.monsters.length;
        if (data.rew != null) pmax++;
        let color = 0;
        if (status.k === 'EXPLORE') { color = RADAR_EXPLORE; pmax -= status.a.length; }
        else if (status.k === 'DONE') color = RADAR_EXPLORE;
        if (color > 0) {
          g.fillStyle = cssCol(color);
          g.fillRect(p.x - rr, p.y - rr, rr * 2, rr * 2);
          if (status.k === 'EXPLORE') {
            const side = 1 + Math.trunc(Math.sqrt(pmax));
            g.fillStyle = '#00ff00';
            for (let i = 0; i < pmax; i++)
              g.fillRect(-side + p.x + (i % side) * 2, -side + p.y + Math.trunc(i / side) * 2, 1, 1);
          }
        }
      }
    }
    this.mapCv = cv;
    this.skin = Gfx.mod.get('radar');
    const mid = Math.trunc(WorldData.me.size * 0.5);
    this.coords = '[' + (this.island.px - mid) + '][' + (this.island.py - mid) + ']';
  }
  update() { this.blinkT++; }
  draw(ctx) {
    // habillage D'ABORD : le sheet des modules est opaque (seul le blanc était rendu
    // transparent dans l'original), l'écran du cadran recouvrirait la carte — elle se
    // peint donc par-dessus, clippée au cercle, puis le héros clignotant et les
    // coordonnées
    const skin = this.skin;
    ctx.drawImage(skin.texture, skin.x, skin.y, skin.width, skin.height, 0, 0, skin.width, skin.height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.ww * 0.5, this.hh * 0.5, 52, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(this.mapCv, 0, 0);
    if (this.blinkT % 12 < 8) {
      const fr = Gfx.fx.get('scan_hero');
      fr.drawAtWithAlpha(ctx, this.ww * 0.5 - 4, this.hh * 0.5 - 4);
    }
    ctx.restore();
    ctx.font = '8px "fv-nokia", monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#00ff00';
    const w = ctx.measureText(this.coords).width;
    ctx.fillText(this.coords, Math.trunc((this.ww - w) * 0.5), this.hh - 22);
  }
}

// ===== world/mod/Dice.hx : un arc-en-ciel contre 1 chance sur 6 de glaçon =====
export class Dice extends Mod {
  static GY = 68;
  constructor() {
    super(128, 96);
    this.center();
    this.num = random(6);
    W.world.send({ k: '_Dice', success: this.num === 0 });
    W.inter.majStatus();

    const table = new Element();
    table.drawFrame(Gfx.mod.get('table'), 0, 0);
    table.x = 16;
    table.y = 64;
    this.addChild(table);

    this.part = new Part();
    this.part.drawFrame(Gfx.mod.get(0, 'dice'));
    this.part.setPos(-30, 40);
    this.part.vx = 5;
    this.part.vy = -6;
    this.part.weight = 1;
    this.part.frict = 0.99;
    this.addChild(this.part);

    this.step = 0;
    this.bounce = 0;
    this.timer = 0;
    this.traces = [];
  }
  click() { /* pas de fermeture pendant le lancer */ }
  kill() {
    // les segments de traînée encore vivants doivent partir avec le module
    for (const fx of this.traces) {
      fx.dead = true;
      const i = W.world.fxs.indexOf(fx);
      if (i >= 0) W.world.fxs.splice(i, 1);
    }
    this.traces.length = 0;
    super.kill();
  }
  update() {
    switch (this.step) {
      case 0: {
        this.part.update();
        if (this.part.y > Dice.GY) {
          this.bounce++;
          this.part.yy = Dice.GY;
          this.part.vy *= -0.9;
          this.part.vx *= 0.8;
        }
        // traînée arc-en-ciel : l'original la peint dans un BitmapData effacé
        // progressivement (colorTransform alphaOffset -5) ; ici chaque segment
        // est un Part qui s'efface tout seul et se retire de la liste
        if (W.world.timer % 2 === 0) {
          const t = new Part();
          t.drawFrame(Gfx.fx.get('rainbow'));
          t.setPos(this.part.x, this.part.y + 8);
          t.timer = 14;
          t.fadeType = 1;
          this.addChild(t);
          const fx = {
            dead: false,
            update() {
              t.update();
              if (t.timer <= 0) {
                this.dead = true;
                const i = W.world.fxs.indexOf(this);
                if (i >= 0) W.world.fxs.splice(i, 1);
              }
            },
          };
          W.world.fxs.push(fx);
          this.traces.push(fx);
        }
        const fr = this.bounce === 0 ? random(6) : this.num;
        this.part.drawFrame(Gfx.mod.get(fr, 'dice'));
        this.part.rotation += 12;
        if (this.bounce === 2) this.go();
        break;
      }
      case 1:
        if (this.timer++ > 24) this.kill();
        break;
    }
  }
  go() {
    this.part.drawFrame(Gfx.mod.get(this.num, 'dice'));
    this.part.weight = 0;
    this.part.vx = 0;
    this.part.vy = 0;
    this.part.rotation = 0;
    this.step = 1;
    this.timer = 0;
    if (this.num === 0) {
      W.loader.data._plays++;
      W.loader.save();
      W.inter.majStatus();
      const max = 18, cr = 3;
      for (let i = 0; i < max; i++) {
        const a = (i / max) * 6.28;
        const speed = Math.random() * 5;
        const p = this.getDust();
        p.vx = Math.cos(a) * speed;
        p.vy = Math.sin(a) * speed;
        p.setPos(this.part.x + p.vx * cr, this.part.y + p.vy * cr);
        this.addChild(p);
        W.world.fxs.push({ dead: false, update: () => p.update() });
      }
    }
  }
}

// ===== fx/Prism.hx : un glaçon devient trois arcs-en-ciel =====
export class Prism {
  constructor() {
    W.inter.setFreeze(true);
    W.inter.cleanName();
    this.iceCube = W.inter.getLastIceCube();
    this.dead = false;
    this.timer = 0;
    W.world.fxs.push(this);
  }
  // fx/Prism.hx : une gerbe d'étincelles suit le glaçon
  dust() {
    const p = new Part();
    p.setAnim(Gfx.fx.getAnim('spark_twinkle'));
    p.vy = -Math.random() * 2;
    p.frict = 0.95;
    p.weight = 0.05 + Math.random() * 0.1;
    p.timer = 12 + random(8);
    p.anim.gotoRandom();
    W.world.dm.add(p, 8);
    W.world.fxs.push({
      dead: false,
      update() {
        p.update();
        if (p.timer <= 0) this.dead = true;
      },
    });
    return p;
  }
  finir() {
    if (this.dead) return;
    this.dead = true;
    W.inter.majStatus();
    W.inter.setFreeze(false);
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
  }
  update() {
    // garde-fou : quoi qu'il arrive l'interface ne doit pas rester figée
    if (this.timer++ > 200) { this.finir(); return; }
    if (!this.iceCube || this.iceCube.dead) { this.finir(); return; }

    this.iceCube.x += 8;
    const p = this.dust();
    p.setPos(this.iceCube.x - random(8), this.iceCube.y);

    const lim = (W.inter.lrx != null ? W.inter.lrx : 200) - 16;
    if (this.iceCube.x > lim) {
      new FxFlash(W.world.screen, 0.15);
      // gerbe finale au-dessus des arcs-en-ciel
      const max = 16;
      for (let i = 0; i < max; i++) {
        const s = this.dust();
        s.vy = 0;
        s.setPos(lim + ((i / max) * 2 - 1) * 20, 2 + random(12));
      }
      this.finir();
    }
  }
}

// ===== fx/Teleport.hx : retour à la dernière statue =====
export class TeleportFx {
  constructor() {
    this.h = W.world.hero;
    this.h.sprite.setAnims(Gfx.hero.getAnims(['hero_sorcery', 'hero_sorcery_loop']));
    this.step = 0;
    this.coef = 0;
    this.dead = false;
    // voile noir posé sur la scène, au-dessus de l'écran du monde
    this.veil = new DObj();
    this.veil.alpha = 0;
    this.veil.draw = (ctx) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 400, 436);
    };
    Stage.root.addChild(this.veil);
    W.world.fxs.push(this);
  }
  update() {
    switch (this.step) {
      case 0:
        this.coef = Math.min(this.coef + 0.025, 1);
        if (this.coef === 1) { this.step++; this.coef = 0; }
        break;
      case 1:
        this.coef = Math.min(this.coef + 0.05, 1);
        this.veil.alpha = Math.pow(this.coef, 0.5);
        if (this.coef === 1) this.swap();
        break;
      case 2:
        this.coef = Math.min(this.coef + 0.05, 1);
        this.veil.alpha = 1 - Math.pow(this.coef, 2);
        if (this.coef === 1) {
          Stage.root.removeChild(this.veil);
          W.world.setControl(true);
          this.dead = true;
          const i = W.world.fxs.indexOf(this);
          if (i >= 0) W.world.fxs.splice(i, 1);
        }
        break;
    }
  }
  swap() {
    const p = W.loader.data._savePoint;
    const island = new Island(p._x, p._y);
    island.attachOcean();
    W.world.dm.add(island, 0 /* DP_MAP */);
    W.world.island.kill();
    W.world.island = island;
    this.h.swapToIsland(island);
    if (island.statueSquare) {
      for (const nsq of island.statueSquare.rnei) {
        if (nsq.ent == null) { this.h.setSquare(nsq); break; }
      }
    } else {
      this.h.setSquare(island.zone[0]);
    }
    this.h.face();
    W.inter.majIslandName(island.getName());
    this.step++;
    this.coef = 0;
  }
}

// ===== fx/Sorcery.hx : bonus d'île (Fulgo, Ignik, Rasen) =====
export class Sorcery {
  constructor(id) {
    this.id = id;
    this.hero = W.world.hero;
    this.island = this.hero.island;
    this.step = 0;
    this.timer = 0;
    this.parts = [];
    this.casualty = [];
    this.casualtyMids = [];   // ids des monstres emportés, pour le détail _fragsBy
    this.mon = null;
    this.dead = false;

    // conditions d'usage
    this.ok = false;
    switch (id) {
      case 0: this.ok = this.island.monsters.length > 0; break;
      case 1: this.ok = this.island.monsters.length > 0; break;
      case 2:
        for (const mon of this.island.monsters) {
          if (mon.sq.x === this.hero.sq.x || mon.sq.y === this.hero.sq.y) {
            this.ok = true;
            break;
          }
        }
        break;
    }
    if (!this.ok) return;

    W.world.setControl(false);
    this.hero.sprite.setAnims(Gfx.hero.getAnims(['hero_sorcery', 'hero_sorcery_loop']));

    switch (id) {
      case 0:
        this.mon = this.getNearestMonster();
        this.bolt = new DObj();
        this.bolt.x = this.mon.x;
        this.bolt.y = this.mon.y - 1;
        this.island.dm.add(this.bolt, Island.DP_ELEMENTS);
        break;
      case 1: {
        this.fireballs = [];
        const work = [];
        const a = this.island.monsters.slice();
        for (const sq of this.island.zone) if (sq.ent == null) work.push(sq);
        for (let i = work.length - 1; i > 0; i--) {
          const j = random(i + 1);
          [work[i], work[j]] = [work[j], work[i]];
        }
        while (a.length > 0 || work.length > this.island.zone.length * 0.5) {
          let sq = null, mon = null;
          if (a.length > 0) { mon = a.pop(); sq = mon.sq; }
          else sq = work.pop();
          if (!sq) break;
          const sp = new Sprite();
          sp.setAnim(Gfx.fx.getAnim('fireball'));
          const dist = 150 + random(200);
          sp.x = -dist;
          sp.y = -dist;
          const base = new DObj();
          base.addChild(sp);
          this.island.dm.add(base, Island.DP_ELEMENTS);
          const pos = sq.getCenter();
          base.x = pos.x;
          base.y = pos.y;
          this.fireballs.push({ fb: sp, base, sq, mon });
        }
        break;
      }
      case 2: {
        this.work = [];
        this.tornado = new Sprite();
        this.tornado.setAnim(Gfx.fx.getAnim('tornado'));
        this.island.dm.add(this.tornado, Island.DP_ELEMENTS);
        this.coef = 0;
        this.cur = this.hero.sq;
        this.dir = 0;
        outer:
        for (let ray = 1; ray < 20; ray++) {
          for (let di = 0; di < 4; di++) {
            const d = Cs.DIR[di];
            const sq = this.island.get(this.hero.sq.x + d[0] * ray, this.hero.sq.y + d[1] * ray);
            if (sq == null) continue;
            for (const m of this.island.monsters) {
              if (sq.ent === m) {
                this.mon = m;
                this.dir = di;
                break outer;
              }
            }
          }
        }
        break;
      }
    }
    W.world.fxs.push(this);
  }
  getNearestMonster() {
    let dist = 999, mon = null;
    for (const m of this.island.monsters) {
      const d = Math.sqrt(Math.pow(this.hero.sq.x - m.sq.x, 2) + Math.pow(this.hero.sq.y - m.sq.y, 2));
      if (d < dist) { dist = d; mon = m; }
    }
    return mon;
  }
  isImmune(mon) { return mon.data._id === 11; }     // Sargon

  update() {
    switch (this.step) {
      case 0: {
        // invocation : particules colorées convergent vers le héros
        let n = 4;
        if (this.timer > 32) n--;
        if (this.timer > 64) n--;
        if (W.world.timer % n === 0) this.genPart();
        this.updateParts();
        if (this.timer++ === 80) {
          this.step = (this.id + 1) * 10;
          this.timer = 0;
          this.hero.sprite.setAnims(Gfx.hero.getAnims(['hero_slash', 'hero_stand']));
          for (const p of this.parts) {
            p.vy = -(1 + Math.random() * 10);
            p.vx *= 0.5;
            p.timer = 10 + random(10);
          }
        }
        break;
      }
      case 10: {
        // FULGO : éclair sur le monstre le plus proche
        const lim = 16;
        const coef = this.timer++ / lim;
        const c = Math.min(Math.sin(coef * 3.14) * 1.5, 1);
        this.boltC = c;
        this.bolt.draw = (ctx) => this.drawBolt(ctx, this.boltC);
        if (this.mon && this.mon.visible && coef > 0.5) this.disloke(this.mon);
        if (coef >= 1) {
          if (this.bolt.parent) this.bolt.parent.removeChild(this.bolt);
          this.end();
        }
        break;
      }
      case 20: {
        // IGNIK : pluie de météores
        const a = this.fireballs.slice();
        for (const o of a) {
          o.fb.y += 5;
          o.fb.x = o.fb.y;
          o.fb.update();
          if (o.fb.y > 0) {
            o.fb.kill();
            if (o.base.parent) o.base.parent.removeChild(o.base);
            this.fireballs.splice(this.fireballs.indexOf(o), 1);
            if (o.mon != null) this.disloke(o.mon);
            const p = new Sprite();
            p.setAnim(Gfx.fx.getAnim('square_explosion'));
            const pos = o.sq.getCenter();
            p.x = pos.x;
            p.y = pos.y;
            this.island.dm.add(p, Island.DP_ELEMENTS);
            p.anim.loop = false;
            p.anim.onFinish = () => p.kill();
            W.world.fxs.push({ dead: false, update: () => p.update() });
            new FxFlash(W.world.screen, 0.2);
            W.world.fxShake(8, 0.5);
          }
        }
        if (a.length === 0) this.end();
        break;
      }
      case 30: {
        // RASEN : la tornade emporte les monstres de la ligne
        this.coef += 0.1;
        const d = Cs.DIR[this.dir];
        while (this.coef > 1) {
          this.coef--;
          this.cur = this.cur && this.island.get(this.cur.x + d[0], this.cur.y + d[1]);
          if (this.cur) {
            for (const m of this.island.monsters.slice()) {
              if (this.isImmune(m)) continue;
              if (m.sq === this.cur) {
                this.tornado.addChild(m);
                m.x -= this.tornado.x;
                m.y -= this.tornado.y;
                this.work.push(m);
                this.casualty.push(m.sq.id);
                this.casualtyMids.push(m.data._id);
              }
            }
          }
        }
        for (const mon of this.work.slice()) {
          if (W.world.timer % 2 === 0) mon.y++;
          if (mon.y > 16) {
            mon.death();
            this.work.splice(this.work.indexOf(mon), 1);
          }
        }
        if (this.cur == null || this.cur.distTo(this.hero.sq) > 6) {
          for (const mon of this.work) mon.death();
          this.work = [];
          this.tornado.kill();
          this.end();
          return;
        }
        const pos = this.cur.getCenter();
        this.tornado.x = pos.x + this.coef * d[0] * 16;
        this.tornado.y = pos.y + this.coef * d[1] * 16;
        this.tornado.update();
        break;
      }
    }
  }
  genPart() {
    const a0 = Math.random() * 6.28;
    const ray = 16 + Math.random() * 16;
    const speed = 0.5 + Math.random() * 2;
    const p = new Part();
    p.setAnim(Gfx.fx.getAnim('spark_grow'));
    this.island.dm.add(p, Island.DP_FX);
    p.xx = this.hero.root.x + Math.cos(a0) * ray;
    p.yy = this.hero.root.y + Math.sin(a0) * ray - 8;
    p.updatePos();
    const a1 = a0 + 1.57;
    p.vx = Math.cos(a1) * speed;
    p.vy = Math.sin(a1) * speed;
    p.frict = 0.95;
    Col.overlay(p, [0xFFFF00, 0xFF6600, 0x0066FF][this.id]);
    this.parts.push(p);
    W.world.fxs.push({ dead: false, update: () => p.update() });
  }
  updateParts() {
    for (const p of this.parts.slice()) {
      const coef = 0.02;
      const dx = this.hero.root.x - p.x;
      const dy = (this.hero.root.y - 8) - p.y;
      p.vx += dx * coef;
      p.vy += dy * coef;
      if (Math.sqrt(dx * dx + dy * dy) < 4) {
        p.kill();
        this.parts.splice(this.parts.indexOf(p), 1);
      }
    }
  }
  drawBolt(ctx, c) {
    // ligne brisée du ciel vers le monstre (l'original la régénère chaque frame)
    ctx.globalCompositeOperation = 'lighter';
    let x = 0, y = 0, side = 2;
    const pts = [{ x: 0, y: 0 }];
    for (let i = 0; i < 10; i++) {
      x += (Math.random() * 2 - 1) * side;
      y -= 20;
      pts.unshift({ x, y });
      side++;
    }
    let size = c * 16;
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let first = true;
    for (const p of pts) {
      size *= 0.85;
      ctx.lineWidth = Math.max(size, 1);
      if (first) { ctx.moveTo(p.x, p.y); first = false; continue; }
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }
  disloke(mon) {
    if (this.isImmune(mon)) return;
    mon.visible = false;
    mon.death();
    this.casualty.push(mon.sq.id);
    this.casualtyMids.push(mon.data._id);
    const max = 18;
    for (let i = 0; i < max; i++) {
      const p = new Part();
      p.drawFrame(Gfx.fx.get(0, 'spark_twinkle'));
      this.island.dm.add(p, Island.DP_ELEMENTS);
      p.xx = mon.x + random(9) - 4;
      p.yy = mon.y + random(11) - 11;
      p.updatePos();
      const sc = random(2) + 1;
      p.weight = -(0.015 + Math.random() * 0.75) / sc;
      p.vy = p.weight * 8;
      p.frict = 0.98;
      p.timer = 10 + random(8);
      if (i === 0) p.timer += 10;
      p.scaleX = p.scaleY = sc;
      Col.setPercentColor(p, 1, 0);
      W.world.fxs.push({ dead: false, update: () => p.update() });
    }
  }
  end() {
    this.hero.dir = -1;
    W.world.send({ k: '_Burn', squares: this.casualty, mids: this.casualtyMids, bonus: this.id });
    W.inter.majStatus();
    W.world.setControl(true);
    this.island.mapDistanceFrom(this.hero.sq);
    this.dead = true;
    const i = W.world.fxs.indexOf(this);
    if (i >= 0) W.world.fxs.splice(i, 1);
  }
}

// ===== world/mod/Google.hx : les lunettes révèlent les jeux du monstre =====
export class Google extends Mod {
  constructor(Adventure) {
    super(88, 37);
    this.drawBg(0);
    this.center();
    this.list = [];
    this.mon = null;

    const h = W.world.hero;
    const mon = Google.getNearestMonster(h, 2);
    if (mon == null) {
      this.kill();
      W.inter.setWarning(Lang.NO_MONSTER);
      return;
    }
    this.mon = mon;
    this.x += (mon.sq.x - h.sq.x) * 16;
    this.y += (mon.sq.y - h.sq.y) * 16;
    this.y += 8 + Math.trunc(this.hh * 0.5);

    const size = 16;
    const a = Adventure.getMonsterGameList(mon.data, mon.sq.ints[0]);
    for (let i = 0; i < 10; i++) {
      const mc = gameIcon(a[i], size);
      if (mc == null) continue;
      mc.y = 2 + (size + 1) * Math.trunc(i / 5);
      mc.x = 2 + (size + 1) * (i % 5);
      Col.setPercentColor(mc, 1, 0x333333);
      this.addChild(mc);
      this.list.push(mc);
    }
    Filt.glow(mon, 2, 12, 0xFFFFFF, false);
    this.timer = 0;
  }
  // Hero.hx : le monstre le plus proche, la case regardée comptant un peu plus
  static getNearestMonster(h, dist = 999.9) {
    const d = Cs.DIR[h.dir === -1 || h.dir == null ? 0 : h.dir];
    const faceFactor = 0.1;
    let mon = null;
    for (const m of h.island.monsters) {
      const dx = h.sq.x + d[0] * faceFactor - m.sq.x;
      const dy = h.sq.y + d[1] * faceFactor - m.sq.y;
      const dd = Math.sqrt(dx * dx + dy * dy);
      if (dd < dist) { dist = dd; mon = m; }
    }
    return mon;
  }
  update() {
    if (this.timer++ > 3 && this.list.length > 0) {
      this.timer = 0;
      const mc = this.list.shift();
      const fx = new FxFlash(mc);
      if (fx.glow) fx.glow(2, 4);
    }
  }
  click() {
    if (this.mon) this.mon.filters = [];
    this.kill();
  }
}

// ===== world/mod/Book.hx : le grimoire interdit un mini-jeu =====
export class Book extends Mod {
  static SIZE = 16;
  static MA = 1;
  static COL = 10;
  static MAX = 100;
  constructor() {
    const side = Book.MA * 4 + Book.SIZE * Book.COL + Book.MA * (Book.COL - 1);
    super(side, side);
    this.drawBg(0);
    this.centerAll();

    this.vigs = [];
    for (let i = 0; i < Book.MAX; i++) {
      const mc = gameIcon(i, Book.SIZE);
      if (mc == null) continue;
      const pos = Book.getPos(i);
      mc.x = pos.x;
      mc.y = pos.y;
      this.addChild(mc);
      this.vigs.push({ mc, id: i });
    }

    this.cursor = new SP();
    this.cursor.visible = false;
    this.cursor.graphics.lineStyle(1, 0xFFFFFF);
    this.cursor.graphics.drawRect(0, 0, Book.SIZE, Book.SIZE);
    Filt.glow(this.cursor, 2, 2, 0);
    this.addChild(this.cursor);

    this.sign = new Element();
    this.sign.drawFrame(Gfx.inter.get('no_entry'));
    this.addChild(this.sign);

    this.sel = null;
    this.placeSign(Book.getNoEntry());
  }
  // ADAPTATION : l'original garde noEntry dans le SharedObject Flash
  // (World.params) ; ici il n'y a plus de sauvegarde locale, le choix va
  // donc dans la sauvegarde serveur du joueur.
  static getNoEntry() {
    const n = W.loader.data._noEntry;
    return n == null ? 0 : n;
  }
  static setNoEntry(id) {
    W.loader.data._noEntry = id;
    W.loader.save();
  }
  static getPos(i) {
    return {
      x: Book.MA * 2 + (Book.SIZE + Book.MA) * (i % Book.COL),
      y: Book.MA * 2 + (Book.SIZE + Book.MA) * Math.trunc(i / Book.COL),
    };
  }
  placeSign(id) {
    const pos = Book.getPos(id);
    this.sign.x = pos.x + 8;
    this.sign.y = pos.y + 8;
  }
  getMouseVig() {
    const ss = Book.SIZE * 0.5;
    const mx = this.mouseX, my = this.mouseY;
    for (const o of this.vigs) {
      const dx = o.mc.x + ss - mx;
      const dy = o.mc.y + ss - my;
      if (Math.abs(dy) < ss + 1 && Math.abs(dx) < ss + 1) return o;
    }
    return null;
  }
  update() {
    const vig = this.getMouseVig();
    if (vig == null && this.sel != null) this.rollOut();
    if (vig != null && vig !== this.sel) {
      if (this.sel != null) this.rollOut();
      this.rollOver(vig);
    }
  }
  rollOver(vig) {
    this.sel = vig;
    this.cursor.visible = true;
    this.cursor.x = vig.mc.x;
    this.cursor.y = vig.mc.y;
  }
  rollOut() {
    this.sel = null;
    this.cursor.visible = false;
  }
  click() {
    if (this.sel == null) { this.kill(); return; }
    Book.setNoEntry(this.sel.id);
    this.placeSign(this.sel.id);
  }
}

// vignette d'un mini-jeu : McGameIcon de com.swf, une frame par jeu,
// ramenée à `size` pixels de côté comme le fait mc.width = SIZE
function gameIcon(id, size) {
  let mc;
  try {
    mc = new Clip(Stage.lib, 'McGameIcon');
  } catch (e) {
    return null;      // atlas com absent : on n'affiche pas de vignette
  }
  mc.gotoAndStop(id + 1);
  // l'échelle se prend sur la FRAME (l'illustration, 60×60), pas sur la boite
  // englobante du clip qui inclut des placements hors champ
  const box = new DObj();
  const fr = mc.frameRect ? mc.frameRect() : null;
  if (fr && fr.w > 0) {
    const z = mc.zoom || 2;
    const s = size / (fr.w / z);
    mc.scaleX = s;
    mc.scaleY = s;
    mc.x = -(fr.ox / z) * s;      // origine du clip → coin haut-gauche
    mc.y = -(fr.oy / z) * s;
  }
  box.addChild(mc);
  return box;
}
