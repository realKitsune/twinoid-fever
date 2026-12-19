// Portage de run/src/Gfx.hx : chargement des spritesheets PNG et découpage
// en Stores pix. makeTransp : le blanc pur devient transparent.
import { loadImage } from './engine.js';
import { Store } from './pix.js';
import { Col } from './lib.js';

export const Gfx = {
  BLACK: 0xFF000000, WHITE: 0xFFFFFFFF,
  monsters: null, world: null, inter: null, hero: null,
  fx: null, mod: null, games: null, illus: null,
  worldColor: 0,
};

function toCanvas(img) {
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').drawImage(img, 0, 0);
  return cv;
}
function makeTransp(cv, r = 255, g = 255, b = 255) {
  const c = cv.getContext('2d');
  const im = c.getImageData(0, 0, cv.width, cv.height);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4)
    if (d[i] === r && d[i + 1] === g && d[i + 2] === b) d[i + 3] = 0;
  c.putImageData(im, 0, 0);
  return cv;
}
function replaceCol(cv, from, to) {
  const c = cv.getContext('2d');
  const im = c.getImageData(0, 0, cv.width, cv.height);
  const d = im.data;
  const fr = [(from >> 16) & 0xFF, (from >> 8) & 0xFF, from & 0xFF];
  const t = [(to >> 16) & 0xFF, (to >> 8) & 0xFF, to & 0xFF];
  for (let i = 0; i < d.length; i += 4)
    if (d[i] === fr[0] && d[i + 1] === fr[1] && d[i + 2] === fr[2] && d[i + 3] === 255) {
      d[i] = t[0]; d[i + 1] = t[1]; d[i + 2] = t[2];
    }
  c.putImageData(im, 0, 0);
  return cv;
}

export async function initGfx(wid, V = '') {
  // Main.hx : couleur du monde depuis l'id de monde
  let wc = Col.getRainbow((0.3 + wid * 0.3) % 1);
  Gfx.worldColor = Col.mergeCol(wc, 0x888888, 0.5);

  const names = ['world', 'monsters', 'fx', 'inter', 'module', 'hero'];
  // games.png (sheet des mini-jeux pix : SuperKnight, Intruder, LabySlide…)
  // copié sous games_sheet.png pour ne pas heurter atlas_games.png
  const files = { games: 'games_sheet' };
  const all = [...names, 'games'];
  const imgs = await Promise.all(all.map(n => loadImage('gfx/' + (files[n] || n) + '.png' + V)));
  const cvs = {};
  all.forEach((n, i) => { cvs[n] = makeTransp(toCanvas(imgs[i])); });

  initWorld(cvs.world);
  initMonsters(cvs.monsters);
  initFx(cvs.fx);
  initInter(cvs.inter);
  initModule(cvs.module);
  initHero(cvs.hero);
  initGames(cvs.games);
}

