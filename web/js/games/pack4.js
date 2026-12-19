// Pack 4 — portages ligne à ligne de Pixiz, Orbital, Interwheel et XRay
// (atlas_games5 pour bumdum, games3 étendu pour interwheel, white pour xray).
// Notes d'adaptation :
//  - le clic sur un lanceur d'Orbital (MOUSE_DOWN par clip) devient un
//    hit-test angulaire autour de la planète ;
//  - le carrelage d'Interwheel (BitmapData.draw) devient 100 clips tuile
//    figés sur une frame aléatoire ;
//  - les anims sans stop() de timeline (réarmement du lanceur, « grab » du
//    blob, splurch de l'oeil, onde/blink de Pixiz) sont bornées à la main.
import { Game, Cs, Num, random, Phys, Sprite } from '../game.js';
import { Clip, Stage, DepthManager } from '../engine.js';
import { Col, Filt, FxFlash } from '../lib.js';

// ===== com/WGeom.hx (partiel : trigonométrie en degrés) =====
export const WGeom = {
  D2R: 0.0174,
  degrees(rad) { return rad / Math.PI * 180; },
  cos(a) { return Math.cos(a * WGeom.D2R); },
  sin(a) { return Math.sin(a * WGeom.D2R); },
  angle360(a) {
    if (a < 0) return 360 - a;
    if (a > 360) return a - 360;
    return a;
  },
  clockWiseAtan2(y, x) {
    return WGeom.angle360(360 + WGeom.degrees(Math.atan2(y, x)) + 90);
  },
  clockWiseAngle(a) {
    if (a >= 0) return a === 360 ? 0 : a;
    return 360 + a;
  },
};

