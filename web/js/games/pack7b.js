// Pack 7b — portages ligne à ligne de Zibal, JumpFish, Geyser, Scud,
// FlyEater, KiwiCut et Spot (atlas_games7 + kiwiCut/spot dans games3).
// Notes d'adaptation :
//  - les hitTestPoint vectoriels (niveau de Zibal) passent par clipAlphaAt ;
//  - les masques posés par code (portail de Zibal, photo/mer de JumpFish)
//    sont des rects __clip — la rotation du cadre photo est ignorée ;
//  - le calque additif des spots (Spot) est approximé par un conteneur en
//    blendMode add à 50 %.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DObj, SP, DepthManager, clipAlphaAt } from '../engine.js';
import { Col, FxFlash } from '../lib.js';

// Cs.getRandRep : n parts aléatoires normalisées (somme = 1)
function getRandRep(n) {
  const list = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const p = random(100);
    list[i] = p;
    sum += p;
  }
  for (let i = 0; i < n; i++) list[i] = list[i] / sum;
  return list;
}

// ===== Zibal (id 26) : déplacer Zibal patte après patte vers la sortie =====
export class Zibal extends Game {
  static FOOT_SPEED = 20;
  static INFO = [
    { s: { x: 37, y: 118 }, d: { x: 194, y: 125 } },
    { s: { x: 184, y: 184 }, d: { x: 59, y: 115 } },
    { s: { x: 172, y: 73 }, d: { x: 35, y: 58 } },
    { s: { x: 184, y: 56 }, d: { x: 178, y: 178 } },
    { s: { x: 49, y: 183 }, d: { x: 175, y: 190 } },
  ];
  init(dif) {
    this.gameTime = 600 - 100 * dif;
    super.init(dif);
    this.next = 0;
    this.pList = null;
    this.timer = 0;
    this.flWillWin = false;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    let li = Math.round(this.dif * 5);
    if (li > 4) li = 4;
    const lvl = Zibal.INFO[li];

    this.bg = this.dm.attach('zibal_bg', 0);

    // LEVEL
    this.level = this.dm.attach('mcZibalLevel', Game.DP_SPRITE);
    this.level.gotoAndStop(li + 1);

    // DOOR
    this.door = this.dm.attach('mcPortail', Game.DP_SPRITE2);
    this.door.gotoAndStop(1);
    this.door.x = lvl.d.x;
    this.door.y = lvl.d.y;

    // ZIBAL
    this.zibal = this.newPhys('mcZibal');
    this.zibal.x = lvl.s.x;
    this.zibal.y = lvl.s.y;
    this.zibal.weight = 0.3;
    this.zibal.updatePos();
    this.zibal.root.stop();
    this.zibal.frict = 0.95;
  }
  specialMaj() {
    // la porte joue jusqu'à sa dernière frame puis s'arrête
    if (this.door.__playing && this.door.currentFrame >= this.door.totalFrames) this.door.stop();
  }
  update() {
    if (this.pList == null) {
      // PATTES
      this.pList = [];
      for (let i = 0; i < 4; i++) {
        const p = {
          mc: this.dm.attach('mcZibalFoot', Game.DP_SPRITE2),
          base: this.dm.attach('mcZibalBaseFoot', Game.DP_SPRITE2),
          x: this.zibal.x,
          y: this.zibal.y,
          angle: null,
          dist: null,
        };
        p.mc.stop();
        const a = ((i / 4) + 0.125) * 6.28;
        const dx = Math.cos(a);
        const dy = Math.sin(a);

        let to = 0;
        while (!this.hitTest(p.x, p.y)) {
          p.x += dx;
          p.y += dy;
          if (to++ > 400) break;
        }

        this.updateFoot(p);
        this.pList.push(p);
      }
    }

    // UPDATE FOOTS
    for (const p of this.pList) this.updateFoot(p);

    // CHECK DEATH
    if (this.step !== 4 && this.hitTest(this.zibal.x, this.zibal.y)) {
      this.willWin(false, 10);
      this.destroyFoots();
      this.zibal.vx = 0;
      this.zibal.vy = -4;
      this.zibal.root.gotoAndStop('death');
    }

    // CHECK DOOR
    if (this.step !== 4) {
      const dist = this.zibal.getDist({ x: this.door.x, y: this.door.y });
      if (this.door.currentFrame === 1 && dist < 80) {
        this.door.play();
      }
      if (this.door.currentFrame > 14 && dist < 14) {
        this.willWin(true, 10);
        // masque du portail → rect __clip depuis les bounds de mcZibalMask
        const mask = new Clip(Stage.lib, 'mcZibalMask');
        const b = mask.localBounds();
        this.zibal.root.__clip = { x: this.door.x + b.x, y: this.door.y + b.y, w: b.w, h: b.h };
        this.destroyFoots();
      }
    }

    // ORIENT
    const ma = this.zibal.getAng(this.getMousePos());
    this.zibal.root.rotation = ma / 0.0174;

    // CONTROL
    switch (this.step) {
      case 1:
        if (this.click) {
          this.step = 2;
          const p = this.pList[this.next];
          p.angle = ma;
          p.dist = 0;
          p.x = this.zibal.x;
          p.y = this.zibal.y;
          p.mc.gotoAndStop(1);
        }
        break;
      case 2: {
        const p = this.pList[this.next];
        const dx = Math.cos(p.angle);
        const dy = Math.sin(p.angle);
        const max = Math.floor(Zibal.FOOT_SPEED);
        for (let i = 0; i < max; i++) {
          p.x += dx;
          p.y += dy;
          if (this.hitTest(p.x, p.y)) {
            p.dist = null;
            p.angle = null;
            this.next = (this.next + 1) % 4;
            this.step = 3;
            this.pList[this.next].mc.gotoAndStop(2);
            break;
          }
        }
        break;
      }
      case 3:
        if (!this.click) this.step = 1;
        break;
      case 4:
        this.timer--;
        if (this.timer < 0) {
          this.setWin(this.flWillWin, 10);
        }
        break;
    }

    super.update();
  }
  updateFoot(p) {
    const a = this.zibal.getAng(p);
    const dist = this.zibal.getDist(p);
    p.mc.x = this.zibal.x;
    p.base.x = this.zibal.x;
    p.mc.y = this.zibal.y;
    p.base.y = this.zibal.y;
    p.mc.rotation = a / 0.0174;
    p.base.rotation = a / 0.0174;
    p.mc.scaleX = dist * 0.01;

    if (p.dist == null) {
      const att = dist * 0.01;
      this.zibal.vx += Math.cos(a) * att;
      this.zibal.vy += Math.sin(a) * att;
    }
  }
  destroyFoots() {
    while (this.pList.length > 0) {
      const p = this.pList.pop();
      p.mc.parent.removeChild(p.mc);
      p.base.parent.removeChild(p.base);
    }
  }
  willWin(flag, t) {
    this.flWillWin = flag;
    this.timeProof = true;
    this.step = 4;
    this.timer = t;
  }
  // hitTestPoint(shapeFlag) sur le niveau → alpha de l'atlas
  hitTest(x, y) {
    return clipAlphaAt(this.level, x - this.level.x, y - this.level.y);
  }
}

