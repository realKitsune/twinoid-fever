// Pack 13a — les derniers classiques : Stacker, Pachinko et LabyBall, les
// trois mini-jeux bâtis sur physaxe (atlas_games10 pour les deux premiers,
// sheet pix « games » pour le troisième).
// PORTÉ PAR OPUS 5 — à revérifier par Fable 5.
//
// Notes d'adaptation :
//  - physaxe (phx.*) n'existe pas dans les sources archivées : seul le
//    wrapper com/Phx.hx est fourni. js/phx.js réimplémente un solveur à
//    impulsions de la même famille en respectant l'API appelée. Les
//    empilements et rebonds sont donc équivalents, pas identiques au
//    pixel près (cf. l'en-tête de js/phx.js).
//  - les MOUSE_DOWN posés sur chaque bumper de Pachinko deviennent un
//    hit-test circulaire au clic ;
//  - haxe.Log/Volatile et les filtres DropShadow/Glow sont rendus par les
//    équivalents du moteur (Filt).
import { Game, Cs, Num, random, Phys, Sprite, shuffle } from '../game.js';
import { Clip, DObj, SP, DepthManager, clipAlphaAt } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';
import { Element, Part } from '../pix.js';
import { Gfx } from '../gfx.js';
import { LabyGen, Laby } from '../laby.js';
import * as phx from '../phx.js';

// Les masques de calque sans enfant (le `smc` de pachinko_link, le `mask_`
// de mcBigWheel) sont aplatis par le pipeline d'atlas : leur contenu est
// rendu en entier. On rejoue donc le masque en clippant le dessin du clip,
// et on expose un objet dont scaleX/scaleY pilotent ce clip — c'est ce que
// le code d'origine manipule (getSmc(link).scaleX, mc.mask_.scaleX).
export function maskCtl(clip, kind = 'rect') {
  const mk = (clip.def.masks || [])[0];
  const ctl = { scaleX: 1, scaleY: 1 };
  if (!mk) return ctl;
  const baseDraw = clip.draw.bind(clip);
  clip.draw = (ctx) => {
    ctx.save();
    ctx.beginPath();
    if (kind === 'circle')
      ctx.arc(mk.bx + mk.w * 0.5, mk.by + mk.h * 0.5, mk.w * 0.5 * ctl.scaleX, 0, Math.PI * 2);
    else
      ctx.rect(mk.bx, mk.by, mk.w * ctl.scaleX, mk.h * ctl.scaleY);
    ctx.clip();
    baseDraw(ctx);
    ctx.restore();
  };
  return ctl;
}

// localToGlobal d'un point : le moteur n'expose que globalToLocal, et les
// jeux concernés n'ont pas de zoom sur `box` — parent direct suffit.
export function localToParent(o, x, y) {
  const r = o.rotation * Math.PI / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const px = x * o.scaleX, py = y * o.scaleY;
  return { x: px * c - py * s + o.x, y: px * s + py * c + o.y };
}

// ===== com/Phx.hx : sprite piloté par un corps physique =====
export class Phx extends Sprite {
  constructor(mc) {
    super(mc);
    this.material = null;
    this.body = new phx.Body(0, 0);
    this.body.onDestroy = () => this.kill();
    this.game = null;
    this.orient = true;
  }
  update() {
    this.x = this.body.x;
    this.y = this.body.y;
    if (this.orient) this.root.rotation = this.body.a / 0.0174;
    super.update();
  }
  // TRANSFORM
  setPos(x, y) {
    this.body.setPos(x, y);
    this.game.world.sync(this.body);
  }
  setAngle(a) {
    this.body.setAngle(a);
    this.game.world.sync(this.body);
  }
  setVit(vx, vy) {
    this.body.setSpeed(vx, vy);
    this.game.world.sync(this.body);
  }
  setStatic(fl) {
    this.game.world.removeBody(this.body);
    this.body.isStatic = fl;
    this.game.world.addBody(this.body);
  }
  // BODY
  setBox(w, h = null) {
    if (h == null) h = w;
    this.addShape(phx.Shape.makeBox(w, h, -w * 0.5, -h * 0.5));
  }
  setCirc(ray) {
    this.addShape(new phx.Circle(ray, new phx.Vector(0, 0)));
  }
  setPol(a, dx = 0, dy = 0) {
    const a2 = a.map(k => new phx.Vector(k[0], k[1]));
    this.addShape(new phx.Polygon(a2, new phx.Vector(dx, dy)));
  }
  addShape(shape) {
    this.game.phxLib.set(String(shape.id), this);
    if (this.material != null) shape.material = this.material;
    this.game.world.removeBody(this.body);
    this.body.addShape(shape);
    this.body.updatePhysics();
    this.game.world.addBody(this.body);
  }
  // KILL
  kill() {
    if (this.game) this.game.world.removeBody(this.body);
    super.kill();
  }
}

