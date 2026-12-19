// Portage de fx/EnterPortal.hx : la fin d'un archipel. Une fois les sept
// runes posées sur le portail et Sargon vaincu, Pousty franchit la porte —
// l'écran se tord, tout bascule, le récit défile, puis le joueur choisit
// entre rester finir l'archipel ou partir vers le suivant.
//
// Écarts assumés :
//  - le DisplacementMapFilter de la torsion (carte de déplacement calculée
//    pixel à pixel) est rendu par une rotation-dilatation progressive du
//    canvas de l'écran, mêmes durées et mêmes bords arc-en-ciel ;
//  - les CLICK sur les deux boutons deviennent des hit-tests ;
//  - à la validation du départ, la page est rechargée : c'est le moyen le
//    plus sûr de repartir sur le monde suivant avec un état propre.
import { DObj, SP, Stage, TextField, random, wrapText } from './engine.js';
import { Element, Part } from './pix.js';
import { Gfx } from './gfx.js';
import { Col } from './lib.js';
import { Lang, langRep } from './data.js';
import { W, Island } from './island.js';

const MCW = 400;
const MCH = 400;

export class EnterPortal {
  constructor() {
    this.hero = W.world.hero;
    this.island = this.hero.island;
    this.sq = this.hero.sq;
    this.step = 0;
    this.timer = 0;
    this.dead = false;
    this.buts = [];
    this.scrollY = 200;

    // le héros s'enfonce dans le portail : un cache le mange par le bas
    const hh = 8;
    const pos = this.sq.getCenter();
    this.masque = { x: pos.x - 8, y: pos.y - (8 + hh), w: 16, h: 16 + hh };
    if (this.hero.sprite) this.hero.sprite.__clip = this.masque;

    W.world.fxs.push(this);
    this.__click = () => this.onClick();
    Stage.addEventListener('mouseDown', this.__click);
  }

  etincelle() {
    const p = new Part();
    p.drawFrame(Gfx.fx.get(0, 'spark_twinkle'));
    const pos = this.sq.getCenter();
    const dc = Math.random() - 0.5;
    p.setPos(pos.x + dc * 12, pos.y - 16);
    p.timer = 10 + random(10);
    p.vx = dc * 2;
    p.vy = -Math.random() * 2;
    p.frict = 0.96;
    this.island.dm.add(p, Island.DP_FX);
    W.world.fxs.push({
      dead: false,
      update() { p.update(); if (p.timer <= 0) this.dead = true; },
    });
  }

  update() {
    switch (this.step) {
      case 0: {                       // le héros entre dans la porte
        const max = 8 - Math.abs((this.hero.root ? this.hero.root.y : this.hero.y) - 8 - this.masque.y);
        for (let i = 0; i < Math.trunc(max); i++) this.etincelle();
        const hy = (this.hero.root ? this.hero.root.y : this.hero.y) - 8;
        if (hy < this.masque.y && max <= 0) { this.timer = 0; this.step++; }
        if (this.timer++ > 120) { this.timer = 0; this.step++; }   // garde-fou
        break;
      }
      case 1:                         // temps mort
        if (this.timer++ >= 12) {
          W.world.action = null;
          this.step++;
          this.timer = 0;
        }
        break;
      case 2:                         // torsion : tout se met à tourner
        this.timer++;
        this.torsion();
        if (this.timer > 250) this.bigBang();
        break;
      case 3:                         // le récit défile
        this.timer++;
        if (this.timer % 4 === 0) this.scrollY -= 1;
        if (this.scrollY + this.hauteurTexte < 80) this.faireBoutons();
        break;
      case 4: break;                  // en attente du choix
      case 5:                         // fondu final
        this.timer++;
        if (this.timer > 40) this.voile = Math.min(1, (this.timer - 40) / 255);
        if (this.timer > 295) this.appliquerChoix();
        break;
    }
  }

