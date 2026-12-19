// phx.js — portage de physaxe (Nicolas Cannasse, licence BSD), la
// bibliothèque physique 2D utilisée par Stacker, Pachinko et LabyBall.
// PORTÉ PAR OPUS 5 — à revérifier par Fable 5.
//
// Sources d'origine récupérées dans games/libs-haxe2/phx/ (dépôt
// ncannasse/physaxe) : Const, Vector, Axis, Material, Properties, Contact,
// Shape, Circle, Polygon, Body, Arbiter, Island, Collision, World,
// col/{AABB,BruteForce}. Transcription ligne à ligne, y compris les
// particularités du moteur :
//  - la correction de pénétration passe par des pseudo-vitesses (v_bias,
//    w_bias), comme dans Chipmunk dont physaxe s'inspire ;
//  - Island.energy n'est pas une énergie cinétique mais la somme lissée des
//    « motion » (v² + w²·30) divisée par sqrt(n) — c'est ce que Stacker
//    compare à 0.15 pour décider que la tour est stable ;
//  - Polygon.calculateInertia applique l'offset une seconde fois (les
//    sommets le portent déjà) : conservé tel quel, l'inertie des pièces en
//    dépend ;
//  - World.step supprime tous les 120 pas les corps sortis de la boite du
//    monde en appelant leur onDestroy — c'est ce qui détruit les pièces
//    tombées hors de l'écran.
// Non portés faute d'usage par les jeux : joints, Segment, Quantize,
// SortedList, Allocator (le pooling n'a pas d'intérêt ici), Timer, debug.

export const Const = {
  FMAX: 1e99,
  EPSILON: 1e-99,
  WORLD_BOUNDS_FREQ: 120,
  SLEEP_BIAS: 0.95,
  DEFAULT_SLEEP_EPSILON: 0.002,
  WAKEUP_FACTOR: 2,
  ANGULAR_TO_LINEAR: 30.0,
  XROT: (v, b) => v.x * b.rcos - v.y * b.rsin,
  YROT: (v, b) => v.x * b.rsin + v.y * b.rcos,
};

export class Vector {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
    this.next = null;
  }
  clone() { return new Vector(this.x, this.y); }
  set(x, y) { this.x = x; this.y = y; }
  dot(v) { return this.x * v.x + this.y * v.y; }
  cross(v) { return this.x * v.y - this.y * v.x; }
  plus(v) { return new Vector(this.x + v.x, this.y + v.y); }
  minus(v) { return new Vector(this.x - v.x, this.y - v.y); }
  mult(s) { return new Vector(this.x * s, this.y * s); }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y); }
  static normal(x, y) {
    const d = Math.sqrt(x * x + y * y);
    const k = d < Const.EPSILON ? 0 : 1 / d;
    return new Vector(-y * k, x * k);
  }
}

export class Axis {
  constructor(n, d) {
    this.n = n;
    this.d = d;
    this.next = null;
  }
  clone() { return new Axis(this.n.clone(), this.d); }
}

export class Material {
  constructor(restitution, friction, density) {
    this.restitution = restitution;
    this.friction = friction;
    this.density = density;
  }
}

let PID = 0;
export class Properties {
  constructor(linearFriction, angularFriction, biasCoef, maxMotion, maxDist) {
    this.id = PID++;
    this.count = 0;
    this.linearFriction = linearFriction;
    this.angularFriction = angularFriction;
    this.biasCoef = biasCoef;
    this.maxMotion = maxMotion;
    this.maxDist = maxDist;
    this.lfdt = 1;
    this.afdt = 1;
  }
}

Const.DEFAULT_MATERIAL = new Material(0.001, 0.81, 1);
Const.DEFAULT_PROPERTIES = new Properties(0.999, 0.999, 0.1, Const.FMAX, 0.5);

export class Contact {
  constructor() {
    this.px = 0; this.py = 0;
    this.nx = 0; this.ny = 0;
    this.dist = 0;
    this.r1x = 0; this.r1y = 0; this.r2x = 0; this.r2y = 0;
    this.r1nx = 0; this.r1ny = 0; this.r2nx = 0; this.r2ny = 0;
    this.nMass = 0; this.tMass = 0; this.bounce = 0;
    this.jnAcc = 0; this.jtAcc = 0; this.jBias = 0; this.bias = 0;
    this.hash = 0;
    this.updated = false;
    this.next = null;
  }
}

