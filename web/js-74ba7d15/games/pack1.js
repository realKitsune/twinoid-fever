// Portages ligne à ligne de Clou.hx, FallApple.hx, Bomb.hx et Tapette.hx.
import { Game, Cs, Num, random, Phys } from '../game.js';

// ===== Clou (id 25) : enfoncer le clou au marteau =====
export class Clou extends Game {
  static mcw = 240;
  static mch = 240;
  static GL = 192;
  static CH = 65;
  static CRAY = 8;

  init(dif) {
    this.gameTime = 280;
    super.init(dif);
    this.ray = 40 - dif * 25;
    this.seuil = 2 + dif * 6.5;
    this.power = 0;
    this.flLeft = false;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('clou_bg', 0);

    this.ham = this.newPhys('mcBigHammer');
    this.ham.x = Clou.mcw;
    this.ham.y = Clou.mch * 0.5;
    this.ham.frict = 0.92;
    this.ham.updatePos();
    this.ham.root.scaleX = this.ray * 0.02;
    this.ham.root.scaleY = this.ray * 0.02;

    this.clou = this.bg.clou_;
  }
  update() {
    const mp = this.getMousePos();
    const ham = this.ham, clou = this.clou;

    const oy = ham.y;
    const dx = mp.x - ham.x;
    const lim = 1;
    ham.vx += Num.mm(-lim, dx * 0.05, lim);

    const dy = mp.y - ham.y;
    let c = 0.2;
    if (dy > 0) c = 0.5;
    ham.y += dy * c;

    switch (this.step) {
      case 1:
        if (ham.y > clou.y - Clou.CH) {
          const dfx = ham.x - clou.x;
          if (Math.abs(dfx) < this.ray + Clou.CRAY) {
            if (this.power > this.seuil) {
              this.power -= this.seuil;
              const max = (Clou.GL + Clou.CH) - 4;
              clou.y = Math.min(clou.y + this.power, max);
              if (clou.y === max) this.setWin(true, 20);
            }
            ham.y = clou.y - Clou.CH;
            ham.vx *= 0.5;
          } else {
            this.step = 2;
            this.flLeft = dfx < 0;
          }
          this.power = 0;
        }
        break;
      case 2:
        if (ham.y < clou.y - Clou.CH) {
          this.step = 1;
        } else {
          if (this.flLeft && ham.x > clou.x - (Clou.CRAY + this.ray)) {
            ham.x = clou.x - (Clou.CRAY + this.ray);
            ham.vx *= 0.1;
          }
          if (!this.flLeft && ham.x < clou.x + (Clou.CRAY + this.ray)) {
            ham.x = clou.x + (Clou.CRAY + this.ray);
            ham.vx *= 0.1;
          }
          if (ham.y > Clou.GL) {
            ham.y = Clou.GL;
            this.power = 0;
          }
        }
        break;
    }

    const dif = ham.y - oy;
    this.power *= 0.5;
    if (dif > 0) this.power += dif * 0.2;

    ham.root.rotation = 40 * Math.max(0, 1 - (ham.y * 2 / Clou.mch));

    super.update();
  }
}

// ===== FallApple (id 45) : rattraper 8 pommes au panier =====
export class FallApple extends Game {
  static GOAL = 8;
  static ARAY = 10;
  static PRAY = 25;
  static ECART = 18;

  init(dif) {
    this.gameTime = 380 - dif * 60;
    super.init(dif);
    this.aList = [];
    this.ph = Cs.omch - 46;
    this.timer = 10;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('fallApple_bg', 0);

    this.panier = this.newPhys('mcPanier');
    this.panier.x = Cs.omcw * 0.5;
    this.panier.y = this.ph;
    this.panier.vr = 0;
    this.panier.root.stop();
    this.panier.updatePos();
    this.panier.frict = 0.95;
  }
  update() {
    const { ARAY, PRAY, ECART } = FallApple;
    switch (this.step) {
      case 1: {
        // PANIER
        const panier = this.panier;
        const p = { x: this.getMousePos().x, y: this.ph };
        panier.towardSpeed(p, 0.01, 0.7);
        panier.vx *= 0.96;

        const dr = -panier.root.rotation;
        panier.vr += dr * 0.1;
        panier.vr *= 0.97;

        // APPLE
        this.timer--;
        if (this.timer < 0) {
          this.timer = ECART;
          this.addApple();
        }

        for (const sp of this.aList) {
          const adx = Math.abs(panier.x - sp.x);
          switch (sp.step) {
            case 0:
              if (sp.y > panier.y - ARAY) {
                sp.step = 1;
                if (adx < PRAY - ARAY && this.win == null) {
                  panier.vy += sp.vy * 0.5;
                  sp.kill();
                  panier.root.nextFrame();
                  if (panier.root.currentFrame === 8) {
                    this.setWin(true, 15);
                  }
                } else {
                  for (let n = 0; n < 2; n++) {
                    const sens = n * 2 - 1;
                    const pos = { x: panier.x + sens * PRAY, y: panier.y };
                    const dist = sp.getDist(pos);
                    if (dist < ARAY) {
                      sp.step = 0;
                      const a = sp.getAng(pos);
                      const d = ARAY - dist;
                      const ca = Math.cos(a);
                      const sa = Math.sin(a);
                      sp.x -= ca * d;
                      sp.y -= sa * d;
                      const speed = Math.sqrt(sp.vx * sp.vx + sp.vy * sp.vy) * 0.8;
                      sp.vx = -ca * speed;
                      sp.vy = -sa * speed;
                      panier.vr += speed * 0.5 * sens;
                      panier.vy += speed * 0.3;
                      sp.vr += speed * 2 * sens;
                    }
                  }
                }
              }
              break;
            case 1:
              break;
          }
        }
        break;
      }
    }
    super.update();
  }
  addApple() {
    const sp = this.newPhys('mcFallApple');
    const r = FallApple.ARAY + 80 * (1 - Math.min(1, this.dif));
    sp.x = r + Math.random() * (Cs.omcw - 2 * r);
    sp.y = -FallApple.ARAY;
    sp.weight = 0.1 + Math.random() * 0.2;
    sp.frict = 1;
    sp.vr = 0;
    sp.step = 0;
    sp.updatePos();
    this.aList.push(sp);
  }
}

