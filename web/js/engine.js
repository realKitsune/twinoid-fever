// Fever — moteur display-list façon Flash 9 (AS3), rendu canvas.
// Adapté du moteur Intrusion (AS2) : propriétés x/y/scaleX/alpha 0-1,
// addChild, gotoAndStop… Scène 400×436 logique @40fps, rendu ×2 (800×872).
// Les clips sont reconstruits depuis gfx/atlas_<jeu>.json (statiques aplatis +
// enfants nommés), généré par Fever_flash/tools/build_assets.py.

export const LOGIC_FPS = 40;
export const FRAME_MS = 1000 / LOGIC_FPS;
export const ZOOM = 2;

export { Rand } from './rand.js';

// Std.random de Haxe (non seedé)
export function random(n) { return n <= 0 ? 0 : Math.floor(Math.random() * n); }
export function mm(min, v, max) { return v < min ? min : (v > max ? max : v); }
export function cssCol(c, a = 1) {
  return `rgba(${(c >> 16) & 0xFF},${(c >> 8) & 0xFF},${c & 0xFF},${a})`;
}

// ===== Bibliothèque (atlas) =====
// Plusieurs SWF sources -> plusieurs atlas ; la résolution d'un linkage les
// parcourt tous (bumdum, bumdum2, white, hiko, com…).
export class Library {
  constructor() {
    this.atlases = [];   // {img, data}
  }
  add(img, data) {
    this.atlases.push({ img, data });
  }
  // Les ids de clips sont LOCAUX à chaque SWF : deux atlas peuvent utiliser le
  // même numéro. `prefer` (les données de l'atlas du clip parent) est donc
  // consulté d'abord, sinon un enfant nommé peut pointer vers un autre jeu.
  defOf(link, prefer = null) {
    const list = prefer ? [prefer, ...this.atlases.filter(a => a.data !== prefer.data)] : this.atlases;
    for (const a of list) {
      const id = typeof link === 'number' ? link : a.data.exports[link];
      if (id != null && a.data.clips[String(id)])
        return { id, def: a.data.clips[String(id)], img: a.img, data: a.data };
    }
    throw new Error('linkage inconnu : ' + link);
  }
  has(link) {
    return this.atlases.some(a => a.data.exports[link] != null);
  }
}

// ===== teinte héritée (setPercentColor sur un conteneur) =====
let INHERIT_TINT = null;
let INHERIT_ADD = 0;

// ===== DObj : base display object, sémantique AS3 =====
let UNIQ = 0;
export class DObj {
  constructor() {
    this.x = 0; this.y = 0;
    this.scaleX = 1; this.scaleY = 1;
    this.__rot = 0;             // degrés, comme Flash (setter : ramené dans ]-180,180])
    this.__alpha = 1;
    this.visible = true;
    this.children = [];
    this.parent = null;
    this.name = 'obj' + (UNIQ++);
    this.blendMode = null;
    this.filters = [];
    this.tint = null;           // {coef, color} — Col.setPercentColor
    this.colAdd = 0;            // offset additif (flash blanc)
    this.__mtx = null;          // matrice linéaire d'origine [a,b,c,d]
    this.mouseEnabled = true;
  }
  // DisplayObject.rotation : Flash ramène la valeur dans ]-180,180] à chaque
  // affectation (Pilul convertit avec 0.0174 ≠ π/180 : sans ça la dérive s'accumule)
  get rotation() { return this.__rot; }
  set rotation(r) {
    if (r > 180 || r <= -180) { r = r % 360; if (r > 180) r -= 360; else if (r <= -180) r += 360; }
    this.__rot = r;
  }
  // Flash 9 clampe alpha à [0,1] dès l'affectation
  get alpha() { return this.__alpha; }
  set alpha(a) { this.__alpha = mm(0, a, 1); }

  // DisplayObject.mask : l'objet masque n'est plus dessiné à sa place
  get mask() { return this.__maskObj || null; }
  set mask(m) {
    if (this.__maskObj) this.__maskObj.__isMask = false;
    this.__maskObj = m || null;
    if (m) m.__isMask = true;
  }
  get numChildren() { return this.children.length; }
  addChild(c) {
    if (c.parent) c.parent.removeChild(c);
    c.parent = this;
    this.children.push(c);
    return c;
  }
  addChildAt(c, i) {
    if (c.parent) c.parent.removeChild(c);
    c.parent = this;
    this.children.splice(mm(0, i, this.children.length), 0, c);
    return c;
  }
  removeChild(c) {
    const i = this.children.indexOf(c);
    if (i >= 0) this.children.splice(i, 1);
    c.parent = null;
    return c;
  }
  removeChildAt(i) { return this.removeChild(this.children[i]); }
  getChildIndex(c) { return this.children.indexOf(c); }
  getChildAt(i) { return this.children[i]; }
  contains(c) {
    for (let o = c; o; o = o.parent) if (o === this) return true;
    return false;
  }