// ===== Pixiz (id 17) : ramasser les billes de la bonne couleur =====
export class Pixiz extends Game {
  static COLORS = [
    [0xEC0202, 0xFC61AE, 0x980A0A],
    [0xEECC44, 0xF4FDA4, 0xFF9900],
    [0xAAEF65, 0x2E8118, 0x3CA321],
    [0x3D84ED, 0x85CCFA, 0x5C16C7],
  ];
  init(dif) {
    this.gameTime = 520 - 100 * dif;
    super.init(dif);
    this.ballScore = 0;
    this.ballMax = 8;
    this.colorMax = 1;
    if (dif > 0.1) this.colorMax++;
    if (dif > 0.35) this.colorMax++;
    if (dif > 0.7) this.colorMax++;
    if (dif > 0.9) this.ballMax++;
    if (dif > 1) this.ballMax++;
    this.ballMax -= this.colorMax;

    this.currentId = 0;
    this.glowTimer = 0;
    this.flyDec = 0;
    this.flh = null;
    this.once = [];
    this.attachElements();
    this.colorPix(this.currentId);
  }
  attachElements() {
    this.bg = this.dm.attach('pixiz_bg', 0);

    // PIX
    this.pix = this.newPhys('Pixiz_faerie');
    this.pix.x = Cs.mcw * 0.5;
    this.pix.y = Cs.mch * 0.5;
    this.pix.a = 0;
    this.pix.frict = 0.7;
    this.pix.updatePos();
    this.pix.setScale(1.2);

    this.wingDecal = 0;
    this.yInc = 0;
    this.xInc = 0;
    this.particulator = 0;

    this.faerie = this.pix.root;
    this.faerie.gotoAndStop(1);        // stop de la timeline fla non capturé
    this.faerie.body.stop();

    this.caps = [];
    const ma = 20;
    for (let cid = 0; cid < this.colorMax; cid++) {
      for (let i = 0; i < this.ballMax; i++) {
        let x = 0, y = 0;
        while (true) {
          x = ma + Math.random() * (Cs.mcw - 2 * ma);
          y = ma + Math.random() * (Cs.mch - 2 * ma);
          const dx = Cs.mcw * 0.5 - x;
          const dy = Cs.mch * 0.5 - y;
          let flBreak = Math.sqrt(dx * dx + dy * dy) > 80;
          if (flBreak) {
            for (const cap of this.caps) {
              const cdx = cap.x - x, cdy = cap.y - y;
              if (Math.sqrt(cdx * cdx + cdy * cdy) < 30) { flBreak = false; break; }
            }
          }
          if (flBreak) break;
        }
        const mc = this.dm.attach('pixiz_caps', Game.DP_SPRITE);
        mc.x = x;
        mc.y = y;
        mc.by = y;
        mc.cid = cid;
        mc.dec = random(628);
        Col.setColor(mc.smc, Pixiz.COLORS[cid][0]);
        this.caps.push(mc);
      }
    }
  }
  specialMaj() {
    for (let i = this.once.length - 1; i >= 0; i--) {
      const mc = this.once[i];
      if (mc.currentFrame >= mc.totalFrames) {
        if (mc.parent) mc.parent.removeChild(mc);
        this.once.splice(i, 1);
      }
    }
  }
  update() {
    switch (this.step) {
      case 1: {   // CLICK (approche de la souris)
        const mp = this.getMousePos();
        const dx = mp.x - this.pix.x;
        const dy = mp.y - this.pix.y;
        if (Math.sqrt(dx * dx + dy * dy) < 30) this.step++;
        break;
      }
      case 2:     // MOVE
        this.movePix();
        this.checkCols();
        break;
      case 3:     // DESTRUCT
        break;
    }

    // GLOW
    if (this.glowTimer-- <= 0) {
      this.glowTimer = 30;
      for (const mc of this.blink) {
        const b = new Clip(Stage.lib, 'pixiz_blink');
        mc.addChild(b);
        this.once.push(b);
      }
    }

    // FLH
    this.flashPix();

    super.update();
  }
  flashPix() {
    if (this.pix == null) return;
    let cg = 1.0;
    if (this.flh != null) {
      cg += (this.flh / 100) * 2;
      let prc = this.flh;
      this.flh *= 0.9;
      if (this.flh < 1) {
        this.flh = null;
        prc = 0;
      }
      Col.setPercentColor(this.pix.root, prc * 0.01, 0xFFFFFF);
    }
    this.pix.root.filters = [];
    Filt.glow(this.pix.root, 2, 4 * cg, 0xFFFFFF);
    Filt.glow(this.pix.root, 10, 1 * cg, 0xFFFFFF);
  }
  movePix() {
    if (this.pix == null) return;
    const pix = this.pix, faerie = this.faerie;
    const mp = this.getMousePos();
    const dx = mp.x - pix.x;
    const dy = mp.y - pix.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ta = Math.atan2(dy, dx);
    const da = Num.hMod(ta - pix.a, 3.14);
    const lim = 0.6;
    pix.a += Num.mm(-lim, da * 0.3, lim);

    const acc = Math.min(dist / 80, 1) * 6;
    pix.vx += Math.cos(pix.a) * acc;
    pix.vy += Math.sin(pix.a) * acc;

    // FX
    this.particulator += Math.sqrt(pix.vx * pix.vx + pix.vy * pix.vy);
    const plim = 3;
    while (this.particulator > plim) {
      this.particulator -= plim;
      this.fxTwinkle();
    }

    // GFX
    const ddy = Num.mm(0, 0.5 + pix.y * 0.15, 1) - this.yInc;
    this.yInc += ddy * 0.2;

    let xi = this.xInc;
    let yi = this.yInc;
    const a = ta;
    yi = (1 + Math.sin(a)) * 0.5;
    xi = Math.cos(a) * 2;

    // BODY
    faerie.body.gotoAndStop(1 + Math.floor(yi * 40));

    // AILE HAUTEUR
    faerie.w0.w.w.scaleY = 1 - 0.8 * yi;
    faerie.w1.w.w.scaleY = 1 - 0.8 * yi;

    // BATTEMENT
    this.wingDecal = (this.wingDecal + (80 - pix.vy * 16)) % 628;
    const sup = Math.cos(this.wingDecal / 100) * 45 * (1 - yi) + 75 * yi;
    faerie.w0.w.w.scaleX = faerie.w1.w.scaleX = (50 + sup) * 0.01;
    faerie.w0.w.rotation = (Math.cos(this.wingDecal / 100) * 70) * yi;
    faerie.w1.w.rotation = (Math.cos(this.wingDecal / 100) * 70) * yi;

    // DECALAGE
    const ddx = pix.vx - xi;
    xi += ddx * 0.2;
    const mod1 = xi * 12;
    const mod2 = -xi * 50;
    if (pix.vx > 0) {
      faerie.w0.scaleX = 1 + mod1 / 100;
      faerie.w1.scaleX = 1 + mod2 / 100;
    } else {
      faerie.w0.scaleX = 1 - mod2 / 100;
      faerie.w1.scaleX = 1 - mod1 / 100;
    }

    // PENCHE
    pix.root.rotation = xi * 12;
    faerie.body.rotation = xi * 5;
  }
  colorPix(cid) {
    const col = Pixiz.COLORS[cid];
    const faerie = this.faerie;
    Col.setColor(faerie.w0.w, col[0]);
    Col.setColor(faerie.w1.w, col[0]);
    Col.setColor(faerie.body.tete.kami, col[1]);
    Col.setColor(faerie.body.epaule.m, col[2]);
    Col.setColor(faerie.body.corps.m, col[2]);

    this.blink = [];
    for (const mc of this.caps) if (mc.cid === this.currentId) this.blink.push(mc);
  }
  checkCols() {
    this.flyDec = (this.flyDec + 23) % 628;
    for (const mc of this.caps.slice()) {
      // DEC
      const d = (this.flyDec + mc.dec) % 628;
      mc.y = mc.by + Math.cos(d * 0.01) * 3;

      // COLS
      const dx = mc.x - this.pix.x;
      const dy = mc.y - this.pix.y;
      const flOk = mc.cid === this.currentId;
      if (Math.sqrt(dx * dx + dy * dy) < (flOk ? 26 : 20)) {
        if (flOk) {
          const ec = 10;
          for (let i = 0; i < 16; i++) {
            const p = this.newPhys('pixiz_vanish');
            p.x = mc.x + (Math.random() * 2 - 1) * ec;
            p.y = mc.y + (Math.random() * 2 - 1) * ec;
            p.sleep = random(20);
            p.root.visible = false;
            p.root.stop();
            p.weight = -(0.1 + Math.random() * 0.1);
            p.root.blendMode = 'add';
            p.root.alpha = 0.5;
            p.timer = 18;
            Col.setPercentColor(p.root, 0.5 + Math.random() * 0.5, Pixiz.COLORS[mc.cid][0]);
          }

          mc.parent.removeChild(mc);
          this.caps.splice(this.caps.indexOf(mc), 1);

          this.ballScore++;
          if (this.ballScore === this.ballMax) {
            this.currentId++;
            this.fxColorOk();
            if (this.currentId === this.colorMax) {
              this.setWin(true, 10);
              this.step = 3;
            } else {
              this.ballScore = 0;
              this.colorPix(this.currentId);
            }
          }
        } else {
          this.setWin(false, 30);
          this.fxEnd(mc);
          this.pix.kill();
          mc.parent.removeChild(mc);
          this.caps.splice(this.caps.indexOf(mc), 1);
          this.pix = null;
          this.step = 3;
          return;
        }
      }
    }
  }
  // FX
  fxTwinkle() {
    const ec = 6;
    const c = 0.1 + Math.random() * 0.4;
    const p = this.newPhys('pixiz_twinkle');
    p.x = this.pix.x + (Math.random() * 2 - 1) * ec;
    p.y = this.pix.y + (Math.random() * 2 - 1) * ec;
    p.root.gotoAndPlay(random(10) + 1);
    p.vx = this.pix.vx * c;
    p.vy = this.pix.vy * c;
    p.weight = 0.05 + Math.random() * 0.1;
    p.timer = 16 + random(10);
    p.setScale(0.3 + Math.random() * 0.5);
    return p;
  }
  fxEnd(mc) {
    // BOOM
    const max = 8;
    for (let i = 0; i < max; i++) {
      const c = i / max;
      const ec = c * 20;
      const sp = new Phys(this.dm.attach('pixiz_explosion', Game.DP_PART));
      sp.setScale(1 - (c * 0.5));
      sp.x = mc.x + (Math.random() * 2 - 1) * ec;
      sp.y = mc.y + (Math.random() * 2 - 1) * ec;
      sp.sleep = Math.trunc(c * 6);
      sp.root.stop();
      sp.root.visible = false;
      sp.root.rotation = Math.random() * 360;
      sp.vr = (Math.random() * 2 - 1) * 16;
      sp.fr = 0.92;
      sp.weight = -Math.random() * 0.35 * c;
      sp.timer = 17;
    }
    this.fxBoomTwinkle(48, 6);
  }
  fxBoomTwinkle(max, speedMax, cv = null) {
    const cr = 6;
    for (let i = 0; i < max; i++) {
      const p = this.fxTwinkle();
      const a = i / max * 6.28;
      const sp = 2 + Math.random() * speedMax;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.frict = 0.92;
      p.x += p.vx * cr;
      p.y += p.vy * cr;
      p.timer += 20;
      if (cv != null) {
        p.vx += this.pix.vx * cv * (0.5 + Math.random() * 0.5);
        p.vy += this.pix.vy * cv * (0.5 + Math.random() * 0.5);
      }
    }
  }
  fxColorOk() {
    this.flh = 100;
    this.fxBoomTwinkle(24, 4);
    const mc = this.dm.attach('fx_onde', Game.DP_PART);
    mc.x = this.pix.x;
    mc.y = this.pix.y;
    this.once.push(mc);
    this.glowTimer = 0;
  }
}