// ===== phx.col =====
export class AABB {
  constructor(left, top, right, bottom) {
    this.l = left; this.t = top; this.r = right; this.b = bottom;
  }
  intersects(a) { return !(a.l > this.r || a.r < this.l || a.t > this.b || a.b < this.t); }
  intersects2(a) { return this.l <= a.r && a.l <= this.r && this.t <= a.b && a.t <= this.b; }
  containsPoint(v) { return !(v.y < this.t || v.y > this.b || v.x < this.l || v.x > this.r); }
}

export class BruteForce {
  constructor() {
    this.shapes = [];
    this.callb = null;
  }
  init(bounds, callb) { this.callb = callb; this.shapes = []; }
  addShape(s) { this.shapes.unshift(s); }
  removeShape(s) {
    const i = this.shapes.indexOf(s);
    if (i >= 0) this.shapes.splice(i, 1);
  }
  collide() {
    const l = this.shapes;
    for (let i = 0; i < l.length; i++) {
      const box1 = l[i].aabb;
      for (let j = i + 1; j < l.length; j++)
        if (box1.intersects2(l[j].aabb)) this.callb.onCollide(l[i], l[j]);
    }
  }
  pick(box) { return this.shapes.filter(s => s.aabb.intersects(box)); }
  syncShape() {}
  commit() {}
  validate() { return true; }
}

export const col = { AABB, BruteForce };

// ===== Shapes =====
let SID = 0;
export class Shape {
  static CIRCLE = 0;
  static SEGMENT = 1;
  static POLYGON = 2;
  constructor(type, material) {
    this.id = SID++;
    this.groups = 1;
    this.type = type;
    this.material = material == null ? Const.DEFAULT_MATERIAL : material;
    this.area = 0;
    this.body = null;
    this.offset = null;
    this.circle = null;
    this.polygon = null;
    this.aabb = new AABB(0, 0, 0, 0);
  }
  update() {}
  calculateInertia() { return 1; }
  static makeBox(width, height, px = null, py = null, mat = null) {
    if (px == null) px = -width / 2;
    if (py == null) py = -height / 2;
    return new Polygon([
      new Vector(0, 0),
      new Vector(0, height),
      new Vector(width, height),
      new Vector(width, 0),
    ], new Vector(px, py), mat);
  }
}

export class Circle extends Shape {
  constructor(radius, offset, material = null) {
    super(Shape.CIRCLE, material);
    this.circle = this;
    this.offset = offset.clone();
    this.c = offset.clone();
    this.r = radius;
    this.area = Math.PI * radius * radius;
    this.tC = this.c.clone();
  }
  update() {
    const b = this.body;
    this.tC.x = b.x + Const.XROT(this.c, b);
    this.tC.y = b.y + Const.YROT(this.c, b);
    this.aabb.l = this.tC.x - this.r;
    this.aabb.r = this.tC.x + this.r;
    this.aabb.t = this.tC.y - this.r;
    this.aabb.b = this.tC.y + this.r;
  }
  calculateInertia() {
    return 0.5 * (this.r * this.r) + this.offset.dot(this.offset);
  }
}

