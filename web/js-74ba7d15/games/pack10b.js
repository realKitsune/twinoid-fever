// Pack 10b — portages ligne à ligne de JumpCar, Karate, Tunnel, FamilyMusic
// et Tangram (games8/games3/white).
// Notes d'adaptation :
//  - le BitmapData défilant de Tunnel est un canvas accumulé avec scroll ;
//  - les CLICK par palette (Tangram) deviennent des hit-tests ;
//  - les intersections de bounds (FamilyMusic) sont des rects issus de
//    localBounds.
import { Game, Cs, Num, random, Phys, Sprite, shuffle } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';

// ===== JumpCar (id 44) : éviter les voitures =====
export class JumpCar extends Game {
  static GL = 171;
  static EDGE = 44;
  static SIZE = [54, 90];
  static CH = 20;
  init(dif) {
    this.gameTime = 200;
    super.init(dif);
    this.flJumpReady = true;
    this.hStep = 0;
    this.wf = 0;
    this.startTimer = 20;
    this.freq = 20 - dif * 17;
    this.speed = 2 + dif * 4;
    this.flSky = false;
    this.cList = [];
    this.car = null;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('jumpCar_bg', 0);

    // HERO
    const sp = this.newPhys('mcJumpCarHero');
    sp.x = 74;
    sp.y = JumpCar.GL;
    sp.root.gotoAndStop(1);
    sp.updatePos();
    this.hero = sp;
  }
  // l'anim land se borne (stop fla non capturé)
  specialMaj() {
    const r = this.hero.root;
    if (r.__playing && r.currentFrame >= r.totalFrames) r.stop();
  }
  update() {
    if (!this.flJumpReady && !this.click) this.flJumpReady = true;

    switch (this.step) {
      case 1:
        // ADD CARS
        if (this.startTimer < 0) {
          let last = null;
          if (this.cList.length > 0) last = this.cList[this.cList.length - 1];
          if (last == null || (last.x < Cs.omcw - 60 && random(Math.trunc(this.freq)) === 0)) this.addCar();
        } else {
          this.startTimer--;
        }
        // MOVE
        this.moveCars();
        this.moveHero();
        break;
    }
    super.update();
  }
  moveHero() {
    const hero = this.hero;
    switch (this.hStep) {
      case 0: { // WALK
        if (hero.x < JumpCar.EDGE) {
          hero.weight = 0.5;
          hero.vx -= 1;
          this.hStep = 1;
        }

        const dx = this.getMousePos().x - hero.x;
        const lim = 0.8;
        const inc = Num.mm(-lim, dx * 0.05, lim);
        hero.vx += inc;
        hero.vx *= 0.8;

        const run = Math.abs(inc);

        if (run < 0.1) {
          this.wf = 0;
          hero.root.gotoAndStop('1');
        } else {
          this.wf = (this.wf + run * 1.2) % 11;
          hero.root.gotoAndStop(5 + Math.trunc(this.wf));
          if (hero.vx * hero.root.scaleX < 0) hero.root.scaleX *= -1;
        }

        if (this.car != null) {
          const dif = this.car.x - hero.x;
          if (dif < 0 || dif > this.car.w) {
            hero.root.gotoAndStop('10');
            this.flSky = true;
            hero.weight = 0.5;
            this.hStep = 1;
            this.car = null;
          }
        }
        if (this.car != null) {
          hero.x += this.car.vx;
          hero.y += this.car.vy;
        }
        if (this.click) {
          this.flJumpReady = false;
          hero.root.gotoAndStop('10');
          this.flSky = true;
          hero.weight = 0.5;
          hero.vy = -(10 - this.dif * 3);
          this.hStep = 1;
          this.car = null;
        }
        break;
      }
      case 1: // FLY
        if (hero.vy > 0 && hero.x >= JumpCar.EDGE) {
          if (this.flSky && hero.y > JumpCar.GL - JumpCar.CH) {
            this.flSky = false;
            for (const sp of this.cList) {
              if (sp.weight == null) {
                const dx = sp.x - hero.x;
                if (dx > 0 && dx < sp.w) {
                  this.hStep = 0;
                  hero.weight = 0;
                  hero.vx = 0;
                  hero.vy = 0;
                  hero.root.gotoAndPlay('land');
                  hero.y = JumpCar.GL - JumpCar.CH;
                  this.car = sp;
                  break;
                }
              }
            }
          }

          if (hero.y > JumpCar.GL) {
            hero.y = JumpCar.GL;
            this.hStep = 0;
            hero.weight = null;
            hero.vx = 0;
            hero.vy = 0;
            hero.root.gotoAndPlay('land');
          }
        }
        break;

      case 2:
        if (hero.y > JumpCar.GL - 6 && hero.x > JumpCar.EDGE) {
          hero.y = JumpCar.GL - 6;
          hero.vy *= -1;
        }
        break;
    }
    if (hero.y > Cs.omch || hero.x < -10) {
      this.timeProof = false;
      this.setWin(false);
    }
  }
  moveCars() {
    let prev = null;
    for (const sp of this.cList.slice()) {
      // CHECK OTHER CAR
      if (prev != null) {
        const dx = Math.abs(sp.x - prev.x);
        if (dx < sp.w) {
          const d = sp.w - dx;
          sp.x += d * 0.5;
          prev.x -= d * 0.5;
        }
      }

      // CHECK FALL
      if (sp.x - sp.w * 0.5 < JumpCar.EDGE) {
        if (sp.weight == null) {
          sp.weight = 0.75;
          sp.vr = -4;
        }
      } else {
        prev = sp;
      }

      // CHECK HERO COL
      const ddx = (sp.x - sp.w) - this.hero.x;
      if ((!sp.flLeft && ddx < 0) || (sp.flLeft && ddx > 0)) {
        if (this.flSky) {
          sp.flLeft = !sp.flLeft;
        } else if (this.hStep !== 2) {
          this.hStep = 2;
          this.hero.weight = 0.5;
          this.hero.vx = sp.vx * 2;
          this.hero.vy = -(3 + Math.random() * 3);
          this.hero.vr = 12;
          this.hero.root.gotoAndStop('ouch');
          this.hero.y -= 6;
          sp.vx *= 0.5;
          this.timeProof = true;
        }
      }

      if (sp.x < 0) {
        sp.kill();
        this.cList.splice(this.cList.indexOf(sp), 1);
      }
    }
  }
  addCar() {
    const sp = this.newPhys('mcJumpCar');
    const type = 0;
    sp.vx = -(this.speed + Math.random() * this.speed);
    sp.w = JumpCar.SIZE[type];
    sp.x = Cs.omcw + sp.w + 10;
    sp.y = JumpCar.GL;
    sp.frict = 1;
    sp.flLeft = false;
    sp.updatePos();
    sp.root.gotoAndStop(random(sp.root.totalFrames) + 1);
    this.cList.push(sp);
  }
  outOfTime() {
    this.setWin(true);
  }
}

