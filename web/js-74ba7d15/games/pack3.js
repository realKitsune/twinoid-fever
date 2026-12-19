// Pack 3 — portages ligne à ligne de Egg, Gobelet, Trampoline, Plate et
// SpaceDodge (atlas_games4).
// Notes d'adaptation (les stop()/removeMovieClip des timelines fla ne sont
// pas capturés par le pipeline) :
//  - les anims « une fois puis disparaît » (mousse, explosions, FxShine,
//    casse de l'oeuf) sont bornées via playOnce()/specialMaj ;
//  - les masques posés par code (mur du trampoline, nid de l'oeuf, largeur
//    des poutres) utilisent le rectangle __clip du moteur au lieu d'un
//    mcRedSquare/mcNidMask invisible ;
//  - le clic sur un gobelet remplace le MouseEvent.CLICK par un hit-test
//    rectangulaire sur les bounds du clip.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DepthManager } from '../engine.js';

// borne une anim attachée : joue jusqu'à endFrame puis s'arrête ou disparaît
function sweepOnce(list) {
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    if (o.mc.currentFrame >= o.end) {
      if (o.remove && o.mc.parent) o.mc.parent.removeChild(o.mc);
      else o.mc.stop();
      list.splice(i, 1);
    }
  }
}

// ===== Egg (id 1) : faire rouler l'oeuf vers le nid =====
export class Egg extends Game {
  init(dif) {
    this.gameTime = 400 - dif * 200;
    super.init(dif);
    this.ray = 7;
    this.flGround = false;
    this.flMiss = false;
    this.angle = 0;
    this.decal = 0;
    this.index = 0;
    this.gl = Cs.omch - 8;
    this.once = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('egg_bg', 0);

    // NID (2 frames dans le fla, l'action stop() n'est pas capturée)
    this.nid = this.dm.attach('mcNid', Game.DP_SPRITE);
    this.nid.gotoAndStop(1);
    this.nid.y = this.gl;

    // POUTRES
    let last = { x: Cs.omcw * 0.5, width: 50 };
    const max = 3;
    this.pList = [];
    for (let i = 0; i < max; i++) {
      const sp = this.newSprite('McPoutre');
      let w = 0, x = 0, y = 0;
      let guard = 0;
      while (true) {
        w = 80 - this.dif * 40;
        w += Math.random() * w * 0.5;
        x = w * 0.5 + Math.random() * (Cs.omcw - w);
        y = 50 + (Cs.omch - 50) * (i / max);
        const dx = Math.abs(x - last.x);
        if (dx > (last.width - w) + 50 - this.dif * 0.3 && dx < (last.width + w) * 0.5) break;
        if (++guard > 2000) break;   // filet de sécurité, absent de l'original
      }

      sp.width = w;
      sp.vr = 0;
      sp.x = x;
      sp.y = y;

      // largeur : le masque interne du fla est remplacé par un rect __clip
      const free = sp.root;
      free.b.x = -(w - 4) * 0.5;
      free.b.__clip = { x: free.b.x, y: free.b.y, w: w - 4, h: 8 };
      free.s0.x = free.b.x;
      free.s1.x = -free.b.x;

      sp.updatePos();
      last = sp;
      this.pList.push(sp);
    }

    const dec = 20;
    if (last.x > Cs.omcw * 0.5) this.nid.x = last.x - (dec + last.width * 0.5);
    else this.nid.x = last.x + (dec + last.width * 0.5);

    // EGG
    this.egg = this.newPhys('McEgg');
    this.egg.x = this.pList[this.index].x;
    this.egg.y = this.pList[this.index].y - 10;
    this.egg.weight = 1;
    this.egg.root.stop();
    this.egg.updatePos();
  }
  specialMaj() { sweepOnce(this.once); }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        const next = this.pList[this.index];

        // ROTATE NEXT
        if (next != null) {
          const ta = ((this.getMousePos().x / Cs.omcw) * 2 - 1) * 0.6;
          const da = ta - this.angle;
          this.angle += da * 0.15;
          next.root.rotation = this.angle / 0.0174;
        }

