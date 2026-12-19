// Pack 6 — portages ligne à ligne de Parachute, Pair, Colline, ShakeTree,
// Glass, Hamburger, Pilul, SplashPiou, Flower et Gather (atlas_games6 +
// FxSun/McConfetti dans games3).
// Notes d'adaptation :
//  - les CLICK par clip (cartes de Pair) deviennent des hit-tests sur les
//    bounds du clip ;
//  - le hitTestPoint vectoriel de Pilul passe par l'alpha de l'atlas
//    (clipAlphaAt) et son écran-tampon BitmapData par un canvas accumulé ;
//  - le ciel animé plein écran de parachute_bg est figé à sa frame 1
//    (--freeze du pipeline : 25 frames de 480×480 sinon) ;
//  - le fond animé de fin de ShakeTree (smc) n'est pas capturé par le
//    pipeline : sans effet ici.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager, clipAlphaAt } from '../engine.js';
import { Col, FxFlash } from '../lib.js';

// ===== Parachute (id 0) : faire atterrir la fourmi sur la feuille =====
export class Parachute extends Game {
  initDecor() {
    this.zoomOld();
  }
  init(dif) {
    this.gameTime = 140;
    super.init(dif);
    this.leafRay = 40 - dif * 10;
    this.leafSpeed = 0.5 + dif * 6;
    this.leafSens = random(2) * 2 - 1;
    this.paraRay = 25;
    this.leafLevel = Cs.omch - 15;
    this.flWasUp = false;
    this.paraDecal = 0;
    this.attachElements();
    this.rotSpeed = 0;
  }
  attachElements() {
    this.bg = this.dm.attach('parachute_bg', 0);

    // LEAF
    this.leaf = this.dm.attach('mcLeaf', Game.DP_SPRITE);
    this.leaf.x = this.leafRay + random(Math.round(Cs.omcw - this.leafRay));
    this.leaf.y = this.leafLevel;
    this.leaf.scaleX = this.leafRay * 0.02;
    this.leaf.scaleY = this.leafRay * 0.02;

    // PARA
    this.para = this.newPhys('mcParachute');
    this.para.x = Cs.omcw * 0.5;
    this.para.y = Cs.omch * 0.5;
    this.para.vr = 0;
    this.para.root.scaleX = this.paraRay * 0.02;
    this.para.root.scaleY = this.paraRay * 0.02;
    this.para.root.stop();
    this.para.updatePos();

    // FAN
    this.fan = new Clip(Stage.lib, 'McFan');
    this.dm.add(this.fan, Game.DP_SPRITE);
    this.fan.x = Cs.omcw * 0.5;
    this.fan.y = Cs.omch * 0.5 - 20;
    this.fan.stop();
  }
  // les anims de fin ($landing/$ploufing) n'ont pas leur stop de timeline
  specialMaj() {
    const r = this.para.root;
    if (this.step === 2 && r.__playing) {
      const land = r.resolveFrame('$ploufing') - 1;
      if ((this.win && r.currentFrame >= land) || r.currentFrame >= r.totalFrames) r.stop();
    }
  }
  update() {
    switch (this.step) {
      case 1: {
        // MOVE LEAF
        this.moveLeaf();

        // GRAVITY
        this.para.y += 0.75;

        // POWER FAN
        const dx = this.para.x - this.fan.x;
        const left = dx > 0;
        if (Math.abs(dx) < 60) {
          const pow = this.rotSpeed * (left ? 1 : -1);
          this.para.vx += pow * 0.02;
          this.para.vr -= pow * 0.05;
        }

        // REPLACE LA FOURMI
        const lim = 1;
        this.para.vr -= Math.min(Math.max(-lim, (this.para.root.rotation * 0.05)), lim);
        this.para.vr *= 0.95;

        // BOUNDS
        if (this.para.x < this.paraRay || this.para.x > Cs.omcw - this.paraRay) {
          this.para.vx *= -0.5;
          this.para.x = Math.min(Math.max(this.paraRay, this.para.x), Cs.omcw - this.paraRay);
        }

        // BOUGE LE FAN
        this.moveFan();

        // CHECK LANDING
        const y = this.para.y + Math.cos((this.para.root.rotation) * 0.0175) * this.paraRay;
        const flUp = y < this.leafLevel;

        if (!flUp) {
          if (this.flWasUp) {
            const d = this.para.x - this.leaf.x;
            if (Math.abs(d) < this.leafRay) {
              this.paraDecal = d;
              this.landing(true);
            }
          }
          if (y > this.leafLevel + 10) this.landing(false);
        }
        this.flWasUp = flUp;
        break;
      }
      case 2:
        this.moveLeaf();
        if (this.win) this.para.x = this.leaf.x + this.paraDecal;
        this.fan.alpha *= 0.5;
        break;
    }
    super.update();
  }
  landing(flag) {
    this.step = 2;
    this.para.root.gotoAndPlay(flag ? '$landing' : '$ploufing');
    this.setWin(flag, 50);
    this.para.root.rotation = 0;
    this.para.vx = 0;
    this.para.vy = 0;
    this.para.vr = 0;
  }
  moveLeaf() {
    this.leaf.x += this.leafSens * this.leafSpeed;
    if (this.leaf.x < this.leafRay || this.leaf.x > Cs.omcw - this.leafRay) {
      this.leafSens *= -1;
      this.leaf.x = Math.min(Math.max(this.leafRay, this.leaf.x), Cs.omcw - this.leafRay);
    }
  }
  moveFan() {
    const mp = this.getMousePos();
    this.fan.x = this.fan.x * 0.5 + mp.x * 0.5;
    this.fan.y = this.fan.y * 0.5 + mp.y * 0.5;

    const left = (this.para.x - this.fan.x) > 0;
    if (left) this.fan.prevFrame();
    else this.fan.nextFrame();

    const dy = this.para.y - this.fan.y;
    this.fan.rotation = dy * 0.2 * (left ? 1 : -1);

    if (this.click) this.rotSpeed += 1;
    this.rotSpeed *= 0.95;
    const inner = this.fan.fan && this.fan.fan.fan ? this.fan.fan.fan : this.fan.fan;
    if (inner != null) inner.rotation += this.rotSpeed;
  }
}