// ===== JumpFish (id 28) : photographier le poisson en plein saut =====
export class JumpFish extends Game {
  init(dif) {
    this.gameTime = 200;
    super.init(dif);
    this.decal = random(628);
    this.speed = 4 + dif * 15;
    this.shadeFrame = 0;
    this.size = 100 - dif * 40;
    this.flash = 0;
    this.distance = 0;
    this.fish = null;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.dm.attach('jumpfish_bg', 0);

    // MER
    this.bg = this.dm.attach('mcFishBg', Game.DP_SPRITE);

    // SHADE
    this.shade = this.newSprite('mcFishShade');
    this.shade.root.alpha = 0;
    this.shade.root.stop();
    this.shade.updatePos();

    // PHOTO
    this.photo = this.newSprite('mcFishPhoto');
    this.photo.root.scaleX = this.size * 0.01;
    this.photo.root.scaleY = this.size * 0.01;
    this.photo.updatePos();
    this.photo.root.stop();
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        this.movePhoto();
        this.decal = (this.decal + 10) % 628;
        const cx = Cs.omcw * 0.5;
        const cy = Cs.omch - 20;
        const ny = cy + Math.sin(this.decal / 100) * 4;
        const dy = ny - this.shade.y;
        this.shade.x = cx + Math.cos(this.decal / 100) * 60;
        this.shade.y = ny;

        this.shadeScale = 100 + (this.shade.y - cy) * 4;
        this.shadeFrame = (this.shadeFrame + Math.abs(dy * 2)) % this.shade.root.totalFrames;
        this.shade.root.gotoAndStop(Math.round(this.shadeFrame) + 1);
        this.shade.root.alpha = Math.min((this.shade.root.alpha + 0.02), 1);
        this.shade.root.scaleX = this.shadeScale * 0.01;
        this.shade.root.scaleY = this.shadeScale * 0.01;

        if (this.gameTime < 100) {
          this.initJump();
        } else if (this.gameTime < 140 && random(100) === 0) {
          this.initJump();
        }
        break;
      }
      case 2:
        this.movePhoto();

        if (this.fish != null) {
          const a = Math.atan2(this.fish.vy, this.fish.vx);
          this.fish.root.rotation = a / 0.0174;
        }

        if (this.click) this.makePhoto();

        if (this.fish != null && this.fish.y > this.fishMaskY) {
          this.plouf(this.fish.x, this.fish.y);
          this.fish.kill();
          this.fish = null;
        }
        break;

