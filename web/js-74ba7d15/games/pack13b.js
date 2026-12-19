// Pack 13b — les trois derniers mini-jeux : Noe (atlas_games13, tiré de
// white.swf), Toupie (atlas_games11 + atlas_games12) et Wheel (atlas_games11).
// PORTÉ PAR OPUS 5 — à revérifier par Fable 5.
//
// Notes d'adaptation :
//  - Noe n'utilise PAS physaxe : tout le code phx.* y est commenté dans la
//    source (Noe.hx l.53-58 et l.105-112), le jeu tourne sur com/Phys.hx ;
//  - le MOUSE_DOWN posé sur chaque animal devient un hit-test sur sa boite ;
//  - le hitTestPoint(shapeFlag=true) sur la piste de Toupie devient un test
//    alpha du rendu (clipAlphaAt) ; la piste est rendue en atlas séparé au
//    zoom 1 (au zoom 2 elle pèserait 45 Mpx à elle seule) ;
//  - le masque circulaire de mcBigWheel (Wheel), aplati par le pipeline, est
//    rejoué par un clip circulaire (maskCtl).
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, SP, DepthManager, clipAlphaAt } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';
import { maskCtl } from './pack13.js';

// ===== Noe (id 85) : envoyer les animaux sur l'arche avant la noyade =====
export class Noe extends Game {
  init(dif) {
    this.LIMIT = 246;
    this.WATER = 390;
    this.gameTime = 400;
    this.acycle = 60;
    this.aspeed = 1.0 + dif;
    this.animalCycles = 0;
    super.init(dif);
    this.reserved = false;
    this.f = (random(2) === 0 ? -1 : 1) * 1.2;
    this.clouds = [];
    this.waves = [];
    this.animals = [];
    this.parts = [];
    this.target = null;
    this.attachElements();
    this.step = 1;
  }

  attachElements() {
    this.bg = this.dm.attach('mcNoeBg', 0);

    const c = random(6) + 1;
    for (let i = 0; i < c; i++) {
      const scale = 10 + random(40);
      const cloud = this.dm.attach('mcNoeCloud', 0);
      cloud.y = 30 + random(Math.trunc(Cs.mch - 80));
      cloud.x = random(Math.trunc(Cs.mcw));
      cloud.scaleY = scale * 0.01;
      cloud.scaleX = 1 - scale * 0.01;
      const speed = (this.f * scale / 100);
      cloud.speed = speed;
      cloud.alpha = 1 - (0.5 - speed);
      this.clouds.push(cloud);
    }

    for (let i = 0; i < 4; i++) {
      const fw = this.dm.attach('mcNoefw', 1);
      fw.x = 200;
      fw.y = 409;
      fw.i = random(100);
      fw.alpha = fw.i * 0.01;
      this.waves.push(fw);
    }

    const clif = this.dm.attach('mcNoeCliff', 1);
    clif.x = 320;
    clif.y = 294;

    const arche = this.dm.attach('mcNoeArche', 3);
    this.arche = arche;
    arche.x = 124;
    arche.y = 365;
    arche.i = random(100);
    const w = arche.mid.width;
    arche.mid.scaleX = Math.min(1, 1 - this.dif * 0.8);
    arche.head.x -= w - arche.mid.width;
    this.archeX1 = arche.x + arche.mid.x;
    this.archeX2 = arche.x + arche.head.x;

    const archeY = arche.y;
    this.archR = {
      x: arche.x - 119 + Math.abs(arche.mid.x - arche.tail.x),
      y: archeY,
      w: arche.mid.width + 10,
      h: 20,
    };
    this.archR.right = this.archR.x + this.archR.w;
    arche.items = [];

    this.line = this.dm.empty(2);

    for (let i = 0; i < 5; i++) {
      const fw = this.dm.attach('mcNoefw', 4);
      fw.x = 200;
      fw.y = 409;
      fw.i = random(100);
      fw.alpha = fw.i * 0.01;
      this.waves.push(fw);
    }
  }

  // le MOUSE_DOWN posé sur chaque animal devient un hit-test sur sa boite
  onClick() {
    const mp = this.getMousePos();
    for (const s of this.animals) {
      const w = s.root.width, h = s.root.height;
      if (mp.x > s.x - w * 0.5 && mp.x < s.x + w * 0.5 && mp.y > s.y - h && mp.y < s.y + 4) {
        this.onPress(s);
        return;
      }
    }
  }