        // MOVE EGG
        this.decal = this.decal + this.egg.vx * 12;
        while (this.decal > 314) this.decal -= 628;
        while (this.decal < -314) this.decal += 628;

        this.egg.root.rotation = (this.decal / 100) / 0.0174;
        const mc = this.egg.root;
        mc.light.rotation = -mc.rotation;

        let r = this.ray;
        if (this.decal > 157 || this.decal < -157) {
          const c = Math.abs(this.decal / 157) - 1;
          r += r * c * 0.65;
          if (this.flGround) this.egg.vx -= (this.decal / 157) * 0.1;
        }

        if (!this.flGround) {
          const ca = Math.sin(this.angle) / Math.cos(this.angle);
          let cb = 0.0;
          if (next != null) cb = next.y - ca * next.x;

          const x = this.egg.x;
          const y = this.egg.y + this.ray;

          if (y > ca * x + cb) {
            let test = false;
            if (next != null) test = next.getDist({ x, y }) < next.width * 0.5;
            if (test) {
              if (this.flMiss) {
                this.breakEgg();
                this.egg.vy *= -0.2;
              } else {
                this.land();
              }
            } else {
              this.setNext();
              this.flMiss = true;
            }
          }

          if (y > this.gl) {
            this.egg.weight = 0;
            this.egg.y = this.gl - r * 0.5;
            this.egg.vx = 0;
            this.egg.vy = 0;
            if (Math.abs(x - this.nid.x) < 10) {
              // masque du nid : l'oeuf se cale dedans (rect de mcNidMask)
              this.egg.root.__clip = {
                x: this.nid.x - 27.1, y: this.nid.y - 26.55, w: 55.4, h: 29.3,
              };
              this.setWin(true, 20);
              this.step = 2;
            } else {
              this.breakEgg();
            }
          }
        }

        if (this.flGround) {
          this.egg.vx += this.angle;
          this.egg.vx *= 0.92;

          let test = false;
          if (next != null) test = this.egg.getDist(next) < next.width * 0.5;

          if (test) {
            let dx = this.egg.x;
            if (next != null) dx = this.egg.x - next.x;
            const ds = dx / Math.cos(this.angle);
            const y = Math.sin(this.angle) * ds;
            this.egg.y = y - r;
            if (next != null) this.egg.y += next.y;
          } else {
            this.initFall();
            this.setNext();
          }
        }

        // MOVE PLATEFORME
        for (let i = 0; i < this.index; i++) {
          const p = this.pList[i];
          if (p == null) continue;
          p.vr += -p.root.rotation * 0.05;
          p.vr *= 0.95;
          p.root.rotation += p.vr;
        }
        break;
      }
    }
    this.egg.root.x = this.egg.x;
    this.egg.root.y = this.egg.y;
  }
  land() {
    this.flGround = true;
    this.egg.weight = 0;
    this.egg.vy = 0;
    this.update();
    this.egg.updatePos();
  }
  initFall() {
    this.flGround = false;
    this.egg.weight = 1;
  }
  setNext() {
    this.index++;
    this.angle = 0;
  }
  breakEgg() {
    this.step = 3;
    this.egg.root.gotoAndPlay('break');
    this.once.push({ mc: this.egg.root, end: this.egg.root.totalFrames });
    this.setWin(false, 20);
  }
}