// ===== Pair (id 6) : trouver toutes les paires identiques =====
export class Pair extends Game {
  static POS_LIST = [[3, 2], [4, 2], [5, 2], [4, 3], [4, 4], [6, 3]];
  static CW = 48;
  static CH = 72;
  init(dif) {
    this.gameTime = 600 - dif * 200;
    this.index = Math.trunc(dif * 0.8 * Pair.POS_LIST.length);
    if (this.index >= Pair.POS_LIST.length) this.index = Pair.POS_LIST.length - 1;
    this.gameTime += this.index * 50;
    super.init(dif);
    this.waitTimer = 80;
    this.winPoints = 0;
    this.tc = null;
    this.tc2 = null;
    this.freezeTimer = null;
    this.flashes = [];   // remplace les haxe.Timer.delay(280ms)
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('pair_bg', 0);

    const xMax = Pair.POS_LIST[this.index][0];
    const yMax = Pair.POS_LIST[this.index][1];

    const ec = 5;
    const mx = (Cs.mcw - (xMax * Pair.CW + (xMax - 1) * ec)) * 0.5;
    const my = (Cs.mch - (yMax * Pair.CH + (yMax - 1) * ec)) * 0.5;

    const max = xMax * yMax;
    let dispo = [];
    for (let i = 0; i < max; i++) dispo.push(Math.floor(i / 2));
    dispo = this.shuffleCards(dispo);

    this.cList = [];
    for (let x = 0; x < xMax; x++) {
      for (let y = 0; y < yMax; y++) {
        const card = this.newSprite('mcPairCard');
        card.x = mx + x * (ec + Pair.CW);
        card.y = my + y * (ec + Pair.CH);
        card.id = dispo.pop();
        // script de timeline de mcPairCard (frame 2) : card.gotoAndStop(tabIndex+2)
        // — le symbole de la carte est fixé une fois pour toutes (sinon le
        // sous-clip « card » de 11 frames défile en boucle)
        card.root.tabIndex = card.id;
        card.root.card.gotoAndStop(card.id + 2);
        card.timer = 8 + (x + y) * 8;
        card.chrono = true;
        card.flFace = false;
        card.clickable = false;
        card.updatePos();
        this.cList.push(card);
      }
    }
  }
  update() {
    switch (this.step) {
      case 1: {
        let flNext = true;
        for (const card of this.cList) {
          if (card.chrono) {
            flNext = false;
            card.timer--;
            if (card.timer <= 0) {
              if (!card.flFace) {
                card.timer = this.waitTimer;
                card.root.gotoAndPlay('face');
                card.flFace = true;
              } else {
                card.chrono = false;
                card.root.gotoAndPlay('back');
                card.flFace = false;
              }
            }
          } else {
            if (card.root.currentFrame > 1) flNext = false;
          }
        }
        if (flNext) {
          for (const card of this.cList) card.clickable = true;
          this.step = 2;
        }
        break;
      }
      case 2:
        if (this.freezeTimer != null) {
          this.freezeTimer--;
          if (this.freezeTimer < 0) {
            this.freezeTimer = null;
            this.tc.root.gotoAndPlay('back');
            this.tc2.root.gotoAndPlay('back');
            this.tc.clickable = true;
            this.tc2.clickable = true;
            this.tc = null;
            this.tc2 = null;
          }
        }
        if (Math.trunc(this.cList.length * 0.5) === this.winPoints) {
          this.setWin(true, 20);
          this.step = 3;
        }
        break;
      case 3:
        break;
    }

    // flashes différés (Timer.delay(280) de l'original ≈ 11 frames)
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      if (--f.t <= 0) {
        new FxFlash(f.mc);
        this.flashes.splice(i, 1);
      }
    }

    super.update();
  }
  // le CLICK par carte devient un hit-test sur les bounds du clip
  onClick() {
    if (this.step !== 2) return;
    const mp = this.getMousePos();
    for (const card of this.cList) {
      if (!card.clickable) continue;
      const b = card.root.localBounds();
      if (b && mp.x >= card.x + b.x && mp.x <= card.x + b.x + b.w
        && mp.y >= card.y + b.y && mp.y <= card.y + b.y + b.h) {
        this.turn(card);
        return;
      }
    }
  }
  turn(card) {
    if (this.tc2 != null) return;
    card.clickable = false;
    card.root.gotoAndPlay('face');
    if (this.tc == null) {
      this.tc = card;
    } else {
      if (card.id === this.tc.id) {
        this.flashes.push({ mc: this.tc.root, t: 11 });
        this.flashes.push({ mc: card.root, t: 11 });
        this.winPoints += 1;
        this.tc = null;
      } else {
        this.tc2 = card;
        this.freezeTimer = 18;
      }
    }
  }
  shuffleCards(a) {
    const b = [];
    while (a.length > 0) {
      const index = random(a.length);
      b.push(a[index]);
      a.splice(index, 1);
    }
    return b;
  }
}

