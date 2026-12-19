// Pack 7a — portages ligne à ligne de Mirror, Cliff, Brochette, Pierce,
// Rope, Asteroid, Tree et Sheep (atlas_games7).
// Notes d'adaptation :
//  - l'écran néon d'Asteroid (BitmapData 0.5× + GlowFilter) est émulé par un
//    canvas redessiné chaque frame avec ombre portée blanche ;
//  - le clic par aliment de Brochette devient un hit-test sur la rangée.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager } from '../engine.js';
import { Col, FxFlash } from '../lib.js';

// ===== Mirror (id 2) : tuer le panda géant grâce au satellite =====
export class Mirror extends Game {
  init(dif) {
    this.gameTime = 650 - dif * 250;
    super.init(dif);

    this.gl = Cs.omch - 8;
    this.ray = 30 - dif * 20;
    this.rh = this.gl - 20;

    this.a0 = 0.0;
    this.a1 = (Math.random() * 2 - 1) * 0.5;
    this.timer = 0;

    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.dm.attach('mirror_bg', 0);

    // LASER
    this.laser = this.dm.empty(Game.DP_SPRITE);

    // CITY
    this.city = this.newSprite('mcCity');
    this.city.x = Cs.omcw * 0.5;
    this.city.y = this.gl;
    this.city.updatePos();
    this.city.root.gotoAndStop(1);
    this.rad = this.city.root.rad;

    // LASER IMPACT
    this.laserImpact = this.dm.attach('mcLaserImpact', Game.DP_SPRITE);
    this.laserImpact.visible = false;

    // MONSTER
    this.monster = this.newSprite('mcGorille');
    this.monster.sens = random(2) * 2 - 1;
    this.monster.decal = 0;
    this.monster.life = 100;
    this.monster.light = 0;
    this.monster.x = Cs.omcw * ((-this.monster.sens * 0.5) + 0.5);
    this.monster.y = this.gl;
    this.monster.root.scaleX = this.monster.sens;
    this.monster.root.gotoAndStop(1);
    this.monster.updatePos();

    // SATELLITE
    this.sat = this.newPhys('mcSatellite');
    this.sat.x = Cs.omcw * 0.5;
    this.sat.y = Cs.omcw * 0.25;
    this.pan = this.sat.root.pan;
    this.pan.scaleX = this.ray * 0.02;
    this.pan.rotation = this.a1 / 0.0174;
    this.sat.updatePos();
    this.sat.frict = 0.75;
  }
  // les anims dead/youpi n'ont pas leur stop de timeline
  specialMaj() {
    const r = this.monster.root;
    if (r.__playing && ((this.step === 3 && r.currentFrame >= r.resolveFrame('youpi') - 1)
      || r.currentFrame >= r.totalFrames)) r.stop();
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        this.moveMonster();
        const b = { xMin: this.ray, xMax: Cs.omcw - this.ray, yMin: 20, yMax: Cs.omcw * 0.5 };
        const mmp = this.getMousePos();
        const mp = {
          x: Math.min(Math.max(b.xMin, mmp.x), b.xMax),
          y: Math.min(Math.max(b.yMin, mmp.y), b.yMax),
        };
        this.sat.towardSpeed(mp, 0.1, 3);
        if (this.click) this.step = 2;
        break;
      }
      case 2: {
        this.moveMonster();
        // MOVE RADAR
        const mp = this.getMousePos();
        const ta = this.city.getAng({ x: mp.x, y: Math.min(mp.y, Cs.omch * 0.7) });
        let da = ta - this.a0;
        while (da > 3.14) da -= 6.28;
        while (da < -3.14) da += 6.28;
        this.a0 += da * 0.2;
        this.rad.rotation = this.a0 / 0.0174;

        // laser
        const size = Math.min(Math.max(1, 12 - this.sat.y * 0.1), 5.5);
        this.laserImpact.scaleX = size * 30 * 0.01;
        this.laserImpact.scaleY = size * 30 * 0.01;

        this.laser.graphics.clear();
        this.laser.graphics.lineStyle(size, 0xFFFFFF, 0.5);

        const x = this.city.x;
        const y = this.rh;

        const eq0 = this.getLineEq(x, y, this.a0);
        let eq1 = this.getLineEq(this.sat.x, this.sat.y + 4, this.a1);

        let pos = this.getIntersection(eq0, eq1);
        this.laser.graphics.moveTo(pos.x, pos.y);
        if (this.sat.getDist(pos) < this.ray) {
          const a = this.a0 - this.a1;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const na = Math.atan2(sa, -ca);

          const eq2 = this.getLineEq(pos.x, pos.y, na);
          const eq3 = this.getLineEq(0, this.gl, 0);

          const pos2 = this.getIntersection(eq2, eq3);
          this.laser.graphics.moveTo(pos2.x, pos2.y);
          this.laser.graphics.lineTo(pos.x, pos.y);

          this.laserImpact.x = pos2.x;
          this.laserImpact.y = pos2.y;
          this.laserImpact.visible = true;

          if (this.monster.getDist(pos2) < size * 1.5) {
            this.monster.light = Math.min(this.monster.light + 20, 100);
            this.monster.life--;
            if (this.monster.life < 0) {
              this.laser.graphics.clear();
              this.step = 3;
              this.timer = 10;
              this.monster.root.gotoAndPlay('dead');
              this.timeProof = true;
              this.laserImpact.visible = false;
            }
          }
        } else {
          eq1 = this.getLineEq(0, 0, 0);
          pos = this.getIntersection(eq0, eq1);
          this.laser.graphics.moveTo(pos.x, pos.y);
          this.laserImpact.visible = false;
        }

        this.laser.graphics.lineTo(this.city.x, this.rh);

        if (!this.click) {
          this.laser.graphics.clear();
          this.laserImpact.visible = false;
          this.step = 1;
        }
        break;
      }
      case 3:
        this.timer--;
        if (this.timer < 0) this.setWin(true);
        break;
    }

    this.monster.light *= 0.9;
    Col.setPercentColor(this.monster.root, this.monster.light * 0.01, 0xFFFFFF);
  }
  moveMonster() {
    this.monster.decal = (this.monster.decal + 30) % 628;
    this.monster.x += Math.max(0, Math.cos(this.monster.decal / 100)) * (0.5 + this.dif * 1) * this.monster.sens;

    if (Math.abs(this.monster.x - this.city.x) < 20) {
      this.setWin(false, 30);
      this.city.root.gotoAndStop('2');
      this.monster.root.gotoAndPlay('youpi');
      this.step = 4;
    }
  }
  getLineEq(x, y, a) {
    const c = Math.sin(a) / Math.cos(a);
    const d = y - c * x;
    return { c, d };
  }
  getIntersection(e0, e1) {
    const y = ((e0.c * e1.d) - (e1.c * e0.d)) / (e0.c - e1.c);
    const x = (y - e0.d) / e0.c;
    return { x, y };
  }
}