// ===== Gobelet (id 21) : retrouver la bille verte =====
export class Gobelet extends Game {
  static NSC = 1.6;
  init(dif) {
    this.gameTime = 220;
    super.init(dif);
    this.timer = 20;
    this.speed = 0.2 + dif * 0.3;
    this.gobMax = 4 + Math.round(dif * 2);
    this.gobSize = 30 * Gobelet.NSC;
    this.flSoluce = false;
    this.picked = false;
    this.pos = random(this.gobMax);
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('gobelet_bg', 0);
    const base = Cs.mch - 30;
    const ec = (Cs.mcw - this.gobMax * this.gobSize) / (this.gobMax + 1);

    this.gobList = [];
    for (let i = 0; i < this.gobMax; i++) {
      const x = ec + this.gobSize * 0.5 + i * (ec + this.gobSize);
      // SHADE
      const shade = this.dm.attach('mcGobShadow', Game.DP_SPRITE);
      shade.scaleX = this.gobSize * 0.01;
      shade.scaleY = this.gobSize * 0.01;
      shade.x = x;
      shade.y = base;

      // TOKEN
      if (this.pos === i) {
        this.token = this.dm.attach('mcGobToken', Game.DP_SPRITE);
        this.token.x = x;
        this.token.y = base;
        this.token.scaleX = this.gobSize * 0.01;
        this.token.scaleY = this.gobSize * 0.01;
      }

      // MC
      const mc = this.dm.attach('mcGobelet', Game.DP_SPRITE);
      mc.scaleX = this.gobSize * 0.01;
      mc.scaleY = this.gobSize * 0.01;
      mc.x = x;
      mc.y = Cs.mch * 0.5;
      this.gobList.push({ mc, t: 4.0 * i, shade, x });
    }
  }
  update() {
    switch (this.step) {
      case 1:
        if (this.timer < 0) this.step = 2;
        else this.timer--;
        break;
      case 2: {
        const base = Cs.mch - 30;
        let flNext = true;
        for (const gob of this.gobList) {
          if (gob.t < 0) {
            const mc = gob.mc;
            const d = base - mc.y;
            mc.y += Math.min(d * 0.2, 10);
            if (Math.abs(d) < 0.5) mc.y = base;
            else flNext = false;
          } else {
            gob.t--;
            flNext = false;
          }
        }
        if (flNext) {
          this.swap = 4 + Math.round(this.dif * 10);
          for (const gob of this.gobList) gob.shade.parent.removeChild(gob.shade);
          this.token.parent.removeChild(this.token);
          this.launchSwap();
        }
        break;
      }
      case 3: {
        this.decal = Math.min(this.decal + this.speed, 3.14);
        const base = Cs.mch - 30;
        for (const s of this.swapList) {
          for (let g = 0; g < 2; g++) {
            const n = s.list[g];
            const mc = this.gobList[n].mc;
            const sens = g * 2 - 1;
            mc.x = s.x + Math.cos(this.decal) * s.d * sens;
            mc.y = base + Math.sin(this.decal * sens) * (4 + Math.abs(s.d) * 0.25);
          }
        }
        if (this.decal === 3.14) this.launchSwap();
        break;
      }
      case 4:
        for (const mc of this.upList) {
          const d = Cs.mch * 0.75 - mc.y;
          mc.y += Math.min(d * 0.2, 10);
        }
        if (this.win === false && this.endTimer < 16 && this.upList.length < 2 && !this.flSoluce) {
          this.select(this.pos);
          this.flSoluce = true;
        }
        break;
    }
    super.update();
  }
  // le CLICK par gobelet du Flash devient un hit-test sur les bounds du clip
  onClick() {
    if (this.step !== 4 || this.picked) return;
    const m = this.getMousePos();
    const s = this.gobSize * 0.01;
    for (let i = 0; i < this.gobList.length; i++) {
      const mc = this.gobList[i].mc;
      if (m.x >= mc.x - 54.85 * s && m.x <= mc.x + 55 * s
        && m.y >= mc.y - 123.55 * s && m.y <= mc.y + 10 * s) {
        this.picked = true;
        this.select(i);
        return;
      }
    }
  }
  select(id) {
    const mc = this.gobList[id].mc;

    // SHADE
    const shade = this.dm.attach('mcGobShadow', Game.DP_SPRITE);
    shade.scaleX = this.gobSize * 0.01;
    shade.scaleY = this.gobSize * 0.01;
    shade.x = mc.x;
    shade.y = mc.y;

    // TOKEN
    if (id === this.pos) {
      this.genToken(mc.x, mc.y);
      this.setWin(true, 20);
    } else {
      this.setWin(false, 20);
    }

    this.dm.over(mc);
    this.upList.push(mc);
  }
  genToken(x, y) {
    this.token = this.dm.attach('mcGobToken', Game.DP_SPRITE);
    this.token.x = x;
    this.token.y = y;
    this.token.scaleX = this.gobSize * 0.01;
    this.token.scaleY = this.gobSize * 0.01;
  }
  launchSwap() {
    this.swap--;
    if (this.swap === 0) {
      this.step = 4;
      this.upList = [];
      return;
    }

    this.step = 3;
    this.decal = 0;
    this.swapList = [];
    let max = 1;
    if (random(Math.round(this.dif * 100)) > 20) max++;
    const list = [];
    for (let i = 0; i < this.gobList.length; i++) list.push(i);

    for (let i = 0; i < max; i++) {
      const p = [];
      for (let g = 0; g < 2; g++) {
        const index = random(list.length);
        const n = list[index];
        list.splice(index, 1);
        p.push(n);
      }
      const gob0 = this.gobList[p[0]];
      const gob1 = this.gobList[p[1]];

      const d = (gob0.x - gob1.x) * 0.5;
      const x = (gob0.x + gob1.x) * 0.5;

      this.swapList.push({ list: p, x, d });

      for (const g of this.gobList) if (g !== gob1) this.dm.over(g.mc);
      this.dm.over(gob0.mc);

      // OBJ SWAP
      const trans = gob0.mc;
      gob0.mc = gob1.mc;
      gob1.mc = trans;

      if (this.pos === p[0]) this.pos = p[1];
      else if (this.pos === p[1]) this.pos = p[0];
    }
  }
}