// ===== Colline (id 9) : rebondir sur les dalles restantes =====
export class Colline extends Game {
  static MARGIN = 6;
  static SMARGIN = 2;
  static GL = 186;
  static BRAY = 11;
  init(dif) {
    this.gameTime = 220;
    super.init(dif);
    this.flFall = false;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('colline_bg', 0);

    const max0 = 48;
    this.mons = [];
    for (let i = 0; i < max0; i++) {
      const c = Math.pow(i / max0, 2);
      const mon = new Clip(Stage.lib, 'CollineMonster');
      mon.dec = Math.random() * 6.28;
      mon.spd = 0.1 + Math.random() * 0.1;
      mon.by = Cs.omch + c * 30 - 20;
      mon.y = mon.by;
      mon.scaleX = mon.scaleY = 0.75 + c * 0.5;
      mon.x = Math.random() * Cs.omcw;
      mon.gotoAndPlay(random(60) + 1);
      this.bg.addChild(mon);
      this.mons.push(mon);
      Col.setPercentColor(mon, (1 - c) * 0.5, 0xFFAFAF);
    }

    // DALLES
    this.dList = [];
    const max = Math.trunc(16 - Math.min(this.dif, 1) * 9);
    this.ec = (Cs.omcw - (2 * Colline.MARGIN + Colline.SMARGIN * (max - 1))) / max;
    for (let i = 0; i < max; i++) {
      const p = this.newPhys('McCollineDalle');
      p.x = Colline.MARGIN + (this.ec + Colline.SMARGIN) * i;
      p.y = Colline.GL;
      p.updatePos();
      p.root.d.scaleX = this.ec * 0.01;
      this.dList.push(p);
    }

    // BALL
    this.ball = this.newPhys('mcCollineBall');
    this.ball.x = Cs.omcw * 0.5;
    this.ball.y = 30;
    this.ball.updatePos();
    this.ball.weight = 1;
  }
  update() {
    super.update();
    this.moveBall();
    for (const m of this.mons) {
      m.dec = (m.dec + m.spd) % 6.28;
      m.y = m.by + Math.cos(m.dec) * 20;
    }
  }
  moveBall() {
    const ball = this.ball;
    const dx = this.getMousePos().x - ball.x;

    // REBOND
    if (!this.flFall && ball.y > Colline.GL - Colline.BRAY) {
      let index = Math.trunc((ball.x - Colline.MARGIN) / (this.ec + Colline.SMARGIN));
      let p = this.dList[index];

      // CHERCHE LES BORDS
      if (p == null) {
        for (let i = 0; i < 2; i++) {
          const sens = i * 2 - 1;
          index = Math.trunc((ball.x + (Colline.BRAY * sens) - Colline.MARGIN) / (this.ec + Colline.SMARGIN));
          const cp = this.dList[index];
          if (cp != null) {
            p = cp;
            break;
          }
        }
      }

      if (p != null) {
        p.weight = 1;
        p.timer = 10;
        p.fadeType = 3;
        this.dList[index] = null;

        // REBOND
        ball.y = Colline.GL - Colline.BRAY;
        ball.vx += dx * 0.04;
        ball.vy = -20;
      } else {
        this.flFall = true;
        this.timeProof = true;
      }
    }

    // DEATH
    if (ball.y > Cs.omch + 20) {
      this.timeProof = false;
      this.setWin(false);
    }

    // FOLLOW
    const lim = 0.15;
    ball.vx += Num.mm(-lim, dx * 0.05, lim);

    // MUR
    if (ball.x < Colline.MARGIN + Colline.BRAY || ball.x > Cs.omcw - (Colline.MARGIN + Colline.BRAY)) {
      ball.x = Num.mm(Colline.MARGIN + Colline.BRAY, ball.x, Cs.omcw - (Colline.MARGIN + Colline.BRAY));
      ball.vx *= -1;
    }

    // ROLL
    ball.root.rotation += ball.vx * 4;

    // UPDATE
    ball.root.x = ball.x;
    ball.root.y = ball.y;
  }
  outOfTime() {
    this.setWin(true);
  }
}

// ===== ShakeTree (id 20) : secouer l'arbre pour faire tomber les pommes =====
export class ShakeTree extends Game {
  init(dif) {
    this.gameTime = 320 - dif * 200;
    super.init(dif);
    this.yBase = Cs.mch - 50;
    this.hh = 100;
    this.ray = 12;
    this.groundLevel = Cs.mch - 12;

    this.angle = 0;
    this.oldAngle = 0;
    this.angleSpeed = 0;
    this.nbFruit = 8;
    this.attachElements();
    this.updateTronc(0.5);
  }
  attachElements() {
    this.bg = this.dm.attach('shakeTree_bg', 0);
    // (le smc animé du fond n'est pas capturé par le pipeline)

    // DRAW BOTTOM
    this.dShade = this.dm.empty(Game.DP_SPRITE);

    // TRONC
    this.tronc = this.newSprite('mcShakeTronc');
    this.tronc.x = Cs.mcw * 0.5;
    this.tronc.y = this.yBase;
    this.tronc.updatePos();

    // TOP
    this.top = this.newSprite('mcShakeTreeTop');
    this.top.x = Cs.mcw * 0.5;
    this.top.y = this.yBase - this.hh;
    this.top.updatePos();

    // DRAW TOP
    this.dTop = this.dm.empty(Game.DP_SPRITE);

    // FRUITS
    this.fList = [];
    for (let i = 0; i < this.nbFruit; i++) {
      let a = 0, d = 0, t = 0;
      while (true) {
        t++;
        a = -Math.random() * 3.14;
        d = Math.random() * 100;
        const x = this.top.x + Math.cos(this.angle + a) * d;
        const y = this.top.y + Math.sin(this.angle + a) * d;
        let flGood = true;
        for (let n = 0; n < this.fList.length; n++) {
          const f = this.fList[n];
          const dist = f.getDist({ x, y });
          if (dist < 40 - (t * 0.1)) {
            flGood = false;
            break;
          }
        }
        if (flGood) break;
      }

      const mc = this.newPhys('mcShakeApple');
      mc.flGround = false;
      mc.a = a;
      mc.d = d;
      mc.x = this.top.x + Math.cos(this.angle + mc.a) * mc.d;
      mc.y = this.top.y + Math.sin(this.angle + mc.a) * mc.d;
      mc.lnk = 100 + Math.random() * 200;
      mc.updatePos();
      this.fList.push(mc);
    }

    // HERB
    const mc = this.dm.attach('mcShakeHerb', Game.DP_SPRITE);
    mc.y = Cs.mch;
  }
  update() {
    super.update();
    this.updateTronc(this.getMousePos().x / Cs.mcw);
    this.updateFruits();
    this.oldAngle = this.angle;
  }
  updateTronc(mc) {
    if (this.timeProof) {
      this.angleSpeed -= this.angle * 0.2;
      this.angleSpeed *= 0.95;
      this.angle += this.angleSpeed;
    } else {
      this.angle = Math.min(Math.max(0, mc), 1) - 0.5;
    }

    const ex = this.tronc.x + Math.cos(this.angle - 1.57) * this.hh;
    const ey = this.tronc.y + Math.sin(this.angle - 1.57) * this.hh;

    this.dTop.graphics.clear();
    this.dTop.graphics.lineStyle(36, 0x73522B, 1);
    this.dTop.graphics.moveTo(this.tronc.x, this.tronc.y);
    this.dTop.graphics.curveTo(this.tronc.x, this.tronc.y - this.hh * 0.5, ex, ey);

    this.dShade.graphics.clear();
    this.dShade.graphics.lineStyle(40, 0x000000, 1);
    this.dShade.graphics.moveTo(this.tronc.x, this.tronc.y);
    this.dShade.graphics.curveTo(this.tronc.x, this.tronc.y - this.hh * 0.5, ex, ey);

    this.top.root.rotation = this.angle / 0.0174;
    this.top.x = ex;
    this.top.y = ey;
  }
  updateFruits() {
    const da = this.oldAngle - this.angle;
    let flFreeTree = true;

    for (const mc of this.fList) {
      if (mc.lnk > 0) {
        flFreeTree = false;
        mc.x = this.top.x + Math.cos(this.angle + mc.a) * mc.d;
        mc.y = this.top.y + Math.sin(this.angle + mc.a) * mc.d;
        mc.lnk -= Math.abs(da) * 10;
        if (mc.lnk < 0) {
          mc.weight = 1;
          mc.vx += da * 10;
        }
      } else {
        if (mc.y > this.groundLevel - this.ray) {
          mc.y = this.groundLevel - this.ray;
          mc.vy *= -0.5;
          mc.vx *= 0.75;
          if (mc.flGround !== true) {
            this.nbFruit--;
          }
          mc.flGround = true;
        }
      }
      mc.root.x = mc.x;
      mc.root.y = mc.y;
    }

    if (!this.timeProof && flFreeTree) {
      this.timeProof = true;
      if (this.bg.smc) this.bg.smc.play();
    }

    if (this.nbFruit === 0) this.setWin(true, 10);
  }
}

