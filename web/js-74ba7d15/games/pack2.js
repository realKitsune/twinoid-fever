// Pack 2 — portages ligne à ligne de Dart, Source, PlatJump, Ghost,
// ColorBall, PullRope, Eclipse, Hedgehog, RopeJump et RobinHood.
// Notes : le survol des balles de ColorBall remplace le ROLL_OVER Flash par
// une détection de distance ; la saisie de la corde de PullRope utilise une
// hitbox autour de la corde ; les hit-tests vectoriels de Ghost passent par
// l'alpha des frames de l'atlas (clipAlphaAt).
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, clipAlphaAt, DepthManager } from '../engine.js';
import { FxFlash } from '../lib.js';

// ===== Dart (id 4) : viser le centre de la cible =====
export class Dart extends Game {
  init(dif) {
    this.gameTime = 300;
    super.init(dif);
    this.ray = [30, 20, 10];
    const a = Math.random() * 6.28;
    const sp = 5 + dif * 13;
    this.bp = {
      x: Math.random() * Cs.omcw,
      y: Math.random() * Cs.omch,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
    };
    this.timer = null;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('dart_bg', 0);

    this.rt = this.newSprite('McRoundTarget');
    this.rt.x = Cs.omcw * 0.5;
    this.rt.y = Cs.omch * 0.5;
    let fr = Math.round(this.dif * 2) + 1;
    if (fr > 3) fr = 3;
    if (this.rt.root.center) this.rt.root.center.gotoAndStop(fr);
    this.rt.updatePos();

    this.trg = this.newSprite('mcWhiteTarget');
    this.trg.x = Cs.omcw * 0.5;
    this.trg.y = Cs.omch * 2;
    this.trg.updatePos();

    // HOLES (piqûres autour de la cible)
    const max = 140;
    for (let i = 0; i < max; i++) {
      const a = (i / max) * 6.28;
      const dist = 72 + Math.pow(Math.random(), 2) * 30;
      const mc = new Clip(Stage.lib, 'McDartHole');
      this.bg.addChild(mc);
      mc.x = this.rt.x + Math.cos(a) * dist;
      mc.y = this.rt.y + Math.sin(a) * dist;
    }

    this.attachHand();
  }
  attachHand() {
    this.hand = this.newSprite('McDartHand');
    this.hand.x = Cs.omcw * 0.5;
    this.hand.y = Cs.omch * 0.75;
    this.hand.updatePos();
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        const m = this.getMousePos();
        const bp = this.bp;
        bp.x += bp.vx;
        bp.y += bp.vy;
        if (bp.x < 0 || bp.x > Cs.omcw) {
          bp.vx *= -1;
          bp.x = Math.min(Math.max(0, bp.x), Cs.omcw);
        }
        if (bp.y < 0 || bp.y > Cs.omch) {
          bp.vy *= -1;
          bp.y = Math.min(Math.max(0, bp.y), Cs.omch);
        }
        this.trg.x = (m.x + bp.x) * 0.5;
        this.trg.y = (m.y + bp.y) * 0.5;
        this.hand.toward(this.trg, 0.1);
        break;
      }
      case 2:
        this.hand.y += 33;
        this.hand.root.scaleX *= 0.85;
        this.hand.root.scaleY = this.hand.root.scaleX;
        this.hand.root.rotation -= 10;
        if (this.hand.y > Cs.omch + 300) this.hand.kill();
        if (this.timer != null) {
          this.timer--;
          if (this.timer < 0) {
            this.step = 1;
            this.trg.root.visible = true;
            this.attachHand();
          }
        }
        break;
    }
  }
  onClick() {
    if (this.step === 1) {
      this.step = 2;
      this.trg.root.visible = false;
      if (this.hand.root.dart) this.hand.root.dart.visible = false;

      const mc = this.dm.attach('mcDart', Game.DP_SPRITE);
      mc.x = this.trg.x;
      mc.y = this.trg.y;

      if (this.trg.getDist(this.rt) < this.ray[Math.round(this.dif * 2)]) {
        this.setWin(true, 15);
        this.timer = null;
      } else {
        this.timer = 32;
      }
    }
  }
}