// ===== Trampoline (id 29) : sauter de l'autre côté du mur =====
export class Trampoline extends Game {
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.th = Cs.omch - 40;
    this.gh = Cs.omch - 6;
    this.hRay = 24;
    this.tRay = 94;
    this.wallLevel = (4 - Math.round(dif * 10)) * 32;
    this.flUp = false;
    this.flOut = false;
    this.flFaceSwap = true;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.dm.attach('trampoline_bg', 0);

    // WALL
    this.wall = this.dm.attach('mcTrampolineWall', Game.DP_BG);
    this.wall.y = this.wallLevel;

    // GROUND
    this.ground = this.dm.attach('mcTrampolineGround', Game.DP_BG);

    // HERO
    this.hero = this.newPhys('mcTrampoMan');
    this.hero.x = Cs.omcw * 0.5;
    this.hero.y = Cs.omch * 0.5;
    this.hero.vr = 0;
    this.hero.weight = 0.5;
    this.hero.root.scaleX = this.hRay * 0.02;
    this.hero.root.scaleY = this.hRay * 0.02;
    this.hero.root.stop();
    this.hero.updatePos();

    // FILET
    this.filet = this.dm.empty(Game.DP_SPRITE);

    // TRAMPOLINE
    this.trampo = this.newSprite('mcTrampoline');
    this.trampo.x = Cs.omcw * 0.5;
    this.trampo.y = this.th;
    this.trampo.updatePos();
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        const y = this.hero.y + this.hRay;

        // CHECKWIN
        if (!this.flUp && y < this.wallLevel) {
          this.flUp = true;
          this.timeProof = true;
          this.hero.root.gotoAndStop(6);
        }

        if (this.flUp && y > this.wallLevel) {
          this.timeProof = false;
          this.flUp = false;
          this.setWin(true, 20);
          // masque mcRedSquare : le héros n'est visible qu'au-dessus du mur
          this.hero.root.__clip = {
            x: -1000, y: this.wallLevel - Cs.omch * 4, w: 2000, h: Cs.omch * 4,
          };
        }