// ===== Glass (id 23) : enfermer la bestiole mauve avec le verre =====
export class Glass extends Game {
  static BRAY = 6;
  static GRAY = 15;
  static FALL = 25;
  init(dif) {
    this.gameTime = 200;
    super.init(dif);
    this.speed = 1 + dif * 4;
    this.gy = 60;
    this.run = 0;
    this.flWillWin = false;
    this.timer = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('glass_bg', 0);

    // SHADE
    this.gs = this.newPhys('mcGlassShade');
    this.gs.x = Cs.omcw * 0.5;
    this.gs.y = Cs.omch * 0.5;
    this.gs.updatePos();
    this.gs.root.y = Cs.omch * 0.5 + this.gs.y * 0.5;

    // BACK
    this.glassBack = this.dm.attach('mcGlass', Game.DP_SPRITE);
    this.glassBack.gotoAndStop('2');

    // BALL
    this.ball = this.newPhys('mcGlassBall');
    this.ball.y = Cs.omch * 0.5;
    this.ball.x = Cs.omcw * (0.25 + Math.random() * 0.5);
    this.ball.a = 3.14;
    this.ball.va = 0;
    this.ball.updatePos();
    this.ball.root.y = Cs.omch * 0.5 + this.ball.y * 0.5;

    // GLASS
    this.glass = this.dm.attach('mcGlass', Game.DP_SPRITE);
    this.glass.x = Cs.omcw * 0.5;
    this.glass.y = Cs.omch * 0.25;
    this.glass.stop();
    this.updateGlassPos();
  }
  update() {
    this.moveBall();
    switch (this.step) {
      case 1:
        this.moveGlass();
        if (this.click) this.step = 2;
        break;
      case 2:
        this.gy -= Glass.FALL;
        if (this.gy < 0) {
          this.gy = 0;
          const dist = this.gs.getDist(this.ball);
          if (dist < Glass.GRAY) {
            this.timeProof = true;
            this.willWin(true);
          } else {
            this.willWin(false);
            if (this.ball.y < this.gs.y) this.dm.under(this.ball.root);
            if (this.ball.y > this.gs.y) this.dm.over(this.ball.root);
          }
          this.recalBall();
        }
        break;
      case 3:
        this.timer--;
        if (this.timer === 0) this.setWin(this.flWillWin);
        break;
    }
    super.update();
  }
  specialMaj() {
    this.gs.root.y = Cs.omch * 0.5 + this.gs.y * 0.5;
    this.ball.root.y = Cs.omch * 0.5 + this.ball.y * 0.5;
    this.updateGlassPos();
  }
  moveGlass() {
    const mp = this.getMousePos();
    this.gs.toward(mp, 0.2, null);
  }
  moveBall() {
    const ball = this.ball;
    ball.va += (Math.random() * 2 - 1) * 0.05;
    ball.va *= 0.92;
    ball.a += ball.va;

    while (ball.a > 3.14) ball.a -= 6.28;
    while (ball.a < -3.14) ball.a += 6.28;

    let vx = Math.cos(ball.a) * this.speed;
    let vy = Math.sin(ball.a) * this.speed;

    ball.x += vx;
    ball.y += vy;

    // RECAL
    if (ball.x < Glass.BRAY || ball.x > Cs.omcw - Glass.BRAY) {
      vx *= -1;
      ball.a = Math.atan2(vy, vx);
      ball.va *= 0.5;
    }
    if (ball.y < Glass.BRAY || ball.y > Cs.omch - Glass.BRAY) {
      vy *= -1;
      ball.a = Math.atan2(vy, vx);
      ball.va *= 0.5;
    }

    // GFX
    const fr = Math.trunc(((ball.a / 6.28) + 0.5) * 40);
    ball.root.gotoAndStop(fr + 1);

    this.run = (this.run + this.speed) % 20;
    // Dans mcGlassBall (bumdum.swf) les deux groupes de pattes sont
    // ré-instanciés avec leurs NOMS ÉCHANGÉS aux frames 12 et 32 (idx 11, 31)
    // puis 21 et 41 (idx 20, 40) : sur les frames 12–20 et 32–40, « p0 » est
    // l'enfant de profondeur 2 (nommé p1 dans l'atlas) et inversement.
    let p0 = ball.root.p0, p1 = ball.root.p1;
    const cf = ball.root.currentFrame;
    if ((cf >= 12 && cf <= 20) || (cf >= 32 && cf <= 40)) { const t = p0; p0 = p1; p1 = t; }
    if (p0 != null) p0.gotoAndStop(Math.trunc(this.run));
    if (p1 != null) p1.gotoAndStop(Math.trunc((this.run + 10) % 20));

    // RECAL SPECIAL
    if (this.step === 3) this.recalBall();
  }
  recalBall() {
    const dist = this.gs.getDist(this.ball);
    const a = this.gs.getAng(this.ball);
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    if (this.flWillWin && dist > Glass.GRAY - Glass.BRAY) {
      const d = dist - (Glass.GRAY - Glass.BRAY);
      this.ball.x -= ca * d;
      this.ball.y -= sa * d;
      this.ball.a = a + 3.14 + (Math.random() * 2 - 1) * 0.3;
    }
    if (!this.flWillWin && dist < Glass.GRAY + Glass.BRAY) {
      const d = (Glass.GRAY + Glass.BRAY) - dist;
      this.ball.x += ca * d;
      this.ball.y += sa * d;
      this.ball.a = a + (Math.random() * 2 - 1) * 0.3;
    }
  }
  willWin(flag) {
    this.flWillWin = flag;
    this.step = 3;
    this.timer = 12;
  }
  updateGlassPos() {
    this.glass.x = this.gs.root.x;
    this.glassBack.x = this.gs.root.x;
    this.glass.y = this.gs.root.y - this.gy;
    this.glassBack.y = this.gs.root.y - this.gy;
  }
}