// ===== Source (id 7) : remonter la source en hélicoptère =====
export class Source extends Game {
  static HERO_RAY = 8;

  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.oList = [];
    this.speed = 1;
    this.freq = 16 - Math.trunc(dif * 10);
    this.timer = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('source_bg', 0);
    this.hero = this.newPhys('McSourceHero');
    this.hero.x = Cs.omcw * 0.5;
    this.hero.y = Cs.omch;
    this.hero.vy = -this.speed;
    this.hero.updatePos();
  }
  update() {
    switch (this.step) {
      case 1: {
        const hero = this.hero;
        hero.vy = Math.max(hero.vy - 0.1, -this.speed);
        if (hero.y < 0) this.setWin(true, 10);
        const dx = this.getMousePos().x - hero.x;
        hero.x += dx * 0.15;
        hero.vx *= 0.95;
        hero.root.rotation = dx * 0.6;

        // HÉLICE (enfant h contenant h)
        const h = hero.root.h;
        if (h && h.h) h.h.rotation += Math.max(10, -30 * hero.vy);

        this.timer--;
        if (this.timer < 0) {
          this.timer = this.freq;
          this.genObstacle();
        }
        this.updateObstacle();
        break;
      }
    }
    super.update();
  }
  genObstacle() {
    const sp = this.newPhys('mcSourceObstacle');
    sp.ray = 5 + Math.random() * (15 + this.dif * 0.1);
    do {
      sp.ray -= 0.2;
      sp.x = sp.ray + Math.random() * (Cs.omcw - 2 * sp.ray);
    } while (this.isCol(sp) || (this.hero.y < 40 && Math.abs(sp.x - this.hero.x) < 30));
    sp.y = -sp.ray;
    sp.vy = 1 + Math.random() * 3;
    sp.updatePos();
    sp.root.scaleX = sp.ray * 0.02;
    sp.root.scaleY = sp.ray * 0.02;
    sp.root.gotoAndStop(1 + Math.round(sp.ray / 20));
    this.oList.push(sp);
  }
  updateObstacle() {
    const a = this.oList.slice();
    for (const sp of a) {
      let flDeath = sp.y > Cs.omch + sp.ray;
      for (const spo of a) {
        if (sp !== spo) {
          const dist = sp.getDist(spo);
          if (dist < sp.ray + spo.ray) {
            const d = (sp.ray + spo.ray - dist) * 0.5;
            const an = sp.getAng(spo);
            sp.x -= Math.cos(an) * d;
            sp.y -= Math.sin(an) * d;
            spo.x += Math.cos(an) * d;
            spo.y += Math.sin(an) * d;
          }
        }
      }
      const dist = sp.getDist(this.hero);
      if (dist < sp.ray + Source.HERO_RAY) {
        const d = 5;
        const an = sp.getAng(this.hero);
        this.hero.vx += Math.cos(an) * d;
        this.hero.vy += Math.sin(an) * d;
        const p = this.dm.attach('mcCrossOnde', Game.DP_SPRITE);
        p.x = sp.x;
        p.y = sp.y;
        p.scaleX = p.scaleY = sp.root.scaleX * 1.5;
        flDeath = true;
      }
      if (flDeath) {
        sp.kill();
        this.oList.splice(this.oList.indexOf(sp), 1);
      }
    }
  }
  isCol(sp) {
    for (const spo of this.oList) {
      if (sp !== spo && sp.getDist(spo) < sp.ray + spo.ray) return true;
    }
    return false;
  }
}

// ===== PlatJump (id 24) : sauter de plateforme en plateforme =====
export class PlatJump extends Game {
  static mcw = 240;
  static mch = 240;
  static JUMP = 11;
  static GL = 236;