// ===== Cliff (id 3) : courir puis sauter au-dessus du gouffre =====
export class Cliff extends Game {
  init(dif) {
    this.gameTime = 260;
    super.init(dif);

    this.jumpPoint = 1000;
    this.jumpSize = 60 + dif * 200;
    this.cliffLevel = Cs.omch - 50;
    this.airFrict = 0.99;

    this.heroDecal = 40;
    this.heroFrame = 0;
    this.heroFrameMax = 36;

    this.omp = this.getMousePos();
    this.speed = 0;
    this.flWasUp = false;
    this.vitx = 0;
    this.vity = 0;
    this.angle = 0;
    this.attachElements();

    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('cliff_bg', 0);

    // CLIFF
    this.cliff = this.dm.attach('mcCliffGround', Game.DP_SPRITE);
    this.cliff.x = 0;
    this.cliff.y = this.cliffLevel;

    // DECOR
    this.genDecor();

    // HERO
    this.hero = this.ddm.attach('mcCliffHero', 3);
    this.hero.stop();
    this.hero.x = 0;
    this.hero.y = 0;
  }
  // les anims $win/$tooSoon n'ont pas leur stop de timeline
  specialMaj() {
    const r = this.hero;
    if (this.step === 4 && r.__playing) {
      const lim = this.win ? r.resolveFrame('$tooSoon') - 1 : r.totalFrames;
      if (r.currentFrame >= lim) r.stop();
    }
  }
  update() {
    this.moveMap();
    switch (this.step) {
      case 1: { // RUN
        const p = this.getMousePos();
        const dx = p.x - this.omp.x;
        const dy = p.y - this.omp.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        this.speed += dist * 0.012;
        this.speed *= 0.97;

        this.hero.x += this.speed;

        // FRAME
        const dash = this.speed * 0.3;
        this.heroFrame = (this.heroFrame + dash) % this.heroFrameMax;
        if (dash < 4) {
          this.hero.gotoAndStop(Math.round(this.heroFrame + 1));
        } else {
          this.hero.gotoAndStop(40 + random(3));
        }

        this.omp = p;

        if (this.hero.x > this.jumpPoint) {
          this.hero.x = this.jumpPoint;
          this.initJump(-0.2, this.speed);
        }

        if (this.click) {
          this.angle = 0;
          this.step = 2;
          this.angleMeter = this.dm.attach('mcAngleQuart', Game.DP_SPRITE);
          this.angleMeter.x = this.hero.x + this.decor.x;
          this.angleMeter.y = this.hero.y + this.decor.y;
        }
        break;
      }
      case 2: // ANGLE
        this.angle -= 0.05;
        this.angleMeter.a.rotation = this.angle / 0.0174;
        if (this.angle < -1.3 || !this.click) {
          this.initJump(this.angle, this.speed);
          this.angleMeter.parent.removeChild(this.angleMeter);
        }
        break;

      case 3: { // JUMP
        this.vity += 1;
        this.vitx *= this.airFrict;
        this.vity *= this.airFrict;

        this.hero.x += this.vitx;
        this.hero.y += this.vity;

        this.hero.rotation = (Math.atan2(this.vity, this.vitx) / 0.0174) * 0.8;

        const flUp = this.hero.y < 0;
        const flIn = this.hero.x > this.jumpPoint && this.hero.x < this.jumpPoint + this.jumpSize;

        if (!flUp) {
          if (this.flWasUp) {
            if (!flIn) {
              if (this.hero.x > this.jumpPoint + this.jumpSize) {
                this.setWin(true, 25);
                this.hero.gotoAndPlay('$win');
              } else {
                this.setWin(false, 20);
                this.hero.gotoAndPlay('$tooSoon');
              }
              this.hero.y = 0;
              this.hero.rotation = 0;
              this.step = 4;
            } else {
              this.setWin(false, 20);
            }
          } else {
            if (!flIn) {
              this.hero.x = Math.min(Math.max(this.jumpPoint, this.hero.x), this.jumpPoint + this.jumpSize);
              this.vitx *= -0.9;
            }
          }
        }
        this.flWasUp = flUp;
        break;
      }
      case 4: // ATTERRISSAGE
        this.vitx *= 0.9;
        this.hero.x += this.vitx;
        if (!this.win && this.hero.x > this.jumpPoint - 10) {
          this.hero.x = this.jumpPoint - 10;
          this.vitx = 0;
        }
        break;
    }
    super.update();
  }
  initJump(angle, power) {
    power += 1.5;
    this.flWasUp = true;
    this.step = 3;
    this.vitx = Math.cos(angle) * power;
    this.vity = Math.sin(angle) * power;
    this.hero.gotoAndStop('$jump');
  }
  genDecor() {
    this.decor = this.dm.empty(Game.DP_SPRITE);
    this.decor.y = this.cliffLevel;
    this.ddm = new DepthManager(this.decor);
    let x = 0.0;
    const ec = 40;
    while (x < this.jumpPoint) {
      x += ec * 0.2 + random(ec);
      if (x < this.jumpPoint) {
        const mc = this.ddm.attach('mcCliffDecor', 0);
        mc.x = x;
        mc.y = 0;
        mc.gotoAndStop(random(mc.totalFrames) + 1);
      } else {
        this.hole = this.ddm.attach('mcCliffHole', 0);
        this.hole.x = this.jumpPoint;
        this.hole.y = 0;
        this.hole.pink.scaleX = this.jumpSize * 0.01;
        this.hole.s2.x = this.jumpSize;
      }
    }
  }
  moveMap() {
    const x = this.heroDecal - this.hero.x;
    const dif = x - this.decor.x;
    this.decor.x += dif * 0.5;
  }
}