// ===== Hamburger (id 33) : reconstituer le hamburger =====
export class Hamburger extends Game {
  static RAY = 30;
  static MAX = 4;
  init(dif) {
    this.gameTime = 650;
    super.init(dif);

    this.gl = Cs.omch - 30;
    this.speed = 1.5 + dif * 2.5;
    this.speedDecal = 3 + dif * 8;
    this.fallTimer = 0;
    this.fallInterval = 35 - dif * 20;
    this.index = 0;
    this.timer = 0;
    this.parts = [];

    this.fList = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('hamburger_bg', 0);

    this.hList = [];
    for (let i = 0; i < 2; i++) {
      const mc = this.dm.attach('mcHamburger', Game.DP_SPRITE);
      mc.gotoAndStop(11 - i * 10);
      mc.y = this.gl;
      this.hList.push({ mc, dx: 0.0 });
    }
  }
  update() {
    switch (this.step) {
      case 1: {
        this.moveAll();

        this.fallTimer--;
        if (this.fallTimer < 0) {
          if (this.index < Hamburger.MAX) {
            this.index++;
            this.fallTimer = this.fallInterval + Math.random() * this.fallInterval;
            const dec = Math.random() * 628;
            const sd = this.speedDecal + Math.random() * this.speedDecal;
            for (let i = 0; i < 2; i++) {
              const mc = this.dm.attach('mcHamburger', Game.DP_SPRITE);
              mc.gotoAndStop(this.index + 1 + i * 10);
              mc.y = -20;
              if (i === 1) this.dm.under(mc);
              this.fList.push({ mc, decal: dec, flUp: true, sd });
            }
          }
        }

        for (const info of this.fList.slice()) {
          const mc = info.mc;
          info.decal = (info.decal + info.sd) % 628;
          mc.x = Cs.omcw * 0.5 + Math.cos(info.decal / 100) * ((Cs.omcw - Hamburger.RAY * 2) * 0.42);
          mc.y += this.speed;
          if (info.flUp && mc.y > this.gl) {
            mc.y = this.gl;
            info.flUp = false;
            const last = this.hList[this.hList.length - 2];
            const dx = last.mc.x - mc.x;
            if (Math.abs(dx) < Hamburger.RAY * 0.8) {
              this.hList.push({ mc, dx: last.dx - dx });
              this.fList.splice(this.fList.indexOf(info), 1);
            }
          }
          if (mc.y > Cs.omch) this.setWin(false, 20);
        }
        if (this.fList.length === 0 && this.index === Hamburger.MAX) {
          this.timer = 0;
          this.step++;
        }
        break;
      }
      case 2:
        this.centerAll();
        if (this.timer++ > 6) {
          this.step++;
          this.setWin(true, 24);
          new FxFlash(this.box, 0.2);
          this.sun = new Clip(Stage.lib, 'FxSun');
          this.bg.addChild(this.sun);
          this.sun.x = Cs.omcw * 0.5;
          this.sun.y = Cs.omch * 0.5;
          this.sun.stop();

          const max = 120;
          for (let i = 0; i < max; i++) {
            const p = new Phys(new Clip(Stage.lib, 'McConfetti'));
            p.x = Math.random() * Cs.omcw;
            p.y = Math.random() * Cs.omch;
            Col.setColor(p.root, Col.getRainbow2(Math.random()));
            p.vr = (Math.random() * 2 - 1) * 10;   // mt.fx.Part.twist(10)
            p.weight = 0.1 + Math.random() * 0.1;
            p.vy = -Math.random() * 3;
            p.frict = 0.97;
            p.updatePos();
            p.root.gotoAndPlay(random(p.root.totalFrames) + 1);
            this.dm.add(p.root, 5);
            p.setScale(0.7);

            const dx = p.x - this.sun.y;
            const dy = p.y - this.sun.y;
            const a = Math.atan2(dy, dx);
            const speed = Math.max(10 - Math.sqrt(dx * dx + dy * dy) * 0.1, 0);
            p.vx += Math.cos(a) * speed;
            p.vy += Math.sin(a) * speed;
          }
        }
        break;
      case 3:
        this.sun.rotation += 3;
        break;
    }
    super.update();
  }
  moveAll() {
    for (const info of this.hList) {
      info.mc.x = Num.mm(Hamburger.RAY, this.getMousePos().x, Cs.omcw - Hamburger.RAY) + info.dx;
    }
  }
  centerAll() {
    const cx = Cs.omcw * 0.5;
    const cy = Cs.omch * 0.5 + 14;
    const c = 0.5;
    for (const info of this.hList) {
      info.mc.x += ((cx + info.dx) - info.mc.x) * c;
      info.mc.y += (cy - info.mc.y) * c;
    }
  }
}

// ===== Pilul (id 40) : faire tourner la pilule vers les bactéries =====