// ===== Karate (id 70) : repousser les assaillants =====
export class Karate extends Game {
  static HH = 87;
  static HIGH = 55;
  static LOW = 80;
  init(dif) {
    this.gameTime = 320;
    super.init(dif);
    this.speed = 0.8 + dif * 1.6;

    this.dist = 60;
    this.ecmin = 32;
    this.ecrnd = 20;
    this.cooldown = 0;
    this.bads = [];
    this.attachElements();
    this.box.scaleX = this.box.scaleY = 4;

    this.dist = 0;
  }
  attachElements() {
    this.bg = this.dm.attach('karate_bg', 0);

    // HERO
    this.hero = this.dm.attach('karate_hero', 2);
    this.hero.gotoAndStop('stand');
    this.hero.x = 69;
    this.hero.y = Karate.HH;

    this.shade = this.dm.attach('karate_shade', 0);
    this.shade.x = 69;
    this.shade.y = Karate.HH;
  }
  // karate_bad place trois clips nommés « smc » (bad_0/bad_1/bad_2, un par
  // frame) : le moteur ne garde sous root.smc que le dernier construit, on
  // retrouve celui de la frame courante (Game.getSmc du fla).
  smcOf(root) {
    const fi = root.currentFrame - 1;
    for (const c of root.children)
      if (c.name === 'smc' && c.__frames && c.__frames.includes(fi)) return c;
    return root.smc;
  }
  update() {
    this.dist -= this.speed;
    if (this.dist <= 0) {
      this.dist = this.ecmin + Math.random() * this.ecrnd;
      this.addBad();
    }

    if (this.step === 1) this.updateHero();
    this.updateBads();
    super.update();
  }
  updateHero() {
    if (this.cooldown > 0) {
      this.cooldown--;
      return;
    }

    const ym = this.box.mouseY;

    if (ym > Karate.LOW) this.hero.gotoAndStop('crouch');
    else if (ym < Karate.HIGH) this.hero.gotoAndStop('up');
    else this.hero.gotoAndStop('stand');

    if (this.click) {
      let st = null;
      if (ym > Karate.LOW) {
        this.hero.gotoAndPlay('kick');
        this.cooldown = 10;
        st = 0;
      } else if (ym < Karate.HIGH) {
        this.hero.gotoAndPlay('jump');
        this.cooldown = 16;
        st = 1;
      } else {
        this.hero.gotoAndPlay('punch');
        this.cooldown = 8;
        st = 2;
      }

      if (st != null) this.strike(st);
    }
  }
  strike(st) {
    let bad = null;
    for (const b of this.bads) if (b.state === 0) bad = b;
    if (bad == null) return;
    if (!bad.hit[st]) return;

    const dist = [17, 11, 15];
    const ray = [8, 8, 9];

    const dx = bad.x - (this.hero.x - dist[st]);
    if (Math.abs(dx) < ray[st]) {
      if (bad.smc) bad.smc.gotoAndPlay('strike');
      bad.state = 1;
      bad.vx = -Math.random() * 5;
      bad.vy = -(2 + Math.random() * 3);
      bad.weight = 1;
      bad.frict = 0.9;

      const mc = this.dm.attach('karate_spark', 3);
      mc.x = this.hero.x - dist[st];
      mc.y = this.hero.y - [2, 20, 15][st];
      mc.rotation = random(4) * 90;
      mc.__once = true;

      switch (st) {
        case 1:
          bad.vy -= 5;
          bad.vx *= 0.5;
          break;
        case 0:
          bad.vy = -2;
          bad.y -= 5;
          bad.vx *= 0.25;
          break;
      }
    }
  }
  addBad() {
    if (this.win) return;

    let btmax = 1;
    if (this.dif > 0.15) btmax++;
    if (this.dif > 0.35) btmax++;

    const bad = new Phys(this.dm.attach('karate_bad', 1));
    bad.type = random(btmax);
    bad.frm = 0;
    bad.root.gotoAndStop(bad.type + 1);
    bad.smc = this.smcOf(bad.root);
    if (bad.smc) bad.smc.gotoAndStop(1);

    bad.x = -10;
    bad.state = 0;
    bad.hit = [true, true, true];
    bad.shade = this.dm.attach('karate_shade', 0);
    bad.shade.gotoAndStop(bad.type + 1);
    bad.h = 0;
    bad.sens = 1;

    bad.shade.x = -100;
    bad.shade.y = Karate.HH;

    switch (bad.type) {
      case 0:
        bad.h = 0;
        break;
      case 1:
        bad.h = -10;
        if (this.dif > 0.45 && random(2) === 0) {
          bad.h -= 8;
          bad.hit[2] = false;
        }
        bad.hit[0] = false;
        break;
      case 2:
        bad.h = 0;
        bad.hit[1] = false;
        bad.hit[2] = false;
        break;
    }

    bad.y = Karate.HH + bad.h;

    // List.push de Haxe insère en TÊTE : strike() (« le dernier state 0 »
    // du parcours) vise ainsi le plus ancien, i.e. le plus proche du héros
    this.bads.unshift(bad);
  }
  updateBads() {
    for (const bad of this.bads) {
      switch (bad.state) {
        case 0: this.updateWalk(bad); break;
        case 1: this.updateFall(bad); break;
      }

      bad.shade.x = bad.x;
      bad.root.x = Math.trunc(bad.x);
      bad.root.y = Math.trunc(bad.y);
    }
  }
  updateWalk(bad) {
    bad.x += this.speed * bad.sens;
    const smc = bad.smc;
    switch (bad.type) {
      case 0:
        bad.frm = (bad.frm + this.speed) % 16;
        if (smc != null) smc.gotoAndStop(Math.trunc(bad.frm) + 1);
        break;
      case 1:
        bad.frm = (bad.frm + this.speed) % 20;
        if (smc != null) smc.gotoAndStop(Math.trunc(bad.frm) + 1);
        break;
      case 2:
        bad.frm = (bad.frm + this.speed) % 18;
        if (smc != null) smc.gotoAndStop(Math.trunc(bad.frm) + 1);
        break;
    }

    // GRIMPE
    if (bad.x > 72 && this.win == null) {
      this.hero.gotoAndPlay('gameover_' + bad.type);
      this.setWin(false, 40);
      this.step = 2;
      if (bad.type !== 0) {
        bad.kill();
        bad.shade.visible = false;
        this.bads.splice(this.bads.indexOf(bad), 1);
      }
    }

    const lim = 75;
    if (bad.x > lim) {
      bad.y = Karate.HH + bad.h - (bad.x - lim);
      bad.shade.visible = false;
    }
  }
  updateFall(bad) {
    const smc = bad.smc;
    if (bad.vy > 0 && smc) smc.gotoAndStop('fall');

    if (bad.y > Karate.HH) {
      bad.y = Karate.HH;
      bad.weight = 0;
      bad.vy = 0;
      bad.frict = 0.75;
      if (smc) smc.gotoAndPlay('rebond');
    }
  }
  outOfTime() {
    this.setWin(true, 12);
    for (const b of this.bads) {
      if (b.state === 0) {
        b.sens = -1;
        b.root.scaleX = -1;
      }
    }
  }
}