// ===== Brochette (id 11) : reconstituer la brochette modèle =====
export class Brochette extends Game {
  static SPEED = 24;
  static MAX = 7;
  static SY = 46;
  static DY = 26;
  static FH = 20;
  init(dif) {
    this.gameTime = 340 - dif * 100;
    super.init(dif);
    this.emax = 3 + Math.floor(dif * 8);
    if (this.emax > 11) this.emax = 11;

    this.bList = [];
    for (let i = 0; i < Brochette.MAX; i++) this.bList[i] = [random(this.emax)];

    this.fList = [];
    this.nid = 0;
    this.decal = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('brochette_bg', 0);

    // EXEMPLE
    this.ex = this.dm.empty(Game.DP_SPRITE2);
    this.ex.x = 204;
    this.ex.y = 157;
    const edm = new DepthManager(this.ex);
    edm.attach('mcBrochette', 1);
    for (let i = 0; i < this.bList.length; i++) {
      const mc = edm.attach('mcBrochetteFood', Game.DP_SPRITE);
      mc.y = -(Brochette.DY + Brochette.FH * i);
      mc.gotoAndStop(this.bList[this.bList.length - (1 + i)][0] + 1);
      if (mc.p) mc.p.visible = (this.bList.length - 1) !== 0;
    }
    this.ex.scaleX = 70 * 0.01;
    this.ex.scaleY = 70 * 0.01;
    this.ex.rotation = -30;
    Col.setPercentColor(this.ex, 0.5, 0xFDF2D0);

    // PIC
    this.pic = this.dm.attach('mcBrochette', Game.DP_SPRITE2);
    this.pic.x = Cs.omcw * 0.25;
    this.pic.y = Cs.omch - Brochette.SY;

    // CACHE
    this.cache = this.dm.attach('mcBrochetteCache', Game.DP_SPRITE);
    this.cache.y = Cs.omch;

    // FOOD (rangée cliquable du bas)
    this.foods = [];
    const ec = Cs.omcw / (this.emax + 0.5);
    this.foodEc = ec;
    for (let i = 0; i < this.emax; i++) {
      const mc = this.dm.attach('mcBrochetteFood', Game.DP_SPRITE);
      mc.x = (i + 0.75) * ec;
      mc.y = 222;
      mc.scaleX = 80 * 0.01;
      mc.scaleY = 80 * 0.01;
      if (mc.p) mc.p.visible = false;
      mc.gotoAndStop(i + 1);
      this.foods.push(mc);
    }
  }
  update() {
    switch (this.step) {
      case 1:
        break;
      case 2: {
        const speed = Brochette.SPEED;
        const cy = Num.mm(0, ((Cs.omch + Brochette.DY) - this.pic.y) / speed, 1);
        this.moveFoods(speed * cy);
        this.pic.y += speed;

        if (this.pic.y > Cs.omch + Brochette.DY + Brochette.FH) {
          this.pic.y = Cs.omch + Brochette.DY + Brochette.FH;
          this.step = 3;
          const mc = this.dm.attach('mcBrochetteFood', Game.DP_SPRITE2);
          mc.x = this.pic.x;
          mc.y = Cs.omch + Brochette.FH;
          mc.gotoAndStop(this.nid + 1);
          if (mc.p) mc.p.visible = this.fList.length === 0;
          this.fList.push(mc);
        }
        this.fList.reverse();
        for (const mc of this.fList) this.dm.over(mc);
        this.fList.reverse();
        break;
      }
      case 3: {
        const speed = -Brochette.SPEED;
        this.pic.y += speed;
        this.moveFoods(speed);
        if (this.pic.y < Cs.omch - Brochette.SY) {
          const dy = (Cs.omch - Brochette.SY) - this.pic.y;
          this.moveFoods(dy);
          this.pic.y += dy;
          this.step = 1;

          if (this.fList.length === Brochette.MAX) {
            let fl = true;
            this.cList = [];
            let i = 0;
            for (const o of this.bList) {
              if (o[0] !== o[1]) {
                fl = false;
                this.cList.push(this.fList[i]);
              }
              i++;
            }
            this.setWin(fl, 20 + (fl ? 0 : 10));
            this.step = 4;
            this.decal = 0;
          }
        }
        break;
      }
      case 4:
        this.decal = (this.decal + 75) % 628;
        for (const mc of this.cList) {
          const c = 0.6 + Math.cos(this.decal / 100) * 0.4;
          Col.setPercentColor(mc, c, 0xFF0000);
        }
        break;
    }
    super.update();
  }
  // le clic par aliment devient un hit-test sur la rangée du bas
  onClick() {
    if (this.step !== 1) return;
    const mp = this.getMousePos();
    for (let i = 0; i < this.foods.length; i++) {
      const mc = this.foods[i];
      if (Math.abs(mp.x - mc.x) < this.foodEc * 0.45 && mp.y > 200 && mp.y < Cs.omch) {
        this.select(i);
        return;
      }
    }
  }
  select(id) {
    if (this.step === 1) {
      this.bList[this.fList.length].push(id);
      this.nid = id;
      this.step = 2;
    }
  }
  moveFoods(vy) {
    for (const mc of this.fList) mc.y += vy;
  }
}