        // REBOND
        if (this.flOut) {
          if (y > this.gh) {
            this.hero.y = this.gh - this.hRay;
            this.hero.vy *= -0.5;
            this.setWin(false, 20);
            this.hero.root.gotoAndStop('5');
          }
        } else {
          if (y > this.th) {
            if (Math.abs(this.hero.x - this.trampo.x) > this.tRay - this.hRay) {
              this.flOut = true;
              this.dm.over(this.hero.root);
            }
            const dy = this.th - y;
            this.hero.vy += dy * 0.1 * (this.click ? 2 : 1);

            if (this.click) {
              const dx = (this.getMousePos().x - this.hero.x);
              this.hero.vx += dx * 0.01;
              this.hero.vr += dx * 0.05;
            }

            if (this.flFaceSwap && Math.abs(dy) > this.hRay * 1.5) {
              this.flFaceSwap = false;
              this.hero.root.gotoAndStop(String(random(3) + 2));
            }
          } else {
            if (!this.flFaceSwap) this.flFaceSwap = true;
            this.hero.vr -= this.hero.root.rotation * 0.002;
          }

          if (!this.flUp && !this.win && Math.abs(this.hero.x - this.trampo.x) > this.tRay - this.hRay * 2) {
            this.hero.root.gotoAndStop(7);
          }
        }

        // DRAW FILET
        this.filet.graphics.clear();
        if (!this.flOut && y > this.th - 4 && this.win !== true) {
          this.filet.graphics.lineStyle(1, 0x0000, 1);
          this.filet.graphics.beginFill(0xCECE79, 1);
          this.filet.graphics.moveTo(this.trampo.x - this.tRay, this.trampo.y);
          this.filet.graphics.lineTo(this.trampo.x + this.tRay, this.trampo.y);
          this.filet.graphics.curveTo((this.trampo.x + this.tRay) * 0.3 + this.hero.x * 0.7, y, this.hero.x, y);
          this.filet.graphics.curveTo((this.trampo.x - this.tRay) * 0.3 + this.hero.x * 0.7, y, this.trampo.x - this.tRay, this.trampo.y);
          this.filet.graphics.endFill();
        }

        // MOVEMAP
        const c = Cs.mcw / Cs.omcw;
        this.box.y = Math.max(0, Cs.mch * 0.5 - this.hero.y * c);
        break;
      }
    }
  }
}