  init(dif) {
    this.gameTime = 280;
    super.init(dif);
    this.pi = null;
    this.ni = null;
    this.attachElements();
    this.zoomOld();
    this.bg = this.dm.attach('platjump_bg', 0);
  }
  attachElements() {
    const max = 3;
    const ec = PlatJump.mch / (max + 1);
    // Cs.getRandRep : répartition aléatoire normalisée
    const r = [];
    let sum = 0;
    for (let i = 0; i < max; i++) {
      const p = random(100);
      r.push(p);
      sum += p;
    }
    for (let i = 0; i < max; i++) r[i] /= sum;

    this.pList = [];
    for (let i = 0; i < max; i++) {
      const mc = this.dm.attach('mcRayPlateforme', Game.DP_SPRITE);
      mc.ray = 60 - this.dif * 40;
      if (mc.ray < 10) mc.ray = 10;
      mc.speed = 1.5 + r[i] * 3;
      mc.x = mc.ray + Math.random() * (PlatJump.mcw - 2 * mc.ray);
      mc.y = (i + 1) * ec;
      // Dans le fla, la barre centrale (200 px, non nommée) est masquée par le
      // clip « m » (100×10 à l'origine, scaleX = ray*0.02 → ±ray) ; l'atlas ne
      // conserve pas ce masque (la barre est cuite dans l'image du clip), on
      // rogne donc le dessin propre du clip à ±ray, les embouts s0/s1 restant
      // hors masque comme dans l'original.
      const ray = mc.ray;
      mc.draw = function (ctx) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-ray, 0, 2 * ray, 10);
        ctx.clip();
        Clip.prototype.draw.call(this, ctx);
        ctx.restore();
      };
      if (mc.s0) mc.s0.x = -mc.ray;
      if (mc.s1) mc.s1.x = mc.ray;
      mc.gotoAndStop(i === 0 ? 2 : 1);
      this.pList.push(mc);
    }

    this.hero = this.newPhys('mcPlatMonster');
    this.hero.frict = 0.96;
    this.hero.x = PlatJump.mcw * 0.5;
    this.hero.y = PlatJump.GL;
    this.hero.updatePos();
  }
  update() {
    this.movePlats();
    if (this.pi != null) this.hero.x += this.pList[this.pi].speed;

    switch (this.step) {
      case 1:
        if (this.click) {
          this.hero.root.gotoAndPlay('prepare');
          this.step = 2;
        }
        break;
      case 2:
        if (!this.click) {
          this.pi = null;
          this.hero.weight = 0.5;
          this.hero.vy = -PlatJump.JUMP;
          this.hero.root.gotoAndPlay('jump');
          this.step = 3;
        }
        break;
      case 3:
        if (this.hero.vy > 0) {
          this.ni = null;
          let id = 0;
          for (const mc of this.pList) {
            if (this.hero.y < mc.y) {
              this.ni = id;
              break;
            }
            id++;
          }
          this.hero.root.gotoAndPlay('jump_end');
          this.step = 4;
        }
        break;
      case 4:
        if (this.ni != null) {
          const mc = this.pList[this.ni];
          if (this.hero.y > mc.y) {
            if (Math.abs(this.hero.x - mc.x) < mc.ray) {
              this.pi = this.ni;
              this.landing(mc.y);
              if (this.ni === 0) {
                this.step = 5;
                this.hero.root.gotoAndPlay('win');
                mc.gotoAndStop(1);
                this.setWin(true, 34);
              }
            } else {
              this.ni++;
              if (this.ni === this.pList.length) this.ni = null;
            }
          }
        } else {
          if (this.hero.y > PlatJump.GL) this.landing(PlatJump.GL);
        }
        break;
    }
    super.update();
  }
  movePlats() {
    for (const mc of this.pList) {
      mc.x += mc.speed;
      if (mc.x < mc.ray || mc.x > PlatJump.mcw - mc.ray) {
        mc.x = Num.mm(mc.ray, mc.x, PlatJump.mcw - mc.ray);
        mc.speed *= -1;
      }
    }
  }
  landing(y) {
    this.hero.weight = null;
    this.hero.y = y;
    this.hero.vy = 0;
    this.hero.root.gotoAndPlay('land');
    this.step = 1;
  }
}