// ===== Bomb (id 34) : éteindre la mèche avec des boules d'eau =====
export class Bomb extends Game {
  init(dif) {
    this.gameTime = 540 - dif * 300;
    super.init(dif);
    this.limit = 169;
    this.powerMax = 10;
    this.angle = -Math.PI * 0.75;
    this.speed = 0.5 + dif * 1.5;
    this.water = [];
    this.power = null;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('bomb_bg', 0);
    // les stop()/gotoAndPlay de timeline (bg, _spark, _monster, _p*) sont
    // désormais joués par le moteur (clé fs des atlas)
    this.bomb = this.bg._bomb;
    this.monster = this.bg._monster;
    this.spark = this.bg._spark;
    // Le clip _mask du fla (100×100 à (12.4,138.9), masquant _bomb = bombe +
    // mèche) est devenu un masque rectangulaire du pipeline (bg.masks →
    // bomb.__mask, statique). On le rend pilotable : mask_.x / mask_.scaleX
    // déplacent et étirent ce rectangle comme dans la source
    // (mask_.x = spark.x ; largeur = 100*scaleX = Cs.mcw - spark.x).
    const mk0 = this.bomb && this.bomb.__mask;
    if (mk0) {
      const mk = Object.assign({}, mk0, { pos: [[mk0.pos[0][0], mk0.pos[0][1]]] });
      // le clip _mask n'existe qu'à la frame 1 du fla (retiré ensuite) : seul
      // _bomb est masqué ; le pipeline l'applique aussi au « monster » volant
      // des frames d'explosion (depth 49), ce que Flash ne fait pas
      for (const c of this.bg.children) if (c.__mask === mk0) c.__mask = (c === this.bomb) ? mk : null;
      const w0 = mk0.w;
      this.mask_ = {
        get x() { return mk.pos[0][0]; }, set x(v) { mk.pos[0][0] = v; },
        get y() { return mk.pos[0][1]; }, set y(v) { mk.pos[0][1] = v; },
        get scaleX() { return mk.w / w0; }, set scaleX(v) { mk.w = w0 * v; },
      };
    } else {
      this.mask_ = { x: 0, scaleX: 1 };
    }
    this.others = [];
    for (let i = 0; i < 8; i++) {
      const mc = this.bg['_p' + i];
      if (mc == null) continue;
      mc.gotoAndPlay(10);
      this.others.push(mc);
    }
  }
  update() {
    super.update();
    switch (this.step) {
      case 1: {
        // SPARK
        this.spark.x += this.speed;
        if (this.spark.x > this.limit) {
          this.setWin(false, 20);
          this.step = 2;
          this.bg.play();
          for (const mc of this.others) mc.gotoAndPlay(27 + random(7));
          return;
        }
        this.mask_.x = this.spark.x;
        this.mask_.scaleX = (Cs.mcw - this.spark.x) * 0.01;

        // WATER
        for (const mc of this.water.slice()) {
          if (mc.y > this.spark.y) {
            if (Math.abs(this.spark.x - mc.x) < 10) {
              this.spark.gotoAndPlay('smoke');
              this.setWin(true, 20);
              this.step = 2;
            }
            this.explosion(mc.x, this.spark.y, mc.vx);
            mc.kill();
            this.water.splice(this.water.indexOf(mc), 1);
          }
        }

        // LAUNCH
        if (this.click) {
          if (this.power == null) {
            this.power = 0;
          } else {
            this.power = Math.min(this.power + 0.5, 10);
            this.monster.gotoAndStop(Math.round(this.power + 20));
          }
        } else {
          if (this.power != null) this.launch();
        }
        break;
      }
    }
  }
  launch() {
    if (this.power > 2.5) {
      const mc = this.newPhys('mcWaterBall');
      mc.x = this.monster.x - 39;
      mc.y = this.monster.y - 63;
      mc.vx = Math.cos(this.angle) * this.power * 0.8;
      mc.vy = Math.sin(this.angle) * this.power * 0.8;
      mc.weight = 0.5;
      mc.updatePos();
      mc.root.scaleX = 0.6;
      mc.root.scaleY = 0.6;
      this.water.push(mc);
    }
    this.monster.gotoAndStop('20');
    this.power = null;
  }
  explosion(x, y, vx) {
    for (let n = 0; n < 10; n++) {
      const g = this.newPhys('bomb_fxGoutte');
      g.x = x;
      g.y = y;
      g.vx = 5 * (Math.random() * 2 - 1) + vx;
      g.vy = -(3 + Math.random() * 8);
      g.scale = 0.4 + Math.random() * 0.6;
      g.weight = 0.5;
      g.timer = 10 + random(10);
      g.fadeType = 0;
      g.root.alpha = 0.6;
      g.updatePos();
    }
  }
}