// ===== com/Game.hx : partie physaxe (initWorld / addPhxCheck / updatePhxCols)
export class PhxGame extends Game {
  initWorld() {
    this.phxCols = [];
    this.phxLib = new Map();
  }
  updatePhxCols() {
    for (const o of this.phxCols) {
      for (const arb of o.p.body.arbiters) {
        for (const sh of [arb.s1, arb.s2]) {
          const ph = this.getPhx(sh.id);
          if (ph !== o.p && ph != null) o.f(ph);
        }
      }
    }
  }
  addPhxCheck(p, col) {
    this.phxCols.push({ p, f: col });
  }
  getPhx(id) {
    return this.phxLib.get(String(id));
  }
}

// ===== Stacker (id 73) : empiler les pièces sans faire tomber la tour =====
export class Stacker extends PhxGame {
  init(dif) {
    this.MA = 72;
    this.gameTime = 600 - 100 * dif;
    super.init(dif);
    this.sc = 1.0;
    this.ww = 220 - dif * 100;
    this.attachElements();
  }

  attachElements() {
    const board = this.dm.empty(1);
    this.bdm = new DepthManager(board);
    // DropShadowFilter(couleur 0, distance 4, angle 135, force 0.2)
    board.filters = [{ type: 'shadow', color: 0, dx: -2.8, dy: 2.8, blur: 4, alpha: 0.2 }];

    // WORLD
    this.initWorld();
    const aabb = new phx.col.AABB(0, 0, Cs.mcw, Cs.mch);
    this.world = new phx.World(aabb, new phx.col.BruteForce());
    this.world.gravity.set(0, 0.3);

    // GROUNDS
    const gl = Cs.mch - 40;
    const shape = phx.Shape.makeBox(this.ww, 20, this.MA + ((Cs.mcw - this.MA) - this.ww) * 0.5, gl);
    this.world.addStaticShape(shape);
    const mc = this.bdm.attach('stacker_ground', 1);
    mc.x = this.MA + (Cs.mcw - this.MA) * 0.5;
    mc.y = gl + 10;
    this.getSmc(mc).scaleX = (this.ww - 20) * 0.01;
    this.bg = this.dm.attach('stacker_bg', 0);
    for (let i = 0; i < 2; i++) {
      const mmc = mc['$b' + i];
      if (mmc) mmc.x = (i * 2 - 1) * (this.ww - 40) * 0.5;
    }

    this.shapes = [];
    this.initSlots();
    this.initShape();
  }

  update() {
    super.update();
    this.world.step(1, 5);
    switch (this.step) {
      case 1:
        this.updateShape();
        break;
      case 2:
        if (this.timer-- === 0) {
          if (this.slots.length > 0) this.initShape();
          else this.endShapes();
        }
        break;
      case 3: {
        let energy = 0;
        for (const island of this.world.islands) energy += island.energy;
        if (energy < 0.15) this.timer--;
        else this.timer -= 0.05;
        if (this.timer <= 0) this.setWin(true, 10);
        break;
      }
    }
    this.updateSlots();

    for (const sh of this.shapes)
      if (sh.y > Cs.mch) this.setWin(false, 10);
  }