// ===== Pierce (id 12) : transpercer les bombolunes =====
export class Pierce extends Game {
  static MARGIN = 12;
  static SIDE = 20;
  init(dif) {
    this.gameTime = 320 - dif * 120;
    super.init(dif);
    this.ray = 32 - dif * 20;
    if (this.ray < 12) this.ray = 12;
    this.sens = 1;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('pierce_bg', 0);

    // BALLONS
    this.bList = [];
    const max = 2 + Math.trunc(this.dif * 5);
    for (let i = 0; i < max; i++) {
      const sp = this.newPhys('mcPierceBallon');
      const m = 12;
      sp.x = m + Math.random() * (Cs.omcw - 2 * m);
      sp.y = m + Math.random() * (Cs.omch - 2 * m);
      sp.root.scaleX = this.ray * 0.02;
      sp.root.scaleY = this.ray * 0.02;
      sp.frict = 0.92;
      sp.updatePos();
      this.newTarget(sp);
      this.bList.push(sp);
    }

    // HERO
    this.hero = this.newSprite('mcPiercer');
    this.hero.x = Pierce.MARGIN;
    this.hero.y = Cs.omch * 0.5;
    this.hero.updatePos();
  }
  update() {
    super.update();
    this.moveBall();

    switch (this.step) {
      case 1: {
        const dy = Num.mm(0, this.box.mouseY, Cs.omch) - this.hero.y;
        this.hero.y += dy * 0.1;

        const tr = (-this.sens + 1) * 0.5 * 180;
        let dr = tr - this.hero.root.rotation;
        while (dr > 180) dr -= 360;
        while (dr < -180) dr += 360;
        this.hero.root.rotation += dr * 0.3;

        if (this.click && Math.abs(dr) < 2) {
          this.step = 2;
          this.hero.root.rotation = tr;
        }
        break;
      }
      case 2: {
        const tx = Cs.omcw * 0.5 + (Cs.omcw * 0.5 - Pierce.MARGIN) * this.sens;
        const dx = (tx - this.hero.x);
        let vx = dx * 0.3;

        const lim = 20;
        while (vx !== 0) {
          const vit = Num.mm(-lim, vx, lim);
          this.hero.x += vit;
          vx -= vit;
          this.checkCol();

          const p = this.dm.attach('partPiercer', Game.DP_SPRITE2);
          p.x = this.hero.x;
          p.y = this.hero.y;
          p.rotation = this.hero.root.rotation;
        }

        if (Math.abs(dx) < 3) {
          this.hero.x = tx;
          this.step = 1;
          this.sens *= -1;
        }
        break;
      }
      case 3:
        break;
    }
  }
  moveBall() {
    for (const sp of this.bList) {
      sp.towardSpeed(sp.trg, 0.1, 1);
      if (sp.getDist(sp.trg) < 20) this.newTarget(sp);

      for (const spo of this.bList) {
        if (sp !== spo) {
          const dist = sp.getDist(spo);
          if (dist < 2 * this.ray) {
            const d = (2 * this.ray) - dist;
            const a = sp.getAng(spo);
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            sp.x -= ca * d * 0.5;
            sp.y -= sa * d * 0.5;
            spo.x += ca * d * 0.5;
            spo.y += sa * d * 0.5;
          }
        }
      }
      sp.root.x = sp.x;
      sp.root.y = sp.y;
    }
  }
  newTarget(sp) {
    const mx = (this.ray + Pierce.SIDE) + 20;
    const my = this.ray;
    sp.trg = {
      x: mx + Math.random() * (Cs.omcw - 2 * mx),
      y: my + Math.random() * (Cs.omch - 2 * my),
    };
  }
  checkCol() {
    const pos = { x: this.hero.x + 8 * this.sens, y: this.hero.y };

    for (const sp of this.bList.slice()) {
      if (sp.getDist(pos) < this.ray + 7) {
        const max = Math.trunc((sp.root.scaleX * 100) / 7);
        for (let n = 0; n < 2; n++) {
          const dec = n * (6.28 / max) * 0.5;
          const speed = 4;
          for (let n2 = 0; n2 < max; n2++) {
            const p = this.newPhys('partPierceExplo');
            const a = dec + (n2 / max) * 6.28;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const sc = 0.8 - n * 0.2;
            p.x = sp.x + ca * this.ray * sc;
            p.y = sp.y + sa * this.ray * sc;
            p.vx = ca * speed;
            p.vy = sa * speed;
            p.frict = 0.95 - n * 0.05;
            p.timer = 16 + n * 2 + random(8);
            p.fadeType = 0;
            p.vr = 24 + (n + Math.random()) * 8;
            p.fr = 0.95;
            p.updatePos();
            p.root.rotation = a / 0.0174;
          }
        }

        sp.kill();
        this.bList.splice(this.bList.indexOf(sp), 1);
      }
    }

    if (this.bList.length === 0) this.setWin(true, 10);
  }
}

// ===== Rope (id 15) : se balancer vers la plateforme =====
export class Rope extends Game {
  static CEIL = 28;
  static TENSION = 30;
  static GSPEED = 16;
  static PRAY = 40;
  static GL = 224;
  static HCENTER = 11;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.rx = Cs.omcw * 0.5;
    this.pdec = 0;
    this.burn = 0;
    this.xmax = 480 + dif * 1500;
    this.flWasUp = true;
    this.orot = 0;
    this.timer = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('rope_bg', 0);
    this.bbg = this.bg.bg;

    // ROPE
    this.rope = this.dm.empty(Game.DP_SPRITE);

    // PLAT
    this.plat = this.newPhys('mcRopePlat');
    this.plat.x = this.xmax - (Rope.PRAY + 20);
    this.plat.y = Rope.GL - 8;
    this.plat.frict = 0.9;
    this.plat.updatePos();

    // HERO
    this.hero = this.newPhys('mcRopeHero');
    this.hero.x = Cs.omcw * 0.5;
    this.hero.y = Cs.omch * 0.5;
    this.hero.frict = 0.98;
    this.hero.weight = 0.3;
    this.hero.updatePos();
    this.hero.root.gotoAndStop(1);

