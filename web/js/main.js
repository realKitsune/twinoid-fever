// Point d'entrée : le monde (carte + déplacements). Le harnais de test des
// mini-jeux vit désormais sur admin.html (réservé à l'administrateur).
import { Stage, Library, loadImage, loadJson } from './engine.js';
import { initGfx } from './gfx.js';

// tous les atlas de jeux (un par pack/SWF source)
const GAME_ATLASES = ['games', 'games2', 'games3', 'games4', 'games5', 'games6', 'games7', 'games8', 'games9', 'games10', 'games11', 'games12', 'games13', 'white', 'hiko', 'com', 'feverx'];
async function loadGameAtlases(lib, V) {
  await Promise.all(GAME_ATLASES.map(async (n) => {
    const [img, data] = await Promise.all([
      loadImage('gfx/atlas_' + n + '.png' + V),
      loadJson('gfx/atlas_' + n + '.json' + V),
    ]);
    lib.add(img, data);
  }));
}

// la page de jeu n'affiche plus de ligne d'état sous le cadre ; le harnais
// d'administration, lui, garde la sienne
const status = (t) => {
  const el = document.getElementById('fv-status');
  if (el) el.textContent = t;
  else if (/^erreur/.test(t)) console.error(t);
};

async function startWorld() {
  // un compte est requis pour jouer : sans session, direction la connexion
  const { me } = await import('./site.js');
  const profile = await me();
  if (!profile || profile.error) {
    location.href = 'connexion';
    return;
  }
  const V = window.FEVER_V || '';
  const lib = new Library();
  const [img, data] = await Promise.all([
    loadImage('gfx/atlas_world.png' + V),
    loadJson('gfx/atlas_world.json' + V),
    initGfx(0, V),
    loadGameAtlases(lib, V),
    // polices pixel du jeu : chargées avant tout rendu de texte canvas
    document.fonts.load('8px fv-nokia').catch(() => {}),
    document.fonts.load('8px fv-04b03').catch(() => {}),
  ]);
  lib.add(img, data);
  Stage.init(document.getElementById('game'), lib);

  const { World } = await import('./world.js');
  const world = new World();
  Stage.onTick = () => world.update();
  status('explorez le monde — cliquez pour déplacer Pousty');
  window.__fever = { Stage, world };

  // Harnais d'administration : ?endgame=1 rejoue la séquence de fin d'archipel
  // là où l'on se trouve, sans avoir à battre Sargon. Rien n'est enregistré —
  // l'action _EndGame est interceptée, donc l'archipel n'avance pas et la
  // sauvegarde reste intacte, quel que soit le choix fait à l'écran.
  if (new URLSearchParams(location.search).get('endgame') === '1' && profile.admin) {
    const envoyer = world.send.bind(world);
    world.send = (ac) => { if (ac && ac.k === '_EndGame') return; envoyer(ac); };
    world.save = () => {};
    const attendre = setInterval(async () => {
      if (!world.hero || !world.hero.island || !world.hero.sq) return;
      clearInterval(attendre);
      const m = await import('./endgame.js');
      new m.EnterPortal();
      status('séquence de fin (essai) — rien n\'est enregistré');
    }, 200);
  }
}

startWorld().catch(e => {
  status('erreur : ' + e.message);
  throw e;
});