export class Polygon extends Shape {
  constructor(vl, offset, material = null) {
    super(Shape.POLYGON, material);
    this.polygon = this;
    this.offset = offset;
    this.initVertexes(vl);
  }
  initVertexes(vl) {
    let l_verts = null, l_tVerts = null, l_axes = null, l_tAxes = null;
    const count = vl.length;
    this.vcount = count;
    this.area = 0;
    const off = this.offset != null;
    for (let i = 0; i < count; i++) {
      const v0 = vl[i];
      const v1 = vl[(i + 1) % count];
      const v2 = vl[(i + 2) % count];
      this.area += v1.x * (v0.y - v2.y);

      const v = off ? v0.plus(this.offset) : v0;
      const n = Vector.normal(v1.x - v0.x, v1.y - v0.y);
      const a = new Axis(n, n.dot(v));

      const vt = v.clone();
      const at = a.clone();

      if (i === 0) {
        this.verts = v;
        this.tVerts = vt;
        this.axes = a;
        this.tAxes = at;
      } else {
        l_verts.next = v;
        l_tVerts.next = vt;
        l_axes.next = a;
        l_tAxes.next = at;
      }
      l_verts = v; l_tVerts = vt; l_axes = a; l_tAxes = at;
    }
    this.area *= 0.5;
  }
  update() {
    let v = this.verts, tv = this.tVerts;
    const body = this.body, aabb = this.aabb;
    aabb.l = aabb.t = Const.FMAX;
    aabb.r = aabb.b = -Const.FMAX;
    while (v != null) {
      tv.x = body.x + Const.XROT(v, body);
      tv.y = body.y + Const.YROT(v, body);
      if (tv.x < aabb.l) aabb.l = tv.x;
      if (tv.x > aabb.r) aabb.r = tv.x;
      if (tv.y < aabb.t) aabb.t = tv.y;
      if (tv.y > aabb.b) aabb.b = tv.y;
      v = v.next; tv = tv.next;
    }
    let a = this.axes, ta = this.tAxes;
    while (a != null) {
      const n = a.n;
      ta.n.x = Const.XROT(n, body);
      ta.n.y = Const.YROT(n, body);
      ta.d = body.x * ta.n.x + body.y * ta.n.y + a.d;
      a = a.next; ta = ta.next;
    }
  }
  calculateInertia() {
    const tmp = [];
    let v = this.verts;
    while (v != null) {
      tmp.push(new Vector(v.x + this.offset.x, v.y + this.offset.y));
      v = v.next;
    }
    let sum1 = 0, sum2 = 0;
    for (let i = 0; i < this.vcount; i++) {
      const v0 = tmp[i];
      const v1 = tmp[(i + 1) % this.vcount];
      const a = v1.cross(v0);
      const b = v0.dot(v0) + v0.dot(v1) + v1.dot(v1);
      sum1 += a * b;
      sum2 += a;
    }
    return sum1 / (6 * sum2);
  }
}

// ===== Body =====
let BID = 0;
export class Body {
  constructor(x, y, props = null) {
    this.id = BID++;
    this.properties = props == null ? Const.DEFAULT_PROPERTIES : props;
    this.x = x;
    this.y = y;
    this.v = new Vector(0, 0);
    this.f = new Vector(0, 0);
    this.v_bias = new Vector(0, 0);
    this.a = 0; this.w = 0; this.t = 0; this.w_bias = 0;
    this.rcos = 1; this.rsin = 0;
    this.motion = 0;
    this.isStatic = false;
    this.island = null;
    this.mass = 0; this.invMass = 0;
    this.inertia = 0; this.invInertia = 0;
    this.shapes = [];
    this.arbiters = [];
    this.onDestroy = null;
  }
  addShape(s) { this.shapes.unshift(s); s.body = this; }
  removeShape(s) {
    const i = this.shapes.indexOf(s);
    if (i >= 0) this.shapes.splice(i, 1);
    s.body = null;
  }
  updatePhysics() {
    let m = 0, i = 0;
    for (const s of this.shapes) {
      const sm = s.area * s.material.density;
      m += sm;
      i += s.calculateInertia() * sm;
    }
    if (m > 0) { this.mass = m; this.invMass = 1 / m; }
    else { this.mass = Infinity; this.invMass = 0; this.isStatic = true; }
    if (i > 0) { this.inertia = i; this.invInertia = 1 / i; }
    else { this.inertia = Infinity; this.invInertia = 0; }
  }
  preventRotation() { this.inertia = Infinity; this.invInertia = 0; }
  setAngle(a) {
    this.a = a;
    this.rcos = Math.cos(a);
    this.rsin = Math.sin(a);
  }
  setPos(x, y, a = null) {
    this.x = x;
    this.y = y;
    if (a != null) this.setAngle(a);
  }
  setSpeed(vx, vy, w = null) {
    this.v.x = vx;
    this.v.y = vy;
    if (w != null) this.w = w;
  }
}