    // BANDE
    this.bande = this.dm.attach('mcRopeBande', Game.DP_SPRITE + 1);
  }
  // l'anim land n'a pas son stop de timeline
  specialMaj() {
    const r = this.hero.root;
    if (this.step === 4 && r.__playing && r.currentFrame >= r.totalFrames) r.stop();
  }
  update() {
    super.update();
    if (this.step < 5) this.updateScroll();

    this.updatePlat();
    this.updateHero();
    this.updateRope();
  }
  updateRope() {
    this.rope.graphics.clear();
    switch (this.step) {
      case 1: {
        // ATTIRE
        const p = { x: this.rx, y: Rope.CEIL * 1.0 };
        const d = this.hero.getDist(p);
        const a = this.hero.getAng(p);
        if (d > Rope.TENSION) {
          const c = (d - Rope.TENSION) / Rope.TENSION;
          const po = 0.15;
          this.hero.vx += Math.cos(a) * c * po;
          this.hero.vy += Math.sin(a) * c * po;
        }

        // DRAW
        this.drawRope(p);

        // CHECK
        this.orot = this.hero.root.rotation;
        let dr = (a / 0.0174 + 90) - this.orot;
        dr = Num.hMod(dr, 180);
        this.hero.root.rotation += dr * 0.25;
        const c = -Num.mm(-1, (a / 3.14), 0);
        this.hero.root.gotoAndStop(Math.trunc(c * 20) + 1);
        break;
      }
      case 2:
        break;
      case 3:
        if (this.grap.y < Rope.CEIL) {
          this.rx = this.grap.x;
          this.step = 1;
          this.grap.kill();
        }
        this.drawRope(this.grap);
        break;
      case 4:
        this.timer--;
        if (this.timer < 0) this.setWin(true, 10);
        this.hero.y = this.plat.y - 5;
        break;
    }
  }
  updateHero() {
    // HP
    const ang = (this.hero.root.rotation + 90) * 0.0174;
    this.hp = {
      x: this.hero.x + Math.cos(ang) * Rope.HCENTER,
      y: this.hero.y + Math.sin(ang) * Rope.HCENTER,
    };

    // CHECK FLAME
    if (this.hp.y > Rope.GL - 4 && this.step !== 4) {
      this.burn = Math.min(this.burn + 5, 100);

      const p = this.newPhys('partFlameBall');
      p.x = this.hero.x + (Math.random() * 2 - 1) * 6;
      p.y = Rope.GL + (Math.random() * 2 - 1) * 2;
      p.weight = -(0.2 + Math.random() * 0.2);
      p.timer = 12 + random(12);
      p.updatePos();

      if (this.hp.y > Rope.GL + 4) this.hero.vx *= 0.85;
    } else {
      if (this.step === 4) this.burn *= 0.5;
      this.burn = Math.max(0, this.burn - 1);
    }

    Col.setPercentColor(this.hero.root, this.burn * 0.01, 0x000000);
    if (this.burn === 100) {
      this.step = 5;
      this.setWin(false);
    }

    // BURNING
    if (Math.random() * this.burn > 25) {
      const p = this.newPhys('partFlameBall');
      const ray = Math.random() * 10;
      const a = Math.random() * 6.28;
      p.x = this.hp.x + Math.cos(a) * ray;
      p.y = this.hp.y + Math.sin(a) * ray;
      p.vx = this.hero.vx;
      p.vy = this.hero.vy;
      p.weight = -(0.1 + Math.random() * 0.2);
      p.timer = 12 + random(12);
      p.updatePos();
    }

    // CHECK CEIL
    if (this.hero.y < Rope.CEIL + 4) {
      this.hero.vy *= -1;
      this.hero.y = Rope.CEIL + 4;
    }

    // CHECK PLAT
    const flUp = this.hero.y < this.plat.y - 20;
    if ((this.step === 2 || this.step === 3) && !flUp && this.flWasUp) {
      if (Math.abs(this.hero.x - this.plat.x) < Rope.PRAY) {
        this.plat.vy += Num.mm(0, this.hero.vy, 3);
        this.step = 4;
        this.hero.vx = 0;
        this.hero.vy = 0;
        this.hero.root.gotoAndPlay('land');
        this.hero.y = this.plat.y - 5;
        this.hero.vr = 0;
        this.hero.root.rotation = 0;
        this.timer = 10;
        this.dm.under(this.hero.root);
        this.timeProof = true;
      }
    }
    this.flWasUp = flUp;

    this.hero.root.x = this.hero.x;
    this.hero.root.y = this.hero.y;
  }
  onClick() {
    switch (this.step) {
      case 1:
        this.step++;
        this.hero.vr = (this.hero.root.rotation - this.orot) * 1.5;
        this.hero.root.play();
        break;
      case 2: {
        this.step++;
        this.grap = this.newPhys('mcRopeGrap');
        const mp = { x: this.box.mouseX, y: this.box.mouseY };
        const a = this.hero.getAng(mp);
        this.grap.x = this.hero.x;
        this.grap.y = this.hero.y;
        this.grap.vx = Math.cos(a) * Rope.GSPEED;
        this.grap.vy = Math.sin(a) * Rope.GSPEED;
        this.grap.updatePos();
        break;
      }
    }
  }
  updateScroll() {
    const tx = Num.mm(-this.xmax, Cs.omcw * 0.5 - this.hero.x, 0);
    this.box.x = tx / 0.6;

    // BG
    this.bbg.x = -this.box.x * 0.6 * 0.9;

    // BANDE
    this.bande.x = Math.floor(-this.box.x * 0.6 / (Cs.omcw)) * Cs.omcw;
  }
  updatePlat() {
    this.pdec = (this.pdec + 10) % 628;
    const p = {
      x: this.plat.x,
      y: (Rope.GL - 8) + Math.cos(this.pdec / 100) * 1.5,
    };
    this.plat.towardSpeed(p, 0.1, 0.5);
  }
  drawRope(p) {
    this.rope.graphics.lineStyle(1, 0xBBEE00, 1);
    this.rope.graphics.moveTo(this.hero.x, this.hero.y);
    this.rope.graphics.lineTo(p.x, p.y);
  }
}

// ===== Asteroid (id 18) : détruire tous les astéroïdes =====

// écran néon : scène cachée redessinée à 0.5× avec halo blanc (GlowFilter)
class AsteroidScreen extends DObj {
  constructor(scene, q) {
    super();
    this.scene = scene;
    this.q = q;
    this.cv = document.createElement('canvas');
    this.cv.width = Math.ceil(Cs.mcw * q);
    this.cv.height = Math.ceil(Cs.mch * q);
    this.ctx = this.cv.getContext('2d');
    this.scaleX = this.scaleY = 2;
    this.impact = 0;
  }
  refresh() {
    const c = this.ctx;
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    const vis = this.scene.visible;
    this.scene.visible = true;
    c.save();
    c.scale(this.q, this.q);
    c.translate(-this.scene.x, -this.scene.y);
    this.scene.render(c);
    c.restore();
    this.scene.visible = vis;
  }
  draw(ctx) {
    const sm = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,0.9)';
    ctx.shadowBlur = (8 + this.impact * 8);
    ctx.drawImage(this.cv, 0, 0);
    ctx.shadowBlur = 2 + this.impact * 8;
    ctx.drawImage(this.cv, 0, 0);
    ctx.restore();
    ctx.imageSmoothingEnabled = sm;
  }
}

export class Asteroid extends Game {
  static SHOT_SPEED = 11;
  static SHOT_DELAY = 10;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.dm.attach('asteroid_bg', 0);

    this.initScene();
    this.impact = 0;

    // SHIP
    this.ship = new Phys(this.adm.attach('asteroid_ship', 1));
    this.ship.x = Cs.mcw * 0.5;
    this.ship.y = Cs.mch * 0.5;
    this.ship.angle = 0;
    this.ship.updatePos();
    this.cooldown = 0;