// Gfx.hx : sheet « games » — transcription verbatim
function initGames(cv) {
  const games = new Store(cv);
  Gfx.games = games;

  // INTRUDER
  games.addIndex('horde_toys');
  games.slice(0, 0, 16, 16, 15, 3);
  games.addIndex('horde_bg');
  games.slice(0, 48, 200, 100);
  games.addIndex('horde_card');
  games.slice(200, 48, 32, 32);

  // SUPER KNIGHT
  games.addIndex('super_knight');
  games.slice(200, 104, 16, 16, 1, 4);
  games.setOffset(5, 0);
  games.slice(216, 152, 24, 16);
  games.setOffset(0, 5);
  games.slice(216, 104, 16, 24);
  games.setOffset(-5, 0);
  games.slice(216, 168, 24, 16);
  games.setOffset(0, -5);
  games.slice(216, 128, 16, 24);
  games.setOffset();

  games.addIndex('orc');
  games.slice(0, 152, 16, 16, 6, 4);
  const anims = ['orc_front', 'orc_back', 'orc_side', 'orc_carry'];
  for (let i = 0; i < 4; i++) {
    const a = [];
    for (let k = 0; k < 6; k++) a.push(k + i * 6);
    games.addAnim(anims[i], a, [2]);
  }
  games.addIndex('orc_die');
  games.slice(96, 152, 16, 16);

  games.addIndex('knight_naked');
  games.slice(96, 168, 16, 16);

  games.addIndex('knight_tile');
  games.slice(96, 200, 16, 16);
  games.addIndex('knight_holes');
  games.slice(112, 200, 8, 8, 2, 2);
  games.slice(120, 208, 4, 4, 2, 2);

  games.addIndex('knight_armor');
  games.slice(96, 184, 8, 8, 3, 2);
  games.slice(120, 184, 8, 16);

  // LABYSLIDE
  games.addIndex('laby_slide_tiles');
  games.slice(0, 216, 16, 16, 4, 4);
  games.addIndex('laby_slide_ball');
  games.slice(0, 148, 4, 4);

  // LABYBALL
  games.addIndex('laby_ball');
  games.slice(217, 81, 8, 8);
  games.addIndex('laby_ball_wall');
  games.slice(200, 80, 16, 16);
}

function initWorld(cv) {
  const world = new Store(cv);
  Gfx.world = world;
  world.slice(0, 0, 16, 16, 10);
  world.addIndex('dirt');
  world.slice(0, 16, 16, 16, 16);

  world.addIndex('grass');
  world.slice(0, 96, 16, 16, 16);

  world.addIndex('cliff');
  world.slice(0, 32, 16, 16, 16);

  world.addIndex('waves_3');
  world.slice(96, 64, 16, 24, 2);
  world.slice(96, 64, 16, 8);

  world.addIndex('clouds');
  world.slice(0, 168, 24, 24, 4);

  world.addIndex('elements_dirt_small');
  world.slice(0, 48, 8, 8, 4, 2);
  world.addIndex('elements_dirt_medium');
  world.slice(32, 48, 16, 16, 5);

  world.setOffset(0, -1);
  world.addIndex('elements_grass_medium');
  world.slice(0, 128, 16, 15, 8);
  world.setOffset(0, 0);

  world.addIndex('ladder');
  world.slice(64, 0, 16, 16);

  world.addIndex('jump_stone');
  world.slice(80, 0, 16, 16, 2);

  world.addIndex('selector');
  world.slice(144, 0, 16, 16, 3);
  world.addAnim('selector', [0, 1, 2], [4]);

  world.addIndex('portal');
  world.slice(0, 144, 22, 18);

  world.addIndex('portal_light');
  world.slice(22, 144, 12, 12, 4, 2);
  world.addAnim('portal_light', [0, 1, 2, 3, 4, 5, 6, 7], [2]);

  world.addIndex('portal_stone');
  world.slice(0, 162, 2, 2, 4);
  world.addAnim('portal_stone', [0, 2, 1, 2, 3], [16, 2, 4, 2]);

  world.addIndex('chest');
  world.slice(80, 144, 16, 16, 6);

  world.addIndex('statue');
  world.slice(112, 32, 16, 32);

  world.addIndex('fever_head');
  world.slice(128, 48, 32, 48, 4);

  world.setOffset(0, 16);
  world.addIndex('fever_head');
  world.slice(128, 48, 32, 48, 4);
  world.setOffset(0, 0);
}

