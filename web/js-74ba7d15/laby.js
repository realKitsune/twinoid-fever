// Portage de proc.LabyGen / proc.Laby — rétro-porté depuis l'AS3 décompilé
// du game.swf (sources absentes du serveur). L'ordre exact des tirages du
// Rand est respecté : il détermine la carte du monde pour un seed donné.
//
// Cellule : 2 murs propres (0 = droite, 1 = bas), les 2 autres via le voisin.
// getWall(di) : di<2 → walls[di] ; sinon nei[di].walls[di-2].
// États : 0 = vierge, 1 = en file, 2 = creusé.
import { Rand } from './rand.js';

const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];

// Arr.shuffle de mt.bumdum9.Lib : dépile a, réinsère à un index aléatoire
function shuffle(a, rnd) {
  const b = [];
  while (a.length > 0) b.push(a.pop());
  while (b.length > 0) a.splice(rnd.random(a.length + 1), 0, b.pop());
}

function sMod(n, mod) {
  n %= mod;
  if (n < 0) n += mod;
  return n;
}

class Cell {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.state = 0;
    this.dif = 0;
    this.walls = [true, true];   // true = mur fermé
    this.nei = [];
    this.links = [];
    this.group = null;
  }
  // ouvre le mur di ; met à jour dif et les liaisons de groupes
  link(di) {
    const n = this.nei[di];
    this.dif = n.dif + 1;
    this.links.push(n);
    n.links.push(this);
    if (di < 2) this.walls[di] = false;
    else n.walls[di - 2] = false;
    if (n.group !== this.group) {
      if (!this.group.isConnected(n.group)) {
        this.group.links.push(n.group);
        n.group.links.push(this.group);
      }
    }
  }
  getWall(di) {
    if (di < 2) return this.walls[di];
    if (this.nei[di] == null) return true;
    return this.nei[di].walls[di - 2];
  }
}

class Group {
  constructor(start) {
    start.group = this;
    this.start = start;
    this.rooms = [];
    this.links = [];
    this.frontier = [];
    this.queue = [];
    this.id = 0;
    this.snakeCoef = 0;
    this.seed = null;
  }
  isConnected(g) {
    return this.links.includes(g);
  }
}

export class LabyGen {
  constructor(w, h, seed = 0) {
    this.width = w;
    this.height = h;
    // breakLimit = budget en millisecondes de update() (aucun effet sur la
    // carte) ; lock = probabilité 1/lock de rouvrir un mur vers une cellule
    // déjà creusée ; zoneLink = équivalent entre zones (code mort ici).
    this.breakLimit = 2000;
    this.snakeCoef = 0;
    this.lock = 50;
    this.zoneLink = 50;
    this.nbGroups = 1;
    this.loopX = false;
    this.loopY = false;
    this.startPos = null;
    this.ready = false;
    this.stepFunc = null;
    this.seed = new Rand(seed);
    this.cells = null;
    this.rooms = null;
    this.groups = null;
    this.queue = [];
  }
  initSeed(n) { this.seed = new Rand(n); }