    // ASTEROIDS
    let mass = 2 + dif * 8;
    this.asteros = [];
    while (mass >= 1) {
      let size = random(3);
      while (mass < Math.pow(2, size)) size--;
      mass -= Math.pow(2, size);

      const sp = this.getAst(size);
      sp.x = Math.random() * Cs.mcw;
      sp.y = Math.random() * Cs.mch;

      const speed = 1 + dif + Math.random();
      const a = Math.random() * 6.28;
      sp.vx = Math.cos(a) * speed;
      sp.vy = Math.sin(a) * speed;

      switch (random(4)) {
        case 0:
          sp.x = Math.random() * (Cs.mcw - 2 * sp.ray);
          sp.y = -sp.ray;
          break;
        case 1:
          sp.x = Math.random() * (Cs.mcw - 2 * sp.ray);
          sp.y = Cs.mch + sp.ray;
          break;
        case 2:
          sp.x = -sp.ray;
          sp.y = Math.random() * (Cs.mch - 2 * sp.ray);
          break;
        case 3:
          sp.x = Cs.mcw + sp.ray;
          sp.y = Math.random() * (Cs.mch - 2 * sp.ray);
          break;
      }
    }

    // SHOTS
    this.shots = [];

    this.updateScene();
  }
  update() {
    super.update();

    this.impact *= 0.5;

    // SHIP
    this.moveShip();

    // ASTEROIDS
    for (const sp of this.asteros) {
      if (sp.x > Cs.mcw + sp.ray) sp.x -= Cs.mcw + sp.ray * 2;
      if (sp.x < -sp.ray) sp.x += Cs.mcw + sp.ray * 2;
      if (sp.y > Cs.mch + sp.ray) sp.y -= Cs.mch + sp.ray * 2;
      if (sp.y < -sp.ray) sp.y += Cs.mch + sp.ray * 2;

      if (this.ship != null && sp.getDist(this.ship) < 8 + sp.ray) {
        const mc = this.adm.attach('asteroid_fxExplode', 1);
        mc.x = this.ship.x;
        mc.y = this.ship.y;
        this.ship.kill();
        this.ship = null;
        this.setWin(false, 20);
      }
    }

    // SHOTS
    const a = this.asteros.slice();
    for (const sh of this.shots.slice()) {
      let flDeath = false;
      for (const ast of a) {
        const dx = ast.x - sh.x;
        const dy = ast.y - sh.y;
        if (Math.sqrt(dx * dx + dy * dy) < ast.ray) {
          // DEDOUBLE
          if (ast.size > 0) {
            const angle = Math.atan2(ast.vy, ast.vx);
            for (let i = 0; i < 2; i++) {
              const sp = this.getAst(ast.size - 1);
              const aa = angle + 1.57 * (i * 2 - 1);
              const r = ast.ray * 0.5;
              sp.x = ast.x + Math.cos(aa) * r;
              sp.y = ast.y + Math.sin(aa) * r;
              const speed = Math.sqrt(ast.vx * ast.vx + ast.vy * ast.vy);
              sp.vx = Math.cos(aa) * speed;
              sp.vy = Math.sin(aa) * speed;
              sp.updatePos();
            }
          }

          // PARTS
          const max = 8;
          for (let i = 0; i < max; i++) {
            const p = new Phys(this.adm.attach('asteroid_part', 1));
            const aa = (i + Math.random()) / max * 6.28;
            const speed = Math.random() * 4;
            const cr = 2.5;
            p.vx = Math.cos(aa) * speed + ast.vx * 0.5;
            p.vy = Math.sin(aa) * speed + ast.vy * 0.5;
            p.x = ast.x + p.vx * cr;
            p.y = ast.y + p.vy * cr;
            p.timer = 10 + random(20);
            p.root.gotoAndStop(random(p.root.totalFrames) + 1);
            p.root.rotation = Math.random() * 360;
            p.vr = (Math.random() * 2 - 1) * 12;
            p.fr = 0.98;
            p.frict = 0.97;
            p.fadeType = 0;
            p.updatePos();
          }

          // REMOVE
          this.asteros.splice(this.asteros.indexOf(ast), 1);
          ast.kill();
          flDeath = true;
          this.impact = 1;
          break;
        }
      }
      const ray = 10;
      if (sh.x > Cs.mcw + ray || sh.x < -ray || sh.y > Cs.mch + ray || sh.y < -ray || flDeath) {
        sh.kill();
        this.shots.splice(this.shots.indexOf(sh), 1);
      }
    }

    // END
    if (this.asteros.length === 0) this.setWin(true, 20);
    this.updateScene();
  }
  moveShip() {
    if (this.ship == null) return;
    const mp = this.getMousePos();
    const dx = mp.x - this.ship.x;
    const dy = mp.y - this.ship.y;

    const ta = Math.atan2(dy, dx);
    const da = Num.hMod(ta - this.ship.angle, 3.14);
    const lim = 0.4;
    this.ship.angle += Num.mm(-lim, da * 0.3, lim);
    this.ship.root.rotation = this.ship.angle / 0.0174;

    if (this.cooldown > 0) this.cooldown--;

    if (this.ship.root.smc) this.ship.root.smc.visible = false;

    if (!this.click) {
      if (this.cooldown === 0) {
        const shot = new Phys(this.adm.attach('asteroid_shot', 1));
        const cx = Math.cos(this.ship.angle);
        const cy = Math.sin(this.ship.angle);
        const speed = Asteroid.SHOT_SPEED;
        shot.x = this.ship.x + cx * 5;
        shot.y = this.ship.y + cy * 5;
        shot.vx = cx * speed + this.ship.vx;
        shot.vy = cy * speed + this.ship.vy;
        shot.updatePos();
        this.cooldown = Asteroid.SHOT_DELAY;
        this.shots.push(shot);
      }
    } else {
      const acc = 0.5;
      if (Math.sqrt(dx * dx + dy * dy) > 30) {
        if (this.ship.root.smc) this.ship.root.smc.visible = true;
        this.ship.vx += Math.cos(this.ship.angle) * acc;
        this.ship.vy += Math.sin(this.ship.angle) * acc;
      }
    }

    const fr = 0.96;
    this.ship.vx *= fr;
    this.ship.vy *= fr;
  }
  getAst(size) {
    const sp = new Phys(this.adm.attach('asteroid_asteroid', 1));
    sp.size = size;
    sp.ray = [15, 25, 40][sp.size];
    sp.setScale(sp.ray * 0.02);
    sp.vr = (Math.random() * 2 - 1) * 3;
    this.asteros.push(sp);
    return sp;
  }
  initScene() {
    this.scene = this.dm.empty(0);
    this.adm = new DepthManager(this.scene);
    this.scene.visible = false;

    this.screen = new AsteroidScreen(this.scene, 0.5);
    const holder = this.dm.empty(0);
    holder.addChild(this.screen);
  }
  updateScene() {
    this.screen.impact = this.impact;
    this.screen.refresh();
  }
}