// ===== Ghost (id 30) : souffler la bulle à travers la grotte =====
export class Ghost extends Game {
  init(dif) {
    this.gameTime = 340;
    super.init(dif);
    this.blob = 0;
    this.decal = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('ghost_bg', Game.DP_SPRITE);
    this.s1 = this.bg._s1;
    this.s2 = this.bg._s2;
    this.mesh = this.bg._mesh;

    this.ghost = this.newPhys('mcGhost');
    this.ghost.x = Cs.omcw - 10;
    this.ghost.y = Cs.omch * 0.5;
    this.ghost.root.stop();
    this.ghost.updatePos();

    this.bubble = this.newPhys('mcGhostBubble');
    this.bubble.x = Cs.omcw - 24;
    this.bubble.y = Cs.omch * 0.5;
    this.bubble.weight = 0.004;
    this.bubble.updatePos();

    const frame = String(1 + Math.floor(this.dif * 10));
    if (this.s1) this.s1.gotoAndStop(frame);
    if (this.s2) this.s2.gotoAndStop(frame);
  }
  update() {
    switch (this.step) {
      case 1:
        this.moveGhost();
        this.moveBubble();
        break;
    }
    super.update();
  }
  moveGhost() {
    const m = this.getMousePos();
    const ghost = this.ghost;

    let dx = ghost.x - m.x;
    let dy = ghost.y - m.y;
    ghost.x -= dx * 0.1;
    ghost.y -= dy * 0.1;

    const dist = ghost.getDist(this.bubble);
    const focus = dist < 80 ? this.bubble : { x: m.x, y: m.y };
    const sens = focus.x < ghost.x ? -1 : 1;
    dx = ghost.x - focus.x;
    dy = ghost.y - focus.y;
    ghost.root.scaleX = sens;
    ghost.root.rotation = Math.atan2(dy, dx) / 0.0174 + ((sens * 0.5) + 0.5) * 180;

    if (this.click) {
      ghost.root.gotoAndStop('2');
      if (dist < 80) {
        const c = 1 - dist / 80;
        const a = ghost.getAng(this.bubble);
        this.bubble.vx += Math.cos(a) * c * 0.1;
        this.bubble.vy += Math.sin(a) * c * 0.1;
        this.blob += 0.02 * c;
      }
    } else {
      ghost.root.gotoAndStop('1');
    }

    let alpha = 1;
    if (this.isIn(ghost.x, ghost.y)) alpha = 0;
    const da = alpha - ghost.root.alpha;
    ghost.root.alpha = Math.min(Math.max(0.2, ghost.root.alpha + da * 0.15), 1);
  }
  moveBubble() {
    this.decal = (this.decal + 16) % 628;
    this.blob *= 0.95;
    const c = 1 + Math.cos(this.decal / 100) * this.blob;
    this.bubble.root.scaleX = c;
    this.bubble.root.scaleY = c;

    if (this.bubble.x < 0) this.setWin(true, 10);

    if (this.isIn(this.bubble.x, this.bubble.y)) {
      this.bubble.root.play();
      this.bubble.vx = 0;
      this.bubble.vy = 0;
      this.setWin(false, 10);
      this.step = 2;
    }
  }
  // hitTestPoint vectoriel de l'original, via l'alpha des frames de l'atlas.
  // Le point (x,y) est exprimé dans le repère de _mesh (mesh.localToGlobal dans la source) ;
  // on le ramène dans le repère de bg puis dans le repère propre de chaque enfant en inversant
  // SA transformation (position + rotation/scale + matrice d'origine __mtx) : le rocher de
  // droite _s2 est le même symbole que _s1 posé avec mtx=[-1,0,0,-1] (retourné à 180°).
  isIn(x, y) {
    // repère mesh → repère bg (matrice d'origine du mesh, quasi identité)
    let px = x, py = y;
    const mm = this.mesh && this.mesh.__mtx;
    if (mm) { const tx = mm[0] * px + mm[2] * py, ty = mm[1] * px + mm[3] * py; px = tx; py = ty; }
    if (this.mesh) { px += this.mesh.x; py += this.mesh.y; }
    const hit = (mc) => {
      if (!mc) return false;
      let lx = px - mc.x, ly = py - mc.y;
      if (mc.rotation) {
        const r = -mc.rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        const tx = lx * c - ly * s, ty = lx * s + ly * c; lx = tx; ly = ty;
      }
      if (mc.scaleX !== 1) lx /= mc.scaleX || 1e-9;
      if (mc.scaleY !== 1) ly /= mc.scaleY || 1e-9;
      if (mc.__mtx) {
        const [a, b, c2, d] = mc.__mtx, det = a * d - b * c2 || 1e-9;
        const tx = (lx * d - ly * c2) / det, ty = (ly * a - lx * b) / det; lx = tx; ly = ty;
      }
      return clipAlphaAt(mc, lx, ly);
    };
    const inMesh = this.mesh ? hit(this.mesh) : true;
    return !inMesh || hit(this.s1) || hit(this.s2);
  }
}

// ===== ColorBall (id 54) : allumer toutes les billes en même temps =====
export class ColorBall extends Game {
  static WAIT = 1170;
  static ECART = 26;

  init(dif) {
    this.gameTime = 400 - dif * 100;
    super.init(dif);
    this.timer = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('colorBall_bg', 0);
    let c = 3 + Math.floor(this.dif * 4);
    if (c > 8) c = 8;
    const m = (Cs.omcw - (c - 1) * ColorBall.ECART) * 0.5;
    this.bList = [];
    for (let x = 0; x < c; x++) {
      for (let y = 0; y < c; y++) {
        const mc = this.dm.attach('mcColorBall', Game.DP_SPRITE);
        mc.x = m + x * ColorBall.ECART;
        mc.y = m + y * ColorBall.ECART;
        mc.stop();
        mc.light = false;
        mc.t = null;
        mc.wasOver = false;
        this.bList.push(mc);
      }
    }
  }
  update() {
    // ROLL_OVER de l'original : détection d'entrée du curseur sur la bille
    if (this.step === 1) {
      const mp = this.getMousePos();
      for (const mc of this.bList) {
        const over = Math.abs(mp.x - mc.x) < 12 && Math.abs(mp.y - mc.y) < 12;
        if (over && !mc.wasOver) this.activate(mc);
        mc.wasOver = over;
      }
    }
    switch (this.step) {
      case 1: {
        let flWin = true;
        for (const mc of this.bList) {
          if (mc.light) {
            mc.t--;
            if (mc.t < 0) {
              mc.t = null;
              this.activate(mc);
            }
            mc.nextFrame();
          } else {
            mc.prevFrame();
          }
          if (mc.currentFrame < 5) flWin = false;
        }
        if (flWin) {
          this.timeProof = true;
          this.step = 2;
          this.timer = 18;
        }
        break;
      }
      case 2:
        for (const mc of this.bList) {
          mc.nextFrame();
          mc.t += 6;
          if (mc.t > ColorBall.WAIT) {
            mc.scaleX = mc.scaleX * 0.7;
            mc.scaleY = mc.scaleX;
          }
        }
        this.timer--;
        if (this.timer < 0) this.setWin(true, 20);
        break;
    }
    super.update();
  }
  activate(mc) {
    mc.light = !mc.light;
    if (mc.light) mc.t = ColorBall.WAIT;
  }
}