  update() {
    super.update();

    for (const part of this.parts) part.update();

    for (const s of this.animals.slice()) {
      // bye bye l'animal
      if (s.y > Cs.mch + 50) {
        s.kill();
        if (s.root.parent != null) s.root.parent.removeChild(s.root);
        this.remove(this.animals, s);
        this.setWin(false, 20);
        continue;
      }

      // Hop on essaie de balancer comme on peut l'animal
      if (!s.flFree) {
        if (this.click) {
          const mp = this.getMousePos();
          this.line.graphics.clear();
          this.getMc(s.root, 'ring').visible = true;
          const dist = s.getDist(mp);
          const max = 10;
          const c = (dist - max) / max;
          const a = s.getAng(mp);
          const p = 1;
          s.wvx = Math.cos(a) * p * c;
          s.wvy = Math.sin(a) * p * c;
          this.line.graphics.lineStyle(1, 0xFFFFFF, 0.7);
          this.line.graphics.moveTo(mp.x, mp.y);
          this.line.graphics.lineTo(s.x, s.y - s.root.height / 2);
        }
        s.update();
        continue;
      }

      // Flying...
      if (s.sent) {
        if (!s.doneWith) {
          this.line.graphics.clear();
          this.reserved = false;
          s.doneWith = true;
        }
        this.getMc(s.root, 'ring').visible = false;

        const smc = this.getSmc(s.root);
        if (smc.currentFrame !== 2) smc.gotoAndStop(2);
        const rect = { x: s.root.x - 23, y: s.root.y, w: s.baseW };
        rect.right = rect.x + rect.w;
        if (rect.y >= this.archR.y && rect.x > this.archR.x && rect.right < this.archR.right) {
          s.vx = 0;
          s.vy = 0;
          s.weight = 0;
          s.vr = 0;
          s.baseR = s.root.rotation;
          smc.gotoAndStop(1);
          this.arche.items.push(s);
          this.arche.y += 1;
          this.remove(this.animals, s);
          continue;
        }
      }

      if (s.sent) {
        s.update();
        continue;
      }

      s.x -= this.aspeed;
      s.count += Math.trunc(this.aspeed);
      if (s.count % 2 === 0)
        this.getSmc(s.root).gotoAndStop(this.getSmc(s.root).currentFrame === 1 ? 2 : 1);

      // l'animal tombe !
      if (s.x < this.LIMIT && !s.falling) {
        s.weight = s.root.currentFrame / 10;
        s.vr = -2;
        s.falling = true;
      }

      // Un animal à l'eau !
      if (s.falling && s.y > this.WATER) {
        s.vr = 0;
        const part = this.dm.attach('mcNoeSplash', 4);
        part.gotoAndStop(random(part.totalFrames) + 1);
        const p = new Phys(part);
        p.y = this.WATER + 7;
        p.x = s.x + (random(2) === 0 ? random(s.root.currentFrame) : -random(s.root.currentFrame));
        p.timer = 20;
        p.scale = (100 * s.root.currentFrame) * 0.01;
        p.fadeType = 0;
        this.parts.push(p);
      }
      s.update();
    }

    // Les jolis nuages dans le ciel
    for (const c of this.clouds) c.x += c.speed;

    // les jolies vagues
    for (const fw of this.waves) {
      fw.i += 0.05;
      fw.rotation = 1.5 * Math.sin(fw.i);
    }

    // Arche et animaux sur l'arche
    this.arche.i += 0.03;
    this.arche.rotation = 1 * Math.sin(this.arche.i);
    for (const i of this.arche.items) {
      this.getSmc(i.root).gotoAndStop(1);
      if (i.y < this.arche.y + i.root.height - 20) i.y += 3;
      else this.getSmc(i.root).gotoAndStop(3);
      i.root.rotation = this.arche.rotation + i.baseR;
    }

    switch (this.step) {
      case 1:
        // Spawn animaux
        if (this.animalCycles-- <= 0) {
          const a = this.dm.attach('mcNoeAnimals', 2);
          a.gotoAndStop(random(a.totalFrames) + 1);
          this.getSmc(a).gotoAndStop(1);
          a.x = Cs.mcw + a.width * 1.5;
          a.y = 270;
          const s = new Phys(a);
          s.updatePos();
          s.baseW = a.width - 10;
          s.flFree = true;
          s.sent = false;
          s.count = 0;
          s.doneWith = false;
          s.falling = false;
          s.wvx = 0;
          s.wvy = 0;
          s.baseR = 0;
          a.ring.visible = false;
          this.animals.push(s);
          this.animalCycles = this.acycle;
        }
        break;
    }

    if (this.target != null && !this.click) {
      this.onRelease(this.target);
      this.target = null;
    }
  }