function initMonsters(cv) {
  const monsters = new Store(cv);
  Gfx.monsters = monsters;

  const names = ['blob_yellow', 'blob_green', 'blob_rose'];
  for (let i = 0; i < 3; i++) {
    const name = names[i];
    monsters.addIndex(name);
    monsters.slice(0, i * 16, 16, 16, 4, 1);
    monsters.slice(0, i * 16, 16, 16, 4, 1, true);
    monsters.addAnim(name, [0, 1, 2, 3, 1, 4, 5, 6, 7, 5], [2, 3, 4, 5, 3, 2, 3, 4, 5, 3]);

    monsters.addIndex(name + '_explode');
    monsters.slice(64, i * 16, 16, 16, 8);
    monsters.addAnim(name + '_explode', [0, 1, 2, 3, 4, 5, 6, 7], [2, 4, 8, 2]);
    monsters.addAnim(name + '_hurt', [0, 1, 2, 1, 0], [1, 2, 4, 3, 2]);
  }

  monsters.addIndex('piaf');
  monsters.slice(0, 48, 16, 24, 16);
  monsters.addAnim('piaf', [0, 1, 2, 3, 4, 5], [8]);
  monsters.addAnim('piaf_hurt', [5], [16]);
  monsters.addAnim('piaf_explode', [8, 9, 10, 9, 10, 9, 10, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15], [2]);

  monsters.addIndex('scarab');
  monsters.slice(0, 72, 16, 24, 10, 2);
  monsters.addAnim('scarab', [0, 1, 2, 0, 1, 2, 0, 1, 2, 3, 4, 5, 6, 7, 8], [4]);
  monsters.addAnim('scarab_hurt', [9], [16]);
  monsters.addAnim('scarab_explode', [5, 6, 10, 11, 12, 13, 12, 13, 12, 13, 14, 15, 16, 17, 18, 19], [2, 2, 2, 3, 4, 4, 2, 2, 2, 2, 2, 2, 2, 3, 4, 5]);

  monsters.addIndex('poulpe');
  monsters.slice(0, 120, 16, 16, 16);
  monsters.addAnim('poulpe', [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 0, 1, 2, 3], [4]);
  monsters.addAnim('poulpe_hurt', [15], [16]);
  monsters.addAnim('poulpe_explode', [0, 8, 9, 8, 9, 8, 9, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14], [2]);

  monsters.addIndex('red');
  monsters.slice(0, 136, 16, 24, 16);
  monsters.addAnim('red', [0, 1, 2, 3, 4, 5], [4]);
  monsters.addAnim('red_hurt', [6, 7, 6], [4, 8, 4]);
  monsters.addAnim('red_explode', [6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [2, 2, 2, 2, 2, 2, 2, 3, 4]);

  monsters.addIndex('stinky');
  monsters.slice(0, 160, 16, 24, 16);
  monsters.addAnim('stinky', [0, 1, 2, 3, 4, 5, 6, 7], [2, 4, 6, 2, 2, 4, 6, 2]);
  monsters.addAnim('stinky_hurt', [8, 9, 8], [4, 8, 4]);
  monsters.addAnim('stinky_explode', [0, 8, 9, 10, 11, 12, 13, 14, 15], [2, 4, 8, 2, 2, 3, 4]);

  monsters.addIndex('ghost');
  monsters.slice(0, 184, 16, 24, 16);
  monsters.addAnim('ghost', [0, 1, 2, 3, 4, 5], [6, 4, 4, 6, 4, 4]);
  monsters.addAnim('ghost_hurt', [6, 7, 6, 7, 6, 7], [4]);
  monsters.addAnim('ghost_explode', [8, 9, 10, 11, 12, 13, 14], [4]);

  monsters.addIndex('naram');
  monsters.slice(0, 208, 16, 24, 16);
  monsters.addAnim('naram', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [4]);
  monsters.addAnim('naram_hurt', [15], [16]);
  monsters.addAnim('naram_explode', [15, 7, 15, 7, 15, 7, 15, 11, 12, 13, 14, 14, 14], [4, 3, 4, 2, 4, 1, 4]);

  monsters.addIndex('sargon');
  monsters.slice(0, 232, 16, 24, 16);
  monsters.addAnim('sargon', [0, 1, 2, 3, 4, 5, 6], [4]);
  monsters.addAnim('sargon_hurt', [10], [16]);
  monsters.addAnim('sargon_explode', [7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 15, 14, 15, 14, 15], [2]);
  monsters.addIndex('sargon_repel');
  monsters.slice(176, 256, 16, 24, 5);
  monsters.addAnim('sargon_repel', [0, 1, 2, 3, 4], [4]);

  monsters.addIndex('braino');
  monsters.slice(0, 256, 16, 24, 5, 4);
  monsters.addAnim('braino', [0, 1, 2, 2, 1, 0, 3, 4, 4, 3], [2]);
  monsters.addAnim('braino_hurt', [6], [16]);
  monsters.addAnim('braino_explode', [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], [2, 2, 3, 4, 2]);

  monsters.addIndex('medusa');
  monsters.slice(80, 256, 16, 24, 6, 5);
  monsters.addAnim('medusa', [0, 1, 2, 3, 4, 5], [4]);
  monsters.addAnim('medusa_explode', [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], [3]);
  monsters.addAnim('medusa_stone', [0, 18, 0, 18, 0, 18, 0, 18, 0, 18, 0, 18, 0, 18, 0, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29], [3]);
  monsters.addAnim('medusa_hurt', [6], [16]);

  monsters.addIndex('kourou');
  monsters.slice(176, 280, 16, 16, 5, 2);
  monsters.addAnim('kourou', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [4]);

  monsters.addIndex('kourou_explode');
  monsters.setOffset(0, -4);
  monsters.slice(0, 376, 24, 24, 10, 2);
  monsters.addAnim('kourou_explode', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [2, 4, 6, 8, 10, 2]);
  monsters.addAnim('kourou_hurt', [1], [16]);
  monsters.setOffset(0, 0);
}

function initFx(cv) {
  const fx = new Store(cv);
  Gfx.fx = fx;

  fx.addIndex('bonus_vanish');
  fx.slice(0, 0, 16, 16, 9);
  fx.addAnim('bonus_vanish', [0, 1, 2, 3, 4, 5, 6, 7, 8], [2]);

  fx.addIndex('spark_twinkle');
  fx.slice(0, 16, 8, 8, 4);
  fx.addAnim('spark_twinkle', [0, 1, 2, 3], [40, 2]);

  fx.addIndex('spark_grow');
  fx.slice(32, 16, 3, 3, 3);
  fx.slice(32, 19, 5, 5, 2);
  fx.addAnim('spark_grow', [0, 1, 2, 3], [4]);
  fx.addAnim('spark_grow_loop', [4, 3], [2]);
  fx.addAnim('spark', [0, 1, 2], [2]);

  fx.addIndex('twinkle_gray');
  fx.slice(0, 24, 8, 8, 4);
  fx.addAnim('twinkle_gray', [0, 1, 2, 3], [16, 2]);

  fx.addIndex('rainbow');
  fx.slice(144, 0, 16, 16);

  fx.addIndex('scan_hero');
  fx.slice(144, 16, 8, 8);

  fx.addIndex('knife');
  fx.slice(144, 24, 16, 4, 1, 2);

  fx.addIndex('dirt_stones');
  fx.slice(128, 32, 8, 8, 3);
  fx.slice(152, 32, 4, 4, 2, 2);

  fx.addIndex('grey_stones');
  fx.slice(128, 40, 8, 8, 3);
  fx.slice(152, 40, 4, 4, 2, 2);

  fx.addIndex('butterfly');
  fx.slice(0, 88, 8, 8, 6);
  fx.addAnim('butterfly', [0, 1, 2, 3, 4, 5], [2]);

  fx.setOffset(0, -6);
  fx.addIndex('tornado');
  fx.slice(48, 16, 16, 16, 6);
  fx.addAnim('tornado', [0, 1, 2, 3, 4, 5], [4]);

  fx.setOffset(0, -4);
  fx.addIndex('square_explosion');
  fx.slice(0, 64, 16, 24, 10);
  fx.addAnim('square_explosion', [0, 1, 2, 3, 4, 5, 6, 7, 7, 8, 8, 9, 9], [2]);

  fx.setOffset(-8, -8);
  fx.addIndex('fireball');
  fx.slice(0, 32, 32, 33, 4);
  fx.addAnim('fireball', [0, 1, 2, 3], [4]);
  fx.setOffset(0, 0);
}

function initInter(cv) {
  const inter = new Store(cv);
  Gfx.inter = inter;

  inter.addIndex('bar');
  inter.slice(0, 0, 200, 9, 1, 2);

  inter.addIndex('heart');
  inter.slice(0, 18, 8, 7, 2);
  inter.slice(23, 18, 8, 7);

  inter.addIndex('timebar');
  inter.slice(16, 18, 1, 7, 2);

  inter.addIndex('icon_temp');
  inter.slice(18, 18, 5, 5);

  inter.addIndex('heart_explode');
  inter.slice(0, 32, 16, 16, 8);
  inter.addAnim('heart_explode', [0, 1, 2, 3, 4, 5, 6, 7], [2]);

  inter.addIndex('loading_bar');
  inter.slice(140, 18, 60, 5, 1, 5);
  inter.addAnim('loading_bar', [0, 1, 2, 3, 4], [2]);

  inter.addIndex('icecube');
  inter.slice(0, 48, 10, 12, 2);
  inter.addIndex('rainbow');
  inter.slice(20, 48, 15, 10);

  inter.addIndex('bonus_game');
  inter.slice(0, 64, 16, 16, 3);
  inter.addIndex('bonus_island');
  inter.slice(48, 64, 16, 16, 3);
  inter.addIndex('bonus_ground');
  inter.slice(0, 80, 16, 16, 12);

  inter.addIndex('items');
  inter.slice(0, 96, 16, 16, 12, 3);

  inter.addIndex('bag');
  inter.slice(48, 48, 16, 16, 4);
  inter.addAnim('bag', [0, 1, 2, 3], [2]);

  inter.addIndex('inv');
  inter.slice(0, 144, 200, 88);

  inter.addIndex('inv_slash');
  inter.slice(112, 48, 16, 16);

  inter.addIndex('big_heart');
  inter.slice(0, 240, 32, 32, 4);

  inter.addIndex('bg_timebar');
  inter.slice(31, 18, 1, 18);

  inter.addIndex('adv_icons');
  inter.slice(32, 18, 10, 9, 4);

  inter.addIndex('rainbow_arrow');
  inter.slice(96, 64, 16, 16, 5);
  inter.addAnim('rainbow_arrow', [0, 1, 2, 3, 4], [4]);
  inter.addIndex('classic_arrow');
  inter.slice(96, 80, 16, 16);

  inter.addIndex('runes');
  inter.slice(128, 224, 16, 16, 3, 2);

  inter.addIndex('no_entry');
  inter.slice(112, 48, 16, 16);

  inter.addIndex('bonus_daily');
  inter.slice(112, 80, 16, 16, 2);
}

// rend transparent le noir d'une zone du sheet (le fond des sprites qui
// flottent hors d'une fenêtre de module)
function transpZone(cv, x0, y0, w, h) {
  const c = cv.getContext('2d');
  const im = c.getImageData(x0, y0, w, h);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4)
    if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0) d[i + 3] = 0;
  c.putImageData(im, x0, y0);
}

