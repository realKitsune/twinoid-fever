// Carte d'archipel « comme en jeu » : chaque île est rendue avec ses vrais décors
// — sable, herbe, falaises, coffres, statues — et la mer autour, à la façon d'une
// planche de captures, sans Pousty ni interface.
//
// L'archipel entier fait 100 îles de côté, soit 25 600 px à pleine définition :
// bien au-delà de ce qu'un navigateur affiche d'un coup. La carte est donc
// découpée en tuiles de 256 px, à plusieurs définitions (256, 128, 64 et 32 px
// par île), et seules les tuiles visibles sont chargées. Le découpage est produit
// hors ligne par tools/render_world_tiles.mjs, qui pilote createTiler() ci-dessous.
import { Stage, Library, loadImage, loadJson, DObj } from '../engine.js';
import { Sprite } from '../pix.js';
import { initGfx, Gfx } from '../gfx.js';
import { WorldData } from '../worlddata.js';
import { Island, W } from '../island.js';
import { ISL_DONE, ITEMS, Lang, Data } from '../data.js';
import { MONSTERS } from '../odsdata.js';

const GAME_ATLASES = ['games', 'white', 'hiko', 'com'];
const ISL_PX = Island.XMAX * Island.SIZE;      // 512 px : une île à taille réelle
const TILE = 256;                              // côté d'une tuile, en pixels
const REF = 256;                               // définition de référence : px par île à zoom 1
const LEVELS = [256, 128, 64, 32];             // px par île, du plus fin au plus grossier
const SEA = '#2f4f8f';

let ready = false;
const cam = { x: 0, y: 0, z: 1 };
// le monde affiché : sa taille, son centre, et où trouver ses tuiles
let grid = { size: 100, mid: 50, wid: 0, base: '', levels: LEVELS, V: '' };
let wdataRef = null;   // le monde généré, pour lire le contenu des îles
let marks = null;      // statues, portail et runes de tout l'archipel
let hover = null;      // { cx, cy } : île du monde, pas case d'une fenêtre
let picked = null;
let players = [];      // positions et îles libérées, fournies par l'administration
const layers = { statues: false, portal: false, runes: false, items: false, carts: false, links: false, players: false };
let onPickCb = null;
let mapReady = false;

// Sans partie en cours, toutes les îles sont déclarées pacifiées : mer bleue,
// pas de monstres — la carte montre le terrain, pas l'avancement d'un joueur.
const fakeLoader = {
  data: { _islands: [], _items: [], _carts: [], _inv: { _key: 0 }, _statues: [], _hearts: 0 },
  getIslandStatus: () => ISL_DONE,
  have: () => false,
  haveCart: () => false,
  getLifeMax: () => 3,
  havePlay: () => false,
  getRunes: () => [],          // l'île du portail interroge les runes possédées
  getIslandBonus: () => 0,
  isIslandComplete: () => true,
};
// certaines pièces de décor s'enregistrent auprès du monde : il doit exister
const fakeWorld = {
  fxs: [], hero: null, island: null, victory: false,
  setControl() {}, sendReady() { return false; }, send() {}, launchLevel() {}, update() {},
};

async function boot(V) {
  if (ready) return;
  const lib = new Library();
  const [img, data] = await Promise.all([
    loadImage('gfx/atlas_world.png' + V),
    loadJson('gfx/atlas_world.json' + V),
    initGfx(0, V),
    ...GAME_ATLASES.map(async (n) => {
      const [i, d] = await Promise.all([
        loadImage('gfx/atlas_' + n + '.png' + V),
        loadJson('gfx/atlas_' + n + '.json' + V),
      ]);
      lib.add(i, d);
    }),
  ]);
  lib.add(img, data);
  // le moteur a besoin d'un canvas, mais on ne s'en sert pas : le rendu est manuel
  Stage.init(document.createElement('canvas'), lib);
  Stage.paused = true;
  Stage.scale = 1;
  W.loader = fakeLoader;
  W.world = fakeWorld;
  W.inter = { displayHint() {}, setWarning() {}, majStatus() {}, majCounters() {} };
  ready = true;
}