// ===== Arbiter =====
export class Arbiter {
  constructor() {
    this.contacts = null;
    this.friction = 0;
    this.restitution = 0;
    this.bias = 0;
    this.maxDist = 0;
    this.s1 = null;
    this.s2 = null;
    this.stamp = 0;
    this.island = null;
    this.sleeping = false;
  }
  assign(s1, s2) {
    this.s1 = s1;
    this.s2 = s2;
    const m1 = s1.material, m2 = s2.material;
    const p1 = s1.body.properties, p2 = s2.body.properties;
    this.restitution = m1.restitution > m2.restitution ? m1.restitution : m2.restitution;
    this.friction = Math.sqrt(m1.friction * m2.friction);
    this.bias = p1.biasCoef > p2.biasCoef ? p1.biasCoef : p2.biasCoef;
    this.maxDist = p1.maxDist > p2.maxDist ? p2.maxDist : p1.maxDist;
  }
  injectContact(p, n, nCoef, dist, hash) {
    let c = this.contacts;
    while (c != null) {
      if (hash === c.hash) break;
      c = c.next;
    }
    if (c == null) {
      c = new Contact();
      c.hash = hash;
      c.jnAcc = c.jtAcc = 0;
      c.next = this.contacts;
      this.contacts = c;
    }
    c.px = p.x;
    c.py = p.y;
    c.nx = n.x * nCoef;
    c.ny = n.y * nCoef;
    c.dist = dist;
    c.updated = true;
  }
  bodyImpulse(c, b1, b2, cjTx, cjTy) {
    b1.v.x -= cjTx * b1.invMass;
    b1.v.y -= cjTy * b1.invMass;
    b1.w -= b1.invInertia * (c.r1x * cjTy - c.r1y * cjTx);
    b2.v.x += cjTx * b2.invMass;
    b2.v.y += cjTy * b2.invMass;
    b2.w += b2.invInertia * (c.r2x * cjTy - c.r2y * cjTx);
  }
  preStep(dt) {
    const b1 = this.s1.body, b2 = this.s2.body;
    const mass_sum = b1.invMass + b2.invMass;
    let c = this.contacts, prev = null;
    while (c != null) {
      if (!c.updated) {
        const old = c;
        c = c.next;
        if (prev == null) this.contacts = c; else prev.next = c;
        old.next = null;
        continue;
      }
      c.updated = false;

      c.r1x = c.px - b1.x;
      c.r1y = c.py - b1.y;
      c.r2x = c.px - b2.x;
      c.r2y = c.py - b2.y;

      c.r1nx = -c.r1y; c.r1ny = c.r1x;
      c.r2nx = -c.r2y; c.r2ny = c.r2x;

      const r1cn = c.r1x * c.ny - c.r1y * c.nx;
      const r2cn = c.r2x * c.ny - c.r2y * c.nx;
      const kn = mass_sum + (b1.invInertia * r1cn * r1cn) + (b2.invInertia * r2cn * r2cn);
      c.nMass = 1 / kn;

      const tx = -c.ny, ty = c.nx;
      const r1ct = c.r1x * ty - c.r1y * tx;
      const r2ct = c.r2x * ty - c.r2y * tx;
      const kt = mass_sum + b1.invInertia * r1ct * r1ct + b2.invInertia * r2ct * r2ct;
      c.tMass = 1 / kt;

      c.bias = -this.bias * (c.dist + this.maxDist);
      c.jBias = 0;

      const vrx = (c.r2nx * b2.w + b2.v.x) - (c.r1nx * b1.w + b1.v.x);
      const vry = (c.r2ny * b2.w + b2.v.y) - (c.r1ny * b1.w + b1.v.y);
      c.bounce = (c.nx * vrx + c.ny * vry) * this.restitution * dt;

      const cjTx = (c.nx * c.jnAcc) + (tx * c.jtAcc);
      const cjTy = (c.ny * c.jnAcc) + (ty * c.jtAcc);
      this.bodyImpulse(c, b1, b2, cjTx, cjTy);

      prev = c;
      c = c.next;
    }
  }
  applyImpulse() {
    const b1 = this.s1.body, b2 = this.s2.body;
    let c = this.contacts;
    while (c != null) {
      const vbn =
        ((c.r2nx * b2.w_bias + b2.v_bias.x) - (c.r1nx * b1.w_bias + b1.v_bias.x)) * c.nx +
        ((c.r2ny * b2.w_bias + b2.v_bias.y) - (c.r1ny * b1.w_bias + b1.v_bias.y)) * c.ny;

      let jbn = (c.bias - vbn) * c.nMass;
      const jbnOld = c.jBias;
      c.jBias = jbnOld + jbn;
      if (c.jBias < 0) c.jBias = 0;
      jbn = c.jBias - jbnOld;

      let cjTx = c.nx * jbn;
      let cjTy = c.ny * jbn;

      b1.v_bias.x -= cjTx * b1.invMass;
      b1.v_bias.y -= cjTy * b1.invMass;
      b1.w_bias -= b1.invInertia * (c.r1x * cjTy - c.r1y * cjTx);

      b2.v_bias.x += cjTx * b2.invMass;
      b2.v_bias.y += cjTy * b2.invMass;
      b2.w_bias += b2.invInertia * (c.r2x * cjTy - c.r2y * cjTx);

      const vrx = (c.r2nx * b2.w + b2.v.x) - (c.r1nx * b1.w + b1.v.x);
      const vry = (c.r2ny * b2.w + b2.v.y) - (c.r1ny * b1.w + b1.v.y);

      let jn = (c.bounce + (vrx * c.nx + vry * c.ny)) * c.nMass;
      const jnOld = c.jnAcc;
      c.jnAcc = jnOld - jn;
      if (c.jnAcc < 0) c.jnAcc = 0;
      jn = c.jnAcc - jnOld;

      const vrt = c.nx * vry - c.ny * vrx;

      const jtMax = this.friction * c.jnAcc;
      let jt = vrt * c.tMass;
      const jtOld = c.jtAcc;
      c.jtAcc = jtOld - jt;
      if (c.jtAcc < -jtMax) c.jtAcc = -jtMax;
      else if (c.jtAcc > jtMax) c.jtAcc = jtMax;
      jt = c.jtAcc - jtOld;

      cjTx = c.nx * jn - c.ny * jt;
      cjTy = c.ny * jn + c.nx * jt;
      this.bodyImpulse(c, b1, b2, cjTx, cjTy);

      c = c.next;
    }
  }
}