      case 3:
        this.flash = Math.min(this.flash + 2, 100);
        Col.setPercentColor(this.box, 1 - this.flash * 0.01, 0xFFFFFF);
        if (this.flash > 40) this.setWin(this.distance < this.size * 0.3, 20);
        break;
    }
  }
  movePhoto() {
    const c = 0.4;
    const mp = this.getMousePos();
    const dx = mp.x - this.photo.x;
    const dy = mp.y - this.photo.y;
    const dr = dx * 0.5 - this.photo.root.rotation;
    this.photo.x += dx * c;
    this.photo.y += dy * c;
    this.photo.root.rotation += dr * c;
  }
  initJump() {
    this.step = 2;

    this.plouf(this.shade.x, this.shade.y);

    // FISH
    this.fish = this.newPhys('mcFish');
    this.fish.weight = 0.3 + this.dif * 1.2;
    this.fish.x = this.shade.x;
    this.fish.y = this.shade.y;

    const tx = Cs.omcw * 0.5 + Math.random() * 60;
    const ty = 50 + (Math.random() * 2 - 1) * 10;
    const dx = tx - this.fish.x;
    const dy = ty - this.fish.y;
    const a = Math.atan2(dy, dx);
    const p = 9 + Math.random() * 3 + this.dif * 12;

    this.fish.vx = Math.cos(a) * p;
    this.fish.vy = Math.sin(a) * p;

    if (this.fish.vx < 0) this.fish.root.scaleY *= -1;
    this.shade.kill();
    this.fish.updatePos();

    // FISH MASK : le poisson n'est visible qu'au-dessus de la ligne d'eau
    this.fishMaskY = this.fish.y;
    this.fish.root.__clip = { x: -1000, y: -1000, w: 2000, h: 1000 + this.fish.y };
  }
  makePhoto() {
    this.step = 3;
    this.flash = 0;
    Col.setPercentColor(this.box, 1 - this.flash * 0.01, 0xFFFFFF);

    // masque photo (JumpFish.makePhoto) : la mer n'apparaît plus que dans le cadre,
    // INCLINÉ comme la photo — vrai masque d'objet (DisplayObject.mask), rendu par le
    // moteur avec la rotation et l'échelle du clip ; un simple rectangle __clip
    // désaxait la mer par rapport au cadre blanc dès que la photo était penchée
    const spMask = this.newSprite('mcFishPhotoMask');
    spMask.x = this.photo.x;
    spMask.y = this.photo.y;
    spMask.root.rotation = this.photo.root.rotation;
    spMask.root.scaleX = this.size * 0.01;
    spMask.root.scaleY = this.size * 0.01;
    spMask.updatePos();
    this.bg.mask = spMask.root;

    this.photo.root.gotoAndStop(2);
    this.dm.over(this.photo.root);

    this.distance = 9999;
    if (this.fish == null) return;
    this.distance = this.fish.getDist(this.photo);

    // FIGE
    const mc = new DepthManager(this.bg).attach('mcFish', 1);
    mc.x = this.fish.root.x - this.bg.x;
    mc.y = this.fish.root.y - this.bg.y;
    mc.rotation = this.fish.root.rotation;
    mc.scaleY = this.fish.root.scaleY;
    mc.gotoAndStop(String(this.fish.root.currentFrame));
    this.fish.kill();
  }
  plouf(x, y) {
    const mc = this.newPhys('mcPartFishPlouf');
    mc.x = x;
    mc.y = y;
    mc.updatePos();
    mc.root.rotation = Math.random() * 10;
    mc.timer = mc.root.totalFrames;
    mc.fadeType = -1;
  }
}