// écran-tampon : émulation du BitmapData accumulé de Game.initScreen/screenDraw
class PilulScreen extends DObj {
  constructor(q) {
    super();
    this.q = q;
    this.cv = document.createElement('canvas');
    this.cv.width = Math.ceil(Cs.mcw * q);
    this.cv.height = Math.ceil(Cs.mch * q);
    this.ctx = this.cv.getContext('2d');
    this.ctx.fillStyle = '#00FF00';
    this.ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    this.scaleX = 1 / q;
    this.scaleY = 1 / q;
  }
  // screenDraw(mc, sc=1) : copie SANS échelle — le décor 240 natif est
  // agrandi par l'affichage du tampon (scale 1/q), comme l'original
  drawMc(mc) {
    const vis = mc.visible;
    mc.visible = true;
    this.ctx.save();
    this.ctx.translate(-mc.x, -mc.y);
    mc.render(this.ctx);
    this.ctx.restore();
    mc.visible = vis;
  }
  draw(ctx) {
    const sm = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.cv, 0, 0);
    ctx.imageSmoothingEnabled = sm;
  }
}

export class Pilul extends Game {
  static RAY = 12;
  // Flash ramène DisplayObject.rotation dans ]-180,180] à l'affectation ; le
  // moteur ne le fait pas. Sans cela la rotation s'accumule (±3600° après 10
  // tours de souris) et, le jeu convertissant avec 0.0174 au lieu de π/180,
  // l'angle logique (a = rotation*0.0174) et l'angle dessiné divergent de
  // ~1.1° par tour : la pilule ne pointe plus vers la souris ni vers son
  // point d'appui, et les wraps ±6.28 de da s'écartent aussi de la vraie
  // valeur.
  static normRot(r) {
    r %= 360;
    if (r > 180) r -= 360; else if (r <= -180) r += 360;
    return r;
  }
  init(dif) {
    this.gameTime = 600;
    super.init(dif);
    this.sens = 1;
    this.tempo = 20;
    this.fearRay = 60.0;
    this.attachElements();

    if (dif > 0.9) this.fearRay *= Math.max(1.9 - dif, 0.1);

    // initScreen(0.6) + bg caché dessiné dans le tampon
    this.screen = new PilulScreen(0.6);
    const holder = this.dm.empty(1);
    holder.addChild(this.screen);
    this.bg.visible = false;
    this.screen.drawMc(this.bg);

    this.specialInit = false;
  }
  attachElements() {
    this.bg = this.dm.attach('pilul_bg', 0);
    const lvl = Math.round(this.dif * 3);
    this.bg.gotoAndStop(lvl + 1);
  }
  doSpecialInit() {
    this.p = this.bg.p;
    // le décor change de symbole selon le niveau (frames 1-4 de pilul_bg :
    // chars 707/718/720/722 sous le même nom d'instance) : prendre l'enfant
    // « decor » présent sur la frame courante, pas le dernier construit
    this.decor = this.bg.children.find(c => c.name === 'decor' && c.__present !== false) || this.bg.decor;
    if (this.decor == null) return;
    this.specialInit = true;

    // MICROBES
    this.mList = [];
    for (let i = 0; i < 4; i++) {
      const mc = this.bg['$m' + i];
      mc.gotoAndPlay(random(5) + 1);
      mc.alpha = 0.8;

      const sp = new Phys(mc);
      sp.x = mc.x;
      sp.y = mc.y;
      sp.frict = 1;
      sp.updatePos();
      this.mList.push(sp);
    }
  }
  update() {
    super.update();
    if (!this.specialInit) {
      this.doSpecialInit();
      return;
    }

    switch (this.step) {
      case 1: {
        if (this.tempo-- <= 0) {
          const mp = this.getMousePos();
          let a = this.p.rotation * 0.0174;
          const dx = mp.x - this.p.x / 0.6;
          const dy = mp.y - this.p.y / 0.6;
          let da = Math.atan2(dy, dx) - this.p.rotation * 0.0174;
          while (da > 3.14) da -= 6.28;
          while (da < -3.14) da += 6.28;
          a += da * 0.2;
          this.p.rotation = Pilul.normRot(a / 0.0174);

          let x = this.p.x + Math.cos(a) * Pilul.RAY * this.sens;
          let y = this.p.y + Math.sin(a) * Pilul.RAY * this.sens;

          if (this.hitTest(x, y)) {
            // l'original tourne jusqu'à sortir du décor ; garde-fou seulement
            // contre une boucle infinie (tour complet sans issue / pas nul)
            const a0 = a;
            let guard = 0;
            do {
              const lim = 0.1;
              a -= Num.mm(-lim, da * 0.01, lim);
              x = this.p.x + Math.cos(a) * Pilul.RAY * this.sens;
              y = this.p.y + Math.sin(a) * Pilul.RAY * this.sens;
            } while (this.hitTest(x, y) && Math.abs(a - a0) < 6.3 && ++guard < 100000);
            this.p.rotation = Pilul.normRot(a / 0.0174);
            this.sens *= -1;
            this.p.x = x;
            this.p.y = y;
            if (this.p.p) this.p.p.x = 6 * this.sens;
          }

          // MICROBES : fuient la pilule
          const pos = { x: this.p.x, y: this.p.y };
          const fr = this.fearRay;
          for (const sp of this.mList.slice()) {
            const dist = sp.getDist(pos);
            if (dist < fr) {
              const c = (fr - dist) / this.fearRay;
              const s = 0.5;
              const pa = sp.getAng(pos);
              sp.vx -= Math.cos(pa) * c * s;
              sp.vy -= Math.sin(pa) * c * s;
            }
            const m = 10;
            if (sp.x < -m || sp.x > Cs.omcw + m || sp.y < -m || sp.y > Cs.omch + m) {
              sp.kill();
              this.mList.splice(this.mList.indexOf(sp), 1);
            }
          }
        }

        if (this.mList.length === 0) this.setWin(true);

        this.screen.drawMc(this.bg);
        break;
      }
    }
  }
  // hitTestPoint(shapeFlag) → alpha de l'atlas sur le décor
  hitTest(x, y) {
    if (this.decor == null) return false;
    return clipAlphaAt(this.decor, x - this.decor.x, y - this.decor.y);
  }
}