// ===== Island =====
let IID = 0;
export class Island {
  constructor(w) {
    this.id = IID++;
    this.world = w;
    this.sleeping = false;
    this.energy = 0;
    this.bodies = [];
    this.joints = [];
    this.arbiters = [];
  }
  solve(dt, invDt, iterations) {
    const g = this.world.gravity;
    for (const b of this.bodies) {
      const v = b.v, p = b.properties;
      v.x = v.x * p.lfdt + (g.x + b.f.x * b.invMass) * dt;
      v.y = v.y * p.lfdt + (g.y + b.f.y * b.invMass) * dt;
      b.w = b.w * p.afdt + b.t * b.invInertia * dt;
    }

    for (const a of this.arbiters) a.preStep(dt);

    for (let i = 0; i < iterations; i++)
      for (const a of this.arbiters) a.applyImpulse();

    const bf = this.world.broadphase;
    let e = 0, n = 0;
    for (const b of this.bodies) {
      let motion = b.v.x * b.v.x + b.v.y * b.v.y + b.w * b.w * Const.ANGULAR_TO_LINEAR;
      if (motion > b.properties.maxMotion) {
        const k = Math.sqrt(b.properties.maxMotion / motion);
        b.v.x *= k; b.v.y *= k; b.w *= k;
        motion *= k * k;
      }
      b.x += b.v.x * dt + b.v_bias.x;
      b.y += b.v.y * dt + b.v_bias.y;
      b.a += b.w * dt + b.w_bias;
      b.rcos = Math.cos(b.a);
      b.rsin = Math.sin(b.a);
      b.motion = b.motion * Const.SLEEP_BIAS + (1 - Const.SLEEP_BIAS) * motion;
      b.f.x = b.f.y = b.t = 0;
      b.v_bias.x = b.v_bias.y = b.w_bias = 0;
      e += b.motion;
      n++;
      for (const s of b.shapes) {
        s.update();
        bf.syncShape(s);
      }
    }
    this.energy = e / Math.sqrt(n);
    if (this.energy < this.world.sleepEpsilon) {
      for (const b of this.bodies) {
        b.v.x = 0; b.v.y = 0; b.w = 0;
      }
      for (const a of this.arbiters) a.sleeping = true;
      this.sleeping = true;
    }
  }
}

