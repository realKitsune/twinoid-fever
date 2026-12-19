// Portage de WorldData.hx : génération procédurale du monde (labyrinthe
// toroïdal + récompenses). L'ordre des tirages du Rand est scrupuleusement
// conservé : il détermine le contenu du monde pour un wid donné.
import { Rand } from './rand.js';
import { LabyGen, Laby } from './laby.js';
import { Data, R, isChest, itemIndex } from './data.js';
import { Num } from './lib.js';

// Std.int / int() d'AS3 : troncature vers zéro, et NaN -> 0. Indispensable
// pour le poids des monstres dont la plage est de largeur nulle (Sargon) :
// en JS Math.trunc(NaN) reste NaN et contamine la somme des poids.
const stdInt = (v) => (Number.isNaN(v) ? 0 : Math.trunc(v));

const COEF_PORTAL = 0.077;

function shuffle(a, rnd) {
  const b = [];
  while (a.length > 0) b.push(a.pop());
  while (b.length > 0) a.splice(rnd.random(a.length + 1), 0, b.pop());
}

export class WorldData {
  static me = null;

  constructor(wid) {
    WorldData.me = this;
    this.wid = wid;
    this.size = 100 + wid * 20;
    this.ready = false;
    this.step = 'GEN_LABY';
    this.laby = null;
    this.lbg = null;
    this.overload = null;
    this.chest = null;
    this.seed = null;
    this.runId = 0;
    this.kstep = 0;
    this.rooms = [];
    this.statues = [];
  }

  init() {
    this.ready = false;
    this.step = 'GEN_LABY';
    const lbg = new LabyGen(this.size, this.size, 0);
    this.lbg = lbg;
    lbg.snakeCoef = 0;
    lbg.lock = 10;   // 1 chance sur 10 de rouvrir un mur : c'est ce qui maille la carte
    lbg.loopX = true;
    lbg.loopY = true;
    const mid = Math.trunc(this.size * 0.5);
    lbg.startPos = { x: mid, y: mid };
    lbg.launch();
  }

  update() {
    switch (this.step) {
      case 'GEN_LABY':
        this.lbg.update();
        if (this.lbg.ready) {
          this.laby = new Laby(this.lbg);
          this.initKeyGenerator();
        }
        break;
      case 'GEN_KEYS':
        this.updateKeyGenerator();
        break;
      case 'GEN_END':
        break;
    }
  }

  initKeyGenerator() {
    this.step = 'GEN_KEYS';
    this.seed = new Rand(33 + this.wid);
    this.rooms = [];
    this.overload = [];
    this.runId = 0;
    this.kstep = 0;
    for (let x = 0; x < this.size; x++) {
      this.overload[x] = [];
      for (let y = 0; y < this.size; y++) {
        if (this.wid > 0) {
          const room = this.laby.getRoom(x, y);
          room.dif += this.wid * 10;
        }
        this.overload[x][y] = { rew: null, statue: -1 };
      }
    }
  }
  updateKeyGenerator() {
    switch (this.kstep) {
      case 0:
        for (let i = 0; i < 800; i++) {
          this.checkLaby();
          if (this.runId === this.size * this.size) {
            this.addCustomRewards();
            this.buildChestList();
            this.kstep++;
            break;
          }
        }
        break;
      case 1:
        for (let i = 0; i < 61; i++) {
          if (this.chest.length === 0) {
            this.end();
            break;
          }
          this.placeNextKey();
        }
        break;
    }
  }

  checkLaby() {
    const size = this.size;
    const x = this.runId % size;
    const y = Math.trunc(this.runId / size);
    const room = this.laby.getRoom(x, y);
    const geo = getIslandGeo(x, y, room);
    this.overload[x][y].rew = geo.nativeReward;
    this.rooms.splice(this.seed.random(this.rooms.length), 0,
      { room, geo, x, y, uid: this.runId });
    this.runId++;
  }