  // souris en coordonnées locales (box.mouseX du jeu)
  get mouseX() { return this.globalToLocal(Stage.mx, Stage.my).x; }
  get mouseY() { return this.globalToLocal(Stage.mx, Stage.my).y; }
  globalToLocal(gx, gy) {
    // remonte la chaîne des parents puis inverse chaque transformation
    const chain = [];
    for (let o = this; o; o = o.parent) chain.push(o);
    let x = gx, y = gy;
    for (let i = chain.length - 1; i >= 0; i--) {
      const o = chain[i];
      x -= o.x; y -= o.y;
      if (o.rotation) {
        const r = -o.rotation * Math.PI / 180;
        const c = Math.cos(r), s = Math.sin(r);
        const tx = x * c - y * s, ty = x * s + y * c;
        x = tx; y = ty;
      }
      if (o.scaleX !== 1) x /= o.scaleX || 1e-9;
      if (o.scaleY !== 1) y /= o.scaleY || 1e-9;
      if (o.__mtx) {
        const [a, b, c2, d] = o.__mtx;
        const det = a * d - b * c2 || 1e-9;
        const tx = (x * d - y * c2) / det, ty = (y * a - x * b) / det;
        x = tx; y = ty;
      }
    }
    return { x, y };
  }

  localBounds() {
    let b = null;
    for (const c of this.children) {
      if (!c.visible) continue;
      const cb = c.localBounds();
      if (!cb) continue;
      const rot = c.rotation * Math.PI / 180;
      const pts = [[cb.x, cb.y], [cb.x + cb.w, cb.y], [cb.x, cb.y + cb.h], [cb.x + cb.w, cb.y + cb.h]];
      for (let [px, py] of pts) {
        px *= c.scaleX; py *= c.scaleY;
        if (rot) {
          const c0 = Math.cos(rot), s0 = Math.sin(rot);
          const tx = px * c0 - py * s0, ty = px * s0 + py * c0;
          px = tx; py = ty;
        }
        px += c.x; py += c.y;
        if (!b) b = { x0: px, y0: py, x1: px, y1: py };
        else {
          b.x0 = Math.min(b.x0, px); b.y0 = Math.min(b.y0, py);
          b.x1 = Math.max(b.x1, px); b.y1 = Math.max(b.y1, py);
        }
      }
    }
    return b ? { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 } : null;
  }
  get width() {
    const b = this.localBounds();
    return b ? b.w * Math.abs(this.scaleX) : 0;
  }
  set width(w) {
    const b = this.localBounds();
    if (b && b.w > 0) this.scaleX = w / b.w;
  }
  get height() {
    const b = this.localBounds();
    return b ? b.h * Math.abs(this.scaleY) : 0;
  }
  set height(h) {
    const b = this.localBounds();
    if (b && b.h > 0) this.scaleY = h / b.h;
  }