  update() {
    const t0 = Date.now();
    while (this.stepFunc != null) {
      this.stepFunc();
      if (Date.now() - t0 > this.breakLimit) break;
    }
  }
  launch() {
    this.init();
    // l'original boucle dans launch() ; WorldData appelle ensuite update()
  }
  init() {
    this.buildCells();
    this.ready = false;
    if (this.startPos == null) {
      this.startPos = {
        x: this.seed.random(this.width),
        y: this.seed.random(this.height),
      };
    }
    if (this.groups == null) this.buildSingleGroup();
    this.initCarve();
  }
  buildCells() {
    this.cells = [];
    this.rooms = [];
    for (let x = 0; x < this.width; x++) {
      this.cells[x] = [];
      for (let y = 0; y < this.height; y++) {
        const c = new Cell(x, y);
        this.cells[x][y] = c;
        this.rooms.push(c);
      }
    }
    for (const c of this.rooms) {
      let di = 0;
      for (const d of DIR) {
        let nx = c.x + d[0];
        let ny = c.y + d[1];
        if (this.loopX) nx = sMod(nx, this.width);
        if (this.loopY) ny = sMod(ny, this.height);
        if (nx >= 0 && nx < this.width && ny >= 0 && ny < this.height)
          c.nei[di] = this.cells[nx][ny];
        di++;
      }
    }
  }
  buildSingleGroup() {
    const start = this.cells[0][0];
    const g = new Group(start);
    g.seed = new Rand(this.seed.random(99999));
    g.id = 0;
    this.groups = [g];
    for (const c of this.rooms) {
      g.rooms.push(c);
      c.group = g;
    }
  }
  initCarve() {
    this.queue = [];
    for (const c of this.rooms) c.state = 0;
    for (const g of this.groups) this.carve(g.start);
    this.stepFunc = this.stepCarve.bind(this);
  }
  // creuse depuis une cellule : ouvre des murs vers les voisins déjà creusés
  carve(cell) {
    cell.state = 2;
    let loopDone = false;
    const dirs = [0, 1, 2, 3];
    shuffle(dirs, this.seed);
    for (const di of dirs) {
      const n = cell.nei[di];
      if (n == null) continue;
      switch (n.state) {
        case 0:
          n.state = 1;
          n.group = cell.group;
          this.queue.push(n);
          break;
        case 1:
          break;
        case 2: {
          let open = false;
          if (n.group !== cell.group) {
            open = !cell.group.isConnected(n.group) || this.seed.random(this.zoneLink) === 0;
          } else if (!loopDone) {
            loopDone = this.seed.random(this.lock) > 0;
            open = true;
          }
          if (open) cell.link(di);
          break;
        }
      }
    }
  }
  // pioche dans la file : coef 1 → uniforme, coef→0 → fin de file (serpent)
  popQueue(coef = 1) {
    const start = Math.trunc((1 - coef) * (this.queue.length - 1));
    const idx = start + this.seed.random(this.queue.length - start);
    const c = this.queue[idx];
    this.queue.splice(idx, 1);
    return c;
  }
  stepCarve() {
    for (let i = 0; i < 30; i++) {
      this.carve(this.popQueue(1 - this.snakeCoef));
      if (this.queue.length === 0) {
        this.stepFunc = null;
        this.mapDistanceFrom(this.startPos.x, this.startPos.y);
        break;
      }
    }
  }
  // carte des difficultés : diffusion BFS avec amélioration
  mapDistanceFrom(x, y) {
    for (const c of this.rooms) {
      c.dif = 0;
      c.state = 0;
    }
    this.queue = [];
    this.spread(this.cells[x][y]);
    this.stepFunc = this.stepSpread.bind(this);
  }
  spread(cell) {
    cell.state = 1;
    for (const n of cell.links) {
      if (n.state === 0) {
        n.dif = cell.dif + 1;
        this.queue.push(n);
      } else {
        if (n.dif > cell.dif + 1) {
          n.dif = cell.dif + 1;
          this.queue.push(n);
        }
        if (n.dif < cell.dif - 1) {
          this.queue.push(n);
        }
      }
    }
  }
  stepSpread() {
    for (let i = 0; i < 30; i++) {
      this.spread(this.popQueue());
      if (this.queue.length === 0) {
        this.stepFunc = null;
        this.ready = true;
        break;
      }
    }
  }
  getRoom(x, y) { return this.cells[x][y]; }
}

// proc.Laby : instantané léger {dif, walls[4]} construit depuis le générateur
export class Laby {
  constructor(gen) {
    this.width = gen.width;
    this.height = gen.height;
    this.rooms = [];
    for (let x = 0; x < this.width; x++) {
      for (let y = 0; y < this.height; y++) {
        const cell = gen.getRoom(x, y);
        const walls = [];
        for (let di = 0; di < 4; di++) walls.push(cell.getWall(di));
        this.rooms.push({ dif: cell.dif, walls });
      }
    }
  }
  getRoom(x, y) { return this.rooms[x * this.width + y]; }
}