  // l'écran du monde se tord et blanchit
  torsion() {
    const sc = W.world.screen;
    if (!sc || !sc.cv) return;
    const c = this.timer / 10;
    const ctx = sc.cv.getContext('2d');
    const w = sc.cv.width, h = sc.cv.height;

    // bords arc-en-ciel qui tournent
    for (let i = 0; i < 4; i++) {
      let col = Col.getRainbow2(((this.timer / 20) + i * 0.12) % 1);
      ctx.fillStyle = `rgb(${(col >> 16) & 255},${(col >> 8) & 255},${col & 255})`;
      if (i === 0) ctx.fillRect(0, 0, w, 1);
      else if (i === 1) ctx.fillRect(0, 0, 1, h);
      else if (i === 2) ctx.fillRect(0, h - 1, w, 1);
      else ctx.fillRect(w - 1, 0, 1, h);
    }
    // torsion : on redessine l'écran sur lui-même, un peu tourné et dilaté
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    tmp.getContext('2d').drawImage(sc.cv, 0, 0);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(0.02 * Math.min(c, 8));
    const k = 1 + 0.004 * Math.min(c, 8);
    ctx.scale(k, k);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(tmp, -w / 2, -h / 2);
    ctx.restore();
    // et il blanchit peu à peu
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,255,255,0.012)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }

  // bascule : l'écran s'éteint, le récit s'installe
  bigBang() {
    this.step = 3;
    this.timer = 0;
    this.scrollY = 200;

    const arpA = Lang.ARCHIPELS[W.loader.data._wid] || '?';
    const arpB = Lang.ARCHIPELS[W.loader.data._wid + 1] || '?';
    this.arpA = arpA;
    this.arpB = arpB;

    const texte = Lang.ENDING_TEXT + '\n\n\n\n\n' + langRep(Lang.ENDING_QUESTION, arpA, arpB);
    this.lignes = [];
    for (const para of texte.split('\n')) {
      if (para === '') { this.lignes.push(''); continue; }
      for (const l of wrapText(para, 164, 8)) this.lignes.push(l);
    }
    this.hauteurTexte = this.lignes.length * 10;

    // panneau plein écran, dessiné par-dessus tout
    const node = new DObj();
    const self = this;
    node.draw = (ctx) => self.dessiner(ctx);
    Stage.root.addChild(node);
    this.node = node;
  }

  dessiner(ctx) {
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, MCW, 436);
    ctx.font = '8px "fv-nokia", monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#fff';
    const x = (MCW - 164) * 0.5;
    let y = this.scrollY;
    for (const l of this.lignes) {
      if (y > -12 && y < 436) ctx.fillText(l, x, y);
      y += 10;
    }
    for (const b of this.buts) {
      ctx.fillStyle = b.over ? '#fff' : '#777';
      ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
      ctx.fillStyle = '#000';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#fff';
      ctx.fillText(b.txt, b.x + 2, b.y + 2);
    }
    if (this.voile > 0) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, this.voile)})`;
      ctx.fillRect(0, 0, MCW, 436);
    }
    ctx.restore();
  }

  faireBoutons() {
    if (this.buts.length > 0) return;
    this.step = 4;
    const libelles = [
      langRep(Lang.ENDING_EXPLORE, this.arpA),
      langRep(Lang.ENDING_LEAVE_TO, this.arpB),
    ];
    for (let i = 0; i < 2; i++) {
      this.buts.push({
        txt: libelles[i], x: 80, y: 200 + i * 20,
        w: 160, h: 12, over: false, id: i,
      });
    }
  }

  onClick() {
    if (this.step === 3) { this.scrollY -= 40; this.timer += 20; return; }
    if (this.step !== 4) return;
    const mx = Stage.mx / 2, my = Stage.my / 2;
    for (const b of this.buts) {
      if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
        this.choisir(b.id);
        return;
      }
    }
  }

  choisir(id) {
    this.choix = id;
    this.buts = this.buts.filter(b => b.id === id);
    W.world.send({ k: '_EndGame', id });
    this.step = 5;
    this.timer = 0;
    this.voile = 0;
  }

  appliquerChoix() {
    if (this.fini) return;
    this.fini = true;
    Stage.removeEventListener('mouseDown', this.__click);
    // la sauvegarde est déjà partie ; on repart sur un état propre
    if (W.world.save) W.world.save();
    setTimeout(() => location.reload(), 400);
  }
}