// ===== SplashPiou (id 47) : sauver Pioupiou =====
export class SplashPiou extends Game {
  static GL = 220;
  static FMAX = 15;
  static RAY = [16, 22, 31, 50];
  init(dif) {
    this.gameTime = 180;
    super.init(dif);
    this.frame = 0;
    this.dec = 0;
    this.tx = Cs.omcw * 0.5;
    this.limit = 30 + Math.random() * 80;
    this.size = Math.round(dif * 3);
    if (this.size > 3) this.size = 3;
    this.shake = 0;
    this.pvy = 0;
    this.timer = 0;
    this.flWillWin = false;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('splashPiou_bg', 0);

    // SHADE
    this.shade = this.dm.attach('mcPiouSplasherShade', Game.DP_SPRITE);
    this.shade.x = Cs.omcw * 1.2;
    this.shade.y = SplashPiou.GL;
    this.shade.scaleX = SplashPiou.RAY[this.size] * 0.02;

    // SPLASHER
    this.splasher = this.newPhys('mcPiouSplasher');
    this.splasher.x = Cs.omcw * 1.2;
    this.splasher.y = 40;
    this.splasher.updatePos();
    this.splasher.root.gotoAndStop(this.size + 1);
    this.splasher.frict = 0.92;

    // PIOU
    this.piou = this.dm.attach('mcPiouPiou', Game.DP_SPRITE);
    this.piou.x = Cs.omcw * 0.5;
    this.piou.y = SplashPiou.GL;
    this.piou.stop();
  }
  update() {
    super.update();
    switch (this.step) {
      case 1:
        this.moveSplasher();
        this.movePiou();
        if (this.gameTime < this.limit
          || (this.gameTime < 150 && (Math.abs(this.splasher.x - this.piou.x) + random(200)) - SplashPiou.RAY[this.size] < 2)) {
          this.step = 2;
          this.splasher.vx = 0;
          this.splasher.vy -= 6;
        }
        break;
      case 2:
        this.movePiou();
        this.splasher.vy += 6;
        if (this.splasher.y > SplashPiou.GL) this.splash();
        break;
      case 3:
        if (this.piou != null) {
          this.piou.y += this.pvy;
          this.pvy += 1;
          if (this.piou.y > SplashPiou.GL) {
            this.piou.y = SplashPiou.GL;
            this.pvy *= -0.4;
          }
        }
        this.timer--;
        if (this.timer < 0) this.setWin(this.flWillWin, 20);
        break;
    }

    this.splasher.root.x = this.splasher.x;
    this.splasher.root.y = this.splasher.y;

    if (this.shake > 0.1) {
      this.shake *= 0.6;
      this.box.y = (Math.random() * 2 - 1) * this.shake;
    }
  }
  movePiou() {
    const dx = this.getMousePos().x - this.piou.x;
    if (Math.abs(dx) > 5) {
      const lim = 6 - this.dif;
      const dist = Num.mm(-lim, dx * 0.1, lim);
      const ray = 14;
      this.piou.x = Num.mm(ray, this.piou.x + dist, Cs.omcw - ray);
      this.piou.scaleX = (dx < 0) ? -1 : 1;
      this.frame += dist * 0.2;
      while (this.frame < 0) this.frame += SplashPiou.FMAX;
      while (this.frame >= SplashPiou.FMAX) this.frame -= SplashPiou.FMAX;
      this.piou.gotoAndStop(Math.trunc(this.frame) + 1);
    }
  }
  moveSplasher() {
    // FOLLOW
    this.dec = (this.dec + 10) % 628;
    this.tx = this.piou.x + Math.cos(this.dec / 100) * 40;

    // MOVE
    this.splasher.towardSpeed({ x: this.tx, y: this.splasher.y }, 0.2, 2);
    this.shade.x = this.splasher.x;
    const ray = SplashPiou.RAY[this.size];
    this.splasher.x = Num.mm(ray, this.splasher.x, Cs.omcw - ray);
  }
  splash() {
    this.splasher.y = SplashPiou.GL;
    this.splasher.vy = 0;
    const dx = this.piou.x - this.splasher.x;
    this.flWillWin = Math.abs(dx) > SplashPiou.RAY[this.size];
    if (this.flWillWin) {
      this.pvy = -8;
    } else {
      for (let i = 0; i < 8; i++) {
        const mc = this.dm.attach('partPiouDeath', Game.DP_SPRITE);
        const f = mc.f;
        if (f) f.gotoAndPlay(random(f.totalFrames + 1));
        const p = new Phys(mc);
        p.weight = 0.1 + Math.random() * 0.2;
        p.vx = (Math.random() * 2 - 1) * 3;
        p.vy = -Math.random() * 4;
        p.sleep = random(3);
        p.x = this.piou.x;
        p.y = this.piou.y - 40;
        p.updatePos();
      }
      this.piou.parent.removeChild(this.piou);
      this.piou = null;
    }
    this.step = 3;
    this.timer = 8;
    this.shake = 5 * (this.size + 1);
  }
}

// ===== Flower (id 55) : arroser la fleur =====
export class Flower extends Game {
  init(dif) {
    this.gameTime = 300 - dif * 150;
    super.init(dif);
    this.speed = 8 + dif * 20;
    this.size = 70 - (dif * 30);
    this.decal = 0;
    this.grow = 0;
    this.groundLevel = Cs.omch - 34;
    this.goutteList = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('flower_bg', 0);

    // NUAGE
    this.nuage = this.dm.attach('mcNuage', Game.DP_SPRITE);
    this.nuage.x = Cs.omcw * 0.5;
    this.nuage.y = 30;
    this.nuage.scaleX = this.size * 0.01;
    this.nuage.scaleY = this.size * 0.01;

    // FLOWER
    this.flower = this.dm.attach('mcFlower', Game.DP_SPRITE);
    const m = 60;
    this.flower.x = m + random(Cs.omcw - 2 * m);
    this.flower.y = (this.groundLevel + Cs.omch) * 0.5;
    this.flower.stop();
  }
  update() {
    switch (this.step) {
      case 1: {
        // NUAGE
        this.decal = (this.decal + this.speed) % 628;
        const m = Cs.omcw * 0.5;
        this.nuage.x = m + Math.cos(this.decal / 100) * (m - this.nuage.width * 0.5);
        this.updateNuage();

        // GOUTTE
        this.moveGoutte();

        // CHECK LOOSE
        if (this.size === 0 && this.goutteList.length === 0) {
          this.setWin(false);
        }
        break;
      }
    }
    super.update();
  }
  onClick() {
    if (this.size > 0) {
      this.size = Math.max(0, this.size - 10);
      const mc = this.newPhys('mcGoutte');
      mc.x = this.nuage.x;
      mc.y = this.nuage.y + 20;
      mc.weight = 0.5;
      mc.updatePos();
      this.goutteList.push(mc);
    }
  }
  updateNuage() {
    this.nuage.scaleX = this.nuage.scaleX * 0.5 + this.size * 0.01 * 0.5;
    this.nuage.scaleY = this.nuage.scaleX;
  }
  incGrow(s) {
    this.grow = Math.min(this.grow + s, 1);
    const frame = Math.floor(this.grow * (this.flower.totalFrames - 1)) + 1;
    this.flower.gotoAndStop(frame);
    if (this.grow === 1) this.setWin(true, 20);
  }
  moveGoutte() {
    for (const mc of this.goutteList.slice()) {
      if (mc.y > this.groundLevel) {
        const d = Math.abs(mc.x - this.flower.x);
        const limit = 30;
        if (d < limit) this.incGrow((limit - d) * 0.02);

        for (let n = 0; n < 10; n++) {
          const g = this.newPhys('mcPartGoutte');
          g.x = mc.x;
          g.y = mc.y;
          g.vx = 6 * (Math.random() * 2 - 1);
          g.vy = -(2 + Math.random() * 6);
          g.scale = 0.4 + Math.random() * 0.6;
          g.weight = 0.3;
          g.timer = 10 + random(10);
          g.fadeType = 0;
          g.updatePos();
        }

        mc.kill();
        this.goutteList.splice(this.goutteList.indexOf(mc), 1);
      }
    }
  }
}