// ===== Tunnel (id 77) : gérer son altitude dans la grotte =====

// BitmapData défilant du niveau : canvas accumulé + scroll
class TunnelPlane extends DObj {
  constructor(w, h) {
    super();
    this.cv = document.createElement('canvas');
    this.cv.width = w;
    this.cv.height = h;
    this.ctx = this.cv.getContext('2d');
  }
  scroll(dx) {
    if (dx >= 0) return;
    const c = this.ctx;
    const img = c.getImageData(-dx, 0, this.cv.width + dx, this.cv.height);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.putImageData(img, 0, 0);
  }
  clearZone(x, w) {
    this.ctx.clearRect(x, 0, w, this.cv.height);
  }
  drawClip(mc, x, y) {
    this.ctx.save();
    this.ctx.translate(x - mc.x, y - mc.y);
    mc.render(this.ctx);
    this.ctx.restore();
  }
  draw(ctx) {
    ctx.drawImage(this.cv, 0, 0);
  }
}

export class Tunnel extends Game {
  static CS = 10;
  static COL_MAX = 10;
  init(dif) {
    this.gameTime = 320;
    super.init(dif);
    this.timeProof = true;
    this.mod = 0;
    this.pos = 0;
    this.speed = 3;
    this.space = 10 - dif * 2;
    this.cycle = 0;
    this.scroll = [];

    this.attachElements();
  }
  attachElements() {
    this.box.scaleX = this.box.scaleY = 4;
    this.bg = this.dm.attach('tunnel_bg', 0);

    // SCROLL
    this.bgScrollA = this.dm.attach('tunnel_scrollA', 0);
    this.bgScrollB = this.dm.attach('tunnel_scrollB', 0);

    // LEVEL
    this.lvl = new TunnelPlane(100 + Tunnel.CS, 100);
    this.dm.empty(0).addChild(this.lvl);
    this.cols = [];
    while (this.cols.length < 11) this.newCol();

    // HERO
    this.hero = this.newPhys('tunnel_hero');
    this.hero.x = 2.5 * Tunnel.CS;
    this.hero.y = 50;
    this.hero.weight = 0.1;
    this.hero.frict = 0.98;
    this.hero.vy = -2;
    this.hero.updatePos();
  }
  update() {
    this.space -= 0.01 + 0.03 * this.dif;
    if (this.space < 2) this.space = 2;

    this.pos += this.speed;
    this.lvl.scroll(-this.speed);
    while (this.pos > Tunnel.CS) {
      this.pos -= Tunnel.CS;
      this.cols.shift();
      this.newCol();
    }

    this.updateHero();
    this.updateScroll();

    if (this.gameTime === 0) this.setWin(true);

    super.update();
  }
  newCol() {
    this.mod += 0.2;
    if (random(6) === 0) this.mod += 0.5 * this.dif;

    // GET LAST
    let last;
    if (this.cols.length > 0) {
      last = this.cols[this.cols.length - 1];
    } else {
      last = [];
      for (let i = 0; i < Tunnel.COL_MAX; i++) last.push(0);
    }
    const col = last.slice();

    // MODIFY
    while (this.mod >= 1) {
      this.mod--;

      let actualSpace = 0;
      for (const n of col) if (n === 0) actualSpace++;
      const dif = actualSpace - this.space;

      // REMOVE
      if (Math.random() * 2 - 1 > dif) {
        const swap = this.getSwapPos(col, 0);
        if (swap.length > 0) {
          const y = swap[random(swap.length)];
          col[y] = 0;
        }
      }

      // ADD
      if (Math.random() * 2 - 1 < dif) {
        const swap = this.getSwapPos(col, 1);
        if (swap.length > 0) {
          const y = swap[random(swap.length)];
          col[y] = 1;
        }
      }
    }

    // DRAW
    const brush = new Clip(Stage.lib, 'tunnel_block');
    const x = this.cols.length * Tunnel.CS - this.pos;
    this.lvl.clearZone(x, this.cv2 ? 0 : Tunnel.CS * 2);

    for (let y = 0; y < 10; y++) {
      if (col[y] === 1) {
        brush.gotoAndStop(random(brush.totalFrames) + 1);
        this.lvl.drawClip(brush, x, y * Tunnel.CS);
      }
    }

    // PUSH
    this.cols.push(col);
  }
  getSwapPos(col, type) {
    const a = [];
    for (let y = 0; y < Tunnel.COL_MAX; y++) {
      const prev2 = col[y - 2];
      const prev = col[y - 1];
      const now = col[y];
      const next = col[y + 1];
      const next2 = col[y + 2];

      switch (type) {
        case 0: // removable
          if (now === 1 && (prev === 0 || next === 0)) {
            a.push(y);
          }
          break;
        case 1: { // addable
          const surprise = this.cols.length > 9 && random(15) === 0 && this.dif > 0 && this.space > 5 - this.dif * 2;
          if (now === 0 && ((prev === 1 && prev2 !== 0) || (next === 1 && next2 !== 0) || prev == null || next == null || surprise)) {
            a.push(y);
          }
          break;
        }
      }
    }
    return a;
  }
  updateHero() {
    if (this.hero == null) return;

    // CONTROL
    this.hero.root.gotoAndStop(2);
    if (this.click) {
      this.hero.vy -= 0.18;
      this.hero.root.gotoAndStop(1);
    }

    // COLLISION
    const px = Math.trunc((this.hero.x + this.pos - 0.5) / Tunnel.CS);
    const py = Math.trunc((this.hero.y - 0.5) / Tunnel.CS);

    if ((this.cols[px] && this.cols[px][py] === 1) || this.hero.y < -Tunnel.CS || this.hero.y > 100 + Tunnel.CS) {
      // PARTS
      const max = 24;
      for (let i = 0; i < max; i++) {
        const a = (i + Math.random()) / max * 6.28;
        const speed = Math.random() * 1.5;
        const cr = 2;
        const p = this.newPhys('tunnel_debris');
        p.vx = Math.cos(a) * speed + Math.random() * 2;
        p.vy = Math.sin(a) * speed;
        p.x = this.hero.x + p.vx * cr;
        p.y = this.hero.y + p.vy * cr;
        p.timer = 10 + random(10);
        p.fadeType = 0;
        p.weight = 0.05 + Math.random() * 0.05;
        p.root.gotoAndStop(random(2) + 1);
        this.scroll.push(p);
      }

      this.hero.kill();
      this.hero = null;
      this.setWin(false, 10);
      this.fxShake(32);
    }
  }
  updateScroll() {
    // SCROLL
    for (const p of this.scroll) {
      p.x -= this.speed;
      p.x = Math.trunc(p.x);
      p.y = Math.trunc(p.y);
    }

    this.bgScrollA.x -= this.speed * 0.25;
    this.bgScrollB.x -= this.speed * 0.5;
    if (this.bgScrollA.x < -100) this.bgScrollA.x += 100;
    if (this.bgScrollB.x < -100) this.bgScrollB.x += 100;
  }
}