  remove(arr, o) {
    const i = arr.indexOf(o);
    if (i >= 0) arr.splice(i, 1);
  }

  onPress(p) {
    if (this.reserved) return;
    if (!p.flFree) return;
    if (p.sent) return;
    if (p.falling) return;
    p.flFree = false;
    p.vx = 0;
    p.vy = 0;
    this.getSmc(p.root).gotoAndStop(1);
    this.target = p;
    this.reserved = true;
  }

  onRelease(p) {
    // un tir vers le bas ou vers la droite est annulé : l'arche est en haut
    // à gauche, seules les vitesses négatives envoient l'animal dessus
    if (p.wvx >= 0 || p.wvy >= 0) {
      this.line.graphics.clear();
      this.reserved = false;
      p.doneWith = false;
      p.flFree = true;
      this.getMc(p.root, 'ring').visible = false;
      return;
    }
    p.sent = true;
    p.flFree = true;
    p.vx = p.wvx;
    p.vy = p.wvy;
    p.weight = -p.wvy / 20;
  }

  outOfTime() {
    this.setWin(true);
  }
}

// ===== Toupie (id 43) : mener la toupie au bout de la piste =====
export class Toupie extends Game {
  init(dif) {
    this.gameTime = 600 - dif * 100;
    this.trackId = Math.round(dif * 3);
    this.gameTime += this.trackId * 50;
    this.index = 0;
    this.sc = 0;
    super.init(dif);
    this.attachElements();
    this.zoomOld();
  }

  attachElements() {
    this.bg = this.dm.attach('toupie_bg', 0);

    // GROUND
    this.ground = this.dm.attach('mcToupieGround', Game.DP_SPRITE);

    // TRACK
    const track = this.dm.empty(Game.DP_SPRITE);
    this.track = track;
    track.x = Cs.omcw * 0.5;
    track.y = Cs.omch * 0.5;
    this.tdm = new DepthManager(track);

    // COL
    track.col = this.tdm.attach('mcToupieTrack', 1);
    track.col.gotoAndStop(this.trackId + 1);
    // SHADE
    this.shade = this.tdm.attach('mcToupieShade', 1);

    // TOUPIE
    this.toupie = this.tdm.attach('mcToupie', 1);
    this.toupie.vx = 0;
    this.toupie.vy = 0;

    // CP : les trois points de passage sont des placements nommés $m0..$m2
    this.cList = [];
    for (let i = 0; i < 3; i++) {
      const mc = track.col['$m' + i];
      if (mc) {
        mc.visible = false;
        this.cList.push(mc);
      }
    }
  }

  update() {
    const track = this.track, toupie = this.toupie;
    switch (this.step) {
      case 1: {
        // START COEF
        this.sc = Math.min((this.sc + 0.05), 1);

        // TOUPIE
        const dx = (track.mouseX - toupie.x);
        const dy = (track.mouseY - toupie.y);
        const lim = 0.15;
        toupie.vx += Num.mm(-lim, dx * 0.0007, lim) * this.sc;
        toupie.vy += Num.mm(-lim, dy * 0.0007, lim) * this.sc;

        toupie.x += toupie.vx;
        toupie.y += toupie.vy;

        if (toupie.base) toupie.base.rotation = Math.random() * 360;

        // la piste est testée sur l'alpha de son rendu : toupie et piste
        // sont toutes deux dans `track`, les coordonnées sont donc déjà
        // locales à la piste (elle est en 0,0 dans track).
        if (!clipAlphaAt(track.col, toupie.x, toupie.y)) this.fall();

        // INDEX
        const p = this.cList[this.index];
        if (p != null) {
          if (this.index < 2) {
            const ddx = p.x - toupie.x;
            const ddy = p.y - toupie.y;
            const dist = Math.sqrt(ddx * ddx + ddy * ddy);
            if (dist < 100) this.index++;
          } else if (toupie.y < p.y) {
            this.setWin(true, 10);
          }
        }

        // SHADE
        this.shade.x = toupie.x + 4;
        this.shade.y = toupie.y + 4;
        break;
      }
      case 2: {
        const frict = 0.95;
        toupie.vx *= frict;
        toupie.vy *= frict;
        toupie.scaleX *= frict;
        toupie.scaleY = toupie.scaleX;
        this.timer--;
        if (this.timer < 0) this.setWin(false, 25);
        break;
      }
    }

    // TOUPIE
    const frict = 0.98;
    toupie.vx *= frict;
    toupie.vy *= frict;
    toupie.x += toupie.vx;
    toupie.y += toupie.vy;

    track.x = Cs.omcw * 0.5 - toupie.x;
    track.y = Cs.omch * 0.5 - toupie.y;

    // GROUND
    this.ground.x = (1000 + track.x * 0.5) % 40;
    this.ground.y = (1000 + track.y * 0.5) % 40;

    super.update();
  }