  // SLOTS
  initSlots() {
    this.slots = [];
    const proba = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2];
    for (let i = 0; i < 7; i++) {
      const index = random(proba.length);
      const id = proba[index];
      proba.splice(index, 1);
      const sp = this.getSlotPos(i);
      const mc = this.bdm.attach('stacker_shape', 1);
      mc.x = sp.x;
      mc.y = sp.y;
      mc.id = id;
      mc.a = 0;
      if (mc.id === 1 && random(2) === 0) mc.a += 0.77;
      if (this.dif > 0.5 && i > 2 && mc.id === 2 && random(2) === 0) mc.a += 3.14;
      mc.gotoAndStop(mc.id + 1);
      mc.rotation = mc.a / 0.0174;
      this.slots.push(mc);
    }
  }
  updateSlots() {
    let id = 0;
    for (const mc of this.slots) {
      const sp = this.getSlotPos(id);
      const dy = sp.y - mc.y;
      const lim = 8;
      mc.y += Num.mm(-lim, dy * 0.4, lim);
      id++;
    }
  }
  getSlotPos(id) {
    return { x: 36, y: 36 + id * 62 };
  }

  // SHAPE
  initShape() {
    this.step = 1;
    // List.pop() de Haxe retire la TÊTE : les pièces sortent dans l'ordre
    const mc = this.slots.shift();
    const shape = new Phx(mc);
    this.shape = shape;
    shape.game = this;

    const mp = this.getMousePos();
    shape.material = new phx.Material(0, 0.4, 1);
    shape.setPos(mp.x, mp.y);
    shape.setAngle(mc.a);
    // l'original modifie l'objet Properties PARTAGÉ (Const.DEFAULT_PROPERTIES) :
    // le réglage vaut donc pour toutes les pièces, pas seulement celle-ci
    shape.body.properties.angularFriction = 1;
    shape.body.properties.biasCoef = 0.4;

    switch (mc.id) {
      case 0:
        shape.setBox(44 * this.sc, 44 * this.sc);
        break;
      case 1:
        shape.setBox(16 * this.sc, 50 * this.sc);
        shape.setBox(50 * this.sc, 16 * this.sc);
        break;
      case 2:
        shape.setPol([[0, -30], [-15, -4], [-30, 22], [0, 22], [30, 22], [15, -4]]);
        break;
    }
    mc.alpha = 1;
  }
  updateShape() {
    const mp = this.getMousePos();
    const ma = 32;
    if (mp.x < this.MA + ma) mp.x = 100;
    if (mp.x > Cs.mcw - ma) mp.x = Cs.mcw - ma;
    if (mp.y < ma) mp.y = ma;
    if (mp.y > Cs.mch - 80) mp.y = Cs.mch - 80;
    this.shape.setPos(mp.x, mp.y);

    let flCollision = false;
    for (const arb of this.shape.body.arbiters) {
      // arb.contacts est une liste chaînée (phx.Contact.next)
      let p = arb.contacts;
      while (p != null) {
        if (p.updated) flCollision = true;
        p.updated = false;
        p = p.next;
      }
    }

    this.shape.root.alpha = flCollision ? 0.5 : 1;
    this.shape.setVit(0, 0);
    if (!flCollision && this.click) this.drop();
  }
  drop() {
    this.shape.setStatic(false);
    this.step = 2;
    this.timer = 10;
    this.shapes.push(this.shape);
  }
  endShapes() {
    this.timeProof = true;
    this.step = 3;
    this.timer = 30;
  }
}

// ===== Pachinko (id 74) : charger tous les bumpers avec les billes =====
export class Pachinko extends PhxGame {
  init(dif) {
    this.DIST_MAX = 60;
    this.gameTime = 700 - 100 * dif;
    super.init(dif);
    this.timer = 0;
    this.bmax = 2 + Math.trunc(dif * 3);
    this.piouz = [];
    this.drag = null;
    this.attachElements();
  }

  attachElements() {
    this.bg = this.dm.attach('pachinko_bg', 0);

    // WORLD
    this.initWorld();
    const aabb = new phx.col.AABB(0, 0, Cs.mcw, Cs.mch);
    this.world = new phx.World(aabb, new phx.col.BruteForce());
    this.world.gravity.set(0, 0.3);

    const MAT_BUMPER = new phx.Material(0.75, 0.1, 0.5);

    // BUMPER
    const ma = 40;
    this.bumpers = [];
    let px = Cs.mcw * 0.5 + 30;
    let py = 135 - this.bmax * 10;
    for (let i = 0; i < this.bmax; i++) {
      const mc = this.dm.attach('pachinko_bumper', 1);
      mc.stop();
      const bumper = new Phx(mc);
      bumper.game = this;
      const x = Math.trunc(px / 10) * 10;
      const y = py;
      do {
        px += (Math.random() * 2 - 1) * 200;
      } while (px < ma || px > Cs.mcw - ma || Math.abs(px - x) < 30);
      py += 116 - this.bmax * 9;

      bumper.material = MAT_BUMPER;
      bumper.setPos(x, y);
      bumper.setCirc(15);
      bumper.setStatic(true);
      this.getSmc(bumper.root).stop();

      bumper.power = 0;
      bumper.bx = x;
      bumper.by = y;
      bumper.link = null;
      this.addPhxCheck(bumper, (w) => this.colBumper(bumper, w));
      this.bumpers.push(bumper);

      const axe = this.dm.attach('pachinko_axe', 0);
      axe.x = x;
      axe.y = y;
      axe.gotoAndStop(random(axe.totalFrames) + 1);
    }

    // CEILING
    this.dm.attach('pachinko_ceiling', 2);
  }