// ===== Collision =====
export class Collision {
  testShapes(s1, s2, a) {
    if (s1.type === Shape.POLYGON && s2.type === Shape.POLYGON)
      return this.poly2poly(s1.polygon, s2.polygon, a);
    if (s1.type === Shape.CIRCLE) {
      if (s2.type === Shape.POLYGON) return this.circle2poly(s1.circle, s2.polygon, a);
      if (s2.type === Shape.CIRCLE) return this.circle2circle(s1.circle, s2.circle, a);
    }
    return false;   // segments : non portés (aucun jeu n'en utilise)
  }
  polyAxisProject(s, n, d) {
    let v = s.tVerts;
    let min = Const.FMAX;
    while (v != null) {
      const k = n.dot(v);
      if (k < min) min = k;
      v = v.next;
    }
    return min - d;
  }
  poly2poly(shape1, shape2, arb) {
    let max1 = -Const.FMAX, axis1 = null;
    let a = shape1.tAxes;
    while (a != null) {
      const min = this.polyAxisProject(shape2, a.n, a.d);
      if (min > 0) return false;
      if (min > max1) { max1 = min; axis1 = a; }
      a = a.next;
    }
    let max2 = -Const.FMAX, axis2 = null;
    a = shape2.tAxes;
    while (a != null) {
      const min = this.polyAxisProject(shape1, a.n, a.d);
      if (min > 0) return false;
      if (min > max2) { max2 = min; axis2 = a; }
      a = a.next;
    }
    if (max1 > max2) this.findVerts(arb, shape1, shape2, axis1, 1, max1);
    else this.findVerts(arb, shape1, shape2, axis2, -1, max2);
    return true;
  }
  findVerts(arb, poly1, poly2, n, nCoef, dist) {
    // l'identifiant du contact doit être commutatif : les polygones
    // peuvent être échangés d'un pas à l'autre
    let id = poly1.id > poly2.id ? 0 : 65000;
    let c = 0;
    let v = poly1.tVerts;
    while (v != null) {
      if (this.polyContainsPoint(poly2, v)) {
        arb.injectContact(v, n.n, nCoef, dist, id);
        if (++c > 1) return;
      }
      id++;
      v = v.next;
    }
    id = poly1.id > poly2.id ? 65000 : 0;
    v = poly2.tVerts;
    while (v != null) {
      if (this.polyContainsPoint(poly1, v)) {
        arb.injectContact(v, n.n, nCoef, dist, id);
        if (++c > 1) return;
      }
      id++;
      v = v.next;
    }
  }
  circle2circle(c1, c2, arb) {
    return this.circle2circleQuery(arb, c1.tC, c2.tC, c1.r, c2.r);
  }
  circle2circleQuery(arb, p1, p2, r1, r2) {
    const minDist = r1 + r2;
    const x = p2.x - p1.x;
    const y = p2.y - p1.y;
    const distSqr = x * x + y * y;
    if (distSqr >= minDist * minDist) return false;
    const dist = Math.sqrt(distSqr);
    const invDist = dist < Const.EPSILON ? 0 : 1 / dist;
    const df = 0.5 + (r1 - 0.5 * minDist) * invDist;
    arb.injectContact(new Vector(p1.x + x * df, p1.y + y * df),
      new Vector(x * invDist, y * invDist), 1.0, dist - minDist, 0);
    return true;
  }
  circle2poly(circle, poly, arb) {
    let a0 = null, v0 = null;
    let a = poly.tAxes, v = poly.tVerts;
    let min = -Const.FMAX;
    while (a != null) {
      const dist = a.n.dot(circle.tC) - a.d - circle.r;
      if (dist > 0) return false;
      if (dist > min) { min = dist; a0 = a; v0 = v; }
      a = a.next; v = v.next;
    }
    const n = a0.n;
    const v1 = v0.next == null ? poly.tVerts : v0.next;
    const dt = n.cross(circle.tC);
    if (dt < n.cross(v1)) return this.circle2circleQuery(arb, circle.tC, v1, circle.r, 0);
    if (dt >= n.cross(v0)) return this.circle2circleQuery(arb, circle.tC, v0, circle.r, 0);
    const nx = n.x * (circle.r + min * 0.5);
    const ny = n.y * (circle.r + min * 0.5);
    arb.injectContact(new Vector(circle.tC.x - nx, circle.tC.y - ny), n, -1.0, min, 0);
    return true;
  }
  polyContainsPoint(s, p) {
    let a = s.tAxes;
    while (a != null) {
      if (a.n.dot(p) > a.d) return false;
      a = a.next;
    }
    return true;
  }
  testPoint(s, p) {
    if (s.type === Shape.POLYGON) return this.polyContainsPoint(s.polygon, p);
    if (s.type === Shape.CIRCLE) {
      const c = s.circle;
      const dx = c.tC.x - p.x, dy = c.tC.y - p.y;
      return dx * dx + dy * dy <= c.r * c.r;
    }
    return false;
  }
}