// ===== Geyser (id 32) : récupérer les boules puis les verser dans le tube =====
export class Geyser extends Game {
  init(dif) {
    this.gameTime = 520;
    super.init(dif);

    this.gRay = 20;
    this.bRay = 4;
    this.tRay = 9;

    this.pression = 0;
    this.gl = Cs.omch - 8;

    this.tubeNum = 0;
    this.tubeObj = 3 + Math.round(dif * 8);

    this.tubeHeight = this.tubeObj * (this.bRay * 2 * 0.85);

    this.eList = [];
    this.fList = [];
    this.fallTimer = 0;

    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('geyser_bg', 0);

    // RUNNER
    this.runner = this.dm.attach('mcGeyserRunner', Game.DP_SPRITE);
    this.runner.gotoAndStop(1);
    this.runner.x = Cs.omcw * 0.5;
    this.runner.y = this.gl;
    this.runner.vx = -4;

    // TUBE
    this.tube = this.dm.empty(Game.DP_SPRITE);
    this.tube.x = Cs.omcw - (this.tRay + 4);
    this.tube.y = Cs.omch;
    this.tube.gdm = new DepthManager(this.tube);
    const mc = this.tube.gdm.attach('mcGeyserTube', 2);
    mc.scaleY = this.tubeHeight * 0.01;

    // ARROW
    this.arrow = new Clip(Stage.lib, 'McGeyserArrow');
    this.arrow.x = this.tube.x;
    this.arrow.y = this.tube.y - (this.tubeHeight + 10);
    this.dm.add(this.arrow, Game.DP_SPRITE);

    // GLASS
    this.glass = this.newPhys('mcGeyserGlass');
    this.glass.x = Cs.omcw * 0.5;
    this.glass.y = Cs.omch * 0.5;
    this.glass.root.stop();
    this.glass.updatePos();
  }
  specialMaj() {
    // l'anim dead du bonhomme n'a pas son stop
    if (this.runner.__playing && this.runner.currentFrame >= this.runner.totalFrames) this.runner.stop();
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        this.genElements();
        this.moveElements();
        this.moveGlass();

        for (const mc of this.fList.slice()) {
          mc.vy += 0.4;
          mc.vy *= 0.98;
          mc.y += mc.vy;
          if (mc.y > mc.ty) {
            mc.y = mc.ty;
            mc.x = mc.tx;
            this.fList.splice(this.fList.indexOf(mc), 1);
          }
        }

        if (this.runner.rotation > 0) {
          this.runner.vx *= 0.9;
        } else {
          const m = 5;
          if (this.runner.x < m) {
            this.runner.x = m;
            this.turn();
          }
          if (this.runner.x > Cs.omcw - (m + 28)) {
            this.runner.x = Cs.omcw - (m + 28);
            this.turn();
          }
          if (random(60) === 0) this.turn();
        }

        this.runner.x += this.runner.vx;
        break;
      }
      case 2:
        break;
    }
  }
  turn() {
    this.runner.vx *= -1;
    this.runner.scaleX *= -1;
  }
  genElements() {
    const sp = this.newElement();
    if (random(16) === 0 || this.pression > 16) {
      this.morphToBall(sp);
      this.pression = 0;
    } else {
      this.pression++;
    }
    sp.updatePos();
  }
  newElement() {
    const sp = this.newPhys('mcCouscous');
    sp.x = Cs.omcw * 0.5 + (Math.random() * 2 - 1) * 10;
    sp.y = Cs.omch + Math.random() * 5 - 55;
    const a = (Math.random() * 2 - 1) * 0.4 - 1.57;
    const p = 5 + Math.random() * 10;
    sp.vx = Math.cos(a) * p;
    sp.vy = Math.sin(a) * p;
    sp.vz = (Math.random() * 2 - 1) * p;
    sp.weight = 0.2;
    sp.ray = 4;
    sp.z = 0;
    sp.tm = 2000;
    sp.vr = Math.random() * 5;

    sp.root.rotation = Math.random() * 360;
    sp.root.gotoAndStop(random(2) + 1);
    sp.updatePos();
    this.eList.push(sp);
    return sp;
  }
  morphToBall(el) {
    el.root.gotoAndStop('3');
    el.flGlassUp = false;
    el.flTubeUp = false;
    el.weight = 0.4;
    el.vz = 0;
  }
  moveElements() {
    for (const sp of this.eList.slice()) {
      sp.vz *= 0.96;
      sp.z += sp.vz;

      const prc = Math.min(Math.max(0, 20 + sp.z * 0.4), 80);
      Col.setPercentColor(sp.root, prc * 0.01, 0x479E4B);

      // CHECK GLASS
      if (this.glass.root.rotation < 5 && sp.vy > 0 && sp.flGlassUp != null) {
        const flUp = sp.y < this.glass.y;
        if (!flUp && sp.flGlassUp) {
          const dx = Math.abs(this.glass.x - sp.x);
          if (dx < this.gRay - this.bRay) {
            if (this.glass.root.currentFrame === 5) {
              sp.vy *= -0.8;
              sp.y = this.glass.y;
            } else {
              this.glass.vy += 6;
              this.glass.root.nextFrame();
              sp.tm = 0;
            }
          }
        }
        sp.flGlassUp = flUp;
      }

      // CHECK TUBE
      if (sp.tm > 0 && sp.vy > 0 && sp.flTubeUp != null) {
        const flUp = sp.y < (this.tube.y - this.tubeHeight);
        if (!flUp && sp.flTubeUp) {
          const dx = Math.abs(this.tube.x - sp.x);
          if (dx < (this.tRay - this.bRay) * 1.2) {
            if (this.tubeNum < this.tubeObj) {
              this.tubeNum++;
              const mc = this.tube.gdm.attach('mcCouscous', 1);
              mc.y = -this.tubeHeight;
              mc.vy = sp.vy;
              mc.ty = this.bRay - this.tubeNum * (this.bRay * 2 * 0.85);
              mc.tx = ((this.tubeNum % 2) * 2 - 1) * (this.tRay - this.bRay) * 0.7;
              mc.gotoAndStop(3);
              this.fList.push(mc);
              sp.tm = 0;

              if (this.tubeNum === this.tubeObj) this.setWin(true, 10);
            }
            this.arrow.visible = false;
          } else if (dx < this.tRay + this.bRay) {
            if (sp.vy > 2) sp.vy *= -0.8;
          }
        }
        sp.flTubeUp = flUp;
      }

      // REBOND
      if (sp.flGlassUp != null) {
        if (sp.vy > 2 && this.runner.rotation === 0 && sp.y > this.gl - (this.bRay + 20)
          && Math.abs(this.runner.x - sp.x) < this.bRay * 2) {
          this.runner.gotoAndPlay('dead');
          this.runner.rotation = 0.5;
          sp.y = this.gl - (this.bRay + 20);
          sp.vy *= -0.5;
          sp.vr = (Math.random() * 2 - 1) * 20;
        }

        if (sp.y > this.gl - this.bRay) {
          sp.y = this.gl - this.bRay;
          sp.vy *= -0.5;
          sp.vr = (Math.random() * 2 - 1) * 20;
          if (sp.tm > 20) sp.tm = 10 + Math.random() * 10;
        }
      }

      sp.tm--;
      if (sp.tm < 10) {
        sp.root.scaleX = sp.tm * 0.1;
        sp.root.scaleY = sp.root.scaleX;
      }

      if (sp.x < sp.ray || sp.x > Cs.omcw + sp.ray || sp.y > Cs.omch + sp.ray || sp.tm < 0) {
        this.eList.splice(this.eList.indexOf(sp), 1);
        sp.kill();
      }
    }
  }
  moveGlass() {
    const m = this.getMousePos();
    m.y += 10;
    this.glass.toward(m, 0.4, null);

    let dr = -this.glass.root.rotation;
    if (this.click) {
      dr = 90 - this.glass.root.rotation;

      if (dr < 5 && this.glass.root.currentFrame > 1) {
        this.fallTimer--;
        if (this.fallTimer < 0) {
          const sp = this.newElement();
          sp.x = this.glass.x + this.bRay;
          sp.y = this.glass.y + (this.gRay - this.bRay * 2);
          sp.vx = 0.1 + Math.random() * 0.5;
          sp.vy = 0;
          sp.vz = 0;
          this.morphToBall(sp);
          sp.updatePos();
          this.fallTimer = 8;
          this.glass.root.prevFrame();
        }
      }
    } else {
      this.fallTimer = 0;
    }
    this.glass.root.rotation += dr * 0.3;
  }
}