  addCustomRewards() {
    // tri par difficulté (départage par uid)
    this.rooms.sort((a, b) => {
      if (a.room.dif < b.room.dif) return -1;
      if (a.room.dif === b.room.dif) return a.uid < b.uid ? -1 : 1;
      return 1;
    });

    // HEARTS
    let max = Data.EXTRA_HEARTS * 4;
    const hearts = [];
    for (let i = 0; i < max; i++) hearts.push(Math.pow(i / max, 2.5));

    // CARTRIDGES
    const cartridges = [];
    for (let i = 0; i < Data.CARTRIDGE_MAX; i++) {
      let c = Math.pow(i / Data.CARTRIDGE_MAX, 1.5);
      const start = 0.03;
      c = start + c * (1 - start);
      cartridges.push(c);
    }

    // ITEMS (21 objets hors runes)
    max = 21;
    const items = [];
    for (let id = 0; id < max; id++) items.push({ type: id, dif: Data.ITEMS_POS[id] });
    items.sort((a, b) => (a.dif < b.dif ? -1 : 1));

    // RUNES
    const rmax = 7;
    const runes = [];
    const runeOrder = ['Rune_5', 'Rune_1', 'Rune_0', 'Rune_2', 'Rune_4', 'Rune_6', 'Rune_3'];
    for (let i = 0; i < rmax; i++)
      runes.push({ dif: (i / rmax) + this.seed.rand() * 0.035, type: itemIndex(runeOrder[i]) });
    const runepos = [];

    // PORTAL
    const proom = this.rooms[Math.trunc(this.rooms.length * COEF_PORTAL)];
    this.overload[proom.x][proom.y].rew = R.Portal;

    // STATUES
    const statueCoefs = [];
    for (let i = 0; i < Data.STATUE_MAX; i++)
      statueCoefs.push((i / Data.STATUE_MAX) + this.seed.rand() * 0.024);

    // ----------------------------------------------------------- //

    this.statues = [];
    for (let id = 0; id < this.rooms.length; id++) {
      const room = this.rooms[id];
      const ov = this.overload[room.x][room.y];
      if (room.geo.wallSum < 3 || isChest(ov.rew)) continue;
      const coef = id / this.rooms.length;

      if (statueCoefs.length > 0 && coef > statueCoefs[0]) {
        let add = true;
        for (const o of this.statues) {
          const dx = o.x - room.x;
          const dy = o.y - room.y;
          if (Math.abs(dx) + Math.abs(dy) < 24) { add = false; break; }
        }
        if (add) {
          ov.statue = this.statues.length;
          statueCoefs.shift();
          this.statues.push(room);
        }
      }

      if (runes.length > 0 && coef > runes[0].dif) {
        const ec = 2 + Math.trunc(40 * coef);
        let add = true;
        for (const p of runepos) {
          const dx = Math.abs(room.x - p.x);
          const dy = Math.abs(room.y - p.y);
          if (Math.abs(dx) < ec && Math.abs(dy) < ec) { add = false; break; }
        }
        if (add) {
          ov.rew = R.Item(runes[0].type);
          runes.shift();
          runepos.push({ x: room.x, y: room.y });
          continue;
        }
      }

      if (items.length > 0 && coef > items[0].dif) {
        ov.rew = R.Item(items[0].type);
        items.shift();
        continue;
      }

      if (hearts.length > 0 && coef > hearts[0]) {
        ov.rew = R.Heart;
        hearts.shift();
        continue;
      }

      if (cartridges.length > 0 && coef > cartridges[0]) {
        ov.rew = R.Cartridge(Data.CARTRIDGE_MAX - cartridges.length);
        cartridges.shift();
        continue;
      }
    }
  }

  buildChestList() {
    this.chest = [];
    for (const room of this.rooms) {
      const rew = this.overload[room.x][room.y].rew;
      if (isChest(rew)) this.chest.push({ x: room.x, y: room.y });
    }
  }

  placeNextKey() {
    const pos = this.chest.pop();
    const chestRoom = this.laby.getRoom(pos.x, pos.y);
    const ray = 4;
    const max = ray * 2 + 1;
    const a = [];
    for (let dx = 0; dx < max; dx++) {
      for (let dy = 0; dy < max; dy++) {
        const p = WorldData.getPos(pos.x + dx - ray, pos.y + dy - ray);
        const rew = this.overload[p.x][p.y].rew;
        const room = this.laby.getRoom(p.x, p.y);
        const ddif = Math.abs(room.dif - chestRoom.dif);
        let score = Math.abs(ddif - 3);
        if (rew == null) score += 10;
        else if (isChest(rew) || rew.k === 'Key') score += 1000;
        a.push({ x: p.x, y: p.y, score });
      }
    }
    shuffle(a, this.seed);
    a.sort((u, v) => {
      if (u.score < v.score) return -1;
      if (u.score === v.score) {
        const aa = u.x * 100 + u.y;
        const bb = v.x * 100 + v.y;
        return aa < bb ? -1 : 1;
      }
      return 1;
    });
    const first = a[0];
    this.overload[first.x][first.y].rew = R.Key;
  }

