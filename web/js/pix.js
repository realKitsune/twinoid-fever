// Portage du package pix (old_lib, rétro-porté depuis le SWF décompilé,
// complété par les sources mt/pix pour Store/Frame/Anim) vers canvas.
// - Store : spritesheet découpée en Frames + timelines nommées
// - Element : DObj qui blitte une frame (alignement 0.5/0.5 par défaut)
// - Sprite : Element animé, registre global pix.Sprite.all
// - Part : particule (vitesse, gravité, friction, timer/fade, sol)
// - Screen : rendu bitmap pixelisé du monde (échelle entière, sans lissage)
import { DObj, mm, random, cssCol } from './engine.js';

export class Frame {
  constructor(texture, x, y, w, h, fx = false, fy = false, rot = null) {
    this.texture = texture;      // canvas source (spritesheet traitée)
    this.x = x; this.y = y;
    this.width = w; this.height = h;
    this.swapX = fx; this.swapY = fy;
    this.rot = rot;
    this.ddx = 0; this.ddy = 0;
  }
  slice(dx, dy, ww, hh) {
    return new Frame(this.texture, this.x + dx, this.y + dy, ww, hh, this.swapX, this.swapY, this.rot);
  }
  // copyPixels sans alpha (remplace la zone) — utilisé pour composer le sol
  drawAt(ctx, x, y) {
    ctx.clearRect(x + this.ddx, y + this.ddy, this.width, this.height);
    this.drawAtWithAlpha(ctx, x, y);
  }
  drawAtWithAlpha(ctx, x, y) {
    ctx.drawImage(this.texture, this.x, this.y, this.width, this.height,
      x + this.ddx, y + this.ddy, this.width, this.height);
  }
  getPix(dx, dy) {
    const c = this.texture.getContext('2d');
    const d = c.getImageData(this.x + dx, this.y + dy, 1, 1).data;
    return ((d[3] << 24) | (d[0] << 16) | (d[1] << 8) | d[2]) >>> 0;
  }
}

export class Anim {
  constructor(el) {
    this.el = el;
    this.timeline = [0];
    this.cursor = 0;
    this.playSpeed = 1;
    this.loop = true;
    this.onFinish = () => {};
  }
  isFinished() { return this.cursor === this.timeline.length - 1; }
  update() {
    this.cursor += this.playSpeed;
    if (this.cursor >= this.timeline.length) {
      if (this.loop) this.cursor -= this.timeline.length;
      else { this.cursor = this.timeline.length - 1; this.playSpeed = 0; }
      this.onFinish();
    }
    if (this.cursor < 0) {
      if (this.loop) this.cursor += this.timeline.length;
      else { this.cursor = 0; this.playSpeed = 0; }
      this.onFinish();
    }
  }
  play(speed = 1.0) { this.playSpeed = speed; }
  stop() { this.play(0); }
  goto(n) { this.cursor = n; }
  gotoRandom() { this.cursor = random(this.timeline.length); }
  reverse() {
    this.playSpeed = -this.playSpeed;
    this.cursor = this.timeline.length - (1 + this.cursor);
  }
  getCurrentFrame() {
    return this.store.getFrame(this.timeline[Math.trunc(this.cursor)]);
  }
}

export class Store {
  constructor(texture) {
    this.texture = texture;       // canvas
    this.frames = [];
    this.index = new Map();
    this.timelines = new Map();
    this.lastIndex = 0;
    this.ddx = 0; this.ddy = 0;
  }
  addFrame(x, y, w, h, fx = false, fy = false, rot = null) {
    const fr = new Frame(this.texture, x, y, w, h, fx, fy, rot);
    fr.ddx = this.ddx; fr.ddy = this.ddy;
    this.frames.push(fr);
    return fr;
  }
  slice(sx, sy, w, h, xmax = 1, ymax = 1, flipX = false, flipY = false, rot = null) {
    for (let y = 0; y < ymax; y++)
      for (let x = 0; x < xmax; x++)
        this.addFrame(sx + x * w, sy + y * h, w, h, flipX, flipY, rot);
  }
  addIndex(str) {
    this.index.set(str, this.frames.length);
    this.lastIndex = this.frames.length;
  }
  addAnim(str, frames, rythm = null) {
    const a = [];
    let id = 0;
    for (const n of frames) {
      let max = 1;
      if (rythm != null) max = id < rythm.length ? rythm[id] : rythm[rythm.length - 1];
      for (let i = 0; i < max; i++) a.push(n + this.lastIndex);
      id++;
    }
    this.timelines.set(str, a);
  }
  setOffset(dx = 0, dy = 0) { this.ddx = dx; this.ddy = dy; }
  get(id = 0, str = null) {
    if (typeof id === 'string') { str = id; id = 0; }
    if (str != null) id += this.index.get(str);
    return this.frames[id];
  }
  getFrame(id) { return this.frames[id]; }
  getTimeline(str) { return this.timelines.get(str); }
  // getAnim : l'ancien pix construit un Anim jetable sur la timeline nommée
  getAnim(str) {
    const a = new Anim(null);
    const tl = this.timelines.get(str);
    if (!tl) throw new Error('anim inconnue : ' + str);
    a.timeline = tl;
    a.store = this;
    return a;
  }
  getAnims(names) { return names.map(n => this.getAnim(n)); }
}

