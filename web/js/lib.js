// Portage des helpers mt.bumdum9.Lib (Num, Col) et mt.fx utilisés par les
// mini-jeux. Formules reprises des sources — ne pas inventer.
import { mm } from './engine.js';

export const Num = {
  mm(a, b, c) { return Math.min(Math.max(a, b), c); },
  clamp(a, b, c) { return b < a ? a : (b > c ? c : b); },
  // modulo positif (boucles comme dans Lib.hx)
  sMod(n, mod) {
    if (mod === 0) return n;
    while (n >= mod) n -= mod;
    while (n < 0) n += mod;
    return n;
  },
  // demi-modulo : ramène n dans [-mod, +mod] (boucles comme dans Lib.hx)
  hMod(n, mod) {
    while (n > mod) n -= mod * 2;
    while (n < -mod) n += mod * 2;
    return n;
  },
};

export const Col = {
  colToObj(c) { return { r: (c >> 16) & 0xFF, g: (c >> 8) & 0xFF, b: c & 0xFF }; },
  objToCol(o) { return (o.r << 16) | (o.g << 8) | o.b; },
  colToObj32(c) { return { a: (c >>> 24) & 0xFF, r: (c >> 16) & 0xFF, g: (c >> 8) & 0xFF, b: c & 0xFF }; },
  objToCol32(o) { return ((o.a << 24) | (o.r << 16) | (o.g << 8) | o.b) >>> 0; },
  mergeCol(col, col2, c = 0.5) {
    const o = this.colToObj(col), o2 = this.colToObj(col2);
    return this.objToCol({
      r: Math.trunc(o.r * c + o2.r * (1 - c)),
      g: Math.trunc(o.g * c + o2.g * (1 - c)),
      b: Math.trunc(o.b * c + o2.b * (1 - c)),
    });
  },
  getRainbow(c = Math.random()) {
    const max = 3, a = [0, 0, 0];
    const part = 1 / max * 2;
    for (let i = 0; i < max; i++) {
      const med = part + i * 2 * part;
      const dif = Num.hMod(med - c, 0.5);
      a[i] = Math.min(1.5 - Math.abs(dif) * 3, 1);
    }
    return this.objToCol({
      r: Math.trunc(Math.max(0, a[0]) * 255),
      g: Math.trunc(Math.max(0, a[1]) * 255),
      b: Math.trunc(Math.max(0, a[2]) * 255),
    });
  },
  getRainbow2(c = Math.random()) {
    const lim = 1 / 3;
    const a = [];
    for (let i = 0; i < 3; i++) {
      const coef = Math.abs(Num.hMod(c - lim * i, 0.5)) * 2;
      a.push(Math.trunc(coef * 255));
    }
    return this.objToCol({ r: a[0], g: a[1], b: a[2] });
  },
  getWeb(col) {
    let s = col.toString(16);
    while (s.length < 6) s = '0' + s;
    return '#' + s;
  },
  // Lib.hx : CT additif (+couleur-128) — exact pour les pix.Element (cache),
  // approché par un voile 50 % pour les autres objets
  overlay(mc, col) {
    mc.tint = { mode: 'add', coef: 0.5, color: col };
  },
  brighten(col, n) {
    const o = this.colToObj(col);
    return this.objToCol({
      r: mm(0, o.r + n, 255),
      g: mm(0, o.g + n, 255),
      b: mm(0, o.b + n, 255),
    });
  },
  // Lib.hx : multiplie par (1-c) et ajoute c*couleur
  setPercentColor(mc, c, col) {
    mc.tint = c > 0 ? { coef: c, color: col } : null;
  },
  // Lib.hx : teinte pleine (aplat) — utilisé par les parties recolorables
  setColor(mc, col) {
    mc.tint = { coef: 1, color: col };
  },
};

// Lib.hx : les Filt.* EMPILENT le filtre sur mc.filters
export const Filt = {
  glow(mc, bl = 2, str = 10, col = 0, inner = false) {
    mc.filters = [...mc.filters, { type: 'glow', color: col, alpha: 1, blur: bl, strength: str, inner }];
  },
  blur(mc, blx = 0, bly = 0) {
    mc.filters = [...mc.filters, { type: 'blur', blur: (blx + bly) / 2 }];
  },
  clear(mc) { mc.filters = []; },
};

// ===== mt.fx : Fx / Manager / Flash =====
export class FxManager {
  constructor() {
    this.fxs = [];
    if (!Fx.DEFAULT_MANAGER) Fx.DEFAULT_MANAGER = this;
  }
  update() { for (const fx of [...this.fxs]) fx.update(); }
  add(fx) {
    if (fx.manager) fx.manager.remove(fx);
    fx.manager = this;
    this.fxs.push(fx);
  }
  remove(fx) {
    const i = this.fxs.indexOf(fx);
    if (i >= 0) this.fxs.splice(i, 1);
    fx.manager = null;
  }
  clean() { while (this.fxs.length > 0) this.fxs[0].kill(); }
  destroy() { this.clean(); this.fxs = []; }
}