  render(ctx) {
    if (!this.visible || this.__alpha <= 0 || this.__skipRender) return;
    if (this.__isMask && !this.__maskPass) return;   // un masque n'est jamais dessiné lui-même (Flash)
    if (this.mask && !this.__maskPass) {
      // masque par objet quelconque (DisplayObject.mask) : l'objet est rendu
      // hors écran dans le repère courant, puis découpé par le masque
      // (destination-in), enfin composé sur ctx. Objet et masque doivent
      // partager le même parent (cas des fx du monde).
      const oc = maskCanvas(ctx.canvas.width, ctx.canvas.height);
      const c2 = oc.getContext('2d');
      c2.setTransform(1, 0, 0, 1, 0, 0);
      c2.clearRect(0, 0, oc.width, oc.height);
      const m = ctx.getTransform();
      c2.setTransform(m);
      c2.globalAlpha = 1;
      const savedMask = this.mask; this.mask = null;
      MASK_DEPTH++;
      this.render(c2);
      MASK_DEPTH--;
      this.mask = savedMask;
      c2.globalCompositeOperation = 'destination-in';
      c2.setTransform(m);
      const mk = this.mask;
      mk.__maskPass = true;
      mk.render(c2);
      mk.__maskPass = false;
      c2.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(oc, 0, 0);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(this.x, this.y);
    if (this.rotation) ctx.rotate(this.rotation * Math.PI / 180);
    if (this.scaleX !== 1 || this.scaleY !== 1) ctx.scale(this.scaleX, this.scaleY);
    if (this.__mtx) ctx.transform(this.__mtx[0], this.__mtx[1], this.__mtx[2], this.__mtx[3], 0, 0);
    ctx.globalAlpha *= this.__alpha;
    const prevOp = ctx.globalCompositeOperation;
    if (this.blendMode === 'screen') ctx.globalCompositeOperation = 'screen';
    else if (this.blendMode === 'overlay') ctx.globalCompositeOperation = 'overlay';
    else if (this.blendMode === 'add') ctx.globalCompositeOperation = 'lighter';
    // teinte posée sur un conteneur : héritée par tous les clips descendants
    const prevTint = INHERIT_TINT, prevAdd = INHERIT_ADD;
    if (this.tint) INHERIT_TINT = this.tint;
    if (this.colAdd) INHERIT_ADD = this.colAdd;
    let shadowSet = false, filterSet = false;
    for (const f of (this.filters || [])) {
      if (f.type === 'glow' && !f.inner) {
        ctx.shadowColor = cssCol(f.color, mm(0, f.alpha * Math.min(f.strength, 2), 1));
        ctx.shadowBlur = f.blur * ZOOM;
        shadowSet = true;
      } else if (f.type === 'shadow') {
        ctx.shadowColor = cssCol(f.color, f.alpha ?? 1);
        ctx.shadowOffsetX = (f.dx ?? 2) * ZOOM;
        ctx.shadowOffsetY = (f.dy ?? 2) * ZOOM;
        ctx.shadowBlur = (f.blur ?? 0) * ZOOM;
        shadowSet = true;
      } else if (f.type === 'blur' && f.blur >= 1 && typeof ctx.filter === 'string') {
        ctx.filter = `blur(${Math.min(f.blur, 32) / 2}px)`;
        filterSet = true;
      }
    }
    if (!this.__noDraw) this.draw(ctx);
    if (this.drawLayersAfter) this.drawLayersAfter(ctx, 0);
    let drawn = 0;
    for (const c of this.children) {
      if (c.__clip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(c.__clip.x, c.__clip.y, c.__clip.w, c.__clip.h);
        ctx.clip();
        c.render(ctx);
        ctx.restore();
      } else {
        c.render(ctx);
      }
      drawn++;
      if (this.drawLayersAfter) this.drawLayersAfter(ctx, drawn);
    }
    if (shadowSet) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
    if (filterSet) ctx.filter = 'none';
    ctx.globalCompositeOperation = prevOp;
    INHERIT_TINT = prevTint; INHERIT_ADD = prevAdd;
    ctx.restore();
  }
  draw(ctx) {}
}

// ===== Sprite AS3 avec graphics minimal (beginFill/drawRect/lineTo) =====
export class Graphics {
  constructor() { this.cmds = []; }
  clear() { this.cmds.length = 0; }
  beginFill(color, alpha = 1) { this.cmds.push({ op: 'fill', color, alpha }); }
  endFill() { this.cmds.push({ op: 'end' }); }
  lineStyle(w = 1, color = 0, alpha = 1) { this.cmds.push({ op: 'line', w, color, alpha }); }
  drawRect(x, y, w, h) { this.cmds.push({ op: 'rect', x, y, w, h }); }
  drawCircle(x, y, r) { this.cmds.push({ op: 'circle', x, y, r }); }
  moveTo(x, y) { this.cmds.push({ op: 'move', x, y }); }
  lineTo(x, y) { this.cmds.push({ op: 'lineTo', x, y }); }
  curveTo(cx, cy, x, y) { this.cmds.push({ op: 'curveTo', cx, cy, x, y }); }
  render(ctx) {
    let fill = null, stroke = null, path = null;
    const flushPath = () => {
      if (!path) return;
      if (fill) { ctx.fillStyle = cssCol(fill.color, fill.alpha); ctx.fill(); }
      if (stroke) { ctx.strokeStyle = cssCol(stroke.color, stroke.alpha); ctx.lineWidth = stroke.w; ctx.stroke(); }
      path = null;
    };
    for (const c of this.cmds) {
      switch (c.op) {
        case 'fill': flushPath(); fill = c; break;
        case 'line': stroke = c; break;
        case 'end': flushPath(); fill = null; break;
        case 'rect':
          if (fill) { ctx.fillStyle = cssCol(fill.color, fill.alpha); ctx.fillRect(c.x, c.y, c.w, c.h); }
          if (stroke) { ctx.strokeStyle = cssCol(stroke.color, stroke.alpha); ctx.lineWidth = stroke.w; ctx.strokeRect(c.x, c.y, c.w, c.h); }
          break;
        case 'circle':
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
          if (fill) { ctx.fillStyle = cssCol(fill.color, fill.alpha); ctx.fill(); }
          if (stroke) { ctx.strokeStyle = cssCol(stroke.color, stroke.alpha); ctx.lineWidth = stroke.w; ctx.stroke(); }
          break;
        case 'move':
          if (!path) { ctx.beginPath(); path = true; }
          ctx.moveTo(c.x, c.y);
          break;
        case 'lineTo':
          if (!path) { ctx.beginPath(); path = true; }
          ctx.lineTo(c.x, c.y);
          break;
        case 'curveTo':
          if (!path) { ctx.beginPath(); path = true; }
          ctx.quadraticCurveTo(c.cx, c.cy, c.x, c.y);
          break;
      }
    }
    flushPath();
  }
}
export class SP extends DObj {
  constructor() {
    super();
    this.graphics = new Graphics();
  }
  draw(ctx) { this.graphics.render(ctx); }
}

// ===== Clip : reconstitution d'un sprite de la bibliothèque =====
export class Clip extends DObj {
  constructor(lib, link, prefer = null) {
    super();
    this.lib = lib;
    const { id, def, img, data } = lib.defOf(link, prefer);
    this.clipId = id;
    this.def = def;
    this.img = img;
    this.atlas = { img, data };     // atlas d'origine, hérité par les enfants
    this.zoom = (data && data.zoom) || ZOOM;   // zoom de rendu propre à l'atlas
    this.__frame = 1;              // 1-based comme Flash
    this.__playing = def.nframes > 1;
    this.__labels = def.labels || {};
    this.__layers = (def.layers || []).map(l => ({ zi: l.zi, frames: l.frames }));
    for (const c of def.children) {
      let child;
      try {
        // enfant résolu dans l'atlas du parent en priorité (ids locaux au SWF)
        child = new Clip(lib, c.char, this.atlas);
      } catch (e) {
        child = new DObj();
      }
      child.x = c.tx; child.y = c.ty;
      if (c.mtx && (c.mtx[0] !== 1 || c.mtx[1] || c.mtx[2] || c.mtx[3] !== 1))
        child.__mtx = c.mtx;
      child.__frames = c.frames;   // frames où l'enfant existe (0-based)
      if (c.alphaMul != null && c.alphaMul !== 256)
        child.alpha = child.alpha * c.alphaMul / 256;
      if (c.alphaAdd)
        child.alpha = mm(0, child.alpha + c.alphaAdd / 256, 1);
      if (c.auto && child instanceof Clip) child.__playing = child.def.nframes > 1;
      child.__depth = c.depth ?? 0;
      for (const mk of (def.masks || []))
        if (c.depth > mk.depth && c.depth <= mk.clipDepth)
          child.__mask = mk;
      if (c.tr) child.__tr = c.tr;
      child.name = c.name;
      if (this[c.name] instanceof DObj && this[c.name].parent === this && this[c.name].name === c.name) {
        // homonymes (même nom d'instance, symbole différent selon la frame :
        // sub de CarFighter, body de Pixiz_faerie, cb1 de mcFrog) : mc.nom
        // désigne l'enfant présent sur la frame courante, comme en Flash
        const homonyms = this.__homonyms || (this.__homonyms = {});
        if (!homonyms[c.name]) {
          homonyms[c.name] = [this[c.name]];
          Object.defineProperty(this, c.name, {
            configurable: true, enumerable: true,
            get() { const l = homonyms[c.name]; return l.find(o => o.__present !== false) || l[0]; },
          });
        }
        homonyms[c.name].push(child);
      } else {
        this[c.name] = child;
      }
      this.addChild(child);
    }
    for (const t of (def.texts || [])) {
      const tf = new TextField();
      tf.x = t.x; tf.y = t.y;
      if (t.mtx && (t.mtx[0] !== 1 || t.mtx[1] || t.mtx[2] || t.mtx[3] !== 1))
        tf.__mtx = t.mtx;
      tf.__frames = t.frames;
      tf.width = t.w; tf.height = t.h;
      tf.size = t.size;
      tf.font = t.font || 'sans-serif';
      tf.textColor = t.color;
      tf.align = Number(t.align) || 0;
      tf.multiline = t.multiline;
      tf.wordWrap = t.wordWrap;
      tf.name = t.name;
      this[t.name] = tf;
      this.addChild(tf);
    }
    this.__fs = def.fs || null;    // scripts de timeline (stop/goto…) extraits du SWF
    this.__syncFrame();
    this.__runFrameScript();
  }
  // Exécute les actions posées sur la frame courante (frame_scripts.py) —
  // Flash les joue à chaque entrée dans la frame (lecture ou goto).
  __runFrameScript(depth = 0) {
    if (!this.__fs || depth > 8) return;
    const ops = this.__fs[String(this.__frame - 1)];
    if (!ops) return;
    for (const op of ops) {
      switch (op[0]) {
        case 'stop': this.__playing = false; break;
        case 'play': this.__playing = true; break;
        case 'gs': this.__frame = this.resolveFrame(op[1]); this.__playing = false; this.__syncFrame(); this.__runFrameScript(depth + 1); return;
        case 'gp': this.__frame = this.resolveFrame(op[1]); this.__playing = true; this.__syncFrame(); this.__runFrameScript(depth + 1); return;
        case 'gpRel': this.__frame = this.resolveFrame(this.__frame + op[1]); this.__playing = true; this.__syncFrame(); this.__runFrameScript(depth + 1); return;
        case 'gpRand': this.__frame = this.resolveFrame(random(op[1]) + op[2]); this.__playing = true; this.__syncFrame(); this.__runFrameScript(depth + 1); return;
        case 'remove': if (this.parent) this.parent.removeChild(this); break;
        case 'hide': this.visible = false; break;
        case 'rot': this.rotation += op[1]; break;
      }
    }
  }
  get totalFrames() { return this.def.nframes; }
  get currentFrame() { return this.__frame; }
  __syncFrame() {
    const fi = this.__frame - 1;
    for (const c of this.children) {
      if (c.__frames) c.__present = c.__frames.includes(fi) || (c.__frames.length && this.def.nframes === 1);
      if (c.__tr) {
        const t = c.__tr[String(fi)];
        if (t) {
          c.x = t[0];
          c.y = t[1];
          c.alpha = mm(0, t[2] + t[3], 1);
          if (t.length >= 8)
            c.__mtx = (t[4] === 1 && !t[5] && !t[6] && t[7] === 1) ? null : [t[4], t[5], t[6], t[7]];
        }
      }
    }
  }
  resolveFrame(f) {
    if (typeof f === 'string') {
      for (const [idx, name] of Object.entries(this.__labels))
        if (name === f) return Number(idx) + 1;
      // AS3 : une chaîne numérique vaut un numéro de frame
      const n = Number(f);
      if (!Number.isNaN(n)) return mm(1, Math.round(n), this.def.nframes);
      return this.__frame;
    }
    return mm(1, Math.round(f || 1), this.def.nframes);
  }
  // Flash 9 : un goto vers la frame COURANTE ne rejoue pas son script de frame
  // (RobinHood relance l'arc par gotoAndPlay("boing") alors qu'il y est déjà arrêté).
  gotoAndStop(f) { const nf = this.resolveFrame(f), ch = nf !== this.__frame; this.__frame = nf; this.__playing = false; this.__syncFrame(); if (ch) this.__runFrameScript(); }
  gotoAndPlay(f) { const nf = this.resolveFrame(f), ch = nf !== this.__frame; this.__frame = nf; this.__playing = true; this.__syncFrame(); if (ch) this.__runFrameScript(); }
  stop() { this.__playing = false; }
  play() { this.__playing = true; }
  nextFrame() { this.__frame = Math.min(this.def.nframes, this.__frame + 1); this.__playing = false; this.__syncFrame(); }
  prevFrame() { this.__frame = Math.max(1, this.__frame - 1); this.__playing = false; this.__syncFrame(); }
  frameRect() {
    const fr = this.def.frames[this.__frame - 1] || this.def.frames[0];
    return fr || null;
  }
  localBounds() {
    let b = null;
    const bb = this.def.bb;
    if (bb) {
      b = { x: bb[0], y: bb[1], w: bb[2], h: bb[3] };
    } else {
      const fr = this.frameRect();
      if (fr) b = { x: fr.ox / this.zoom, y: fr.oy / this.zoom, w: fr.w / this.zoom, h: fr.h / this.zoom };
    }
    const cb = super.localBounds();
    if (!cb) return b;
    if (!b) return cb;
    const x0 = Math.min(b.x, cb.x), y0 = Math.min(b.y, cb.y);
    const x1 = Math.max(b.x + b.w, cb.x + cb.w), y1 = Math.max(b.y + b.h, cb.y + cb.h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  render(ctx) {
    for (const c of this.children) {
      if (c.__frames && c.__present === false) c.__skipRender = true;
      if (c.__mask) {
        const mk = c.__mask;
        const pos = mk.pos[Math.min(this.__frame - 1, mk.pos.length - 1)] || [0, 0];
        c.__clip = { x: pos[0] + mk.bx, y: pos[1] + mk.by, w: mk.w, h: mk.h };
      }
    }
    super.render(ctx);
    for (const c of this.children) c.__skipRender = false;
  }
  drawRect(ctx, fr) {
    if (!fr) return;
    const img = this.img;
    const w = fr.w / this.zoom, h = fr.h / this.zoom;
    const tint = this.tint || INHERIT_TINT;
    const colAdd = this.colAdd || INHERIT_ADD;
    if ((tint && tint.coef > 0) || colAdd) {
      const tc = tintCanvas(fr.w, fr.h);
      const c2 = tc.getContext('2d');
      c2.clearRect(0, 0, fr.w, fr.h);
      c2.globalCompositeOperation = 'source-over';
      c2.drawImage(img, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h);
      if (tint && tint.coef > 0) {
        c2.globalCompositeOperation = 'source-atop';
        c2.fillStyle = cssCol(tint.color, mm(0, tint.coef, 1));
        c2.fillRect(0, 0, fr.w, fr.h);
      }
      if (colAdd) {
        const n = Math.abs(colAdd);
        c2.globalCompositeOperation = 'source-atop';
        c2.fillStyle = colAdd > 0 ? `rgba(255,255,255,${mm(0, n / 255, 1)})` : `rgba(0,0,0,${mm(0, n / 255, 1)})`;
        c2.fillRect(0, 0, fr.w, fr.h);
      }
      c2.globalCompositeOperation = 'source-over';
      ctx.drawImage(tc, 0, 0, fr.w, fr.h, fr.ox / this.zoom, fr.oy / this.zoom, w, h);
    } else {
      ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, fr.ox / this.zoom, fr.oy / this.zoom, w, h);
    }
  }
  draw(ctx) { this.drawRect(ctx, this.frameRect()); }
  drawLayersAfter(ctx, n) {
    for (const l of this.__layers) {
      if (l.zi !== n) continue;
      const fr = l.frames[Math.min(this.__frame - 1, l.frames.length - 1)] || l.frames[0];
      this.drawRect(ctx, fr);
    }
  }
}

// un canvas hors écran par niveau d'imbrication de masques
const MASK_CANVASES = [];
let MASK_DEPTH = 0;
function maskCanvas(w, h) {
  let cv = MASK_CANVASES[MASK_DEPTH];
  if (!cv) cv = MASK_CANVASES[MASK_DEPTH] = document.createElement('canvas');
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return cv;
}
let TINT_CANVAS = null;
function tintCanvas(w, h) {
  if (!TINT_CANVAS) {
    TINT_CANVAS = typeof document !== 'undefined'
      ? document.createElement('canvas')
      : new OffscreenCanvas(4, 4);
  }
  if (TINT_CANVAS.width < w) TINT_CANVAS.width = Math.ceil(w);
  if (TINT_CANVAS.height < h) TINT_CANVAS.height = Math.ceil(h);
  return TINT_CANVAS;
}

// ===== TextField =====
// Police par défaut : fv-nokia, la police pixel du jeu d'origine (8 px).
let MEASURE_CTX = null;
export function measureText(txt, size = 8, font = 'fv-nokia') {
  if (!MEASURE_CTX) MEASURE_CTX = document.createElement('canvas').getContext('2d');
  MEASURE_CTX.font = `${size}px "${font}", monospace`;
  return MEASURE_CTX.measureText(txt).width;
}
// coupe un texte en lignes tenant dans maxW (préserve les \n existants)
export function wrapText(txt, maxW, size = 8, font = 'fv-nokia') {
  const out = [];
  for (const para of String(txt).split('\n')) {
    let cur = '';
    for (const word of para.split(' ')) {
      const test = cur ? cur + ' ' + word : word;
      if (cur && measureText(test, size, font) > maxW) {
        out.push(cur);
        cur = word;
      } else cur = test;
    }
    out.push(cur);
  }
  return out;
}
export class TextField extends DObj {
  constructor() {
    super();
    this.text = '';
    this.textColor = 0xFFFFFF;
    this.size = 8;
    this.font = 'fv-nokia';
    this.align = 0;              // 0 gauche, 1 droite, 2 centre
    this.multiline = false;
    this.wordWrap = false;
    this.selectable = false;
    this.embedFonts = true;
    this.__w = 100; this.__h = 20;
  }
  get width() { return this.__w * this.scaleX; }
  set width(w) { this.__w = w / (this.scaleX || 1); }
  get height() { return this.__h * this.scaleY; }
  set height(h) { this.__h = h / (this.scaleY || 1); }
  get textWidth() {
    let w = 0;
    for (const l of String(this.text).split('\n')) w = Math.max(w, measureText(l, this.size, this.font));
    return Math.ceil(w);
  }
  get textHeight() { return String(this.text).split('\n').length * (this.size + 3); }
  localBounds() { return { x: 0, y: 0, w: this.__w, h: this.__h }; }
  draw(ctx) {
    if (!this.text) return;
    ctx.font = `${this.size}px "${this.font}", monospace`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = cssCol(this.textColor, 1);
    const lines = String(this.text).split('\n');
    let y = 1;
    for (const line of lines) {
      let x = 0;
      if (this.align === 2) x = Math.round((this.__w - ctx.measureText(line).width) / 2);
      else if (this.align === 1) x = Math.round(this.__w - ctx.measureText(line).width);
      ctx.fillText(line, x, y);
      y += this.size + 3;
    }
  }
}

// ===== DepthManager (mt.DepthManager, branche flash9) =====
// Portage fidèle : les plans sont des jalons invisibles dans la display-list
// du parent ; attach/add insèrent juste sous le jalon du plan.
export class DepthManager {
  constructor(r) {
    this.root = r;
    this.baseChildren = r.numChildren;
    this.plans = [];
  }
  getMC() { return this.root; }
  getPlan(n) {
    let pmc = this.plans[n];
    if (pmc != null) return pmc;
    pmc = new DObj();
    pmc.visible = false;
    pmc.name = 'Plan#' + n;
    this.root.addChildAt(pmc, this.getBottom(n));
    this.plans[n] = pmc;
    return pmc;
  }
  getBottom(plan) {
    let n = plan;
    while (--n >= 0) {
      const mc = this.plans[n];
      if (mc != null) return this.root.getChildIndex(mc) + 1;
    }
    return this.baseChildren;
  }
  getMCPlan(mc) {
    const idx = this.root.getChildIndex(mc);
    for (let p = 0; p < this.plans.length; p++) {
      const pmc = this.plans[p];
      if (pmc != null && this.root.getChildIndex(pmc) > idx) return p;
    }
    return 0;
  }
  attach(inst, plan) {
    const mc = new Clip(Stage.lib, inst);
    this.root.addChildAt(mc, this.root.getChildIndex(this.getPlan(plan)));
    return mc;
  }
  empty(plan) {
    const mc = new SP();
    this.root.addChildAt(mc, this.root.getChildIndex(this.getPlan(plan)));
    return mc;
  }
  add(mc, plan) {
    if (mc.parent != null) mc.parent.removeChild(mc);
    this.root.addChildAt(mc, this.root.getChildIndex(this.getPlan(plan)));
    return mc;
  }
  over(mc) {
    const plan = this.getMCPlan(mc);
    this.root.removeChild(mc);
    this.root.addChildAt(mc, this.root.getChildIndex(this.getPlan(plan)));
  }
  under(mc) {
    const plan = this.getMCPlan(mc);
    this.root.removeChild(mc);
    this.root.addChildAt(mc, this.getBottom(plan));
  }
  ysort(plan) {
    const start = this.getBottom(plan);
    const last = this.root.getChildIndex(this.getPlan(plan));
    const slice = this.root.children.slice(start, last);
    slice.sort((a, b) => a.y - b.y);
    for (let i = 0; i < slice.length; i++) this.root.children[start + i] = slice[i];
  }
  clear(plan) {
    const pmc = this.getPlan(plan);
    const pos = this.getBottom(plan);
    let count = this.root.getChildIndex(pmc) - pos;
    while (count > 0) {
      this.root.removeChildAt(pos);
      count--;
    }
  }
  iterPlan(plan, f) {
    const start = this.getBottom(plan);
    const last = this.root.getChildIndex(this.getPlan(plan));
    for (const c of this.root.children.slice(start, last)) f(c);
  }
  destroy() {
    while (this.root.numChildren > this.baseChildren)
      this.root.removeChildAt(this.baseChildren);
    this.plans = [];
  }
}

// ===== Key =====
export const Key = {
  LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, SPACE: 32, ENTER: 13, ESCAPE: 27,
  __down: new Set(),
  isDown(c) { return this.__down.has(c); },
};

// ===== Stage : boucle 40fps à pas fixe + entrées =====
export const Stage = {
  lib: null,
  root: null,
  canvas: null,
  ctx: null,
  scale: ZOOM,
  width: 400,
  height: 436,
  bgColor: 0xFFFFFF,
  mx: 0, my: 0,            // souris en coordonnées scène (0-400)
  mouseDown: false,
  paused: false,
  onTick: null,
  __listeners: { mouseDown: [], mouseUp: [], click: [] },

  addEventListener(type, fn) {
    (this.__listeners[type] || (this.__listeners[type] = [])).push(fn);
  },
  removeEventListener(type, fn) {
    const l = this.__listeners[type];
    if (l) this.__listeners[type] = l.filter(x => x !== fn);
  },
  __fire(type, e) {
    for (const fn of [...(this.__listeners[type] || [])]) fn(e);
  },

  init(canvas, lib) {
    this.canvas = canvas;
    this.lib = lib;
    this.ctx = canvas.getContext('2d');
    this.root = new DObj();
    this.root.name = '';
    this.bindInput();
    let acc = 0, last = performance.now();
    const loop = (t) => {
      requestAnimationFrame(loop);
      acc += t - last; last = t;
      if (acc > 200) acc = 200;    // pas de rattrapage massif après un onglet inactif
      let ticked = false;
      while (acc >= FRAME_MS) {
        acc -= FRAME_MS;
        if (!this.paused) this.tick();
        ticked = true;
      }
      if (ticked) this.render();
    };
    requestAnimationFrame(loop);
  },

  tick() {
    // avance les timelines des clips en lecture
    const adv = (o) => {
      if (o instanceof Clip && o.__playing) {
        o.__frame++;
        if (o.__frame > o.def.nframes) o.__frame = 1;
        o.__syncFrame();
        o.__runFrameScript();
      }
      for (const c of [...o.children]) adv(c);
    };
    adv(this.root);
    if (this.onTick) this.onTick();
  },

  render() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = cssCol(this.bgColor);
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.root.render(ctx);
  },