// ===== PullRope (id 75) : hisser le poids en tirant la corde =====
export class PullRope extends Game {
  static EXT = 40;

  init(dif) {
    this.gameTime = 360;
    super.init(dif);
    this.weight = 2;
    this.weightType = 0;
    this.length = 600;
    if (dif > 0.3) {
      this.weightType++;
      this.weight += 5;
      this.length -= 200;
    }
    if (dif > 0.8) {
      this.weightType++;
      this.weight += 3;
      this.length -= 500;
    }
    this.length += dif * 1450;
    this.pos = 0;
    this.pull = 0;
    this.startY = 0;
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('PullRope_bg', 0);
    this.fg = this.dm.attach('PullRope_fg', 2);

    this.rope = this.dm.attach('PullRope_rope', 1);
    this.rope.x = 250;
    this.rope.y = -PullRope.EXT;
    // La corde (494 px) déborde de la zone 400×400 (rope.y ∈ [-40,0[) ; dans
    // Flash ce débord était caché par la scène / les barres d'interface,
    // ici on rogne la zone de jeu pour ne pas dessiner sur le HUD.
    this.box.__clip = { x: 0, y: 0, w: Cs.mcw, h: Cs.mch };

    this.rope2 = this.dm.attach('PullRope_rope', 1);
    this.rope2.x = 150;
    this.rope2.y = 0;
    if (this.rope2.smc) this.rope2.smc.gotoAndStop(this.weightType + 1);
    this.rdm = this.rope2.smc ? new DepthManager(this.rope2.smc) : null;

    this.wheel = this.dm.attach('PullRope_wheel', 1);
    this.wheel.x = 200;
    this.wheel.y = 0;
    this.wheel.stop();

    this.wheel2 = this.dm.attach('PullRope_wheel', 0);
    this.wheel2.x = 200;
    this.wheel2.y = 0;
    this.wheel2.gotoAndStop(2);
  }
  // rope.onMouseDown de l'original : hit-test sur le dessin de la corde
  // (23 px de large), sauf là où le premier plan (PullRope_fg, au-dessus,
  // mouseEnabled) intercepte le clic.
  onClick() {
    if (this.step === 3) return;
    const mp = this.getMousePos();
    const onRope = clipAlphaAt(this.rope, mp.x - this.rope.x, mp.y - this.rope.y);
    const onFg = this.fg ? clipAlphaAt(this.fg, mp.x - this.fg.x, mp.y - this.fg.y) : false;
    if (onRope && !onFg) {
      this.startY = mp.y;
      this.step = 2;
    }
  }
  update() {
    switch (this.step) {
      case 1:
        this.pos = Math.max(this.pos - this.weight, 0);
        break;
      case 2: {
        const mp = this.getMousePos();
        this.pull = mp.y - this.startY;
        if (!this.click) this.stopDrag2();
        break;
      }
      case 3:
        break;
    }

    const limit = this.length + 340;
    const finalPos = Num.mm(0, this.pos + this.pull, limit);
    if (this.step < 3 && finalPos === limit) {
      this.step = 3;
      this.setWin(true, 20);
    }

    this.rope.y = (finalPos % PullRope.EXT) - PullRope.EXT;
    if (finalPos > this.length) {
      this.rope2.y = this.length - finalPos;
      // écume de l'eau qui monte
      if (this.rdm) {
        const mc = this.rdm.attach('mcPartWaterFlow', 0);
        mc.x = (Math.random() * 2 - 1) * 60;
        mc.y = Math.random() * 200;
        mc.scaleX = 0.5 + Math.random() * 0.5;
        mc.scaleY = mc.scaleX;
        mc.gotoAndPlay(10);
      }
    } else {
      this.rope2.y = -(finalPos % PullRope.EXT);
    }

    if (this.wheel.smc) this.wheel.smc.rotation = finalPos;
    if (this.wheel2.smc) this.wheel2.smc.rotation = finalPos;

    super.update();
  }
  stopDrag2() {
    if (this.step === 3) return;
    this.pos += this.pull;
    this.pull = 0;
    this.step = 1;
  }
}