// ===== Scud (id 46) : détruire les météores avant l'impact =====
export class Scud extends Game {
  static GUN_SIZE = 16;
  static MIS_SPEED = 2;
  static FB_SPEED = 1.5;
  init(dif) {
    this.gameTime = 420;
    super.init(dif);
    this.rot = 0;
    this.fTimer = 30;
    this.intv = 30 - dif * 25;
    if (this.intv < 1) this.intv = 1;
    this.boum = 0.7;
    this.sList = [];
    this.fList = [];
    this.eList = [];
    this.aList = null;
    this.ammo = 8;
    this.attachElements();
    this.displayAmmo();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('scud_bg', 0);
    this.gun = this.bg.gun;
  }
  update() {
    switch (this.step) {
      case 1: {
        // TURN CANON
        const mp = this.getMousePos();
        const dx = mp.x - (this.bg.x + this.gun.x);
        const dy = mp.y - (this.bg.y + this.gun.y);
        this.rot = Num.mm(-3.14, Math.atan2(dy, dx), 0);

        const grot = this.rot / 0.0174;
        this.gun.rotation = (grot === 0) ? ((dx < 0) ? 180 : 0) : grot;

        // SHOOT
        if (this.click && this.ammo > 0) {
          this.step = 2;
          const sp = this.newPhys('mcScud');
          const srot = (this.rot === 0) ? ((dx < 0) ? 180 * 0.0174 : 0) : this.rot;
          const ca = Math.cos(srot);
          const sa = Math.sin(srot);
          sp.x = (this.bg.x + this.gun.x) + ca * Scud.GUN_SIZE;
          sp.y = (this.bg.y + this.gun.y) + sa * Scud.GUN_SIZE;
          sp.vx = ca * Scud.MIS_SPEED;
          sp.vy = sa * Scud.MIS_SPEED;
          sp.d = Math.sqrt(dx * dx + dy * dy) - Scud.GUN_SIZE;
          sp.updatePos();
          sp.root.rotation = srot / 0.0174;
          this.sList.push(sp);
          sp.frict = 1;

          this.ammo--;
          this.displayAmmo();
        }
        break;
      }
      case 2:
        if (!this.click) this.step = 1;
        break;
    }

    // FIREBALL
    this.fTimer--;
    while (this.fTimer < 0) {
      this.fTimer += this.intv;
      this.intv *= 1.2;
      this.addFireBall();
    }

    // UPDATES
    this.updateShots();
    this.updateExplos();
    this.updateFireBalls();
    super.update();
  }
  updateShots() {
    for (const sp of this.sList.slice()) {
      sp.d -= Scud.MIS_SPEED;
      if (sp.d < 0) {
        this.explode(sp.x, sp.y, this.boum);
        sp.kill();
        this.sList.splice(this.sList.indexOf(sp), 1);
      }
    }
  }
  updateExplos() {
    const frict = 0.5;
    for (const sp of this.eList.slice()) {
      sp.vs *= frict;
      sp.root.scaleX += sp.vs;
      sp.root.scaleY = sp.root.scaleX;

      // CHECK COL
      for (const fb of this.fList.slice()) {
        const ray = sp.root.scaleX * 50;
        const dist = sp.getDist(fb);
        if (dist < ray) {
          this.explode(fb.x, fb.y, this.boum * 0.75);
          fb.kill();
          this.fList.splice(this.fList.indexOf(fb), 1);
        }
      }

      // DEATH
      if (sp.vs < 0.001) {
        sp.kill();
        this.eList.splice(this.eList.indexOf(sp), 1);
      }
    }
  }
  updateFireBalls() {
    for (const sp of this.fList.slice()) {
      if (sp.y > Cs.omch - 2) {
        const mc = this.dm.attach('mcScudFire', Game.DP_SPRITE);
        mc.x = sp.x;
        mc.y = Cs.omch;
        sp.kill();
        this.fList.splice(this.fList.indexOf(sp), 1);
        this.setWin(false, 20);
      }
    }
  }
  explode(x, y, vs) {
    const sp = this.newSprite('mcScudExplosion');
    sp.x = x;
    sp.y = y;
    sp.vs = vs;
    sp.updatePos();
    sp.root.scaleX = 0.06;
    sp.root.scaleY = 0.06;
    this.eList.push(sp);
  }
  addFireBall() {
    const sp = this.newPhys('mcFireBall');
    sp.x = Math.random() * Cs.omcw;
    sp.y = -10;

    const p = { x: Math.random() * Cs.omcw, y: Cs.omch * 1.0 };
    const a = sp.getAng(p);

    sp.vx = Math.cos(a) * Scud.FB_SPEED;
    sp.vy = Math.sin(a) * Scud.FB_SPEED;
    sp.frict = 1;
    sp.updatePos();
    sp.root.rotation = a / 0.0174;
    this.fList.push(sp);
  }
  outOfTime() {
    this.setWin(true);
  }
  displayAmmo() {
    if (this.aList != null) while (this.aList.length > 0) {
      const mc = this.aList.pop();
      mc.parent.removeChild(mc);
    }
    this.aList = [];
    for (let i = 0; i < this.ammo; i++) {
      const mc = this.dm.attach('mcScudAmmo', Game.DP_SPRITE2);
      mc.x = (Cs.omcw - (this.ammo * 2 + (this.ammo - 1) * 1)) * 0.5 + i * (2 + 1);
      mc.y = Cs.omch - 4;
      this.aList.push(mc);
    }
  }
}