// ===== Orbital (id 36) : détruire le poussin en orbite =====
export class Orbital extends Game {
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.exploded = false;
    this.fired = 0;
    this.speed = 4 + dif * 10;
    this.speedDecal = 0;
    this.decal = random(328);
    this.pRay = 50;
    this.tRay = 108;
    this.missile = [];
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('orbital_bg', 0);

    const bdm = new DepthManager(this.bg);
    const smax = 300;
    for (let i = 0; i < smax; i++) {
      const c = Math.pow(i / smax, 4);
      const mc = bdm.attach('orbital_star', 0);
      mc.x = Math.random() * Cs.omcw;
      mc.y = Math.random() * Cs.omch;
      mc.alpha = 0.5 + c * 0.5;
      mc.scaleX = mc.scaleY = 0.5 + c * 0.5;
      mc.blendMode = 'add';
    }

    // PLANETE
    this.planete = this.newSprite('mcPlanete');
    this.planete.x = Cs.omcw * 0.5;
    this.planete.y = Cs.omch * 0.5;
    this.planete.root.scaleX = this.pRay * 0.02;
    this.planete.root.scaleY = this.planete.root.scaleX;
    this.planete.updatePos();

    // TARGET
    this.trg = this.newSprite('mcOrbitalTarget');
    this.updateTrgPos();
    this.trg.updatePos();