// ===== Plate (id 37) : nettoyer l'assiette =====
export class Plate extends Game {
  init(dif) {
    this.gameTime = 320;
    super.init(dif);
    this.pRay = 50;
    this.sRay = 30 - dif * 15;
    this.op = { x: 0, y: 0 };
    this.once = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('plate_bg', 0);

    // PLATE
    this.plate = this.newSprite('mcPlate');
    this.plate.x = Cs.omcw * 0.5;
    this.plate.y = Cs.omch * 1.5;
    this.plate.root.scaleX = this.pRay * 0.02;
    this.plate.root.scaleY = this.pRay * 0.02;
    this.plate.updatePos();

    // TACHES
    this.tache = [];
    const max = Math.round(6 + this.dif * 9);
    this.pdm = new DepthManager(this.plate.root);
    for (let i = 0; i < max; i++) {
      const mc = this.pdm.attach('mcTache', 0);
      const ray = 10 + this.dif * 10 + random(30);
      const d = random(Math.trunc(100 - ray));
      const a = random(628) / 100;
      mc.x = Math.cos(a) * d;
      mc.y = Math.sin(a) * d;
      mc.scaleX = ray * 0.02;
      mc.scaleY = ray * 0.02;
      mc.alpha = 1;
      mc.rotation = random(360);
      mc.gotoAndStop(random(mc.totalFrames) + 1);
      this.tache.push({ mc, ray, life: ray });
    }

    // SPONGE
    this.sponge = this.newSprite('mcSponge');
    this.sponge.x = Cs.omcw * 0.5 + 70;
    this.sponge.y = Cs.omch * 0.5 - 20;
    this.sponge.root.scaleX = this.sRay * 0.02;
    this.sponge.root.scaleY = this.sRay * 0.02;
    this.sponge.updatePos();

    this.flSplash = false;
  }
  splash() {
    this.flSplash = true;
    for (let i = 0; i < 10; i++) {
      const mc = this.pdm.attach('mcPartWaterFlow', 0);
      const d = random(100);
      const a = random(628) / 100;
      mc.x = Math.cos(a) * d;
      mc.y = Math.sin(a) * d;
      mc.scaleX = 0.5 + Math.random() * 0.5;
      mc.scaleY = mc.scaleX;
      mc.gotoAndPlay(random(10) + 1);
    }
  }
  specialMaj() { sweepOnce(this.once); }
  update() {
    super.update();
    if (!this.flSplash) this.splash();
    switch (this.step) {
      case 1: {
        // PLATE
        this.plate.toward({ x: Cs.omcw * 0.5, y: Cs.omch * 0.5 }, 0.2, null);

        // MOVE SPONGE
        this.sponge.toward(this.getMousePos(), 0.5, null);
        const power = this.sponge.getDist(this.op) * 0.1;

        // MOUSSE
        const max = Math.round(power);
        const dx = this.sponge.x - this.plate.x;
        const dy = this.sponge.y - this.plate.y;
        for (let i = 0; i < max; i++) {
          const d = random(Math.trunc(this.sRay));
          const a = random(628) / 100;
          const x = dx + Math.cos(a) * d;
          const y = dy + Math.sin(a) * d;

          if (Math.sqrt(x * x + y * y) < 100) {
            const mc = this.pdm.attach('mcMousse', 2);
            mc.x = x;
            mc.y = y;
            mc.scaleX = 1 + (Math.random() * 2 - 1) * 0.5;
            mc.scaleY = mc.scaleX;
            mc.rotation = random(360);
            mc.gotoAndPlay(random(3) + 1);
            this.once.push({ mc, end: mc.totalFrames, remove: true });
          }
        }

        // CLEAN TACHE
        let efCoef = 1.0;
        const a = this.tache.slice();
        for (const o of a) {
          const dist = this.sponge.getDist({ x: o.mc.x + this.plate.x, y: o.mc.y + this.plate.y });
          const c = 1 - (dist / (this.sRay + o.ray));
          if (c > 0) {
            o.life = Math.max(0, o.life - c * power * efCoef);
            o.mc.alpha = o.life / o.ray;
            if (o.life === 0) this.tache.splice(this.tache.indexOf(o), 1);
            efCoef *= 0.5;
          }
        }

        // CHECK WIN
        if (this.tache.length === 0) {
          for (let i = 0; i < 24; i++) {
            const mc = new Clip(Stage.lib, 'FxShine');
            const ang = Math.random() * 6.28;
            const dist = Math.pow(Math.random(), 0.5) * 110;
            mc.x = this.plate.x + Math.cos(ang) * dist;
            mc.y = this.plate.y + Math.sin(ang) * dist;
            mc.gotoAndPlay(random(15) + 1);
            mc.scaleX = mc.scaleY = 0.5 + Math.random() * 0.5;
            this.dm.add(mc, Game.DP_PART);
            this.once.push({ mc, end: mc.totalFrames, remove: true });
          }
          this.setWin(true, 25);
          this.step = 2;
        }

        // OLD POS
        this.op = { x: this.sponge.x, y: this.sponge.y };
        break;
      }
      case 2:
        this.sponge.y += 20;
        break;
    }
  }
}