  // le MOUSE_DOWN posé sur chaque bumper.root devient un hit-test sur le
  // rendu du bumper à sa position COURANTE (b.x/b.y : un bumper déjà tiré
  // reste où on l'a lâché, c'est là qu'on le rattrape) — le dernier attaché
  // est au-dessus, comme dans la display-list d'origine.
  onClick() {
    const mp = this.getMousePos();
    for (let i = this.bumpers.length - 1; i >= 0; i--) {
      const b = this.bumpers[i];
      const dx = mp.x - b.x, dy = mp.y - b.y;
      if (dx * dx + dy * dy < 24 * 24 && clipAlphaAt(b.root, dx, dy)) {
        this.startDrag2(b);
        return;
      }
    }
  }

  update() {
    this.world.step(1, 2);
    this.updatePhxCols();
    this.updateDrag();

    // GENERATOR
    if (this.timer-- === 0) {
      this.newPiou();
      this.timer = 10;
    }

    // PIOUZ
    for (const p of this.piouz.slice()) {
      this.getSmc(p.root).rotation = -p.root.rotation;
      if (p.ctimer > 0) p.ctimer--;
      if (p.y > Cs.mch + 10) {
        p.kill();
        const i = this.piouz.indexOf(p);
        if (i >= 0) this.piouz.splice(i, 1);
      }
    }

    // BUMPER
    let flWillWin = true;
    for (const b of this.bumpers) {
      if (b.power > 0 && this.win == null) b.power -= 0.025;
      this.getSmc(b.root).gotoAndStop(1 + Math.trunc(b.power));
      const flOk = b.power >= 18;
      b.root.gotoAndStop(flOk ? 2 : 1);
      if (!flOk) flWillWin = false;
    }
    if (flWillWin) this.setWin(true, 20);

    super.update();
  }

  newPiou() {
    const piou = new Phx(this.dm.attach('pachinko_pearl', 1));
    piou.game = this;
    piou.body.properties = new phx.Properties(0.999, 0.999, 0.75, 1e99, 0.5);
    piou.material = new phx.Material(0, 0.1, 0.5);
    piou.setPos(Cs.mcw * 0.5 + 1, -10);
    piou.setAngle(0.1);
    piou.ctimer = 0;
    piou.setCirc(6);
    this.piouz.push(piou);
  }

  // BUMPER
  startDrag2(bumper) {
    this.drag = bumper;
    if (bumper.link == null) {
      bumper.link = this.dm.attach('pachinko_link', 0);
      // le `smc` du lien est un masque de calque : il en révèle la longueur
      bumper.link.smc = maskCtl(bumper.link, 'rect');
      this.getSmc(bumper.link).scaleX = 0;
      Filt.glow(bumper.link, 10, 1, 0xFFFFFF);
      bumper.link.blendMode = 'add';
      bumper.link.x = bumper.bx;
      bumper.link.y = bumper.by;
      bumper.link.scaleY = 0.4;
    }
  }
  stopDrag2() {
    this.drag = null;
  }
  updateDrag() {
    if (!this.click) this.stopDrag2();
    if (this.drag == null) return;

    const mp = this.getMousePos();
    const dx = mp.x - this.drag.bx;
    const dy = mp.y - this.drag.by;
    let dist = Math.sqrt(dx * dx + dy * dy);
    const a = Math.atan2(dy, dx);
    if (dist > this.DIST_MAX) {
      dist = this.DIST_MAX;
      mp.x = this.drag.bx + Math.cos(a) * this.DIST_MAX;
      mp.y = this.drag.by + Math.sin(a) * this.DIST_MAX;
    }

    this.getSmc(this.drag.link).scaleX = dist * 0.01;
    this.drag.link.rotation = a / 0.0174;
    this.drag.setPos(mp.x, mp.y);
  }

