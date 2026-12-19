// developpement.js — page Développement (uid=0 uniquement) : harnais de test des
// mini-jeux portés, au choix et en illimité (aucun glaçon consommé, la partie
// relance en boucle comme l'ancien harnais ?game= de main.js).
import { Stage, Library, SP, loadImage, loadJson } from './engine.js';
import { FxManager } from './lib.js';
import { Cs } from './game.js';
import { initGfx } from './gfx.js';
import { Sprite as PixSprite } from './pix.js';
import { GAME_REGISTRY } from './player.js';
import { GAMES as ODS } from './odsdata.js';
import { me } from './site.js';

const status = (t) => { document.getElementById('fv-status').textContent = t; };

// tous les atlas de jeux (un par pack/SWF source) — même liste que main.js
const GAME_ATLASES = ['games', 'games2', 'games3', 'games4', 'games5', 'games6', 'games7', 'games8', 'games9', 'games10', 'games11', 'games12', 'games13', 'white', 'hiko', 'com', 'feverx'];

async function boot() {
  const p = await me();
  if (!p || p.error || !p.admin) {
    location.href = './';
    return;
  }

  const V = window.FEVER_V || '';
  const lib = new Library();
  await Promise.all([
    ...GAME_ATLASES.map(async (n) => {
      const [img, data] = await Promise.all([
        loadImage('gfx/atlas_' + n + '.png' + V),
        loadJson('gfx/atlas_' + n + '.json' + V),
      ]);
      lib.add(img, data);
    }),
    initGfx(0, V),          // spritesheets pix (SuperKnight…)
  ]);
  await document.fonts.load('8px fv-nokia').catch(() => {});
  Stage.init(document.getElementById('game'), lib);

  // sélecteur : jeux portés uniquement, nom + objectif d'origine (data.ods)
  const sel = document.getElementById('ad-game');
  const ids = [...GAME_REGISTRY.keys()].sort((a, b) => a - b);
  for (const id of ids) {
    const ods = ODS.find(g => g._id === id);
    const o = document.createElement('option');
    o.value = id;
    o.textContent = `${id} — ${ods ? ods._name : '?'}`;
    sel.appendChild(o);
  }
  const difEl = document.getElementById('ad-dif');
  const difVal = document.getElementById('ad-difval');
  const objEl = document.getElementById('ad-obj');

  const params = new URLSearchParams(location.search);
  if (params.get('game') !== null) sel.value = params.get('game');
  if (params.get('dif') !== null) difEl.value = params.get('dif');

  const fxman = new FxManager();
  let game = null;
  const stats = { win: 0, lose: 0 };

  function launch() {
    const id = Number(sel.value);
    const dif = Math.min(1, Math.max(0, parseFloat(difEl.value)));
    difVal.textContent = dif.toFixed(2);
    const ods = ODS.find(g => g._id === id);
    objEl.textContent = ods ? ods._desc : '';
    if (game) game.kill();
    game = new (GAME_REGISTRY.get(id))();
    Stage.root.addChild(game);
    Stage.root.addChild(hud);   // la barre reste AU-DESSUS du jeu (comme les barres d'Adventure)
    game.init(dif);
    game.active = true;
    game.end = () => {
      stats[game.win ? 'win' : 'lose']++;
      updateStatus();
      launch();
    };
    updateStatus();
  }
  function updateStatus() {
    status(`jeu ${sel.value} — dif ${parseFloat(difEl.value)} — gagnés ${stats.win} / perdus ${stats.lose}`);
  }
  function reset() {
    stats.win = 0; stats.lose = 0;
    launch();
  }
  sel.onchange = reset;
  difEl.oninput = reset;
  document.getElementById('ad-restart').onclick = reset;

  // barre de temps du harnais sous la zone de jeu
  const hud = new SP();
  hud.y = Cs.mch;
  Stage.root.addChild(hud);
  hud.onDraw = () => {
    const g = hud.graphics;
    g.clear();
    g.beginFill(0x333333);
    g.drawRect(0, 0, Cs.mcw, Cs.mcrh - Cs.mch);
    if (game && game.gameTimeMax > 0) {
      const c = Math.max(0, game.gameTime / game.gameTimeMax);
      g.beginFill(game.win === false ? 0xCC2222 : (game.win === true ? 0x44CC44 : 0xEEEEEE));
      g.drawRect(20, 14, (Cs.mcw - 40) * c, 8);
    }
  };

  Stage.onTick = () => {
    // comme Player.update (run/src/Player.hx) : les pix.Sprite avancent AVANT le jeu
    for (const sp of PixSprite.all.slice()) sp.update();
    if (game && game.active) game.update();
    fxman.update();
    hud.onDraw();
  };

  launch();
  window.__fever = { Stage, stats, get game() { return game; } };
}

boot().catch(e => {
  status('erreur : ' + e.message);
  throw e;
});