// ===== FamilyMusic (id 80) : ramasser les notes dans l'ordre =====
export class FamilyMusic extends Game {
  static BGCYCLE = 3;
  static BASE = 10;
  static MIN = 100;
  static SIN = 30;
  static SPEED = 3;
  static MSPEED = 12;
  static MBASE = 362;
  init(dif) {
    this.begin = true;
    this.bgCycle = FamilyMusic.BGCYCLE;
    this.gameTime = 300;
    super.init(dif);
    this.notes = [];
    this.note = 0;
    this.currentNote = 1;
    this.fade = 0;
    this.speed = 0;
    this.noteCycle = 0;
    this.initNoteCycle();
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('mcFamilyBg', 0);
    if (this.bg.smc) this.bg.smc.stop();
    this.monster = this.dm.attach('mcFamilyMonster', 3);
    this.monster.gotoAndStop(1);
    this.initMonster();
    this.pit = this.dm.attach('mcFamilyPit', 4);
    this.pit.x = 310;
    this.pit.y = 372;

    for (let i = 1; i <= 3; i++) {
      const cloud = this.dm.attach('mcFamilyCloud' + i, i === 3 ? 4 : 2);
      cloud.x = 200;
      cloud.y = 200;
      cloud.base = 200;
      cloud.speed = 0.2 + random(8) / 10;
      cloud.a = random(360);
      this['cloud' + i] = cloud;
    }

    const think = this.dm.attach('mcFamilyThink', 1);
    this.think = think;
    think.x = 110;
    think.y = 53;
    for (const n of ['sub1', 'sub2', 'sub3']) {
      think[n].base = think[n].y;
      think[n].a = random(360);
    }
    think.info.base = think.info.y;
    think.info.a = random(360);
    think.info.gotoAndStop(1);
  }
  initMonster() {
    this.monster.x = 310;
    this.monster.y = FamilyMusic.MBASE;
    this.monster.a = 0;
    this.monster.base = 352;
    this.monster.ja = 10;
    this.monster.speed = FamilyMusic.MSPEED;
    this.monster.finish = false;
    this.monster.jump = false;
    this.hitOk = false;
    this.fade = 0;
  }
  update() {
    switch (this.step) {
      case 1: {
        this.hitTest();
        this.updateBg();
        this.updateClouds();
        const max = this.begin ? 2 : 1;
        for (let i = 0; i < max; i++) this.updateNotes();
        this.updateMonster();
        this.updateInfo();
        break;
      }
      case 2: {
        const a = [this.think.sub3, this.think.sub2, this.think.sub1, this.think.info];
        const mc = a[this.fade];
        mc.scaleX -= 0.2;
        mc.scaleY = mc.scaleX;
        if (mc.scaleX <= 0.1) {
          mc.visible = false;
          this.fade++;
          if (this.fade === 4) this.step = 3;
        }
        this.updateNotes();
        this.updateMonster();
        break;
      }
    }
    super.update();
  }
  hitTest() {
    if (this.monster.finish) return;
    if (this.hitOk) return;

    for (const n of this.notes.slice()) {
      if (this.hit(n, this.monster.hit)) {
        this.hitOk = true;
        if (n.currentFrame > 3) {
          this.think.info.gotoAndStop(this.think.info.currentFrame + 1);
          this.currentNote++;
          this.notes.splice(this.notes.indexOf(n), 1);
          const p = new Phys(n);
          p.timer = 5;
          p.vy = 0.1;
          p.weight = 2;
          p.fadeType = 4;
          new FxFlash(this.monster);
          if (this.think.info.currentFrame === this.think.info.totalFrames) {
            this.setWin(true, 30);
            this.step = 2;
            this.monster.nextFrame();
          }
        }
      }
    }
  }
  updateMonster() {
    const monster = this.monster;
    if (!monster.jump) {
      monster.a += 5;
      monster.y = monster.base + Math.sin(monster.a * Math.PI / 180) * 5;
      return;
    }

    const speed = Math.sin(monster.ja * Math.PI / 180) * 300;
    const s = monster.speed > 2 ? monster.speed-- : 3;
    monster.ja += s;
    if (monster.ja > 180) {
      monster.ja = 90;
      monster.finish = true;
    }

    if (monster.y <= monster.base && monster.finish) {
      this.initMonster();
      return;
    }

    monster.y = monster.base - speed;
  }
  updateInfo() {
    const think = this.think;
    for (const n of ['sub1', 'sub2', 'sub3']) {
      const s = think[n];
      s.a++;
      s.y = s.base + Math.sin(s.a * Math.PI / 180) * 3;
      s.scaleX = s.scaleY = 1 + Math.sin(s.a * 2 * Math.PI / 180) * 0.1;
    }
    think.info.a += 2;
    think.info.y = think.info.base + Math.sin(think.info.a * Math.PI / 180) * 3;
  }
  updateClouds() {
    for (let i = 1; i <= 3; i++) {
      const c = this['cloud' + i];
      c.a += c.speed;
      c.x = c.base + Math.sin(c.a * Math.PI / 180) * 100;
    }
  }
  updateNotes() {
    for (const n of this.notes.slice()) {
      n.x += this.speed;
      if (n.x > 100) this.begin = false;
      n.a += 6;
      n.y = n.base + Math.sin(n.a * Math.PI / 180) * FamilyMusic.SIN;

      const frame = (n.currentFrame - 1) % 3;
      if (frame === this.think.info.currentFrame - 1) {
        n.gotoAndStop(frame + 3 + 1);
      } else {
        n.gotoAndStop(frame + 1);
      }

      if (n.x > 410) {
        n.parent.removeChild(n);
        this.notes.splice(this.notes.indexOf(n), 1);
      }
    }
    if (this.step > 1) return;
    if (this.noteCycle-- <= 0) {
      this.initNoteCycle();
      if (this.note > 2) this.note = 1; else this.note++;
      const n = this.dm.attach('mcFamilyNote', 1);
      n.gotoAndStop(this.note);
      n.y = n.base = FamilyMusic.MIN;
      n.x = -20;
      n.a = 0;
      this.notes.push(n);
    }
  }
  initNoteCycle() {
    this.noteCycle = FamilyMusic.BASE;
    this.speed = FamilyMusic.SPEED + this.dif * 14;
  }
  updateBg() {
    const smc = this.bg.smc;
    if (!smc) return;
    if (this.bgCycle-- <= 0) {
      if (smc.currentFrame < smc.totalFrames) {
        smc.gotoAndStop(smc.currentFrame + 1);
      } else {
        smc.gotoAndStop(1);
      }
      this.bgCycle = FamilyMusic.BGCYCLE;
    }
  }
  onClick() {
    if (!this.monster.jump) {
      this.monster.jump = true;
    }
  }
  // getBounds().intersects → rects depuis localBounds
  hit(m1, m2) {
    const b1 = m1.localBounds();
    const b2 = m2.localBounds();
    if (!b1 || !b2) return false;
    // m2 (hit) vit dans monster : position absolue = monster + hit
    const r1 = { x: m1.x + b1.x, y: m1.y + b1.y, w: b1.w, h: b1.h };
    const r2 = { x: this.monster.x + m2.x + b2.x, y: this.monster.y + m2.y + b2.y, w: b2.w, h: b2.h };
    return r1.x < r2.x + r2.w && r2.x < r1.x + r1.w && r1.y < r2.y + r2.h && r2.y < r1.y + r1.h;
  }
}