  colBumper(bumper, w) {
    if (this.drag === bumper) return;
    const piou = w;
    if (piou.ctimer === 0) {
      new FxFlash(w.root);
      piou.ctimer = 6;
      bumper.power += 2.5;
      if (bumper.power > 30) bumper.power = 24;
      this.getSmc(bumper.root).gotoAndStop(1 + Math.trunc(bumper.power));
    }
  }
}

// ===== LabyBall (id 84) : incliner le labyrinthe pour vider les billes =====
export class LabyBall extends PhxGame {
  init(dif) {
    this.Q = 16;
    this.GRAV = 0.3;
    this.gameTime = 600 - dif * 100;
    super.init(dif);
    this.size = 6;

    // BG
    const bg = new SP();
    bg.graphics.beginFill(0x440000);
    bg.graphics.drawRect(0, 0, Cs.mcw, Cs.mch);
    this.bg = bg;
    this.dm.add(bg, 0);

    // GRID
    this.genGrid();

    // MAP
    this.map = new SP();
    this.map.x = Cs.mcw * 0.5;
    this.map.y = Cs.mch * 0.5;
    this.dm.add(this.map, 2);
    this.mdm = new DepthManager(this.map);

    // PHYSICS
    const wray = Math.trunc(((this.gmax + 1) * 16) * 0.5);
    const aabb = new phx.col.AABB(-wray, -wray, wray * 2, wray * 2);
    this.world = new phx.World(aabb, new phx.col.BruteForce());
    this.world.sleepEpsilon = 0;
    this.initWorld();

    // DRAW
    this.balls = [];
    for (let x = 0; x < this.gmax; x++) {
      for (let y = 0; y < this.gmax; y++) {
        if (!this.grid[x][y]) {
          this.initBall(x + 0.5, y + 0.5);
          continue;
        }
        const el = new Element();
        el.drawFrame(Gfx.games.get('laby_ball_wall'), 0, 0);
        const p = this.getPos(x, y);
        el.x = p.x;
        el.y = p.y;
        this.mdm.add(el, 1);

        const shape = phx.Shape.makeBox(this.Q, this.Q, el.x, el.y);
        this.world.addStaticShape(shape);
      }
    }
  }

  initBall(x, y) {
    const el = new Element();
    el.drawFrame(Gfx.games.get('laby_ball'));

    const mc = new SP();
    mc.addChild(el);
    this.mdm.add(mc, 2);
    const p = this.getPos(x, y);
    mc.x = p.x;
    mc.y = p.y;
    mc.tabIndex = 0;

    const ph = new Phx(mc);
    ph.game = this;
    ph.material = new phx.Material(0.01, 0.4, 1.5);
    ph.setPos(mc.x, mc.y);
    ph.setAngle(0);
    ph.setCirc(4);
    ph.orient = false;

    this.balls.push(ph);
  }

  getPos(x, y) {
    return { x: (x - this.gmax * 0.5) * this.Q, y: (y - this.gmax * 0.5) * this.Q };
  }
  getGPos(x, y) {
    return { x: Math.trunc(x / this.Q + this.gmax * 0.5), y: Math.trunc(y / this.Q + this.gmax * 0.5) };
  }