// ===== FlyEater (id 48) : avaler la mouche =====
export class FlyEater extends Game {
  static SL = 208;
  static POWER_MAX = 14;
  static DODGE_RAY = 80;
  init(dif) {
    this.gameTime = 600 - dif * 200;
    super.init(dif);
    this.xdec = 0;
    this.ydec = 0;
    this.flCharge = false;
    this.flFace = false;
    this.power = 0;
    this.timer = 0;
    this.dodge = dif * 0.2 - 0.1;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('flyEater_bg', 0);

    // SEA
    this.sea = this.dm.attach('mcFlyWater', Game.DP_SPRITE);
    this.sea.y = FlyEater.SL;

    // FISH
    this.fish = this.newPhys('mcFlyFish');
    this.fish.x = 0;
    this.fish.y = FlyEater.SL;
    this.fish.root.gotoAndStop('profil');
    this.fish.updatePos();
    this.fish.frict = 0.94;

    // FLY
    this.fly = this.newPhys('mcBlackFly');
    this.fly.x = Math.random() * Cs.omcw;
    this.fly.y = Math.random() * Cs.omch;
    this.fly.dec = 0;
    this.fly.updatePos();
    this.fly.frict = 0.94;
    this.chooseTrg();

    // BAR
    this.bar = this.dm.attach('mcFlyBar', Game.DP_SPRITE + 1);
    this.bar.x = Cs.omcw * 0.5;
    this.bar.y = Cs.omch - 6;
    this.bar.scaleX = 0;
  }
  update() {
    super.update();

    this.xdec = (this.xdec + 15) % 628;
    this.ydec = (this.xdec + 1.5) % 628;
    this.sea.x = (this.sea.x + (Math.cos(this.xdec / 100) + 0.5)) % 24;
    this.sea.y = FlyEater.SL + Math.sin(this.ydec / 100) * 4;

    this.moveFish();
    this.moveFly();
    switch (this.step) {
      case 1:
        break;
      case 2:
        this.timer--;
        if (this.timer < 0) this.setWin(true, 20);
        break;
    }
  }
  moveFish() {
    const fish = this.fish;
    const sens = fish.vx / Math.abs(fish.vx) || 1;
    let tb = 0.0;

    if (fish.weight == null) {
      const frict = 0.9;
      fish.vx *= frict;
      fish.vy *= frict;
      const p = {
        x: Cs.omcw * 0.5 + Math.cos(this.xdec / 100) * 5,
        y: this.sea.y + 6,
      };
      fish.towardSpeed(p, 0.3, 0.5);

      fish.root.rotation *= 0.5;

      if (!this.flFace) {
        fish.root.scaleX = sens;
        if (Math.abs(fish.x - Cs.omcw * 0.5) < 8) {
          fish.root.gotoAndPlay('profil');
          this.flFace = true;
        }
      }

      if (this.flCharge) {
        this.power = Math.min(this.power + 0.4, FlyEater.POWER_MAX);
        tb = (this.power / FlyEater.POWER_MAX);
        if (!this.click) this.jump();
      } else {
        if (this.click) {
          this.flCharge = true;
          this.power = 0;
        }
      }
    } else {
      // PLONGE
      if (fish.y > this.sea.y && fish.vy > 0) {
        fish.weight = null;
        this.flFace = false;
        fish.root.gotoAndStop('profil');
        // PART
        const max = Math.trunc(6 + fish.vy * 1.5);
        for (let i = 0; i < max; i++) {
          const p = this.newPhys('partBlackWater');
          const a = -Math.random() * 3.14;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const pb = 1 + fish.vy * 0.1;
          const pw = pb + Math.random() * pb;
          p.x = fish.x + ca * 7;
          p.y = this.sea.y + 10;
          p.vx = ca * pw;
          p.vy = sa * pw * 3;
          p.fadeType = 0;
          p.weight = 0.3 + Math.random() * 0.2;
          p.setScale(1 + Math.random() * 1.5);
          p.timer = 10 + random(30);
          p.updatePos();
        }
      }

      // GNAC
      if (this.fly != null && fish.getDist(this.fly) < 18) {
        const mc = this.dm.attach('flyEater_fxCatch', Game.DP_SPRITE);
        mc.x = this.fly.x;
        mc.y = this.fly.y;
        this.fly.kill();
        this.fly = null;
        fish.root.gotoAndPlay('gnac');
        this.step = 2;
        this.timer = 6;
      }

      fish.root.rotation = Math.atan2(fish.vy, fish.vx) / 0.0174 + (-sens + 1) * 0.5 * 180;
      fish.root.scaleX = sens;
    }

    const ds = tb - this.bar.scaleX;
    this.bar.scaleX += ds * 0.5;
  }
  jump() {
    this.flCharge = false;
    this.fish.weight = 0.7;

    this.fish.vx = (this.getMousePos().x - this.fish.x) * 0.13;
    this.fish.vy = -this.power * 1.7;

    this.fish.root.gotoAndPlay('jump');
  }
  moveFly() {
    if (this.fly == null) return;

    this.fly.towardSpeed(this.fly.trg, 0.2, 0.5);

    const lim = 20;
    const frame = 21 - Math.trunc(Num.mm(-lim, this.fly.vx, lim));
    this.fly.root.gotoAndStop(frame);

    if (this.fly.getDist(this.fly.trg) < 16 || Math.random() < 0.02) {
      this.chooseTrg();
    }

    // DODGE
    if (this.dodge < 0 && this.fish.weight == null) return;
    const dist = this.fly.getDist(this.fish);
    if (dist < FlyEater.DODGE_RAY) {
      const d = FlyEater.DODGE_RAY - dist;
      const a = this.fish.getAng(this.fly);
      this.fly.x += Math.cos(a) * this.dodge * d;
      this.fly.y += Math.sin(a) * this.dodge * d;
    }
  }
  chooseTrg() {
    const m = 10;
    this.fly.trg = {
      x: m + Math.random() * (Cs.omcw - 2 * m),
      y: m + Math.random() * (Cs.omch - (50 + this.dif * 100)),
    };
  }
}