// ===== World =====
export class World {
  constructor(worldBoundary, broadphase) {
    this.bodies = [];
    this.joints = [];
    this.arbiters = [];
    this.properties = new Map();
    this.gravity = new Vector(0, 0);
    this.stamp = 0;
    this.debug = false;
    this.useIslands = true;
    this.sleepEpsilon = Const.DEFAULT_SLEEP_EPSILON;
    this.boundsCheck = Const.WORLD_BOUNDS_FREQ;
    this.collision = new Collision();
    this.staticBody = new Body(0, 0);
    this.staticBody.island = new Island(this);
    this.staticBody.updatePhysics();
    this.box = worldBoundary;
    this.broadphase = broadphase;
    broadphase.init(this.box, this, this.staticBody);
    this.islands = [];
    this.waitingBodies = [];
    this.testedCollisions = 0;
    this.activeCollisions = 0;
  }

  buildIslands() {
    const stack = [];
    for (const b0 of this.waitingBodies) {
      if (b0.island != null || b0.isStatic) continue;
      const i = new Island(this);
      this.islands.unshift(i);
      stack.unshift(b0);
      b0.island = i;
      while (true) {
        const b = stack.shift();
        if (b == null) break;
        i.bodies.unshift(b);
        for (const a of b.arbiters) {
          if (a.island != null) continue;
          i.arbiters.unshift(a);
          a.island = i;
          const b1 = a.s1.body;
          if (b1.island == null && !b1.isStatic) { b1.island = i; stack.unshift(b1); }
          const b2 = a.s2.body;
          if (b2.island == null && !b2.isStatic) { b2.island = i; stack.unshift(b2); }
        }
      }
    }
    this.waitingBodies = [];
  }

  step(dt = 1, iterations = 5) {
    if (dt < Const.EPSILON) dt = 0;
    const invDt = dt === 0 ? 0 : 1 / dt;
    for (const p of this.properties.values()) {
      p.lfdt = Math.pow(p.linearFriction, dt);
      p.afdt = Math.pow(p.angularFriction, dt);
    }

    if (this.useIslands) this.buildIslands();
    else {
      const i = new Island(this);
      i.bodies = this.bodies;
      i.arbiters = this.arbiters;
      i.joints = this.joints;
      this.sleepEpsilon = 0;
      this.islands = [i];
    }

    for (const i of this.islands) if (!i.sleeping) i.solve(dt, invDt, iterations);

    // arbiters trop vieux : contact rompu
    for (const a of this.arbiters.slice())
      if (this.stamp - a.stamp > 3) {
        const b1 = a.s1.body, b2 = a.s2.body;
        this.rm(b1.arbiters, a);
        this.rm(b2.arbiters, a);
        this.rm(this.arbiters, a);
        this.destroyIsland(b1.island);
        this.destroyIsland(b2.island);
      }

    this.broadphase.commit();
    this.testedCollisions = 0;
    this.activeCollisions = 0;
    this.broadphase.collide();

    this.stamp++;
    if (this.boundsCheck > 0 && this.stamp % this.boundsCheck === 0) {
      const tmp = this.bodies.slice();
      for (const s of this.broadphase.pick(this.box)) this.rm(tmp, s.body);
      for (const b of tmp)
        if (this.removeBody(b) && b.onDestroy) b.onDestroy();
    }
  }