// ===== Tuiles =====
// Cache des tuiles chargées. On garde les dernières utilisées et on oublie les
// autres : parcourir tout l'archipel ne fait pas gonfler la mémoire.
const tiles = new Map();          // clé -> Image, ou null tant que le chargement court
const MAX_TILES = 400;
let repaintPending = null;

function tileKey(px, tx, ty) { return px + '/' + tx + '/' + ty; }

function tileImage(canvas, px, tx, ty) {
  const key = tileKey(px, tx, ty);
  if (tiles.has(key)) {
    const img = tiles.get(key);
    if (img) { tiles.delete(key); tiles.set(key, img); }   // remis en tête
    return img;
  }
  tiles.set(key, null);
  const img = new Image();
  img.onload = () => {
    tiles.set(key, img);
    // un seul redessin pour toutes les tuiles arrivées dans la même frappe
    if (!repaintPending) repaintPending = requestAnimationFrame(() => {
      repaintPending = null;
      paint(canvas);
    });
  };
  img.onerror = () => { tiles.set(key, false); };          // tuile absente : mer unie
  img.src = `${grid.base}/${px}/${tx}_${ty}.png${grid.stamp}`;
  if (tiles.size > MAX_TILES) {
    for (const k of tiles.keys()) {
      if (tiles.size <= MAX_TILES) break;
      if (k !== key) tiles.delete(k);
    }
  }
  return null;
}

// Définition à utiliser pour le zoom courant : la plus grossière qui reste au
// moins aussi fine que l'affichage. On réduit donc toujours une tuile, jamais on
// ne l'agrandit — une île étirée depuis une vignette de 32 px serait floue.
function levelFor(z) {
  const shown = REF * z;
  const asc = [...grid.levels].sort((a, b) => a - b);
  for (const px of asc) if (px >= shown) return px;
  return asc[asc.length - 1];
}

// ===== Repères du monde =====
// coordonnées : une île du monde est (cx, cy) dans [0, size[ ; le jeu les compte
// depuis le centre, si bien que l'île de départ s'appelle « ile [0,0] ».
function worldToScreen(cx, cy) {
  return { x: cam.x + cx * REF * cam.z, y: cam.y + cy * REF * cam.z };
}
function visibleRange(canvas) {
  const s = REF * cam.z;
  return {
    x0: Math.max(0, Math.floor((-cam.x) / s)),
    y0: Math.max(0, Math.floor((-cam.y) / s)),
    x1: Math.min(grid.size - 1, Math.ceil((canvas.width - cam.x) / s)),
    y1: Math.min(grid.size - 1, Math.ceil((canvas.height - cam.y) / s)),
  };
}

function paint(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#1d100c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!mapReady) return;

  // la mer sous les tuiles : ce qui n'est pas encore arrivé ne clignote pas en noir
  const w = grid.size * REF * cam.z;
  ctx.fillStyle = SEA;
  ctx.fillRect(cam.x, cam.y, w, w);

  const px = levelFor(cam.z);
  const u = REF / px;                       // pixels de référence par pixel de tuile
  const step = TILE * u * cam.z;            // côté d'une tuile à l'écran
  const nb = Math.ceil(grid.size * px / TILE);
  const tx0 = Math.max(0, Math.floor((-cam.x) / step));
  const ty0 = Math.max(0, Math.floor((-cam.y) / step));
  const tx1 = Math.min(nb - 1, Math.floor((canvas.width - cam.x) / step));
  const ty1 = Math.min(nb - 1, Math.floor((canvas.height - cam.y) / step));

  ctx.imageSmoothingEnabled = step < TILE;
  // La dernière tuile de chaque rangée déborde du monde (100 îles ne remplissent
  // pas 13 tuiles de 8) : on découpe au bord, sinon une bande de mer unie tranche
  // avec l'océan dessiné.
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, w, w);
  ctx.clip();
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const img = tileImage(canvas, px, tx, ty);
      if (!img) continue;
      // +1 px : sans cela un liseré de fond apparaît entre les tuiles aux zooms non entiers
      ctx.drawImage(img, cam.x + tx * step, cam.y + ty * step,
        Math.ceil(step) + 1, Math.ceil(step) + 1);
    }
  }
  ctx.restore();

  drawLayers(ctx, canvas);
  if (picked) frame(ctx, picked, '#feba2b', true);
  if (hover && (!picked || hover.cx !== picked.cx || hover.cy !== picked.cy))
    frame(ctx, hover, '#ffffff', false);
}