function initModule(cv) {
  // ÉCART ASSUMÉ : le sheet des modules est opaque sur fond noir dans le SWF
  // (vérifié en décodant le DefineBitsLossless2 : alpha 255 partout) et
  // l'original n'y rend transparent que le blanc. Les fenêtres de module
  // dessinent leur propre fond noir (drawBg(0) de Google/Book/Radar), mais le
  // dé et sa table flottent SANS fenêtre — leur `drawBg` est commenté dans
  // Dice.hx — et traînaient donc un rectangle noir sur la carte. On rend leur
  // fond transparent : le noir y est entièrement connexe au bord, aucun pixel
  // interne du dessin n'est touché.
  transpZone(cv, 128, 0, 64, 96);    // les 6 faces du dé
  transpZone(cv, 0, 128, 96, 36);    // la table

  const mod = new Store(cv);
  Gfx.mod = mod;

  mod.addIndex('radar');
  mod.slice(0, 0, 128, 128);

  mod.addIndex('dice');
  mod.slice(128, 0, 32, 32, 2, 3);

  mod.addIndex('table');
  mod.slice(0, 128, 96, 36);

  mod.addIndex('fever_x');
  mod.slice(0, 168, 120, 168);

  mod.addIndex('fever_x_back');
  mod.slice(0, 164, 120, 4);

  mod.addIndex('arrow');
  mod.slice(128, 96, 8, 8);

  mod.addIndex('gradient_blocks');
  mod.slice(128, 176, 4, 4, 3, 2);

  mod.addIndex('timer_brick');
  mod.slice(136, 96, 7, 5, 3);

  mod.addIndex('cart');
  mod.slice(128, 104, 64, 72);

  mod.addIndex('fever_x_click');
  mod.slice(128, 184, 40, 40);
}