  bindInput() {
    const cv = this.canvas;
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (cv.width / r.width) / this.scale,
        y: (e.clientY - r.top) * (cv.height / r.height) / this.scale,
      };
    };
    cv.addEventListener('mousemove', (e) => {
      const p = pos(e);
      this.mx = p.x; this.my = p.y;
    });
    cv.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const p = pos(e);
      this.mx = p.x; this.my = p.y;
      this.mouseDown = true;
      this.__fire('mouseDown', p);
      e.preventDefault();
    });
    // mouseup sur window : un clic relâché hors canvas compte aussi (Flash stage)
    window.addEventListener('mouseup', (e) => {
      if (e.button !== 0) return;
      this.mouseDown = false;
      this.__fire('mouseUp', {});
    });
    window.addEventListener('keydown', (e) => {
      Key.__down.add(e.keyCode);
      if ([32, 37, 38, 39, 40].includes(e.keyCode)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => Key.__down.delete(e.keyCode));
  },
};

// ===== hit-test pixel (hitTestPoint shapeFlag de Flash) =====
export function clipAlphaAt(clip, lx, ly) {
  const fr = clip.frameRect ? clip.frameRect() : null;
  if (!fr) return false;
  const ax = Math.round(fr.x + lx * clip.zoom - fr.ox);
  const ay = Math.round(fr.y + ly * clip.zoom - fr.oy);
  if (ax < fr.x || ay < fr.y || ax >= fr.x + fr.w || ay >= fr.y + fr.h) return false;
  // Les pixels de la frame sont extraits UNE fois (ImageData mise en cache par
  // frame) : plus de canvas géant ni de getImageData par appel — Racer teste
  // la route 3× par tick sur l'atlas hiko et ramait sur certaines machines.
  let byImg = HIT_DATA.get(clip.img);
  if (!byImg) { byImg = new Map(); HIT_DATA.set(clip.img, byImg); }
  const key = fr.x + ',' + fr.y + ',' + fr.w + ',' + fr.h;
  let data = byImg.get(key);
  if (!data) {
    const cv = hitCanvas(fr.w, fr.h);
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.clearRect(0, 0, fr.w, fr.h);
    c.drawImage(clip.img, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h);
    data = c.getImageData(0, 0, fr.w, fr.h).data;
    byImg.set(key, data);
  }
  return data[((ay - fr.y) * fr.w + (ax - fr.x)) * 4 + 3] > 16;
}
const HIT_DATA = new Map();
let HIT_CANVAS = null;
function hitCanvas(w, h) {
  if (!HIT_CANVAS) HIT_CANVAS = document.createElement('canvas');
  if (HIT_CANVAS.width < w) HIT_CANVAS.width = w;
  if (HIT_CANVAS.height < h) HIT_CANVAS.height = h;
  return HIT_CANVAS;
}

// ===== chargements =====
export function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
}
export function loadJson(url) {
  return fetch(url).then(r => {
    if (!r.ok) throw new Error(url + ' → ' + r.status);
    return r.json();
  });
}