// ===== Eclipse (id 78) : cliquer au moment de l'éclipse parfaite =====
class EclipsePath {
  constructor() { this.anchors = []; }
  addCheck(x, y) { this.anchors.push({ x, y }); }
  getPositionFromX(x, y, dx) {
    const dir = dx >= 0 ? 1 : -1;
    let next = null, last = this.anchors[0];
    if (dir > 0) {
      for (const a of this.anchors) if (a.x >= x) { next = a; break; }
      for (const a of this.anchors) if (a.x <= x) last = a;
    } else {
      for (const a of this.anchors) if (a.x <= x) next = a;
      for (let i = this.anchors.length - 1; i >= 0; i--)
        if (this.anchors[i].x >= x) last = this.anchors[i];
    }
    if (next == null) return { y: -1 };
    const lx = next.x - last.x || 1;
    const dify = (next.y - last.y) / lx;
    return { y: last.y + dify * (x - last.x) };
  }
}

export class Eclipse extends Game {
  static LIMIT_MIN = 190;
  static LIMIT_MAX = 210;
  static TRIGGER = 400;
  static IN_SUN = 300;
  static OUT_SUN = 200;

  init(dif) {
    this.gameTime = 250;
    super.init(dif);
    this.speed = 2 + dif * 18;
    this.step = 1;
    this.rad = 1;
    this.won = false;
    this.path = new EclipsePath();
    this.path.addCheck(-200, 250);
    this.path.addCheck(0, 240);
    this.path.addCheck(200, 200);
    this.path.addCheck(400, 240);
    this.path.addCheck(600, 250);
    this.attachElements();
  }
  attachElements() {
    this.bg2 = this.dm.attach('mcEclipseBg2', 0);
    this.bg = this.dm.attach('mcEclipseBg', 1);
    this.cloud = this.dm.attach('mcEclipseClouds', 1);
    this.cloud.x = 200;
    this.cloud.y = random(200) + 100;
    this.cloud.alpha = 0.2;
    this.cloud2 = this.dm.attach('mcEclipseClouds', 1);
    this.cloud2.x = 200;
    this.cloud2.y = this.cloud.y - 50;
    this.cloud2.alpha = 0.3;
    this.sun = this.dm.attach('mcEclipseSun', 2);
    this.sun.x = 200;
    this.sun.y = 200;
    if (this.sun.mouth) this.sun.mouth.gotoAndStop(1);
    this.moon = this.dm.attach('mcEclipseMoon', 3);
    this.moon.x = 600;
    this.moon.y = 200;
    if (this.moon.mouth) this.moon.mouth.gotoAndStop(1);
  }
  update() {
    // Eclipse.hx : les sprites (étoiles Phys) sont mis à jour ici ET dans
    // super.update() → deux updates par tick (fondu/zoom des étoiles ×2).
    for (const s of Sprite.LIST.slice()) s.update();
    switch (this.step) {
      case 1: {
        const { moon, sun, cloud, cloud2 } = this;
        moon.x -= this.speed;
        const py = this.path.getPositionFromX(moon.x, moon.y, -this.speed).y;
        if (py > 0) moon.y = py;
        cloud.x += 0.3;
        cloud2.x += 1.5;
        this.rad += 1;
        cloud.scaleY = 0.5 + 0.5 * Math.sin(this.rad * 0.0175);
        cloud2.scaleY = 0.5 - 0.5 * Math.sin(this.rad * 0.0175);

        if (moon.x < Eclipse.TRIGGER) {
          if (sun.mouth && sun.mouth.currentFrame < 20)
            sun.mouth.gotoAndStop(sun.mouth.currentFrame + 1);
          sun.rotation += 0.1;

          if (moon.x < Eclipse.IN_SUN) {
            if (moon.mouth && moon.mouth.currentFrame < 20)
              moon.mouth.gotoAndStop(moon.mouth.currentFrame + 1);
            moon.rotation -= 0.1;
          }

          if (moon.x > Eclipse.OUT_SUN) {
            this.bg.alpha -= this.speed * 0.002;
            if (moon.glow) {
              moon.glow.scaleX = moon.glow.scaleY += (0.3 * this.speed / 2) * 0.01;
              moon.glow.alpha = 0.7;
            }
            if (sun.glow) sun.glow.scaleX = sun.glow.scaleY += (0.4 * this.speed / 2) * 0.01;
          } else if (!this.won) {
            if (sun.mouth) sun.mouth.gotoAndStop(sun.mouth.currentFrame + 1);
            if (moon.mouth) moon.mouth.gotoAndStop(moon.mouth.currentFrame + 1);
            this.bg.alpha += this.speed * 0.002;
            if (moon.glow) moon.glow.scaleX = moon.glow.scaleY -= (0.3 * this.speed / 2) * 0.01;
            sun.rotation -= 0.1;
            moon.rotation += 0.1;
          }

          if (random(10) === 1 && moon.x > 100) {
            const star = this.dm.attach('mcEclipseStar', 0);
            star.x = random(400);
            star.y = random(400);
            star.rotation = random(360);
            star.scaleX = star.scaleY = 0.1;
            const p = new Phys(star);
            // Source : setAlpha(20 + Std.random(50)) → alpha ≥ 1 (clampé par
            // Flash) : l'étoile reste opaque et ne s'éteint qu'à la toute fin.
            p.setAlpha(20 + random(50));
            p.timer = 40;
            p.vsc = 1.04;
          }
        }

        if (!this.won && moon.x < Eclipse.LIMIT_MIN) {
          this.setWin(false, 10);
          if (sun.mouth) sun.mouth.gotoAndStop(35);
          if (moon.mouth) moon.mouth.gotoAndStop(35);
        }
        break;
      }
    }
    super.update();
  }
  onClick() {
    if (this.moon.x > Eclipse.LIMIT_MAX + 100) return;
    if (this.moon.x <= Eclipse.LIMIT_MAX && this.moon.x >= Eclipse.LIMIT_MIN) {
      this.won = true;
      this.setWin(true);
      if (this.sun.mouth) this.sun.mouth.gotoAndStop(this.sun.mouth.totalFrames);
      if (this.moon.mouth) this.moon.mouth.gotoAndStop(this.moon.mouth.totalFrames);
      return;
    }
    if (this.sun.mouth) this.sun.mouth.gotoAndStop(35);
    if (this.moon.mouth) this.moon.mouth.gotoAndStop(35);
    this.setWin(false);
  }
}