export class Fx {
  static DEFAULT_MANAGER = null;
  constructor(manager) {
    this.manager = null;
    (manager || Fx.DEFAULT_MANAGER).add(this);
    this.curve = n => n;
    this.coef = 0;
    this.dead = false;
    this.onFinish = null;
  }
  update() {}
  kill() {
    if (this.dead) return;
    this.dead = true;
    if (this.onFinish) this.onFinish();
    if (this.manager) this.manager.remove(this);
  }
  curveIn(pow) { this.curve = c => Math.pow(c, pow); }
  curveInOut() { this.curve = c => 0.5 - Math.cos(c * 3.14) * 0.5; }
}

// mt.fx.Flash : flash coloré (teinte qui s'estompe) — sans couleur : additif blanc
export class FxFlash extends Fx {
  constructor(mc, sp = 0.1, color = null, power = 1.0) {
    super();
    this.root = mc;
    this.speed = sp;
    this.first = true;
    this.power = power;
    this.additive = color == null;
    this.color = color == null ? 0xFFFFFF : color;
  }
  kill() {
    super.kill();
    if (this.root) { this.root.tint = null; this.root.colAdd = 0; }
    this.root = null;
  }
  update() {
    if (!this.root || !this.root.visible) return;
    if (!this.first) this.coef = Math.min(this.coef + this.speed, 1);
    this.first = false;
    this.maj();
    if (this.coef === 1) this.kill();
  }
  maj() {
    const c = 1 - this.curve(this.coef);
    if (this.additive) {
      // CT additif : approché par un voile blanc proportionnel
      this.root.colAdd = Math.trunc(255 * c * this.power);
    } else {
      Col.setPercentColor(this.root, c * this.power, this.color);
    }
  }
}

// mt.fx.Blink : clignotement on/off pendant timer frames (0 = infini)
export class FxBlink extends Fx {
  constructor(mc, timer = 10, on = 2, off = 2) {
    super();
    this.mc = mc;
    this.timer = timer;
    this.on = on;
    this.off = off;
  }
  update() {
    this.mc.visible = Math.abs(this.timer) % (this.on + this.off) < this.on;
    this.timer--;
    if (this.mc.parent == null) this.kill();
    if (this.timer === 0) this.kill();
  }
}

// mt.fx.Vanish : fondu (approché par l'alpha) puis retrait du clip
export class FxVanish extends Fx {
  constructor(mc, timer = 10, fadeLimit = 10) {
    super();
    this.mc = mc;
    this.timer = timer;
    this.fadeLimit = fadeLimit;
    this.alpha = mc.alpha;
  }
  update() {
    if (this.mc.parent == null) { this.kill(); return; }
    this.timer--;
    if (this.timer < this.fadeLimit)
      this.mc.alpha = Math.max(0, this.alpha * this.timer / this.fadeLimit);
    if (this.timer <= 0) {
      this.mc.parent.removeChild(this.mc);
      this.kill();
    }
  }
}

// ===== tri d'Array façon Flash =====
// AVM2 (la VM de Flash) trie avec un quicksort itératif NON STABLE, alors que
// Array.prototype.sort de JS est stable depuis ES2019. Les comparateurs du jeu
// ne renvoient jamais 0 : sur des cases à score égal — c'est le cas courant —
// les deux tris rendent donc des ordres différents, et la génération des îles
// diverge. Transcription de core/ArrayClass.cpp (ArraySort::qsort) d'avmplus.
// Les comparaisons de tailles de partitions y sont faites en entiers NON
// SIGNÉS : une différence négative devient un très grand nombre, ce qui
// change le côté exploré en premier — d'où les `>>> 0`.
export function avm2Sort(a, cmp) {
  let lo = 0, hi = a.length - 1;
  if (lo >= hi) return a;

  const swap = (i, j) => { const t = a[i]; a[i] = a[j]; a[j] = t; };
  const compare = (i, j) => cmp(a[i], a[j]);
  const pile = [];

  for (;;) {
    const size = hi - lo + 1;

    if (size < 4) {
      // les petites partitions sont traitées à la main, dans cet ordre exact
      if (size === 3) {
        if (compare(lo, lo + 1) > 0) {
          swap(lo, lo + 1);
          if (compare(lo + 1, lo + 2) > 0) {
            swap(lo + 1, lo + 2);
            if (compare(lo, lo + 1) > 0) swap(lo, lo + 1);
          }
        } else if (compare(lo + 1, lo + 2) > 0) {
          swap(lo + 1, lo + 2);
          if (compare(lo, lo + 1) > 0) swap(lo, lo + 1);
        }
      } else if (size === 2) {
        if (compare(lo, lo + 1) > 0) swap(lo, lo + 1);
      }
    } else {
      // le pivot est l'élément médian, ramené en tête
      const pivot = lo + Math.floor(size / 2);
      swap(pivot, lo);

      let left = lo, right = hi + 1;
      for (;;) {
        do { left++; } while (left <= hi && compare(left, lo) <= 0);
        do { right--; } while (right > lo && compare(right, lo) >= 0);
        if (right < left) break;
        swap(left, right);
      }
      swap(lo, right);

      // on empile la plus grande moitié et on poursuit sur la plus petite
      if (((right - 1 - lo) >>> 0) >= ((hi - left) >>> 0)) {
        if (lo + 1 < right) pile.push(lo, right - 1);
        if (left < hi) { lo = left; continue; }
      } else {
        if (left < hi) pile.push(left, hi);
        if (lo + 1 < right) { hi = right - 1; continue; }
      }
    }

    if (pile.length === 0) return a;
    hi = pile.pop();
    lo = pile.pop();
  }
}