  fall() {
    this.step = 2;
    this.timer = 5;
    const a = 3.14 + Math.atan2(this.toupie.vy, this.toupie.vx);
    this.toupie.rotation = a / 0.0174;
    this.toupie.gotoAndPlay('fall');
    if (this.shade.parent) this.shade.parent.removeChild(this.shade);
    this.tdm.over(this.track.col);
  }
}

// ===== Wheel (id 53) : aligner les anneaux de l'image =====
export class Wheel extends Game {
  init(dif) {
    this.gameTime = 300;
    super.init(dif);
    this.attachElements();
    this.zoomOld();
  }

  attachElements() {
    this.bg = this.dm.attach('wheel_bg', 0);
    this.wList = [];
    const img = random(4);

    const max = 3 + Math.floor(this.dif * 4);
    let prec = 0;

    for (let i = 0; i < max; i++) {
      const mc = this.dm.attach('mcBigWheel', Game.DP_SPRITE);
      mc.x = Cs.omcw * 0.5;
      mc.y = Cs.omch * 0.5;
      // le masque circulaire du symbole, rejoué en clip (cf. maskCtl)
      mc.mask_ = maskCtl(mc, 'circle');
      const scale = (1 - (i / max));
      mc.mask_.scaleX = scale;
      mc.mask_.scaleY = scale;
      mc.gotoAndStop(img + 1);

      let rot = 0;
      // tirage jusqu'à obtenir un écart d'au moins 30° avec l'anneau précédent
      for (let guard = 0; guard < 1000; guard++) {
        rot = Math.random() * 360;
        const dr = Num.hMod(rot - prec, 180);
        if (Math.abs(dr) > 30) break;
      }
      mc.rotation = rot;
      prec = rot;
      this.wList.push(mc);

      Filt.glow(mc, 2, 1, 0, true);
    }
    this.current = max - 1;
  }

  update() {
    switch (this.step) {
      case 1:
        this.moveWheel();
        break;
      case 2: {
        const mc = this.wList[0];
        const dr = 0 - mc.rotation;
        const lim = 5;
        this.vitr += Num.mm(-lim, dr * 0.15, lim);
        this.vitr *= 0.94;
        mc.rotation += this.vitr;
        this.timer--;
        if (this.timer < 0) {
          this.timeProof = false;
          this.setWin(true, 10);
        }
        break;
      }
    }
    super.update();
  }

  moveWheel() {
    const mc = this.wList[this.current - 1];
    const rot = (this.getMousePos().x / Cs.omcw) * 500;

    if (mc != null) {
      const r = mc.rotation;
      let dr = rot - r;
      while (dr > 180) dr -= 360;
      while (dr < -180) dr += 360;

      if (Math.abs(dr) < 1.3) {
        new FxFlash(mc);
        this.current--;
        if (this.current === 0) this.victory();
      }
    }

    for (let i = this.current; i < this.wList.length; i++)
      this.wList[i].rotation = rot;
  }

  victory() {
    this.timeProof = true;
    this.step = 2;
    this.timer = 25;
    this.vitr = 0;
    while (this.wList.length > 1) {
      const mc = this.wList.pop();
      if (mc.parent) mc.parent.removeChild(mc);
    }
  }
}