// ===== KiwiCut (id 65) : couper tous les kiwis =====
export class KiwiCut extends Game {
  init(dif) {
    this.gameTime = 340 - 100 * dif;
    super.init(dif);
    this.kiwis = [];
    this.timer = 30;
    this.speed = 0.005 + dif * 0.025;
    this.delay = 50 - dif * 34;
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('kiwiCut_bg', 0);

    // KNIFE
    this.knife = this.dm.attach('kiwiCut_knife', 1);
    this.knife.x = 16;
    this.knife.stop();
  }
  specialMaj() {
    // l'anim de coupe revient au repos (stop fla non capturé)
    if (this.knife.__playing && this.knife.currentFrame >= this.knife.totalFrames) this.knife.gotoAndStop(1);
  }
  onClick() {
    this.cut();
  }
  update() {
    if (this.timer-- < 0 && this.gameTime > 100 - this.dif * 70) {
      this.timer = Math.trunc(this.delay + Math.random() * this.delay);
      this.genKiwi();
    }
    this.updateKiwis();
    super.update();
    if (this.gameTime <= 0 && this.kiwis.length === 0) {
      this.setWin(true);
    }
  }
  cut() {
    if (this.knife.currentFrame > 1) return;
    this.knife.gotoAndPlay(2);
    this.fxShake(8);

    for (const mc of this.kiwis.slice()) {
      if (mc.c > 0.7 && mc.c < 0.8) {
        for (let i = 0; i < 2; i++) {
          const sens = i * 2 - 1;
          const p = new Phys(this.dm.attach('KiwiCut_part', 1 + i));
          p.x = mc.x;
          p.y = mc.y;
          p.vx = sens * (0.5 + Math.random() * 3);
          p.vy = -(3 + Math.random() * 6);
          p.vr = (Math.random() * 2 - 1) * 4;
          p.frict = 0.97;
          p.fr = 0.95;
          p.root.gotoAndStop(2 - i);
          p.weight = 0.5;
          p.updatePos();
          p.setScale(mc.scaleX);
        }

        mc.shade.parent.removeChild(mc.shade);
        mc.parent.removeChild(mc);
        this.kiwis.splice(this.kiwis.indexOf(mc), 1);

        this.dm.over(this.knife);
      }
    }
  }
  genKiwi() {
    const mc = this.dm.attach('kiwiCut_kiwi', 2);
    mc.c = 0;
    mc.zz = -(60 + Math.random() * 80);
    mc.vz = 0;
    mc.x = -100;
    mc.cs = 0.9 + Math.random() * 0.2;

    mc.shade = this.dm.attach('kiwiCut_shade', 0);
    mc.shade.x = -100;

    this.kiwis.push(mc);
  }
  updateKiwis() {
    for (const mc of this.kiwis.slice()) {
      mc.c = Math.min(mc.c + this.speed * mc.cs, 1);
      const c = Math.pow(mc.c, 2);
      const sc = 0.6 + c * 0.8;

      const ray = 40 * sc;

      mc.vz += 0.5;
      mc.zz += mc.vz;
      if (mc.zz > -ray) {
        mc.zz = -ray;
        mc.vz *= -1;
      }

      mc.x = -40 + 540 * c;
      mc.y = 280 + 160 * c;
      mc.scaleX = mc.scaleY = sc;

      mc.shade.x = mc.x;
      mc.shade.y = mc.y;
      mc.shade.scaleX = mc.shade.scaleY = sc;

      mc.y += mc.zz * sc;

      if (mc.c === 1) {
        mc.shade.parent.removeChild(mc.shade);
        mc.parent.removeChild(mc);
        this.kiwis.splice(this.kiwis.indexOf(mc), 1);
        this.setWin(false);
      }
    }
  }
  outOfTime() {}
}