// ===== Hedgehog (id 92) : écraser le hérisson avec la chaussure =====
export class Hedgehog extends Game {
  static HRAY = 40;
  static SIZE = 150;
  static GL = 200;

  init(dif) {
    this.gameTime = 350;
    super.init(dif);
    this.speed = 10 + dif * 20;
    this.jump = 0;
    this.shake = null;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('hedgehog_bg', 0);
    this.s = this.bg.s;
    this.h = this.bg.h;
    this.g = this.bg.g;
    if (this.s) this.s.gotoAndStop(1);   // stop() du fla
    this.h.dec = Math.random() * 628;
    this.s.dec = Math.random() * 628;
  }
  update() {
    switch (this.step) {
      case 1:
        this.moveHedgehog();
        this.s.dec = (this.s.dec + this.speed * 0.6) % 628;
        this.s.x = Hedgehog.SIZE + (Cs.omcw - Hedgehog.SIZE) * (Math.cos(this.s.dec / 100) + 1) * 0.5;
        break;
      case 2:
        this.moveHedgehog();
        this.s.y += 50;
        if (this.s.y >= Hedgehog.GL) this.hit();
        break;
      case 3:
        this.jump *= 0.95;
        this.h.y += this.jump;
        this.jump += 0.6;
        if (this.h.y > Hedgehog.GL) {
          this.h.y = Hedgehog.GL;
          this.jump = -this.jump * 0.8;
        }
        break;
      case 4:
        break;
    }
    if (this.shake != null) {
      this.shake *= 0.8;
      const s = (Math.random() * 2 - 1) * this.shake;
      this.box.y = s;
      this.g.y = Hedgehog.GL + s * 0.5;
    }
    super.update();
  }
  moveHedgehog() {
    this.h.dec = (this.h.dec + this.speed) % 628;
    const c = Math.cos(this.h.dec / 100);
    const x = Hedgehog.HRAY + (Cs.omcw - Hedgehog.HRAY * 2) * (c + 1) * 0.5;
    this.h.scaleX = x < this.h.x ? -1 : 1;
    this.h.x = x;
  }
  onClick() {
    if (this.step !== 1) return;
    this.step = 2;
    this.s.gotoAndPlay('2');
  }
  hit() {
    this.s.y = Hedgehog.GL;
    const dx = this.h.x - (this.s.x - Hedgehog.SIZE * 0.5);
    this.shake = 3;
    if (Math.abs(dx) <= (Hedgehog.SIZE * 0.5 + Hedgehog.HRAY) * 0.75) {
      this.step = 4;
      this.h.scaleY = 0.2;
      this.setWin(false, 20);
      return;
    }
    this.h.scaleX = dx > 0 ? -1 : 1;
    this.step = 3;
    this.jump = -8;
    this.setWin(true, 20);
  }
  outOfTime() {
    this.setWin(false);
  }
}