// ===== SpaceDodge (id 61) : éviter les tirs ennemis =====
export class SpaceDodge extends Game {
  init(dif) {
    this.gameTime = 140 + dif * 300;
    super.init(dif);
    this.sList = [];
    this.tList = [];
    this.pList = [];
    this.once = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('spaceDodge_bg', 0);

    // QUEUE
    this.qList = [];
    for (let i = 0; i < 6; i++) {
      const mc = this.dm.attach('mcAliquet', Game.DP_SPRITE);
      mc.alpha = 0.5 - i * 0.08;
      this.qList.push(mc);
    }

    // HERO
    this.hero = this.newPhys('mcAliquet');
    this.hero.x = Cs.omcw * 0.5;
    this.hero.y = Cs.omch - 10;
    this.hero.updatePos();
    for (let i = 0; i < 100; i++) this.pList.push({ x: this.hero.x, y: this.hero.y });

    // TOURELLES
    this.ship = this.bg.ship;
    for (let i = 0; i < 10; i++) {
      const mc = this.ship['$t' + i];
      mc.stop();
      this.tList.push({ mc, c: 10.0 + random(10), l: 5 });
    }

    const max = Math.trunc(9 - this.dif * 10);
    for (let i = 0; i < max; i++) {
      const rnd = random(this.tList.length);
      this.tList[rnd].mc.visible = false;
      this.tList.splice(rnd, 1);
    }
  }
  // la timeline des tourelles (tir 2-14, label death ensuite) n'a pas ses
  // stop() : on les rearme à la main en fin d'anim de tir
  specialMaj() {
    for (const o of this.tList)
      if (o.mc.__playing && o.mc.currentFrame >= 14) o.mc.gotoAndStop(1);
    sweepOnce(this.once);
  }
  update() {
    switch (this.step) {
      case 1: {
        // HERO
        if (this.hero != null) {
          this.hero.toward(this.getMousePos(), 0.2, 16, Cs.mch);
          if (this.hero.y < this.ship.height) this.heroExplode();
        }

        // QUEUE
        const max = this.pList.length - 1;
        const ec = 4;
        for (let i = 0; i < this.qList.length; i++) {
          const mc = this.qList[i];
          mc.x = this.pList[max - i * ec].x;
          mc.y = this.pList[max - i * ec].y;
        }

        if (this.hero != null) this.pList.push({ x: this.hero.x, y: this.hero.y });

        // TOWER
        if (this.win == null) for (const o of this.tList) if (o.c-- < 0) this.tShoot(o);

        // SHOTS
        const a = this.sList.slice();
        for (const mc of a) {
          const m = 10;
          if (mc.x < -m || mc.x > Cs.omcw + m || mc.y < -m || mc.y > Cs.omch + m) {
            mc.kill();
            const i = this.sList.indexOf(mc);
            if (i >= 0) this.sList.splice(i, 1);
          }
          const lim = 8;
          if (this.hero != null && Math.abs(this.hero.x - mc.x) < lim && Math.abs(this.hero.y - mc.y) < lim) {
            const i = this.sList.indexOf(mc);
            if (i >= 0) this.sList.splice(i, 1);
            mc.kill();
            this.heroExplode();
          }
        }

        if (this.win) {
          const c = Math.random();
          const sp = new Phys(this.dm.attach('dodge_explosion', Game.DP_PART));
          sp.setScale(1 - (c * 0.5));
          sp.x = Math.random() * Cs.omcw;
          sp.y = Math.random() * this.ship.height;
          sp.root.rotation = Math.random() * 360;
          sp.vr = (Math.random() * 2 - 1) * 16;
          sp.fr = 0.92;
          sp.weight = -Math.random() * 0.35 * c;
          sp.setScale(1 + Math.random());
          sp.timer = 40;
          this.once.push({ mc: sp.root, end: sp.root.totalFrames });
        }
        break;
      }
    }
    super.update();
  }
  outOfTime() {
    this.setWin(true, 30);
    while (this.sList.length > 0) {
      const mc = this.sList.pop();
      mc.kill();
    }
    this.fxShake(5, 1);
  }
  tShoot(o) {
    // SHOT
    const mc = this.newPhys('mcTurretShot');
    const m = 0.4;
    const a = m + Math.random() * (3.14 - 2 * m);
    const p = 3.2;
    mc.x = o.mc.x;
    mc.y = o.mc.y;
    mc.vx = Math.cos(a) * p;
    mc.vy = Math.sin(a) * p;
    mc.updatePos();
    mc.frict = 1;
    this.sList.push(mc);
    // TURRET
    o.mc.gotoAndPlay('2');
    o.c = 14;
  }
  heroExplode() {
    // PART
    const p = this.newPhys('mcPartSpaceExplo');
    p.x = this.hero.x;
    p.y = this.hero.y;
    p.setScale(2);
    p.updatePos();
    this.once.push({ mc: p.root, end: p.root.totalFrames });

    this.hero.kill();
    this.hero = null;
    this.setWin(false, 20);

    while (this.qList.length > 0) {
      const mc = this.qList.pop();
      mc.parent.removeChild(mc);
    }
  }
}