  genGrid() {
    // LABY
    const lbg = new LabyGen(this.size, this.size, random(2000));
    lbg.snakeCoef = 1;
    lbg.lock = 8;      // LabyBall règle bien `lock` (et laisse breakLimit par défaut)
    const mid = Math.trunc(this.size * 0.5);
    lbg.startPos = { x: mid, y: mid };
    lbg.launch();
    let guard = 0;
    while (!lbg.ready && ++guard < 5000) lbg.update();
    const lab = new Laby(lbg);

    this.grid = [];
    this.gmax = this.size * 2 + 1;
    for (let x = 0; x < this.gmax; x++) {
      this.grid[x] = [];
      for (let y = 0; y < this.gmax; y++) this.grid[x][y] = x === 0 || y === 0;
    }

    // GRID
    const dir = [[1, 0], [0, 1], [1, 1]];
    for (let px = 0; px < this.size; px++) {
      for (let py = 0; py < this.size; py++) {
        const room = lab.getRoom(px, py);
        let wall = false;
        for (let di = 0; di < 3; di++) {
          const d = dir[di];
          const x = 1 + px * 2 + d[0];
          const y = 1 + py * 2 + d[1];
          if (di < 2 && room.walls[di]) {
            wall = true;
            this.grid[x][y] = true;
          }
          if (di === 2) {
            if (!wall) {
              for (let ddi = 0; ddi < 2; ddi++) {
                const dd = Cs.DIR[ddi];
                const nei = lab.getRoom(px + dd[0], py + dd[1]);
                if (nei == null || nei.walls[1 - ddi]) {
                  wall = true;
                  break;
                }
              }
            }
            if (wall) this.grid[x][y] = true;
          }
        }
      }
    }

    // OPEN SIDES
    let sides = [];
    const ma = 1;
    const smax = this.gmax - ma * 2;
    for (let x = ma; x < smax; x++) {
      sides.push({ x, y: 0 });
      sides.push({ x, y: this.gmax - 1 });
    }
    for (let y = ma; y < smax; y++) {
      sides.push({ x: 0, y });
      sides.push({ x: this.gmax - 1, y });
    }

    shuffle(sides);
    let max = Math.trunc(sides.length * (1 - Math.pow(this.dif, 1.3)));
    let lim = 2;
    if (this.dif > 1.1) lim = 1;
    if (max < lim) max = lim;

    // une sortie est toujours garantie sur le bord gauche
    const bx = 0;
    const by = 1 + random(this.size) * 2;
    for (const p of sides) {
      if (p.x === bx && p.y === by) {
        sides.splice(sides.indexOf(p), 1);
        break;
      }
    }
    sides.push({ x: bx, y: by });

    for (let i = 0; i < max; i++) {
      const p = sides.pop();
      if (p) this.grid[p.x][p.y] = false;
    }
  }

  update() {
    // MOVE MAP
    const mp = this.getMousePos();
    const c = (mp.x / Cs.mcw) * 2 - 1;
    this.map.rotation += c * 10;

    // GRAVITY
    const ga = (90 - this.map.rotation) * 0.0174;
    this.world.gravity.set(Math.cos(ga) * this.GRAV, Math.sin(ga) * this.GRAV);
    this.world.step(1, 5);

    // BALL
    const a = this.balls.slice();
    let perfect = true;
    for (const b of a) {
      b.root.rotation = -this.map.rotation;

      // CHECK OUT
      const out = this.gmax * this.Q * 0.5;
      if (Math.abs(b.x) > out || Math.abs(b.y) > out || b.scale < 1 || b.root.tabIndex > 5) {
        b.setScale(b.scale * 0.9);
        Col.setPercentColor(b.root, (1 - b.scale * 0.01), 0xFFFFFF);

        const pos = localToParent(this.map, b.x, b.y);

        const ang = Math.random() * 6.28;
        const speed = 0.1 + Math.random();
        const p = new Part();
        p.setAnim(Gfx.fx.getAnim('spark_grow'));
        p.xx = pos.x;
        p.yy = pos.y;
        p.updatePos();
        p.weight = -(0.1 + Math.random() * 0.1);
        p.vx = Math.cos(ang) * speed;
        p.vy = Math.sin(ang) * speed;
        p.vy += 0.5 + Math.random() * 1.5;
        this.dm.add(p, 2);
        p.timer = 10 + random(40);
        p.anim.gotoRandom();
        p.frict = 0.99;

        if (b.scale < 0.2) {
          b.kill();
          const i = this.balls.indexOf(b);
          if (i >= 0) this.balls.splice(i, 1);
        }
      } else {
        perfect = false;
        // CHECK PHYSIC BUG COLLIDE : une bille coincée dans un mur est purgée
        const gp = this.getGPos(b.root.x, b.root.y);
        if (this.isIn(gp.x, gp.y) && this.grid[gp.x][gp.y]) b.root.tabIndex++;
      }
    }

    if (perfect) this.setWin(true, 20);

    super.update();

    for (const b of this.balls) {
      b.root.x = Math.trunc(b.root.x);
      b.root.y = Math.trunc(b.root.y);
    }
  }

  isIn(x, y) {
    return x >= 0 && x < this.gmax && y >= 0 && y < this.gmax;
  }
}