// ===== Element =====
export class Element extends DObj {
  constructor() {
    super();
    this.frameAlignX = 0.5;
    this.frameAlignY = 0.5;
    this.currentFrame = null;
  }
  drawFrame(fr, ax = null, ay = null) {
    if (ax != null) this.frameAlignX = ax;
    if (ay != null) this.frameAlignY = ay;
    this.currentFrame = fr;
  }
  get width() { return this.currentFrame ? this.currentFrame.width * Math.abs(this.scaleX) : 0; }
  set width(w) { if (this.currentFrame && this.currentFrame.width) this.scaleX = w / this.currentFrame.width; }
  get height() { return this.currentFrame ? this.currentFrame.height * Math.abs(this.scaleY) : 0; }
  set height(h) { if (this.currentFrame && this.currentFrame.height) this.scaleY = h / this.currentFrame.height; }
  localBounds() {
    const fr = this.currentFrame;
    if (!fr) return super.localBounds();
    return { x: -Math.trunc(fr.width * this.frameAlignX) + fr.ddx,
             y: -Math.trunc(fr.height * this.frameAlignY) + fr.ddy,
             w: fr.width, h: fr.height };
  }
  draw(ctx) {
    const fr = this.currentFrame;
    if (!fr) return;
    const ox = -Math.trunc(fr.width * this.frameAlignX) + fr.ddx;
    const oy = -Math.trunc(fr.height * this.frameAlignY) + fr.ddy;
    const tint = this.tint;
    let src = fr.texture, sx = fr.x, sy = fr.y;
    if (tint && tint.mode === 'add') {
      // Col.overlay : CT additif exact (+couleur-128), mis en cache par
      // (frame, couleur) — l'océan repeint chaque tuile à chaque houle
      src = overlayCache(fr, tint.color);
      sx = 0; sy = 0;
    } else if (tint && tint.coef > 0) {
      const tc = elTintCanvas(fr.width, fr.height);
      const c2 = tc.getContext('2d');
      c2.globalCompositeOperation = 'source-over';
      c2.clearRect(0, 0, fr.width, fr.height);
      c2.drawImage(fr.texture, fr.x, fr.y, fr.width, fr.height, 0, 0, fr.width, fr.height);
      c2.globalCompositeOperation = 'source-atop';
      c2.fillStyle = cssCol(tint.color, mm(0, tint.coef, 1));
      c2.fillRect(0, 0, fr.width, fr.height);
      c2.globalCompositeOperation = 'source-over';
      src = tc; sx = 0; sy = 0;
    }
    if (fr.rot) { ctx.save(); ctx.rotate(fr.rot); }
    if (fr.swapX || fr.swapY) {
      ctx.save();
      ctx.scale(fr.swapX ? -1 : 1, fr.swapY ? -1 : 1);
      ctx.drawImage(src, sx, sy, fr.width, fr.height,
        fr.swapX ? -(ox + fr.width) : ox, fr.swapY ? -(oy + fr.height) : oy, fr.width, fr.height);
      ctx.restore();
    } else {
      ctx.drawImage(src, sx, sy, fr.width, fr.height, ox, oy, fr.width, fr.height);
    }
    if (fr.rot) ctx.restore();
  }
  kill() {
    if (this.parent) this.parent.removeChild(this);
  }
}
let EL_TINT = null;
function elTintCanvas(w, h) {
  if (!EL_TINT) EL_TINT = document.createElement('canvas');
  if (EL_TINT.width < w) EL_TINT.width = w;
  if (EL_TINT.height < h) EL_TINT.height = h;
  return EL_TINT;
}

// cache des frames sur-teintées additivement (clé : position frame + couleur)
const OVERLAY_CACHE = new Map();
function overlayCache(fr, color) {
  const key = fr.x + '_' + fr.y + '_' + fr.width + '_' + color;
  let cv = OVERLAY_CACHE.get(key);
  if (cv) return cv;
  if (OVERLAY_CACHE.size > 3000) OVERLAY_CACHE.clear();
  cv = document.createElement('canvas');
  cv.width = fr.width; cv.height = fr.height;
  const c = cv.getContext('2d');
  c.drawImage(fr.texture, fr.x, fr.y, fr.width, fr.height, 0, 0, fr.width, fr.height);
  const im = c.getImageData(0, 0, fr.width, fr.height);
  const d = im.data;
  const ar = ((color >> 16) & 0xFF) - 128;
  const ag = ((color >> 8) & 0xFF) - 128;
  const ab = (color & 0xFF) - 128;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = mm(0, d[i] + ar, 255);
    d[i + 1] = mm(0, d[i + 1] + ag, 255);
    d[i + 2] = mm(0, d[i + 2] + ab, 255);
  }
  c.putImageData(im, 0, 0);
  OVERLAY_CACHE.set(key, cv);
  return cv;
}