    // LAUNCHER
    this.launcher = [];
    const max = Math.trunc(Math.max(1, Math.round(6 - (this.dif * 5))));
    for (let i = 0; i < max; i++) {
      const mc = this.newSprite('mcMissileLauncher');
      mc.x = this.planete.x;
      mc.y = this.planete.y;

      let a = 0;
      while (true) {
        a = random(628) / 100;
        let flag = true;
        for (let n = 0; n < this.launcher.length; n++) {
          if (Math.abs(this.launcher[n].a - a) < 0.2) flag = false;
        }
        if (flag) break;
      }

      mc.root.rotation = a / 0.0174;
      mc.root.stop();
      mc.updatePos();
      this.launcher.push({ mc: mc.root, a, t: i * 4.0 });
    }
  }
  initLauncher(info) {
    info.t = null;
    info.mc.gotoAndPlay('2');
  }
  updateTrgPos() {
    this.trg.x = this.planete.x + Math.cos(this.decal / 100) * this.tRay;
    this.trg.y = this.planete.y + Math.sin(this.decal / 100) * this.tRay;
  }
  // le réarmement (gotoAndPlay 2..11) n'a pas son stop de timeline
  specialMaj() {
    for (const info of this.launcher)
      if (info.mc.__playing && info.mc.currentFrame >= info.mc.totalFrames)
        info.mc.gotoAndStop(info.mc.totalFrames);
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        // ORBITE
        this.speedDecal = (this.speedDecal + 10) % 628;
        const sp = this.speed + Math.cos(this.speedDecal / 100) * this.speed * 0.5;
        this.decal = (this.decal + sp) % 628;
        this.updateTrgPos();
        this.trg.root.rotation += 50 / sp;

        // COOLDOWN
        for (const info of this.launcher) {
          if (info.t != null) {
            info.t--;
            if (info.t < 0) this.initLauncher(info);
          }
        }

        // CHECK COL
        for (const s of this.missile.slice()) {
          const dist = s.getDist(this.trg);
          if (dist < 10 && !this.exploded) {
            this.explosion(this.trg.x, this.trg.y);
            this.setWin(true, 20);
            s.kill();
            this.trg.kill();
            this.missile.splice(this.missile.indexOf(s), 1);
            this.exploded = true;
          }
        }

        // OLD TRG POS
        this.oTrg = { x: this.trg.x, y: this.trg.y };
        break;
      }
    }
  }
  // le MOUSE_DOWN par lanceur devient un hit-test angulaire autour de la planète
  onClick() {
    if (this.step !== 1) return;
    const mp = this.getMousePos();
    const dx = mp.x - this.planete.x;
    const dy = mp.y - this.planete.y;
    if (Math.sqrt(dx * dx + dy * dy) > this.pRay + 30) return;
    const ang = (Math.atan2(dy, dx) + 6.28) % 6.28;
    let best = null, bd = 0.35;
    for (const info of this.launcher) {
      if (info.t != null) continue;   // pas encore réarmé
      const d = Math.abs(Num.hMod(ang - info.a, 3.14));
      if (d < bd) { bd = d; best = info; }
    }
    if (best) this.fire(best);
  }
  fire(info) {
    info.t = 10 + this.dif * 100;
    info.mc.gotoAndStop('1');

    const mc = this.newPhys('mcOrbitalMissile');
    const ca = Math.cos(info.a);
    const sa = Math.sin(info.a);
    const d = this.pRay + 10;
    mc.x = info.mc.x + ca * d;
    mc.y = info.mc.y + sa * d;
    mc.vx = ca * 6;
    mc.vy = sa * 6;
    mc.root.rotation = info.a / 0.01714;
    mc.updatePos();
    this.missile.push(mc);
    this.fired++;
  }
  explosion(x, y) {
    const dist = this.trg.getDist(this.oTrg);
    const ta = this.trg.getAng(this.oTrg);
    for (let i = 0; i < 12; i++) {
      const mc = this.newPhys('mcPartFeather');
      const a = random(628) / 100;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const p = 0.5 + random(30) * 0.1;
      const scale = 50 + random(100);
      mc.x = x + ca * p * 1.5;
      mc.y = y + sa * p * 1.5;
      mc.vx = ca * p - Math.cos(ta) * dist * 0.15;
      mc.vy = sa * p - Math.sin(ta) * dist * 0.15;
      mc.vr = Math.random() * 20;
      mc.updatePos();
      mc.root.gotoAndStop(random(mc.root.totalFrames) + 1);
      mc.root.scaleX = scale * 0.01;
      mc.root.scaleX = scale * 0.01;
    }
  }
}