// ===== Tapette (id 10) : écraser les mouches =====
export class Tapette extends Game {
  static TRAY = 24;

  init(dif) {
    this.gameTime = 400 - dif * 100;
    super.init(dif);
    this.timer = 0;
    this.attachElements();
    this.zoomOld();
  }
  attachElements() {
    this.bg = this.dm.attach('tapette_bg', 0);
    this.bg.colAdd = -20;      // Col.setColor(bg, 0, -20)

    // FLYS
    this.fList = [];
    this.toKill = 1 + Math.floor(this.dif * 12);
    for (let i = 0; i < this.toKill; i++) {
      const sp = this.newPhys('McTapFly');
      this.newTrg(sp);
      sp.x = sp.trg.x;
      sp.y = sp.trg.y;
      sp.frict = 0.95;
      sp.updatePos();
      this.fList.push(sp);
      sp.root.stop();
    }

    // TAPETTE
    this.tap = this.newPhys('McTapette');   // stop() frame 1 joué par le moteur (fs)
    this.tap.x = Cs.omcw * 0.5;
    this.tap.y = Cs.omch * 0.5;
    this.tap.frict = 0.95;
    this.tap.updatePos();
  }
  update() {
    // MOVE TAPETTE
    const mp = this.getMousePos();
    mp.y -= 60;
    const ox = this.tap.x;
    this.tap.toward(mp, 0.2);
    const dx = this.tap.x - ox;
    this.tap.root.rotation = -dx * 1.5;

    // MOVE FLYS
    for (const sp of this.fList) {
      if (sp.weight == null) {
        const dist = sp.getDist(sp.trg);
        if (dist < 20 || Math.random() < 0.04) this.newTrg(sp);
        sp.towardSpeed(sp.trg, 0.1, 0.8);

        // ESQUIVE
        const ray = this.dif;
        const td = sp.getDist(this.tap);
        if (td < ray) {
          const a = this.tap.getAng(sp);
          const d = ray - td;
          const c = 0.04;
          sp.x += Math.cos(a) * d * c;
          sp.y += Math.sin(a) * d * c;
        }

        // ORIENT
        const a = sp.getAng(sp.trg);
        let fr = Math.trunc((a / 6.28) * 40);
        if (fr < 0) fr += 40;
        sp.root.gotoAndStop(fr + 1);

        // FLY (battement d'ailes)
        const mc = sp.root;
        if (mc.a0) mc.a0.gotoAndPlay(Math.trunc(Math.abs(mc.x) % 2) + 1);
        if (mc.a1) mc.a1.gotoAndPlay(Math.trunc(Math.abs(mc.x) % 2) + 1);
      }
    }

    switch (this.step) {
      case 2:
        this.timer--;
        if (this.timer < 0) {
          this.setWin(true, 10);
        }
        break;
    }

    super.update();
  }
  onClick() {
    let flFlash = false;
    for (const sp of this.fList) {
      if (sp.weight == null) {
        const dx = sp.x - this.tap.x;
        const dy = sp.y - this.tap.y;
        if (Math.abs(dx) < Tapette.TRAY && Math.abs(dy) < Tapette.TRAY) {
          sp.weight = 1;
          sp.vx = 0;
          sp.vy = 0;
          this.toKill--;
          if (this.toKill === 0) {
            this.step = 2;
            this.timer = 12;
          }
          sp.root.gotoAndStop('death');
          sp.root.rotation = Math.random() * 360;

          const mc = this.dm.attach('mcFlyTache', Game.DP_SPRITE2);
          mc.x = sp.x;
          mc.y = sp.y;
          mc.rotation = Math.random() * 360;
          mc.gotoAndStop(random(mc.totalFrames) + 1);
          flFlash = true;
        }
      }
    }
    this.tap.root.gotoAndPlay('2');
    if (this.tap.root.flh) this.tap.root.flh.visible = flFlash;
  }
  newTrg(sp) {
    const m = 30;
    sp.trg = {
      x: m + Math.random() * (Cs.omcw - 2 * m),
      y: m + Math.random() * (Cs.omch - 2 * m),
    };
  }
}