// ===== Sprite =====
export class Sprite extends Element {
  static all = [];
  constructor() {
    super();
    Sprite.all.push(this);
    this.anim = null;
    this.autoPos = true;
  }
  setAlign(ax, ay) { this.frameAlignX = ax; this.frameAlignY = ay; }
  setAnim(anim, keepCursor = true) {
    this.anim = anim;
    if (this.anim == null) return;
    this.anim.el = this;
    this.anim.loop = true;
    if (arguments.length > 1) this.anim.loop = keepCursor;
    this.drawFrame(this.anim.getCurrentFrame());
  }
  // chaîne d'anims : chacune joue une fois, la dernière boucle
  setAnims(anims) {
    const list = anims.slice();
    const next = () => {
      const a = list.shift();
      if (!a) return;
      this.setAnim(a);
      if (list.length > 0) {
        a.loop = false;
        a.onFinish = next;
      } else {
        a.loop = true;
      }
    };
    next();
  }
  update() {
    if (this.anim != null) {
      this.anim.update();
      if (this.visible && this.anim != null) {
        const fr = this.anim.getCurrentFrame();
        if (fr !== this.currentFrame) this.drawFrame(fr);
      }
    }
  }
  kill() {
    const i = Sprite.all.indexOf(this);
    if (i >= 0) Sprite.all.splice(i, 1);
    super.kill();
  }
}

// ===== Part =====
export class Part extends Sprite {
  constructor() {
    super();
    this.xx = 0; this.yy = 0;
    this.vx = 0; this.vy = 0;
    this.weight = 0;
    this.frict = 1;
    this.timer = null;
    this.fadeLimit = 10;
    this.fadeType = 0;
    this.ground = null;      // {y, bounceX, bounceY}
    this.sleep = null;
    this.onDeath = null;
    this.snapPix = true;
  }
  setPos(x, y) { this.xx = x; this.yy = y; this.updatePos(); }
  setGround(y, bounceX = 1, bounceY = 0.5) { this.ground = { y, bounceX, bounceY }; }
  updatePos() {
    this.x = this.snapPix ? Math.round(this.xx) : this.xx;
    this.y = this.snapPix ? Math.round(this.yy) : this.yy;
  }
  update() {
    if (this.sleep != null) {
      this.sleep--;
      if (this.sleep <= 0) { this.sleep = null; this.visible = true; }
      return;
    }
    this.vy += this.weight;
    this.vx *= this.frict;
    this.vy *= this.frict;
    this.xx += this.vx;
    this.yy += this.vy;
    if (this.ground != null && this.yy >= this.ground.y) {
      this.yy = this.ground.y;
      this.vx *= this.ground.bounceX;
      this.vy *= -this.ground.bounceY;
    }
    this.updatePos();
    if (this.timer != null) {
      this.timer--;
      if (this.timer < this.fadeLimit) {
        const c = this.timer / this.fadeLimit;
        switch (this.fadeType) {
          case 0: break;
          case 1: this.alpha = c; break;
          case 2: this.scaleX = this.scaleY = c; break;
          case 3: this.visible = this.timer % 4 < 2; break;
          case 4: this.tint = { coef: mm(0, (1 - c) * 0.7, 1), color: 0 }; break;
        }
      }
      if (this.timer <= 0) this.kill();
    }
    super.update();
  }
  kill() {
    if (this.onDeath) { const f = this.onDeath; this.onDeath = null; f(); }
    super.kill();
  }
}

// ===== Screen =====
// Rend un DObj racine dans un canvas basse résolution, affiché sans lissage.
export class Screen extends DObj {
  constructor(root, w, h, scale = 2) {
    super();
    this.rootRef = root;
    this.pixScale = scale;
    this.cv = document.createElement('canvas');
    this.cv.width = Math.trunc(w / scale);
    this.cv.height = Math.trunc(h / scale);
    this.ctx2 = this.cv.getContext('2d');
    this.filtersQueue = [];
  }
  update() {
    const c = this.ctx2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = this.bgFill || '#ff0000';
    c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.imageSmoothingEnabled = false;
    // comme BitmapData.draw : la transform du root lui-même est ignorée
    for (const ch of this.rootRef.children) ch.render(c);
  }
  draw(ctx) {
    ctx.imageSmoothingEnabled = false;
    const w = this.cv.width * this.pixScale, h = this.cv.height * this.pixScale;
    ctx.drawImage(this.cv, 0, 0, w, h);
    // flash blanc (mt.fx.Flash sur l'écran : CT additif approché par un voile)
    if (this.colAdd > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(this.colAdd / 255, 1)})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
  }
  kill() {
    if (this.parent) this.parent.removeChild(this);
  }
}