// ===== Tree (id 19) : faire tenir l'arbre en équilibre =====
export class Tree extends Game {
  static FRAME = 80;
  static LAG_TIMER_MAX = 100;
  static HEIGHT = 197;
  static GL = 216;
  init(dif) {
    this.pause = 0;
    this.gameTime = 150 + dif * 300;
    super.init(dif);
    this.lagTimer = Tree.LAG_TIMER_MAX;
    this.frame = 0;
    this.angle = Math.random() * 0.01;
    this.oldAngle = 0;
    this.timer = null;
    this.attachElements();

    this.weight = 1.03;
    this.zoomOld();
  }
  attachElements() {
    this.dm.attach('tree_bg', 0);

    // SHADE
    this.shade = this.dm.attach('mcTreeShade', Game.DP_SPRITE);
    this.shade.x = Cs.omcw * 0.5;
    this.shade.y = Tree.GL + 3;
    this.shade.scaleX = 0;

    // TREE
    this.tree = this.newSprite('mcTreeTree');
    this.tree.x = Cs.omcw * 0.5;
    this.tree.y = 197;
    this.tree.updatePos();

    // HERO
    this.hero = this.newSprite('mcTreeHero');
    this.hero.x = Cs.omcw * 0.5;
    this.hero.y = 219;
    this.hero.updatePos();
    this.hero.root.gotoAndStop(1);

    // HERB
    this.dm.attach('mcTreeHerb', Game.DP_SPRITE);

    this.step = -1;
  }
  update() {
    switch (this.step) {
      case -1:
        if (this.pause++ > 15) this.step = 1;
        break;

      case 1: {
        // HERO
        const dx = this.getMousePos().x - this.hero.x;
        const lim = 4;
        const vx = Num.mm(-lim, dx * 0.1, lim);
        this.hero.x += vx;

        this.frame = this.frame + vx * 4;
        this.angle -= vx * 0.005;

        while (this.frame < 0) this.frame += Tree.FRAME;
        while (this.frame > Tree.FRAME) this.frame -= Tree.FRAME;

        this.hero.root.gotoAndStop(Math.trunc(this.frame) + 1);

        // TREE
        let c = 1.0;
        if (this.lagTimer != null) {
          this.lagTimer--;
          if (this.lagTimer < 0) {
            c = 1 - this.lagTimer / Tree.LAG_TIMER_MAX;
            this.lagTimer = null;
          }
        }

        this.weight *= 1.0003;

        this.angle *= (this.weight * c) + 1 * (1 - c);
        this.tree.root.rotation = this.angle / 0.0174;
        this.tree.x = this.hero.x;

        if (Math.abs(this.angle) > 0.8 && !this.win) this.initFall();
        this.moveShade(this.angle - 1.57);

        // OLD ANGLE
        this.oldAngle = this.angle;
        break;
      }
      case 2: {
        for (const o of this.pl) {
          o.vy += 0.3;
          const frict = 0.95;
          o.vx *= frict;
          o.vy *= frict;
          o.x += o.vx;
          o.y += o.vy;

          if (o.y > Tree.GL) {
            o.y = Tree.GL;
            o.vy *= -0.9;
          }
        }
        const p0 = this.pl[0];
        const p1 = this.pl[1];
        const dx = p0.x - p1.x;
        const dy = p0.y - p1.y;

        const dist = Math.sqrt(dx * dx + dy * dy);
        const dif = Tree.HEIGHT - dist;

        const a = Math.atan2(dy, dx);

        p0.x += Math.cos(a) * dif * 0.5;
        p0.y += Math.sin(a) * dif * 0.5;
        p1.x -= Math.cos(a) * dif * 0.5;
        p1.y -= Math.sin(a) * dif * 0.5;

        this.tree.x = p0.x;
        this.tree.y = p0.y;
        this.tree.root.rotation = a / 0.0174 - 90;

        this.moveShade(a + 3.14);

        if (this.timer != null) {
          this.timer--;
          if (this.timer < 0) {
            this.timeProof = false;
            this.setWin(false, 10);
            this.timer = null;
          }
        }
        break;
      }
    }
    super.update();
  }
  moveShade(a) {
    this.shade.x = this.tree.x;
    this.shade.scaleX = Math.cos(a) * Tree.HEIGHT * 0.01;
  }
  initFall() {
    this.timeProof = true;
    this.step = 2;

    this.pl = [];
    this.pl.push({ x: this.tree.x, y: this.tree.y, vx: 0, vy: 0 });

    let a = this.angle - 1.57;
    const x = this.pl[0].x + Math.cos(a) * Tree.HEIGHT;
    const y = this.pl[0].y + Math.sin(a) * Tree.HEIGHT;

    a = this.oldAngle - 1.57;
    const ox = this.pl[0].x + Math.cos(a) * Tree.HEIGHT;
    const oy = this.pl[0].y + Math.sin(a) * Tree.HEIGHT;

    this.pl.push({ x, y, vx: x - ox, vy: y - oy });

    const mc = this.dm.attach('mcTreeHeroAngry', Game.DP_SPRITE);
    mc.x = this.hero.x;
    mc.y = this.hero.y;
    this.hero.kill();

    this.timer = 20;
  }
  outOfTime() {
    this.setWin(true);
  }
}