  rm(arr, o) {
    const i = arr.indexOf(o);
    if (i >= 0) { arr.splice(i, 1); return true; }
    return false;
  }

  destroyIsland(i) {
    if (i == null || !this.useIslands) return;
    if (!this.rm(this.islands, i)) return;
    for (const b of i.bodies) {
      b.island = null;
      this.waitingBodies.unshift(b);
    }
    for (const a of i.arbiters) {
      a.sleeping = false;
      a.island = null;
    }
  }

  onCollide(s1, s2) {
    let b1 = s1.body, b2 = s2.body;
    this.testedCollisions++;
    if (b1 === b2 || (s1.groups & s2.groups) === 0) return false;

    // testShapes attend le cercle en premier (CIRCLE < SEGMENT < POLYGON)
    if (s1.type > s2.type) {
      const t = s1; s1 = s2; s2 = t;
      b1 = s1.body; b2 = s2.body;
    }

    let pairFound = true;
    let a = null;
    for (const arb of b1.arbiters)
      if ((arb.s1 === s1 && arb.s2 === s2) || (arb.s1 === s2 && arb.s2 === s1)) { a = arb; break; }
    if (a == null) {
      a = new Arbiter();
      a.assign(s1, s2);
      pairFound = false;
    } else if (a.sleeping) {
      a.stamp = this.stamp;
      return true;
    } else if (a.stamp === this.stamp) return true;   // déjà traité ce pas

    a.sleeping = false;
    this.activeCollisions++;

    const c = this.collision.testShapes(s1, s2, a);
    if (c) {
      a.stamp = this.stamp;
      if (pairFound) {
        a.s1 = s1;
        a.s2 = s2;
      } else {
        this.arbiters.unshift(a);
        const i1 = b1.island;
        if (i1 !== b2.island) {
          this.destroyIsland(i1);
          this.destroyIsland(b2.island);
        } else if (i1 != null) {
          i1.arbiters.unshift(a);
          a.island = i1;
        }
        s2.body.arbiters.unshift(a);
        s1.body.arbiters.unshift(a);
      }
    }
    return c;
  }

  addStaticShape(s) {
    this.staticBody.addShape(s);
    s.update();
    this.broadphase.addShape(s);
    return s;
  }
  removeStaticShape(s) {
    this.staticBody.removeShape(s);
    this.broadphase.removeShape(s);
  }
  addBody(b) {
    this.bodies.unshift(b);
    this.waitingBodies.unshift(b);
    b.properties.count++;
    b.motion = this.sleepEpsilon * Const.WAKEUP_FACTOR;
    this.properties.set(b.properties.id, b.properties);
    if (b.isStatic) {
      b.mass = Infinity;
      b.invMass = 0;
      b.inertia = Infinity;
      b.invInertia = 0;
      for (const s of b.shapes) s.update();
    } else b.updatePhysics();
    for (const s of b.shapes) this.broadphase.addShape(s);
  }
  removeBody(b) {
    if (!this.rm(this.bodies, b)) return false;
    b.properties.count--;
    if (b.properties.count === 0) this.properties.delete(b.properties.id);
    for (const s of b.shapes) this.broadphase.removeShape(s);
    this.destroyIsland(b.island);
    this.rm(this.waitingBodies, b);
    for (const a of b.arbiters) {
      const b1 = a.s1.body;
      this.rm((b1 === b ? a.s2.body : b1).arbiters, a);
    }
    return true;
  }
  activate(b) {
    const i = b.island;
    b.motion = this.sleepEpsilon * Const.WAKEUP_FACTOR;
    if (i != null && i.sleeping) {
      i.sleeping = false;
      for (const a of i.arbiters) a.sleeping = false;
    }
  }
  sync(b) {
    for (const s of b.shapes) {
      s.update();
      this.broadphase.syncShape(s);
    }
  }
}

export default { Vector, AABB, BruteForce, col, Material, Properties, Shape, Circle, Polygon, Body, World, Island, Arbiter, Collision, Const };