const LAYER_COLORS = { statues: '#f2f2f2', portal: '#c86ad6', runes: '#6ad6c8', items: '#f0a050', carts: '#8fe36e', players: '#4fd3ff' };

// couches à la demande : liaisons entre îles, puis mises en évidence
function drawLayers(ctx, canvas) {
  if (!wdataRef) return;
  const s = REF * cam.z;
  const vue = visibleRange(canvas);

  // liaisons : un mur ouvert = une pierre de saut praticable vers la voisine.
  // On ne parcourt que les îles à l'écran : le monde en compte 10 000.
  if (layers.links && s > 6) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,64,0.9)';
    ctx.lineWidth = Math.max(1.5, s * 0.015);
    ctx.lineCap = 'round';
    const DIRS = [[1, 0], [0, 1]];
    for (let cy = vue.y0; cy <= vue.y1; cy++) {
      for (let cx = vue.x0; cx <= vue.x1; cx++) {
        const walls = wdataRef.laby.getRoom(cx, cy).walls;
        const p = worldToScreen(cx, cy);
        for (let di = 0; di < 2; di++) {
          if (walls[di]) continue;                       // mur fermé : pas de passage
          const nx = cx + DIRS[di][0], ny = cy + DIRS[di][1];
          if (nx >= grid.size || ny >= grid.size) continue;
          ctx.beginPath();
          ctx.moveTo(p.x + s / 2, p.y + s / 2);
          ctx.lineTo(p.x + s / 2 + DIRS[di][0] * s, p.y + s / 2 + DIRS[di][1] * s);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  const mark = (cx, cy, color) => {
    const p = worldToScreen(cx, cy);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, Math.min(3, s * 0.02));
    ctx.strokeRect(p.x + 2, p.y + 2, s - 4, s - 4);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color;
    ctx.fillRect(p.x + 2, p.y + 2, s - 4, s - 4);
    ctx.restore();
  };
  const m = (layers.statues || layers.portal || layers.runes || layers.items || layers.carts)
    ? worldMarks() : null;
  if (m) {
    if (layers.statues) for (const r of m.statues) mark(r.cx, r.cy, LAYER_COLORS.statues);
    if (layers.runes) for (const r of m.runes) mark(r.cx, r.cy, LAYER_COLORS.runes);
    if (layers.items) for (const r of m.items) mark(r.cx, r.cy, LAYER_COLORS.items);
    if (layers.carts) for (const r of m.carts) mark(r.cx, r.cy, LAYER_COLORS.carts);
    if (layers.portal && m.portal) mark(m.portal.cx, m.portal.cy, LAYER_COLORS.portal);
  }

  // joueurs : une pastille à leur position, sans le pseudo
  if (layers.players) {
    for (const pl of players) {
      if (!pl.pos) continue;
      const cx = pl.pos.x + grid.mid, cy = pl.pos.y + grid.mid;
      if (cx < 0 || cy < 0 || cx >= grid.size || cy >= grid.size) continue;
      const p = worldToScreen(cx, cy);
      ctx.save();
      ctx.fillStyle = LAYER_COLORS.players;
      ctx.beginPath();
      ctx.arc(p.x + s / 2, p.y + s / 2, Math.max(4, s * 0.09), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

// Coordonnées d'une île dans le repère du jeu : Island.getName() les compte
// depuis le centre du monde, si bien que l'île de départ est « ile [0,0] ».
function label(c) { return `ile [${c.cx - grid.mid},${c.cy - grid.mid}]`; }

// cadre autour d'une île, avec ses coordonnées posées au-dessus
function frame(ctx, c, color, strong) {
  const s = REF * cam.z;
  const { x, y } = worldToScreen(c.cx, c.cy);
  ctx.save();
  ctx.lineWidth = strong ? 3 : 2;
  ctx.strokeStyle = color;
  ctx.setLineDash(strong ? [] : [6, 4]);
  ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
  ctx.setLineDash([]);
  const txt = label(c);
  ctx.font = 'bold 12px system-ui, sans-serif';
  const w = ctx.measureText(txt).width + 10;
  const ty = y > 20 ? y - 18 : y + s + 2;
  ctx.fillStyle = 'rgba(29,16,12,0.85)';
  ctx.fillRect(x, ty, w, 17);
  ctx.fillStyle = color;
  ctx.fillText(txt, x + 5, ty + 13);
  ctx.restore();
}

// île sous le curseur, ou null si l'on est hors du monde
function cellAt(canvas, e) {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (canvas.width / r.width);
  const my = (e.clientY - r.top) * (canvas.height / r.height);
  const s = REF * cam.z;
  const cx = Math.floor((mx - cam.x) / s), cy = Math.floor((my - cam.y) / s);
  if (cx < 0 || cy < 0 || cx >= grid.size || cy >= grid.size) return null;
  return { cx, cy };
}

// ===== Contenu du monde =====
// Le générateur du jeu est rapide (moins d'une seconde) ; c'est le rendu des
// décors qui coûte. On garde le monde généré et on y lit les îles à la demande.
export async function loadCells(wid, V = '') {
  // les vignettes de monstres viennent de l'atlas du jeu : il faut l'avoir chargé
  if (!Gfx.monsters) await initGfx(0, V);
  const wdata = new WorldData(wid);
  wdata.init();
  let guard = 0;
  while (!wdata.ready && guard < 4000000) {
    for (let i = 0; i < 6000 && !wdata.ready; i++) { wdata.update(); guard++; }
    await new Promise(r => setTimeout(r, 0));
  }
  if (!wdata.ready) return null;
  wdataRef = wdata;
  marks = null;
  return wdata;
}

// Repères de tout l'archipel : statues, runes et portail, avec leurs coordonnées
// de jeu. Le balayage des 10 000 îles prend moins d'une seconde et ne sert qu'une
// fois par monde.
export function worldMarks() {
  if (marks) return marks;
  if (!wdataRef) return null;
  const size = wdataRef.size, mid = Math.trunc(size / 2);
  const out = { statues: [], runes: [], items: [], carts: [], portal: null };
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      const d = wdataRef.getIslandData(x, y);
      const repere = { gx: x - mid, gy: y - mid, cx: x, cy: y };
      if (d.statue >= 0) out.statues.push({ ...repere, n: d.statue });
      const rew = d.rew;
      if (!rew) continue;
      if (rew.k === 'Portal') out.portal = repere;
      else if (rew.k === 'Cartridge') out.carts.push({ ...repere, id: rew.id });
      else if (rew.k === 'Item') {
        const nom = String(ITEMS[rew.item] || '');
        if (nom.startsWith('Rune_')) out.runes.push({ ...repere, n: Number(nom.slice(5)) });
        // objets uniques (hors runes), avec leur nom dans la langue du site
        else out.items.push({ ...repere, item: rew.item, name: Lang.ITEM_NAMES[rew.item] || nom });
      }
    }
  }
  out.statues.sort((a, b) => a.n - b.n);
  out.runes.sort((a, b) => a.n - b.n);
  out.items.sort((a, b) => a.item - b.item);
  out.carts.sort((a, b) => a.id - b.id);
  marks = out;
  return out;
}

// Libellé lisible d'une récompense d'île, pour le panneau de la carte : les noms
// internes (IBonus, GBonus, Ice…) ne parlent qu'au code. Rend du HTML : icône de
// l'objet + nom du jeu (les icônes viennent de img/site, sauf Fulgo/Ignik/Rasen,
// découpés de l'atlas comme les vignettes de monstres).
const icHtml = (src, h = 16) =>
  `<img src="${src}" height="${h}" alt="" style="vertical-align:-4px;image-rendering:pixelated">`;
const helpIc = (f, h = 16) => icHtml('img/site/help/' + f, h);
// vignette découpée d'un atlas (data URL, en cache)
const frameIcons = new Map();
function frameIcon(sheet, idx, group) {
  const key = sheet + ':' + group + ':' + idx;
  if (frameIcons.has(key)) return frameIcons.get(key);
  let url = '';
  try {
    const fr = Gfx[sheet].get(idx, group);
    if (fr) {
      const cv = document.createElement('canvas');
      cv.width = fr.width; cv.height = fr.height;
      const c = cv.getContext('2d');
      c.imageSmoothingEnabled = false;
      c.drawImage(fr.texture, fr.x, fr.y, fr.width, fr.height, 0, 0, fr.width, fr.height);
      url = cv.toDataURL('image/png');
    }
  } catch (e) { /* atlas pas encore chargé : nom seul */ }
  frameIcons.set(key, url);
  return url;
}
export function rewardLabel(rew) {
  if (!rew) return null;
  switch (rew.k) {
    case 'Item': {
      const nom = Lang.ITEM_NAMES[rew.item] || ITEMS[rew.item] || ('#' + rew.item);
      return `${icHtml('img/site/items/i' + rew.item + '.png')} ${nom}`;
    }
    case 'IBonus': {
      const u = frameIcon('inter', rew.b, 'bonus_island');
      return `Bonus ${u ? icHtml(u) : ''} ${Lang.BONUS_ISLAND_NAMES[rew.b] || '#' + rew.b}`;
    }
    case 'GBonus':
      return `Bonus ${helpIc(['camembeurk.png', 'volovent.png', 'burilame.png'][rew.b] || 'sac.png')} `
        + (Lang.BONUS_GAME_NAMES[rew.b] || '#' + rew.b);
    case 'Ice': return `${helpIc('glacon_rose.png', 14)} +${Data.VALUE_ICECUBE}`;
    case 'IceBig': return `${helpIc('glacon_rose.png', 14)} +${Data.VALUE_ICECUBE_BIG}`;
    case 'Heart': return `${helpIc('coeur_q1.png')} quart de cœur`;
    case 'Cartridge': return `${helpIc('cartouche.png')} cartouche de mini-jeu`;
    case 'Key': return `${helpIc('cle.png')} clé`;
    case 'Portal': return `${helpIc('portail.png')} portail dimensionnel`;
    default: return String(rew.k);
  }
}

// contenu d'une île, lu à la demande (les dernières consultées sont gardées)
const cellCache = new Map();
export function cellInfo(c) {
  if (!wdataRef || !c) return null;
  const key = c.cx + ':' + c.cy;
  if (cellCache.has(key)) return cellCache.get(key);
  const d = wdataRef.getIslandData(c.cx, c.cy);
  const room = wdataRef.laby.getRoom(c.cx, c.cy);
  const rew = d.rew;
  const rune = rew && rew.k === 'Item' && String(ITEMS[rew.item] || '').startsWith('Rune_')
    ? Number(String(ITEMS[rew.item]).slice(5)) : null;
  const info = {
    cx: c.cx, cy: c.cy, x: c.cx, y: c.cy,
    statue: d.statue >= 0 ? d.statue : null,
    portal: !!(rew && rew.k === 'Portal'),
    rune,
    rew: rew ? rew.k : null,
    rewLabel: rewardLabel(rew),
    dif: Math.round(Math.max(0, Math.min(1, d.dif)) * 100),
    monsters: (d.geo.monsters || []).slice(),
    walls: room.walls.slice(),
  };
  if (cellCache.size > 500) cellCache.clear();
  cellCache.set(key, info);
  return info;
}

export function setPlayers(list) { players = list || []; }
// qui se trouve sur une île, et qui l'a libérée (coordonnées du jeu)
export function playersAt(gx, gy) {
  const here = [], done = [];
  for (const p of players) {
    if (p.pos && p.pos.x === gx && p.pos.y === gy) here.push(p.login);
    if ((p.done || []).some(([x, y]) => x === gx && y === gy)) done.push(p.login);
  }
  return { here, done };
}
export function setLayer(name, on) { layers[name] = on; }
export function onPick(cb) { onPickCb = cb; }
export function startCell() { return { cx: grid.mid, cy: grid.mid }; }

// sélectionne une île et amène la caméra dessus
export function selectCell(canvas, cx, cy) {
  if (cx < 0 || cy < 0 || cx >= grid.size || cy >= grid.size) return;
  picked = { cx, cy };
  const s = REF * cam.z;
  cam.x = canvas.width / 2 - (cx + 0.5) * s;
  cam.y = canvas.height / 2 - (cy + 0.5) * s;
  paint(canvas);
  if (onPickCb) onPickCb(picked);
}
// Les noms du tableur de développement (data.ods) ne sont pas ceux que voyaient les
// joueurs : « Naram » s'appelait Sorcier, « Stinky » Mandragore, etc. La table ci-
// dessous rétablit les noms officiels ; la correspondance a été établie sur les
// caractéristiques (cœurs, force, températures), qui coïncident une à une.
const MONSTER_LABELS = {
  'Blob jaune': 'Blob jaune', 'Blob vert': 'Blob vert', 'Blob rose': 'Blob rose',
  Piaf: 'Aiglon', Scarab: 'Croquepattes', Poulpe: 'Octorock', Red: 'Tomate mexicaine',
  Stinky: 'Mandragore', Ghost: 'Petsec', Medusa: 'Gorgone', Naram: 'Sorcier',
  Sargon: 'Sargon', Braino: 'Purple Brain', Kourou: 'Tas de boue',
};
export function monsterName(id) {
  const n = (MONSTERS[id] || {})._name;
  if (!n) return '#' + id;
  return MONSTER_LABELS[n] || n;
}

// Vignette d'un monstre, découpée de l'atlas du jeu : première image de son
// animation, dessinée dans un petit canvas et renvoyée en data-URL (mise en cache).
const monsterIcons = new Map();
export function monsterIcon(id) {
  if (monsterIcons.has(id)) return monsterIcons.get(id);
  let url = '';
  try {
    const anim = MONSTERS[id] && MONSTERS[id]._anim;
    const fr = anim ? Gfx.monsters.getAnim(anim).getCurrentFrame() : null;
    if (fr) {
      const cv = document.createElement('canvas');
      cv.width = fr.width; cv.height = fr.height;
      const c = cv.getContext('2d');
      c.imageSmoothingEnabled = false;
      c.drawImage(fr.texture, fr.x, fr.y, fr.width, fr.height, 0, 0, fr.width, fr.height);
      url = cv.toDataURL('image/png');
    }
  } catch (e) { /* atlas pas encore chargé : on se contente du nom */ }
  monsterIcons.set(id, url);
  return url;
}


// ===== Découpage hors ligne =====
// Rend l'archipel rangée par rangée et rend les tuiles terminées. Jamais plus
// d'une bande en mémoire : la taille du monde n'entre pas en ligne de compte.
// Chaque île n'est dessinée qu'une fois, à la définition la plus fine, puis
// recopiée réduite dans les bandes des définitions inférieures.
// Utilisé par tools/render_world_tiles.mjs.
export async function createTiler(wid, V = '', onInfo = () => {}) {
  await boot(V);
  onInfo('génération de l\'archipel…');
  await new Promise(r => setTimeout(r, 0));
  const wdata = new WorldData(wid);
  wdata.init();
  let guard = 0;
  while (!wdata.ready && guard < 4000000) {
    for (let i = 0; i < 6000 && !wdata.ready; i++) { wdata.update(); guard++; }
    await new Promise(r => setTimeout(r, 0));
  }
  if (!wdata.ready) throw new Error('génération interrompue');
  const size = wdata.size;

  // canvas de travail : l'île est dessinée directement à la définition la plus
  // fine, ce qui évite de peindre 512×512 px pour n'en garder que 256
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = LEVELS[0];
  const tctx = tmp.getContext('2d');
  const k = LEVELS[0] / ISL_PX;

  // une bande par définition, haute d'exactement une rangée de tuiles
  const bands = LEVELS.map((px) => {
    const nb = Math.ceil(size * px / TILE);
    const cv = document.createElement('canvas');
    cv.width = nb * TILE;
    cv.height = TILE;
    return { px, nb, cv, ctx: cv.getContext('2d'), rows: TILE / px, ty: 0 };
  });
  const cut = document.createElement('canvas');
  cut.width = cut.height = TILE;
  const cutx = cut.getContext('2d');

  const clearBand = (b) => {
    b.ctx.setTransform(1, 0, 0, 1, 0, 0);
    b.ctx.fillStyle = SEA;
    b.ctx.fillRect(0, 0, b.cv.width, b.cv.height);
  };
  bands.forEach(clearBand);

  return {
    size, levels: LEVELS, tile: TILE,
    counts: bands.map(b => ({ px: b.px, nb: b.nb, rows: Math.ceil(size / b.rows) })),

    // rend la rangée y et rend les tuiles que cette rangée achève
    async renderRow(y) {
      for (let x = 0; x < size; x++) {
        const isl = new Island(x, y);
        isl.attachOcean();                       // la mer se voit à cette taille
        isl.x = isl.y = 0;
        tctx.setTransform(k, 0, 0, k, 0, 0);
        tctx.clearRect(0, 0, ISL_PX, ISL_PX);
        isl.render(tctx);
        for (const b of bands) {
          const ligne = y % b.rows;
          b.ctx.drawImage(tmp, x * b.px, ligne * b.px, b.px, b.px);
        }
        // Deux registres globaux retiennent sinon toutes les îles déjà rendues, et
        // la mémoire s'effondre au bout de quelques centaines : les effets du monde
        // et le registre des sprites animés (pix.Sprite.all).
        fakeWorld.fxs.length = 0;
        Sprite.all.length = 0;
        isl.kill && isl.kill();
      }
      await new Promise(r => setTimeout(r, 0));

      const out = [];
      for (const b of bands) {
        const derniere = (y % b.rows) === b.rows - 1 || y === size - 1;
        if (!derniere) continue;
        for (let tx = 0; tx < b.nb; tx++) {
          cutx.clearRect(0, 0, TILE, TILE);
          cutx.drawImage(b.cv, tx * TILE, 0, TILE, TILE, 0, 0, TILE, TILE);
          out.push({ px: b.px, tx, ty: b.ty, png: cut.toDataURL('image/png').split(',')[1] });
        }
        b.ty++;
        clearBand(b);
      }
      return out;
    },
  };
}

// ===== Affichage =====
// `base` est le dossier des tuiles, par exemple img/site/maps/w0
export async function showWorldMap(canvas, base, onInfo, wid = 0, V = '') {
  onInfo('lecture de la carte…');
  const man = await loadJson(`${base}/index.json${V}`);
  grid = {
    size: man.size, mid: Math.trunc(man.size / 2), wid,
    base, levels: man.levels || LEVELS, V,
    // les tuiles ne sont versionnées que par la date du découpage, pas par celle
    // du site : republier le client ne doit pas vider le cache de 13 000 images
    stamp: man.stamp ? '?t=' + man.stamp : '',
  };
  tiles.clear();
  hover = picked = null;
  mapReady = true;
  centerOnStart(canvas);
  bind(canvas, onInfo);
  onInfo(`archipel entier — ${man.size} × ${man.size} îles, ${man.tiles} tuiles`
    + ' ; glisser pour se déplacer, molette pour zoomer, double-clic pour revenir au départ');
}

// vue par défaut : pleine définition, centrée sur l'île de départ
function centerOnStart(canvas) {
  cam.z = 1;
  const s = REF * cam.z;
  cam.x = canvas.width / 2 - (grid.mid + 0.5) * s;
  cam.y = canvas.height / 2 - (grid.mid + 0.5) * s;
  paint(canvas);
}

export function repaint(canvas) { paint(canvas); }

// tout l'archipel d'un coup
function fitAll(canvas) {
  const w = grid.size * REF;
  cam.z = Math.min(canvas.width / w, canvas.height / w);
  cam.x = (canvas.width - w * cam.z) / 2;
  cam.y = (canvas.height - w * cam.z) / 2;
  paint(canvas);
}
export function showAll(canvas) { fitAll(canvas); }

function bind(canvas, onInfo) {
  if (canvas.dataset.mapbound) return;
  canvas.dataset.mapbound = '1';
  let drag = null;
  const say = () => onInfo(`${Math.round(REF * cam.z)} px par île — glisser pour se déplacer,`
    + ' molette pour zoomer, double-clic pour revenir au départ');
  canvas.addEventListener('mousedown', (e) => {
    drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  });
  window.addEventListener('mouseup', () => { drag = null; });
  // un clic sans glissement sélectionne l'île
  canvas.addEventListener('click', (e) => {
    if (!mapReady || (drag && drag.moved)) return;
    const c = cellAt(canvas, e);
    picked = c && picked && c.cx === picked.cx && c.cy === picked.cy ? null : c;
    paint(canvas);
    onInfo(picked ? `île sélectionnée : ${label(picked)}` : 'aucune île sélectionnée');
    if (onPickCb) onPickCb(picked);
  });
  canvas.addEventListener('mouseleave', () => { hover = null; paint(canvas); });
  window.addEventListener('mousemove', (e) => {
    if (!mapReady) return;
    if (drag) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
      cam.x = drag.cx + (e.clientX - drag.x);
      cam.y = drag.cy + (e.clientY - drag.y);
      hover = cellAt(canvas, e);
      paint(canvas);
      return;
    }
    const c = cellAt(canvas, e);
    const same = (a, b) => (!a && !b) || (a && b && a.cx === b.cx && a.cy === b.cy);
    if (!same(c, hover)) { hover = c; paint(canvas); }
  });
  canvas.addEventListener('wheel', (e) => {
    if (!mapReady) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (canvas.width / r.width);
    const my = (e.clientY - r.top) * (canvas.height / r.height);
    // en deçà, tout l'archipel tient déjà dans le cadre
    const zmin = Math.min(canvas.width, canvas.height) / (grid.size * REF) * 0.9;
    const z = Math.max(zmin, Math.min(4, cam.z * (e.deltaY < 0 ? 1.25 : 0.8)));
    const k = z / cam.z;
    // le point sous le curseur ne bouge pas
    cam.x = mx - (mx - cam.x) * k;
    cam.y = my - (my - cam.y) * k;
    cam.z = z;
    paint(canvas); say();
  }, { passive: false });
  canvas.addEventListener('dblclick', () => {
    if (!mapReady) return;
    centerOnStart(canvas); say();
  });
}