// ===== Sheep (id 22) : rassembler tous les moutons =====
export class Sheep extends Game {
  static mcw = 240;
  static mch = 240;
  static SHEEP_RAY = 10;
  static SHEEP_TURN = 0.1;
  static DOG_TURN = 0.2;
  static WALK = 0.8;
  static FEAR_RAY = 80;
  static BARK_RAY = 50;
  static DOOR_RAY = [47, 33, 19];
  init(dif) {
    this.gameTime = 480;
    super.init(dif);
    this.di = Math.trunc(dif * 2);
    if (this.di > 2) this.di = 2;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('sheep_bg', 0);

    // BARRIER
    this.bar = this.dm.attach('mcSheepBarrier', Game.DP_SPRITE);
    this.bar.gotoAndStop(1 + this.di);

    // SHEEP
    this.sList = [];
    const m = 20;
    const max = Math.round(1 + this.dif * 15 - this.di * 2);
    for (let i = 0; i < max; i++) {
      const sp = this.newPhys('mcSheep');
      sp.x = m + random(Sheep.mcw - 2 * m);
      sp.y = m + random(Sheep.mch - 2 * m);
      if (i < 2) sp.y = Sheep.mcw * 0.75;
      sp.a = Math.random() * 6.28;
      sp.ta = sp.a;
      sp.sp = Sheep.WALK;
      sp.pd = Math.random() * 628;
      sp.flIn = false;
      sp.updatePos();
      sp.root.stop();
      this.sList.push(sp);
    }

    // DOG
    this.dog = this.newPhys('mcSheepDog');
    this.dog.x = Sheep.mcw * 0.5;
    this.dog.y = Sheep.mch * 0.5;
    this.dog.a = 0;
    this.dog.ta = 0;
    this.dog.pd = 0;
    this.dog.updatePos();
  }
  // l'aboiement (smc) joue une fois puis se rearme (stop fla non capturé)
  specialMaj() {
    const smc = this.dog.root.smc;
    if (smc && smc.__playing && smc.currentFrame >= smc.totalFrames) smc.gotoAndStop(1);
  }
  update() {
    switch (this.step) {
      case 1: {
        // DOG
        this.moveDog();

        // SHEEP
        this.sList.sort((a, b) => a.y > b.y ? 1 : (a.y < b.y ? -1 : 0));
        let flDog = true;
        for (const sp of this.sList) {
          this.moveSheep(sp);
          if (flDog && sp.y > this.dog.y) this.dm.over(this.dog.root);
          this.dm.over(sp.root);
        }

        // CHECK WIN
        let fl = true;
        for (const sp of this.sList) {
          if (!sp.flIn) {
            fl = false;
            break;
          }
        }
        if (fl) this.setWin(true, 20);
        break;
      }
    }
    super.update();
  }
  moveDog() {
    const dog = this.dog;
    // TURN
    const m = this.getMousePos();
    dog.ta = dog.getAng(m);
    let da = dog.ta - dog.a;
    while (da > 3.14) da -= 6.28;
    while (da < -3.14) da += 6.28;
    dog.a += da * Sheep.DOG_TURN;

    // UPDATE SPEED
    const sp = Num.mm(0, (dog.getDist(m) - 10) * 0.1, 5);

    // MOVE
    dog.vx = Math.cos(dog.a) * sp;
    dog.vy = Math.sin(dog.a) * sp;

    // BODY TURN
    let c = dog.a / 6.28 - 0.25;
    while (c < 0) c += 1;
    while (c > 1) c -= 1;
    dog.root.gotoAndStop(1 + Math.trunc(c * 58));
  }
  moveSheep(sp) {
    // ORIENT
    const dd = sp.getDist(this.dog);
    if (sp.flIn) {
      sp.ta = -1.57;
      sp.sp = 2;
    } else if (dd < Sheep.FEAR_RAY) {
      sp.ta = this.dog.getAng(sp);
      sp.sp += (1 - dd / Sheep.FEAR_RAY) * 0.5;
    } else {
      if (random(80) === 0 && sp.sp < 0.8) {
        sp.ta = Math.random() * 6.28;
        sp.sp = Sheep.WALK;
      }
    }
    // PATTES
    sp.pd = (sp.pd + sp.sp * 30);

    // DECREMENTE SPEED
    sp.sp *= 0.9;

    // BOUND
    if (!sp.flIn) this.checkBounds(sp);

    // SHEEP_TURN
    let da = sp.ta - sp.a;
    while (da > 3.14) da -= 6.28;
    while (da < -3.14) da += 6.28;
    sp.a += da * Sheep.SHEEP_TURN;

    // MOVE
    sp.vx = Math.cos(sp.a) * sp.sp;
    sp.vy = Math.sin(sp.a) * sp.sp;

    // BODY TURN
    let c = sp.a / 6.28 - 0.25;
    while (c < 0) c += 1;
    while (c > 1) c -= 1;
    sp.root.gotoAndStop(1 + Math.trunc(c * 58));

    // COL
    this.checkCol(sp);
  }
  onClick() {
    for (const sp of this.sList) {
      if (this.dog.getDist(sp) < Sheep.BARK_RAY) sp.sp = 8;
      const smc = this.dog.root.smc;
      if (smc) {
        smc.gotoAndPlay(1);
        smc.rotation = this.dog.a / 0.0174;
      }
    }
  }
  checkCol(sp) {
    for (const spo of this.sList) {
      if (sp !== spo) {
        const dist = sp.getDist(spo);
        if (dist < Sheep.SHEEP_RAY * 2) {
          const d = (Sheep.SHEEP_RAY * 2 - dist) * 0.5;
          const a = sp.getAng(spo);
          sp.x -= Math.cos(a) * d;
          sp.y -= Math.sin(a) * d;
          spo.x += Math.cos(a) * d;
          spo.y += Math.sin(a) * d;
        }
      }
    }
  }
  checkBounds(sp) {
    const m = Sheep.SHEEP_RAY;

    if (sp.x < 0 + m || sp.x > Sheep.mcw - m) {
      sp.x = Math.min(Math.max(m, sp.x), Sheep.mcw - m);
      this.evade(sp);
    }

    const flEnter = Math.abs((Sheep.mcw * 0.5) - sp.x) < Sheep.DOOR_RAY[this.di];

    if (sp.y < 10 + m) {
      if (!flEnter) {
        sp.y = Math.max(10 + m, sp.y);
        this.evade(sp);
      }
    }
    if (flEnter && sp.y < 20 + m) {
      sp.flIn = true;
    }

    if (sp.y > Sheep.mch - m) {
      sp.y = Math.min(sp.y, Sheep.mch - m);
      this.evade(sp);
    }
  }
  evade(sp) {
    let wa = null;
    let bda = 30000.0;
    for (let i = 0; i < 2; i++) {
      let x = sp.x + Math.cos(sp.ta) * 20;
      let y = sp.y + Math.sin(sp.ta) * 20;
      let a = sp.ta;
      const sens = i * 2 - 1;
      let guard = 0;
      while (this.isOut(x, y) && ++guard < 700) {
        a += 0.01 * sens;
        x = sp.x + Math.cos(a) * 20;
        y = sp.y + Math.sin(a) * 20;
      }
      let da = a - sp.ta;
      while (da > 3.14) da -= 6.28;
      while (da < -3.14) da += 6.28;

      if (Math.abs(da) < Math.abs(bda)) {
        bda = da;
        wa = a;
      }
    }
    sp.ta = wa;
  }
  isOut(x, y) {
    const fl = y < 10 && Math.abs(Sheep.mcw * 0.5 - x) > Sheep.DOOR_RAY[this.di];
    return x < 0 || x > Sheep.mcw || y > Sheep.mch || fl;
  }
}
