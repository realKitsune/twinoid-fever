// Score et statistiques d'une sauvegarde (Common.majScore du jeu d'origine).
// Isolé du serveur pour que les scripts d'administration calculent exactement
// la même chose que la route de sauvegarde.
// ===== Score (Common.majScore) =====
// _islands compacté : 0 = inconnue, 1 = terminée, [a, rew] = en exploration.
// Les runes sont les items d'index 21 à 27 (_Item : Rune_0..Rune_6).
export function computeStats(data) {
  let visited = 0, done = 0;
  for (const st of (data._islands || [])) {
    if (st === 0) continue;
    visited++;
    if (st === 1) done++;
  }
  const items = data._items || [];
  const carts = (data._carts || []).length;
  const statues = (data._statues || []).length;
  const frags = data._frags || 0;
  let score = 0;
  score += (data._wid || 0) * 20000;
  score += frags;
  score += visited * 2;
  score += done * 5;
  score += carts * 10;
  score += statues * 100;
  for (const it of items) score += (it >= 21 && it <= 27) ? 500 : 200;
  return {
    wid: data._wid || 0, score, frags,
    isl_visited: visited, isl_done: done,
    carts, statues,
    items: items.length,
    // les runes sont les objets d'indice 21 à 27 (_Item : Rune_0..Rune_6)
    runes: items.filter(it => it >= 21 && it <= 27).length,
    chests: data._chests || 0,
    hearts: data._hearts || 0,
    plays: (data._plays || 0) + (data._dailyPlays || 0),
    rainbows: data._rainbows || 0,
  };
}