function initHero(cv) {
  // teinte du héros : le noir pur devient la couleur sombre du monde
  const color = Col.brighten(Gfx.worldColor, -120);
  replaceCol(cv, 0x000000, color);

  const hero = new Store(cv);
  Gfx.hero = hero;

  hero.addIndex('hero_front');
  hero.slice(0, 0, 16, 16, 12);
  hero.addAnim('hero_front', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [2]);
  hero.addAnim('hero_stand', [0], [2]);

  hero.addIndex('hero_right');
  hero.slice(0, 16, 16, 16, 12);
  hero.addAnim('hero_right', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [2]);

  hero.addIndex('hero_left');
  hero.slice(0, 16, 16, 16, 12, 1, true);
  hero.addAnim('hero_left', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [2]);

  hero.addIndex('hero_back');
  hero.slice(0, 32, 16, 16, 12);
  hero.addAnim('hero_back', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [2]);

  hero.addIndex('hero_hurt');
  hero.slice(160, 64, 16, 16, 2);
  hero.addAnim('hero_hurt', [0], [24]);

  hero.addIndex('hero_sorcery');
  hero.slice(0, 80, 16, 16, 5);
  hero.addAnim('hero_sorcery', [0, 1, 2, 3, 4], [2]);
  hero.addAnim('hero_sorcery_loop', [3, 2, 3, 4], [2, 4, 2, 4]);

  hero.addIndex('hero_slash');
  hero.slice(96, 80, 16, 16, 5);
  hero.addAnim('hero_slash', [0, 1, 2, 3, 4], [2]);

  hero.setOffset(0, -8);
  hero.addIndex('hero_explode');
  hero.slice(0, 176, 32, 32, 6, 4);
  hero.addAnim('hero_explode', [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], [4, 4, 4, 5, 6, 7, 8, 2]);

  hero.setOffset(0, -1);
  hero.addIndex('hero_cheese');
  hero.slice(0, 96, 16, 16, 12);
  hero.slice(0, 112, 16, 16, 4);
  hero.addAnim('hero_cheese', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], [2, 6, 5, 4, 3, 2]);

  hero.setOffset(0, -8);
  hero.addIndex('hero_happy_jump');
  hero.slice(0, 48, 16, 32, 10);
  hero.addAnim('hero_happy_jump', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [2]);

  hero.setOffset(0, -4);
  hero.addIndex('hero_fork');
  hero.slice(72, 152, 16, 24, 5);
  hero.addAnim('hero_fork', [0, 1, 2, 3, 4], [2, 6, 2, 2, 16]);

  hero.setOffset(-1, -6);
  hero.addIndex('hero_knife');
  hero.slice(0, 128, 24, 24, 8);
  hero.slice(0, 152, 24, 24, 3);
  hero.addAnim('hero_knife', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [2, 2, 2, 3, 4, 5, 2, 2, 3]);
  hero.setOffset(0, 0);
}