// ===== Tangram (id 90) : reproduire le modèle =====
export class Tangram extends Game {
  static TRACKS = [
    [8, 9, 10, 11],
    [0, 1, 12, 13, 14, 15],
    [2, 3, 8, 9, 14, 15],
    [0, 1, 2, 3, 8, 9],
    [4, 5, 6, 7, 12, 13, 14, 15],
    [0, 1, 6, 7],
    [2, 3, 4, 5, 12, 13, 14, 15],
    [10, 11, 12, 13],
    [9, 10, 16, 17, 22, 23],
    [18, 19, 20, 21],
    [10, 14, 20, 21],
    [9, 10, 13, 14],
    [8, 9, 10, 11, 21, 22],
    [12, 13, 14, 15],
    [2, 3, 8, 9],
    [0, 1, 2, 3, 17, 18],
    [0, 1, 4, 5, 6, 7],
    [0, 1, 6, 7, 12, 13, 14],
    [2, 3, 4, 5, 18, 19, 20, 21],
    [6, 7, 12, 13, 14, 9, 10, 11],
    [9, 10, 13, 22, 23],
    [21, 23, 23, 16],
    [10, 11, 14, 15, 20, 21],
    [9, 10, 18, 22],
  ];
  static ECART = 90;
  static PAL_MAX = 12;
  init(dif) {
    this.gameTime = 600 - 250 * dif;
    super.init(dif);
    this.elMax = 2 + Math.round(dif * 2);
    this.rot = random(4) * 90;
    this.coef = 0;
    this.attachElements();
  }
  attachElements() {
    this.mbg = this.dm.attach('McColorsBg', 0);

    // Palette
    const ec = 64;
    const a = [];
    for (let i = 0; i < Tangram.PAL_MAX; i++) {
      let n = i;
      if (random(Math.trunc(12 - this.dif * 10)) === 0) n += 12;
      a.push(n);
    }
    shuffle(a);
    this.pal = [];
    for (let i = 0; i < Tangram.PAL_MAX; i++) {
      const mc = this.dm.attach('McTangramPal', 1);
      mc.x = 38 + (i % 6) * ec;
      mc.y = Cs.mch - (40 + Math.trunc(i / 6) * ec);
      mc.scaleX = mc.scaleY = 0.85;
      const id = a[i];
      mc.gotoAndStop(id + 1);
      mc.used = false;
      mc.rotation = this.rot;
      this.pal.push(mc);
    }

    // PICTURES
    this.picA = new DObj();
    this.picB = new DObj();
    this.dm.add(this.picA, 2);
    this.dm.add(this.picB, 2);
    this.picA.x = Cs.mcw * 0.5 - Tangram.ECART;
    this.picA.y = 100;
    this.picB.x = Cs.mcw * 0.5 + Tangram.ECART;
    this.picB.y = 100;
    this.picA.rotation = this.rot;
    this.picB.rotation = this.rot;

    // MODEL
    this.soluce = [];
    for (let i = 0; i < 24; i++) this.soluce.push(0);
    shuffle(a);
    for (let i = 0; i < this.elMax; i++) {
      const model = new Clip(Stage.lib, 'McTangramPal');
      this.picA.addChild(model);
      model.gotoAndStop(a[i] + 1);
      model.scaleX = model.scaleY = 2.2;
      const b = Tangram.TRACKS[a[i]];
      for (const n of b) this.soluce[n] = 1;
    }

    // RESULT
    this.playground = [];

    this.majCounter();
  }
  update() {
    switch (this.step) {
      case 1:
        break;
      case 2: {
        this.coef = Math.min(this.coef + 0.1, 1);
        const c = Math.pow(this.coef, 2);
        this.picA.x = Cs.mcw * 0.5 - Tangram.ECART * (1 - c);
        this.picB.x = Cs.mcw * 0.5 + Tangram.ECART * (1 - c);
        if (this.coef === 1) {
          new FxFlash(this);
          this.step = 3;
          this.coef = 0;
        }
        break;
      }
      case 3: {
        this.coef = Math.min(this.coef + 0.06, 1);
        const c = 1 - this.coef;
        this.picB.filters = [{ type: 'glow', color: 0xFFFFFF, alpha: 1, blur: c * 16, strength: c * 8 }];
        if (this.coef === 1) this.step++;
        Col.setPercentColor(this.picB, 0, 0);
        break;
      }
    }
    super.update();
  }
  // le CLICK par palette devient un hit-test sur la grille 6×2
  onClick() {
    if (this.win != null) return;
    const mp = this.getMousePos();
    for (const mc of this.pal) {
      if (Math.abs(mp.x - mc.x) < 30 && Math.abs(mp.y - mc.y) < 30) {
        this.select(mc.currentFrame - 1);
        return;
      }
    }
  }
  select(id) {
    const pal = this.getPal(id);
    if (!pal.used) {
      if (this.playground.length === this.elMax) {
        new FxFlash(this.mbg, 0.15, 0xFF0000);
        return;
      }
      pal.used = true;
      pal.alpha = 0.2;
      const mc = new Clip(Stage.lib, 'McTangramPal');
      mc.scaleX = mc.scaleY = 2.2;
      mc.gotoAndStop(id + 1);
      this.playground.push(mc);
      this.picB.addChild(mc);
    } else {
      pal.used = false;
      pal.alpha = 1;
      const mc = this.getFrame(id);
      this.picB.removeChild(mc);
      this.playground.splice(this.playground.indexOf(mc), 1);
    }
    this.majCounter();
    this.checkWinT();
  }
  majCounter() {
    if (this.mbg.t1) this.mbg.t1.text = String(this.playground.length);
    if (this.mbg.t2) this.mbg.t2.text = String(this.elMax);
  }
  checkWinT() {
    const mask = [];
    for (let i = 0; i < 24; i++) mask.push(0);
    for (const mc of this.playground) {
      const b = Tangram.TRACKS[mc.currentFrame - 1];
      for (const n of b) mask[n] = 1;
    }

    for (let i = 0; i < 24; i++) if (mask[i] !== this.soluce[i]) return;

    this.setWin(true, 30);
    this.step = 2;
    this.coef = 0;
  }
  getPal(id) {
    for (const mc of this.pal) if (mc.currentFrame - 1 === id) return mc;
    return null;
  }
  getFrame(id) {
    for (const mc of this.playground) if (mc.currentFrame - 1 === id) return mc;
    return null;
  }
}