// ===== Spot (id 72) : rejoindre la bouche d'égout =====
export class Spot extends Game {
  static BX = 75;
  static EX = 416;
  static EY = 88;
  static DY = 80;
  init(dif) {
    this.gameTime = 600 - 100 * dif;
    super.init(dif);

    this.spotMax = 1 + Math.trunc(dif * 10);
    this.totalSpeed = (0.5 + dif * 0.5) * this.spotMax;
    this.ray = 20;

    this.walk = 0;
    this.ox = 50;
    this.oy = 50;
    this.freeze = 0;
    this.flMove = false;
    this.jutsu = null;

    this.attachElements();
    this.box.scaleX = this.box.scaleY = 4;
  }
  attachElements() {
    this.bg = this.dm.attach('spot_bg', 0);

    // NINJA
    this.ninja = this.dm.attach('spot_ninja', 1);
    this.ninja.stop();
    this.ninja.y = Spot.DY;
    this.ninja.x = 50;
    this.ninja.frame = 0;
    this.ninja.gotoAndStop('jutsu');

    // SPOTS (calque additif approximé)
    const light = this.dm.empty(3);
    light.blendMode = 'add';
    light.alpha = 0.5;
    const mc = new DepthManager(light).empty(0);
    const ldm = new DepthManager(mc);

    let rep = [0.0];
    const max = Math.min(1 / (this.spotMax * 0.66), 1);
    const min = Math.min(1 / (this.spotMax * 3), 1);
    let guard = 0;
    while (true) {
      rep = getRandRep(this.spotMax);
      let flBreak = true;
      for (const c of rep) {
        if (c > max || c < min) flBreak = false;
      }
      if (flBreak || ++guard > 3000) break;
    }

    this.spots = [];
    for (const c of rep) {
      const sp = new Phys(ldm.attach('spot_spot', 0));
      this.ray = 15;
      sp.x = Spot.BX + this.ray + Math.random() * (Spot.EX - (Spot.BX + this.ray * 2));
      sp.y = this.ray + Math.random() * (Spot.EY - this.ray * 2);
      const a = 0.77 + random(4) * 1.57 + (Math.random() * 2 - 1) * 0.3;
      const speed = this.totalSpeed * c;
      sp.vx = Math.cos(a) * speed;
      sp.vy = Math.sin(a) * speed;
      this.spots.push(sp);
    }
  }
  // les anims win/lost n'ont pas leur stop
  specialMaj() {
    const r = this.ninja;
    if (!r.__playing) return;
    const lim = this.step === 6 ? r.totalFrames
      : (this.step === 5 ? r.resolveFrame('win') - 1 : 0);
    if (lim && r.currentFrame >= lim) r.stop();
  }
  update() {
    if (this.jutsu) {
      this.jutsu = false;
      const smc = this.ninja.smc;
      if (smc) smc.gotoAndStop(random(smc.totalFrames) + 1);
    }

    const mp = this.getMousePos();
    const dx = mp.x - this.ox;
    const dy = mp.y - this.oy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    this.ox = mp.x;
    this.oy = mp.y;

    this.walk += dist * 0.15;

    switch (this.step) {
      case 1: // START
        if (this.walk > 0) {
          this.ninja.gotoAndStop('walk');
          this.step = 2;
        }
        this.updateSpots();
        break;
      case 2: // WALK
        if (this.walk < 0) this.freeze++;
        else this.freeze = 0;

        while (this.walk > 0) {
          this.walk--;
          this.ninja.nextFrame();
          if (this.ninja.currentFrame === 30) this.ninja.gotoAndStop('walk');
          this.ninja.x++;
          this.box.x = (50 - this.ninja.x) * 4;
          this.flMove = true;
        }

        if (this.ninja.x > Spot.EX - 10) {
          this.ninja.x = Spot.EX;
          this.ninja.gotoAndPlay('win');
          this.step = 6;
          this.setWin(true, 20);
        }

        if (this.freeze === 3 && this.flMove) {
          this.step = 3;
          this.ninja.gotoAndPlay('jutsu');
          this.freeze = 0;
        }
        this.updateSpots();
        break;
      case 3: // JUTSU
        if (this.freeze++ > 6) {
          this.step = 4;
          this.ninja.gotoAndStop('object');
          this.jutsu = true;
          this.fxPouf();
        }
        this.updateSpots();
        break;
      case 4:
        if (dist > 0.5) {
          this.ninja.gotoAndStop('walk');
          this.step = 2;
          this.fxPouf();
          this.walk = -1;
          this.flMove = false;
        }
        this.updateSpots();
        break;
      case 5:
        this.focusSpots();
        break;
      case 6:
        this.updateSpots();
        break;
    }

    super.update();

    for (const sp of this.spots) {
      sp.recalPos(2);
    }
  }
  updateSpots() {
    for (const sp of this.spots) {
      if (sp.x < Spot.BX + this.ray || sp.x > Spot.EX - this.ray) {
        sp.x = Num.mm(Spot.BX + this.ray, sp.x, Spot.EX - this.ray);
        sp.vx *= -1;
      }
      if (sp.y < this.ray || sp.y > Spot.EY - this.ray) {
        sp.y = Num.mm(this.ray, sp.y, Spot.EY - this.ray);
        sp.vy *= -1;
      }
      if (this.step !== 4 && this.step !== 6) {
        const dx = sp.x - this.ninja.x;
        const dy = sp.y - (this.ninja.y - 9);
        if (Math.sqrt(dx * dx + dy * dy) < this.ray + 6) {
          this.step = 5;
          this.ninja.gotoAndPlay('lost');
          this.setWin(false, 40);
        }
      }
    }
  }
  focusSpots() {
    for (const sp of this.spots) {
      const dx = this.ninja.x - sp.x;
      const dy = (this.ninja.y - 5) - sp.y;
      const a = Math.atan2(dy, dx);
      sp.frict = 0.9;
      const acc = 0.5;
      sp.vx += Math.cos(a) * acc;
      sp.vy += Math.sin(a) * acc;
    }
  }
  fxPouf() {
    for (let i = 0; i < 12; i++) {
      const sp = new Phys(this.dm.attach('spot_smoke', 2));
      sp.vx = Math.random() * 2 - 1;
      sp.x = this.ninja.x + sp.vx * 5;
      sp.y = this.ninja.y - Math.random() * 18;
      sp.weight = -(Math.random() * 0.1);
      sp.root.gotoAndPlay(random(5) + 1);
      sp.timer = sp.root.totalFrames + 6;
      sp.fadeType = -1;
    }
  }
}