// ===== RopeJump (id 95) : sauter à la corde =====
export class RopeJump extends Game {
  init(dif) {
    this.gameTime = 220;
    super.init(dif);
    this.bga = new Clip(Stage.lib, 'McBga');
    this.addChild(this.bga);
    this.rope = new Clip(Stage.lib, 'McCorde');
    this.addChild(this.rope);
    this.frutiz = new Clip(Stage.lib, 'McFrutiz');
    this.addChild(this.frutiz);

    this.rope.stop();
    this.frutiz.gotoAndStop(1);
    this.ropeFrame = 11;
    this.frutizFrame = 0;
    this.jump = false;
    this.vit = dif * 2 + 3;
  }
  update() {
    super.update();
    if (this.win === false) return;

    if (this.click && this.frutiz.currentFrame === 1) {
      this.jump = true;
    }
    if (this.jump) this.frutizFrame += this.vit * 0.2;
    if (this.frutizFrame >= 15) {
      this.frutizFrame = 0;
      this.jump = false;
    }
    this.frutiz.gotoAndStop(Math.trunc(this.frutizFrame) + 1);

    this.ropeFrame = (this.ropeFrame + this.vit) % 100;
    this.rope.gotoAndStop(Math.trunc(this.ropeFrame) + 1);

    this.vit += this.dif / 70;

    if ((this.rope.currentFrame >= 90 || this.rope.currentFrame <= 10)
      && (this.frutiz.currentFrame <= 2 || this.frutiz.currentFrame > 12)) {
      this.frutiz.gotoAndPlay('fall');
      this.setWin(false, 20);
    }
  }
  outOfTime() {
    this.setWin(true, 10);
  }
}

// ===== RobinHood (id 96) : décocher la flèche dans la cible =====
export class RobinHood extends Game {
  init(dif) {
    this.gameTime = 200;
    super.init(dif);
    this.bgH = new Clip(Stage.lib, 'McHoodBg');
    this.addChild(this.bgH);
    this.cible = new Clip(Stage.lib, 'McCible');
    this.addChild(this.cible);
    this.cible.scaleX = 1 - dif / 1.8;
    this.cible.scaleY = this.cible.scaleX;
    this.cible.x = 380;
    this.cible.y = 200 + Math.random() * 100;
    this.cVit = 50 * (dif / 1.5);
    this.arc = new Clip(Stage.lib, 'McArc');
    this.addChild(this.arc);
    this.arc.x = 55;
    this.arc.y = 200;
    this.arc.gotoAndStop(1);
    this.arcState = 1;
  }
  update() {
    this.cible.y += this.cVit;
    if (this.cible.y + this.cible.height / 2 >= 400) this.cVit *= -1;
    if (this.cible.y - this.cible.height / 2 <= 0) this.cVit *= -1;

    if (this.click && this.arcState === 1 && this.arc.currentFrame <= 5) {
      this.arc.gotoAndPlay(2);
      this.arcState = 2;
    }
    if (!this.click && this.arcState === 2) {
      // McArc : "boing" = frame 4, qui porte un stop() (arc bandé). En AS3,
      // gotoAndPlay(frame courante) ne rejoue PAS le script de la frame : la
      // flèche part (5…18 → gotoAndStop(1)). Le moteur, lui, rejoue le stop()
      // sur un goto vers la frame courante → arc figé ; on émule Flash ici.
      if (this.arc.currentFrame === this.arc.resolveFrame('boing')) this.arc.play();
      else this.arc.gotoAndPlay('boing');
      this.arcState = 1;
    }
    if (this.arc.currentFrame === 11
      && this.cible.y + this.cible.height / 2 > this.arc.y
      && this.cible.y - this.cible.height / 2 < this.arc.y) {
      this.arc.gotoAndPlay('tchak');
      this.cVit = 0;
      this.setWin(true, 10);
    }
    if (this.arc.currentFrame === 1) {
      this.arc.y = this.box.mouseY;
    }
    super.update();
  }
}