// ===== Gather (id 56) : rassembler tous les palets au milieu =====
export class Gather extends Game {
  init(dif) {
    this.gameTime = 300;
    super.init(dif);
    this.blobRay = 10 + (dif * 5);
    this.ringRay = 70 - dif * 10;
    this.blobMax = 1 + Math.floor(dif * 5);
    this.blowRay = 20;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('gather_bg', 0);

    // RING
    this.ring = this.dm.attach('mcCenterRing', Game.DP_SPRITE);
    this.ring.x = Cs.omcw * 0.5;
    this.ring.y = Cs.omch * 0.5;
    this.ring.scaleX = this.ringRay * 0.02;
    this.ring.scaleY = this.ringRay * 0.02;

    // BLOB
    this.blobList = [];
    for (let i = 0; i < this.blobMax; i++) {
      const mc = this.newPhys('mcGatherBlob');
      while (true) {
        mc.x = this.blobRay + random(Math.floor(Cs.omcw - 2 * this.blobRay));
        mc.y = this.blobRay + random(Math.floor(Cs.omch - 2 * this.blobRay));
        const d = mc.getDist({ x: this.ring.x, y: this.ring.y });
        if (d > this.blobRay + this.ringRay) break;
      }
      mc.root.scaleX = this.blobRay * 2 * 0.1;
      mc.root.scaleY = this.blobRay * 2 * 0.1;
      mc.root.stop();
      mc.updatePos();
      mc.frict = 0.95;
      this.blobList.push(mc);
    }
  }
  update() {
    switch (this.step) {
      case 1: {
        let win = true;
        const p = { x: this.ring.x, y: this.ring.y };

        for (const mc of this.blobList) {
          if (this.win == null) {
            const d = mc.getDist(p);
            if (d < this.ringRay - this.blobRay) {
              this.swapTo(mc, 2);
            } else {
              win = false;
              this.swapTo(mc, 1);
            }
          }
          this.checkCol(mc);
          this.checkBounds(mc);
        }
        if (win && this.win == null) {
          for (const mc of this.blobList) new FxFlash(mc.root);
          this.setWin(true, 20);
        }
        break;
      }
    }
    super.update();
  }
  swapTo(mc, n) {
    if (mc.root.currentFrame !== n) {
      mc.root.gotoAndStop(n);
    }
  }
  onClick() {
    const p = this.getMousePos();
    for (const mc of this.blobList) {
      const d = mc.getDist(p);
      const ray = this.blowRay * 2;
      if (d < ray) {
        const a = mc.getAng(p);
        const pow = 10 * (ray - d) / ray;
        mc.vx -= Math.cos(a) * pow;
        mc.vy -= Math.sin(a) * pow;
      }
    }

    const mc = this.newPhys('mcPartBlow');
    mc.x = p.x;
    mc.y = p.y;
    mc.frict = 0.95;
    mc.root.scaleX = this.blowRay * 0.02;
    mc.root.scaleY = this.blowRay * 0.02;
    mc.updatePos();
    // l'anim de souffle joue une fois puis disparaît (stop fla non capturé)
    mc.timer = mc.root.totalFrames;
    mc.fadeType = -1;
  }
  checkBounds(mc) {
    const r = this.blobRay;
    if (mc.x < r || mc.x > Cs.omcw - r) {
      mc.vx *= -0.8;
      mc.x = Math.min(Math.max(r, mc.x), Cs.omcw - r);
    }
    if (mc.y < r || mc.y > Cs.omch - r) {
      mc.vy *= -0.8;
      mc.y = Math.min(Math.max(r, mc.y), Cs.omch - r);
    }
  }
  checkCol(mc) {
    for (const mc2 of this.blobList) {
      if (mc2 !== mc) {
        const d = mc.getDist(mc2);
        if (d < this.blobRay * 2) {
          const dif = this.blobRay * 2 - d;
          const a = mc.getAng(mc2);

          const p = Math.sqrt(mc.vx * mc.vx + mc.vy * mc.vy);
          const p2 = Math.sqrt(mc2.vx * mc2.vx + mc2.vy * mc2.vy);
          const pow = (p + p2) * 0.5;

          // RECAL
          mc.x -= Math.cos(a) * dif * 0.5;
          mc.y -= Math.sin(a) * dif * 0.5;
          mc2.x += Math.cos(a) * dif * 0.5;
          mc2.y += Math.sin(a) * dif * 0.5;

          // FORCE
          mc.vx -= Math.cos(a) * pow;
          mc.vy -= Math.sin(a) * pow;
          mc2.vx += Math.cos(a) * pow;
          mc2.vy += Math.sin(a) * pow;
        }
      }
    }
  }
}