  end() {
    this.step = 'GEN_END';
    this.ready = true;
  }

  // TOOLS
  getIslandData(x, y) {
    const room = this.laby.getRoom(x, y);
    let dif = Math.min(room.dif / 100, 1);
    const geo = getIslandGeo(x, y, room);
    const ov = this.overload[x][y];
    const walls = room.walls.slice();
    const data = { geo, dif, walls, rew: ov.rew, statue: ov.statue };

    // PORTAIL
    if (data.rew && data.rew.k === 'Portal') {
      data.geo.monsters = [];
      dif = 1;
      geo.size = 29;
    }

    // START
    if (x === Math.trunc(this.size * 0.5) && y === Math.trunc(this.size * 0.5)) {
      data.geo.monsters = [0, 0];
      data.geo.size = 60;
    }
    return data;
  }
  getIslandLim(data) {
    return { lim: data.geo.monsters.length, rew: data.rew };
  }

  static getPos(x, y) {
    const n = WorldData.me.size;
    if (x >= n) x -= n;
    if (y >= n) y -= n;
    if (x < 0) x += n;
    if (y < 0) y += n;
    return { x, y };
  }
}

// GEO : caractéristiques d'une île, graine locale (x*size+y)
function getIslandGeo(x, y, room) {
  const seed = new Rand(x * WorldData.me.size + y);
  for (let i = 0; i < 3; i++) seed.rand();

  // SIZE
  const dx = x - WorldData.me.size * 0.5;
  const dy = y - WorldData.me.size * 0.5;
  const dist = Math.abs(dx) + Math.abs(dy);
  const coef = dist / WorldData.me.size;
  const size = Math.trunc((20 + coef * 40) * (0.75 + seed.rand() * 0.5));

  // MONSTERS - MAX
  let cm = 0.5 + (seed.rand() * 2 - 1) * 0.2;
  cm -= 0.3 * Math.max(1 - coef * 5, 0);
  let monsterMax = Math.trunc(size * cm);
  if (monsterMax < 1) monsterMax = 1;

  // MONSTERS - WEIGHT
  const a = [];
  let sum = 0;
  for (const data of Data.DATA._monsters) {
    const mid = (data._rangeTo + data._rangeFrom) * 0.5;
    const ray = (data._rangeTo - data._rangeFrom) * 0.5;
    const c = 1 - Math.abs(room.dif - mid) / ray;
    let w = stdInt(Num.mm(0, c, 1) * data._weight);
    if (room.dif > data._rangeTo) w = 2;
    a.push({ id: data._id, weight: w });
    sum += w;
  }

  // MONSTERS - DRAW
  const monsters = [];
  for (let i = 0; i < monsterMax; i++) {
    const rnd = seed.random(sum);
    let n = 0;
    for (const o of a) {
      n += o.weight;
      if (n > rnd) {
        monsters.push(o.id);
        break;
      }
    }
  }

  // REWARDS
  let reward = null;
  let wallSum = 0;
  for (let di = 0; di < 4; di++) if (room.walls[di]) wallSum++;

  if (seed.random([0, 100, 10, 1][wallSum]) === 0) {
    if (seed.random(5) === 0) {
      const rnd = seed.random(12);
      if (rnd <= 4) reward = R.Ice;
      else if (rnd <= 7) reward = R.IBonus(0);
      else if (rnd <= 9) reward = R.IBonus(2);
      else if (rnd === 10) reward = R.IBonus(1);
      else reward = R.IceBig;
    } else {
      const rnd = seed.random(10);
      if (rnd <= 5) reward = R.GBonus(1);
      else if (rnd <= 8) reward = R.GBonus(2);
      else reward = R.GBonus(0);
    }
  }

  return { size, monsters, nativeReward: reward, wallSum };
}