// ===== Interwheel (id 68) : allumer toutes les roues =====
export class Interwheel extends Game {
  static DIST_MIN = 30;
  static DIST_MAX = 150;
  static JUMP = 10;
  init(dif) {
    this.gameTime = 500 - 100 * dif;
    super.init(dif);
    this.speed = 0.04 + dif * 0.1;
    this.wmax = 3 + Math.trunc(dif * 5);
    this.light = 0;
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('interwheel_bg', 0);

    // BG : le BitmapData carrelé devient 100 tuiles figées
    for (let x = 0; x < 10; x++) {
      for (let y = 0; y < 10; y++) {
        const mc = new Clip(Stage.lib, 'interwheel_tile');
        mc.x = x * 40;
        mc.y = y * 40;
        mc.gotoAndStop(random(mc.totalFrames) + 1);
        this.bg.addChild(mc);
      }
    }

    // WHEELS
    const whb = 35 - this.dif * 10;
    let to = 0;
    this.wheels = [];
    while (this.wheels.length < this.wmax) {
      const bs = Math.max(15, whb - (to * 0.1));
      const ray = bs + Math.random() * bs;
      const ma = ray + 8;
      const x = ma + Math.random() * (Cs.mcw - ma * 2);
      const y = ma + Math.random() * (Cs.mch - ma * 2);

      let flOk = this.wheels.length === 0;
      for (const wh of this.wheels) {
        const dx = x - wh.x;
        const dy = y - wh.y;
        const dist = Math.sqrt(dx * dx + dy * dy) - (ray + wh.ray);
        if (dist < Interwheel.DIST_MIN) { flOk = false; break; }
        if (dist < Interwheel.DIST_MAX) flOk = true;
      }

      const fl = { type: 'shadow', color: 0, alpha: 0.2, dx: 3.5, dy: 3.5, blur: 2 };

      if (flOk) {
        const mc = this.dm.attach('interwheel_wheel', 2);
        mc.x = x;
        mc.y = y;
        mc.ray = ray;
        mc.scaleX = mc.scaleY = ray * 0.02;
        mc.va = this.speed + Math.random() * this.speed;
        mc.a = Math.random() * 6.28;
        mc.gotoAndStop(random(4) + 1);
        this.wheels.push(mc);
        mc.filters = [fl];

        mc.neon = this.dm.attach('interwheel_neon', 1);
        const mcl = this.dm.attach('interwheel_wheel_light', 2);
        const mcd = this.dm.attach('interwheel_dust', 1);
        mcl.gotoAndStop(mc.currentFrame);
        mc.neon.gotoAndPlay(random(mc.totalFrames) + 1);
        mc.neon.visible = false;
        Col.setColor(mc.neon, Col.getRainbow(this.wheels.length / this.wmax));

        for (const mmc of [mc.neon, mcl, mcd]) {
          mmc.x = x;
          mmc.y = y;
          mmc.scaleX = mmc.scaleY = mc.scaleX;
        }
      }
      if (to++ > 300) break;
    }

    // BLOB
    this.blob = new Phys(this.dm.attach('interwheel_blob', 1));
    this.blob.wh = null;
    this.blob.a = 0;
    this.blob.blop = 0;
    this.grabWheel(this.wheels[this.wheels.length - 1]);
    this.updateBlob();
  }
  // le « grab » (45-59) n'a pas son stop de timeline
  specialMaj() {
    const b = this.blob;
    if (b.wh != null && b.root.__playing && b.root.currentFrame >= 59) b.root.gotoAndStop(59);
  }
  update() {
    this.updateWheels();
    this.updateBlob();
    super.update();
  }
  updateWheels() {
    for (const wh of this.wheels) {
      if (wh.cd != null && wh.cd-- <= 0) wh.cd = null;
      wh.a = Num.hMod(wh.a + wh.va, 3.14);
      wh.rotation = wh.a / 0.0174;
    }
  }
  updateBlob() {
    const blob = this.blob;
    if (blob.wh != null) {
      const wh = blob.wh;
      const a = Num.hMod(blob.a + wh.a, 3.14);
      blob.x = wh.x + Math.cos(a) * wh.ray;
      blob.y = wh.y + Math.sin(a) * wh.ray;
      blob.root.rotation = a / 0.0174;
      blob.updatePos();
    } else {
      // BLOP
      blob.blop = Math.max(0.07, blob.blop * 0.94);
      if (Math.random() < blob.blop) {
        const p = this.newPart();
        const fr = 0.4 + Math.random() * 0.4;
        p.x += (Math.random() * 2 - 1) * 3;
        p.y += (Math.random() * 2 - 1) * 3;
        p.vx = blob.vx * fr;
        p.vy = blob.vy * fr;
        p.setScale(0.5 + Math.random() * 0.5 + blob.blop * 0.5);
        p.weight = 0.2 + Math.random() * 0.2;
      }

      // ORIENT
      const a = Math.atan2(blob.vy, blob.vx) + 3.14;
      const c = Num.sMod(a, 6.28) / 6.28;
      blob.root.gotoAndStop(60 + Math.trunc(c * 40));

      // SEEK WHEEL
      for (const wh of this.wheels) {
        const dx = wh.x - blob.x;
        const dy = wh.y - blob.y;
        if (Math.sqrt(dx * dx + dy * dy) < wh.ray + 5) {
          this.grabWheel(wh);
          break;
        }
      }

      // BOUNDS
      const ma = -20;
      if (blob.x < ma || blob.x > Cs.mcw - ma * 2 || blob.y > Cs.mch - ma * 2) this.setWin(false);
    }
  }
  onClick() {
    const blob = this.blob;
    if (blob.wh == null || this.win) return;

    blob.wh.cd = 5;
    const a = Num.hMod(blob.a + blob.wh.a, 3.14);

    // PARTS
    const max = 4;
    for (let i = 0; i < max; i++) {
      const dec = Math.random() * 2 - 1;
      const na = blob.a + dec * 0.8;
      const sp = 8 - Math.abs(dec) * 6;
      const c = i / max;
      const p = this.newPart();
      p.vx = Math.cos(na) * sp;
      p.vy = Math.sin(na) * sp;
      p.setScale(0.5 + c);
      p.timer = 10 + random(30);
      p.weight = 0.2 + c * 0.2;
    }

    blob.wh = null;
    blob.weight = 0.35;
    blob.vx = Math.cos(a) * Interwheel.JUMP;
    blob.vy = Math.sin(a) * Interwheel.JUMP;
    blob.root.rotation = 0;
    blob.blop = 1;
  }
  newPart() {
    const p = new Phys(this.dm.attach('interwheel_oil', 2));
    p.x = this.blob.x;
    p.y = this.blob.y;
    p.timer = 10 + random(10);
    p.fadeType = 0;
    return p;
  }
  grabWheel(wh) {
    if (wh.cd != null) return;
    const blob = this.blob;
    const dx = wh.x - blob.x;
    const dy = wh.y - blob.y;

    const pa = Math.atan2(dy, dx) + 3.14;
    blob.wh = wh;
    blob.a = Num.hMod(pa - wh.a, 3.14);
    blob.weight = 0;
    blob.vx = 0;
    blob.vy = 0;
    blob.root.gotoAndPlay('grab');

    if (wh.neon.visible) return;
    wh.filters = [];
    wh.neon.visible = true;
    this.light++;
    if (this.light === this.wmax) this.setWin(true, 20);
  }
}

