// Vérification d'une sauvegarde Fever contre le monde réellement généré.
//
// Le générateur du jeu (worlddata.js) tourne tel quel côté serveur et ne dépend
// que du numéro d'archipel : on l'exécute une fois, on en tire l'inventaire de ce
// que chaque île contient, puis on confronte la sauvegarde reçue. Un objet, une
// statue ou une cartouche ne peuvent être détenus que s'ils sont posés sur une
// île que le joueur a réellement atteinte.
import { WorldData } from '../web/js/worlddata.js';

const cache = new Map();          // wid -> inventaire du monde

export function worldIndex(wid) {
  if (cache.has(wid)) return cache.get(wid);
  const w = new WorldData(wid);
  w.init();
  let guard = 0;
  while (!w.ready && guard++ < 4000000) w.update();
  if (!w.ready) throw new Error('génération du monde ' + wid + ' impossible');

  const size = w.size;
  const idx = {
    size,
    items: new Map(),         // index d'île -> objet posé
    statues: new Map(),       // index d'île -> n° de statue
    carts: new Map(),         // index d'île -> n° de cartouche
    hearts: new Set(),        // îles portant un quart de cœur
    chests: new Set(),        // îles dont la récompense demande une clé
    portal: -1,
  };
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      const d = w.getIslandData(x, y);
      const i = x * size + y;               // même indexation que _islands
      if (d.statue >= 0) idx.statues.set(i, d.statue);
      const rew = d.rew;
      if (!rew) continue;
      if (rew.k === 'Item') idx.items.set(i, rew.item);
      else if (rew.k === 'Cartridge') idx.carts.set(i, rew.id);
      else if (rew.k === 'Heart') idx.hearts.add(i);
      else if (rew.k === 'Portal') idx.portal = i;
      if (['Item', 'IBonus', 'IceBig', 'Heart', 'Cartridge'].includes(rew.k)) idx.chests.add(i);
    }
  }
  cache.set(wid, idx);
  return idx;
}

// Le monde généré lui-même, gardé pour lire une île à la demande (téléportation)
const mondes = new Map();
export function world(wid) {
  if (mondes.has(wid)) return mondes.get(wid);
  const w = new WorldData(wid);
  w.init();
  let guard = 0;
  while (!w.ready && guard++ < 4000000) w.update();
  if (!w.ready) throw new Error('génération du monde ' + wid + ' impossible');
  mondes.set(wid, w);
  return w;
}

// Repères remarquables de l'archipel, en coordonnées de jeu (comptées depuis le
// centre, l'île de départ valant [0,0]) : statues, runes et portail.
export function marks(wid) {
  const idx = worldIndex(wid);
  const size = idx.size, mid = Math.trunc(size / 2);
  const pos = (i) => ({ x: Math.trunc(i / size) - mid, y: (i % size) - mid });
  const statues = [...idx.statues].map(([i, n]) => ({ n, ...pos(i) })).sort((a, b) => a.n - b.n);
  const runes = [...idx.items].filter(([, it]) => it >= 21 && it <= 27)
    .map(([i, it]) => ({ n: it - 21, ...pos(i) })).sort((a, b) => a.n - b.n);
  return { size, statues, runes, portal: idx.portal >= 0 ? pos(idx.portal) : null };
}

// L'archipel se déduit de la taille du tableau d'îles (size = 100 + wid * 20),
// et non de _wid : c'est le monde que le client a réellement généré.
function widOfSave(data) {
  const n = (data._islands || []).length;
  const size = Math.round(Math.sqrt(n));
  if (size * size !== n) return -1;
  const wid = (size - 100) / 20;
  return Number.isInteger(wid) && wid >= 0 && wid <= 10 ? wid : -1;
}

// Îles atteintes par le joueur : statut non nul dans la sauvegarde compactée.
function seenIslands(data) {
  const seen = new Set();
  const isl = data._islands || [];
  for (let i = 0; i < isl.length; i++) if (isl[i] !== 0) seen.add(i);
  return seen;
}

// Deux verdicts : « bad » = impossible, la sauvegarde est refusée ;
// « warn » = incohérent mais explicable par un ancien format, on note seulement.
export function checkSave(data) {
  const bad = [], warn = [];
  const wid = widOfSave(data);
  if (wid < 0) return { bad, warn, wid };

  let idx;
  try { idx = worldIndex(wid); }
  catch (e) { return { bad, warn: ['génération impossible : ' + e.message], wid }; }
  const seen = seenIslands(data);

  // objets : chacun doit être posé sur une île que le joueur a atteinte
  const offered = new Set();
  for (const [i, item] of idx.items) if (seen.has(i)) offered.add(item);
  for (const it of new Set(data._items || []))
    if (!offered.has(it)) bad.push('objet ' + it + ' absent des îles visitées');
  // un objet ramassé une seule fois ne peut pas figurer deux fois
  if ((data._items || []).length !== new Set(data._items || []).size)
    bad.push('objet en double dans l\'inventaire');

  // statues
  const statuesSeen = new Set();
  for (const [i, sid] of idx.statues) if (seen.has(i)) statuesSeen.add(sid);
  for (const sid of (data._statues || []))
    if (!statuesSeen.has(sid)) bad.push('statue ' + sid + ' non atteinte');
  if ((data._statues || []).length !== new Set(data._statues || []).size)
    bad.push('statue en double');

  // cartouches de mini-jeu
  const cartsSeen = new Set();
  for (const [i, cid] of idx.carts) if (seen.has(i)) cartsSeen.add(cid);
  for (const c of (data._carts || []))
    if (!cartsSeen.has(c && c._id)) bad.push('cartouche ' + (c && c._id) + ' non atteinte');
  if ((data._carts || []).length !== new Set((data._carts || []).map(c => c && c._id)).size)
    bad.push('cartouche en double');

  // Tout ce qui se ramasse dans un coffre coûte une clé et incrémente le compteur
  // de coffres (Loader.grabReward : isChest -> _inv._key--, _chests++). Objets,
  // cartouches et quarts de cœur en font partie : leur total ne peut donc pas
  // dépasser le nombre de coffres ouverts. Les bonus d'île et les gros glaçons en
  // viennent aussi, mais ne se recomptent pas — la borne reste volontairement basse.
  const parCoffre = (data._items || []).length + (data._carts || []).length + (data._hearts || 0);
  if (parCoffre > (data._chests || 0))
    bad.push('coffres ouverts ' + (data._chests || 0) + ' < objets tirés de coffres ' + parCoffre);

  // quarts de cœur et coffres : bornés par ce que les îles visitées peuvent donner
  let heartMax = 0;
  for (const i of idx.hearts) if (seen.has(i)) heartMax++;
  if ((data._hearts || 0) > heartMax) warn.push('quarts de cœur : ' + data._hearts + ' > ' + heartMax);
  let chestMax = 0;
  for (const i of idx.chests) if (seen.has(i)) chestMax++;
  if ((data._chests || 0) > chestMax) warn.push('coffres ouverts : ' + data._chests + ' > ' + chestMax);

  // le portail doit avoir été atteint pour changer d'archipel
  if ((data._wid || 0) > 0 && idx.portal >= 0 && !seen.has(idx.portal))
    bad.push('archipel ' + data._wid + ' sans être passé par le portail');

  return { bad, warn, wid };
}