// ===== XRay (id 82) : éviter les crayons =====
export class XRay extends Game {
  static BLINK = 80;
  static TOUCH = 40;
  init(dif) {
    this.gameTime = 400;
    super.init(dif);
    this.blink = 0;
    this.touch = 0;
    this.noHit = false;
    this.won = false;
    this.gameOver = false;
    this.flowers = [];
    this.flowersCount = Math.trunc(50 + dif * 20);
    this.once = [];
    this.attachElements();
  }
  attachElements() {
    this.bg = this.dm.attach('mcXrayBg', 0);
    this.eye = this.dm.attach('mcXrayEye', 1);
    this.eye.x = 200;
    this.eye.y = 200;
    this.eye.hit1 = null;
    this.eye.hit2 = null;
    this.eye.hit3 = null;
    this.resetEye();
    for (let i = 0; i < this.flowersCount; i++) this.addFlower();
  }
  addFlower() {
    const f = this.dm.attach('mcXrayFlower', 1);
    f.gotoAndStop(1);
    const a = Math.random() * 6.28;
    const aa = Math.random() * 6.28;
    const ray = 150 + random(100);
    const v = 0.5 + 1.5 * this.dif;
    f.x = 200 + Math.cos(a) * ray;
    f.y = 200 + Math.sin(a) * ray;
    f.xspeed = Math.cos(aa) * v;
    f.yspeed = Math.sin(aa) * v;
    f.vrot = v * 2;
    f.rotation = random(360);
    f.__tab = -1;
    this.flowers.push(f);
  }
  specialMaj() {
    for (let i = this.once.length - 1; i >= 0; i--) {
      const mc = this.once[i];
      if (mc.currentFrame >= mc.totalFrames) {
        mc.stop();
        this.once.splice(i, 1);
      }
    }
  }
  update() {
    const mp = this.getMousePos();

    if (!this.gameOver && mp.x >= 0 && mp.x <= Cs.mcw && mp.y >= 0 && mp.y <= Cs.mch) {
      const dx = mp.x - this.eye.x;
      const dy = mp.y - this.eye.y;
      if (this.eye.hit1 != null) {
        this.eye.hit1.x += dx;
        this.eye.hit1.y += dy;
      }
      if (this.eye.hit2 != null) {
        this.eye.hit2.x += dx;
        this.eye.hit2.y += dy;
      }
      if (this.eye.hit3 != null) {
        this.eye.hit3.x += dx;
        this.eye.hit3.y += dy;
      }
      this.eye.x = mp.x;
      this.eye.y = mp.y;
    }

    switch (this.step) {
      case 1:
        this.eyeblink();
        this.moveFlowers();
        break;
      case 2: {
        this.moveFlowers();
        const a = [this.eye.hit1, this.eye.hit2, this.eye.hit3];
        let grav = 1.0;
        for (const mc of a) {
          if (mc.__tab < 2) mc.__tab = random(200);
          mc.y += grav;
          mc.rotation += (mc.__tab - 100) * 0.1;
          grav += 1.5;
        }
        break;
      }
    }
    super.update();
  }
  moveFlowers() {
    for (const f of this.flowers.slice()) {
      if ((this.noHit || this.won) && this.eye.hit1 == null) {
        f.alpha = 0.1;
        continue;
      }

      if (this.touch >= 0) {
        if (this.touch-- <= 0) {
          this.getSmc(this.eye).gotoAndStop(1);
          this.touch = -1;
        }
      }

      f.alpha = 1;
      f.x += f.xspeed + WGeom.cos(f.rotation) * f.xspeed;
      f.y += f.yspeed + WGeom.sin(f.rotation) * f.yspeed;
      f.rotation += f.vrot;
      if (f.xspeed < 0) {
        if (f.x < -f.width) f.x = Cs.mcw;
      } else {
        if (f.x > Cs.mcw + f.width) f.x = 0;
      }
      if (f.yspeed < 0) {
        if (f.y < -f.width) f.y = Cs.mch;
      } else {
        if (f.y > Cs.mch + f.width) f.y = 0;
      }

      if (this.hit(f, f.hit1)) {
        this.flowers.splice(this.flowers.indexOf(f), 1);
        this.hitAnim(f, 1);
        continue;
      }
      if (this.hit(f, f.hit2)) {
        this.flowers.splice(this.flowers.indexOf(f), 1);
        this.hitAnim(f, 2);
        continue;
      }
    }
  }
  hit(f, mc1) {
    if (mc1 == null) return false;

    // (dx/dy inversés comme dans l'original)
    const ddy = this.eye.x - f.x + f.width / 2;
    const ddx = this.eye.y - f.y + f.height / 2;
    if (Math.abs(ddx) > 50) return false;
    if (Math.abs(ddy) > 50) return false;

    const ax = WGeom.clockWiseAtan2(mc1.y, mc1.x);
    let fa = WGeom.clockWiseAngle(f.rotation % 360) + ax;
    fa = WGeom.angle360(fa);

    let r = 0.0;
    if (mc1.x === 0) r = mc1.y / WGeom.cos(ax);
    else r = mc1.x / WGeom.sin(ax);

    const x = WGeom.sin(fa) * r;
    const ex = this.eye.x - f.x;
    const y = -WGeom.cos(fa) * r;
    const ey = this.eye.y - f.y;

    const prec = 10;
    const dy = y - ey;
    const dx = x - ex;
    const d = Math.sqrt(dy * dy + dx * dx);
    return d > 0 && d < prec;
  }
  hitAnim(f, fr) {
    new FxFlash(this.eye, 0.1, 0xFF0000);
    this.fxShake(3);
    this.touch = XRay.TOUCH;
    this.addFlower();
    f.gotoAndStop(1 + fr);

    for (let i = 0; i < 20; i++) {
      const m = this.dm.attach('mcXrayBlood', 5);
      m.x = f.x;
      m.y = f.y;
      const p = new Phys(m);
      p.timer = 10;
      p.weight = 0.3 + random(2) / 10;
      p.vx = Math.cos(f.xspeed) * (random(2) + 1) / 10;
      p.fadeType = 3;
      p.sleep = Math.round(i / 10);
    }

    if (this.eye.hit1 == null) {
      this.eye.hit1 = f;
      return;
    }
    if (this.eye.hit2 == null) {
      this.eye.hit2 = f;
      return;
    }
    if (this.eye.hit3 == null) {
      this.eye.hit3 = f;
      this.gameOver = true;
      this.setWin(false, 20);
      this.eye.visible = false;
      const mc = new Clip(Stage.lib, 'McEyeSplurch');
      mc.x = this.eye.x;
      mc.y = this.eye.y;
      this.dm.add(mc, 10);
      this.once.push(mc);
      this.step = 2;
    }
  }
  eyeblink() {
    if (this.eye.hit1 != null) return;
    if (this.blink-- <= 0) {
      if (this.eye.currentFrame === 1) {
        this.eye.gotoAndStop(2);
        this.blink = Math.floor(XRay.BLINK / 6);
        this.noHit = true;
        return;
      }
      this.noHit = false;
      this.resetEye();
      this.blink = XRay.BLINK + random(XRay.BLINK);
    }
  }
  resetEye() {
    this.eye.gotoAndStop(1);
  }
  outOfTime() {
    this.setWin(true);
    this.won = true;
  }
}
