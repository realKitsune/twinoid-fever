// Portage de com/Data.hx, com/Protocole.hx, com/Common.hx et Lang.hx (fr).
// Les enums Haxe sont représentés par des objets {k:...} ; l'ordre des
// constructeurs (enumIndex) est conservé pour les icônes et ITEMS_POS.
import { GAMES, MONSTERS } from './odsdata.js';
import { LANG } from './tidbar.js';

export const Data = {
  DAILY_TOKEN: 3,
  DAILY_RAINBOW: 2,
  START_TOKENS: 9,
  AVAILABLE_WORLD: 2,
  VALUE_ICECUBE: 5,
  VALUE_ICECUBE_BIG: 20,
  START_HEARTS: 2,
  EXTRA_HEARTS: 10,
  ITEMS_POS: [0.381, 0.33, 0.002, 0.6, 0.51, 0.57, 0.433,
    0.515, 0.31, 0.01, 0.008, 0.08, 0.016, 0.25,
    0.83, 0.004, 0.39, 0.17, 0.75, 0.131, 0.287],
  CARTRIDGE_MAX: 100,
  STATUE_MAX: 16,
  RUNE_MAX: 7,
  DATA: { _games: GAMES, _monsters: MONSTERS },
};

// _Item : ordre des constructeurs de l'enum
export const ITEMS = [
  'Cocktail', 'Book', 'Shoes', 'Mirror', 'Clover', 'Voodoo_Doll', 'Voodoo_Mask',
  'Wand', 'Google', 'Radar', 'Prisme', 'FeverX', 'Umbrella', 'Dice',
  'Windmill', 'IceCream', 'Hourglass', 'ChromaX', 'MagicRing', 'Fork', 'RainbowString',
  'Rune_0', 'Rune_1', 'Rune_2', 'Rune_3', 'Rune_4', 'Rune_5', 'Rune_6',
];
export const itemIndex = (name) => ITEMS.indexOf(name);

// _Reward : fabriques + enumIndex implicite via k
export const R = {
  Item: (item) => ({ k: 'Item', item }),          // item = index _Item
  IBonus: (b) => ({ k: 'IBonus', b }),            // 0 Volt, 1 Fireball, 2 Tornado
  IceBig: { k: 'IceBig' },
  Heart: { k: 'Heart' },
  Cartridge: (id) => ({ k: 'Cartridge', id }),
  Portal: { k: 'Portal' },
  Ice: { k: 'Ice' },
  Key: { k: 'Key' },
  GBonus: (b) => ({ k: 'GBonus', b }),            // 0 Cheese, 1 Leaf, 2 Knife
};

// Common.isChest : l'obtention nécessite une clé
export function isChest(rew) {
  if (rew == null) return false;
  return ['Item', 'IBonus', 'IceBig', 'Heart', 'Cartridge'].includes(rew.k);
}

// _IslandStatus
export const ISL_UNKNOWN = { k: 'UNKNOWN' };
export const ISL_DONE = { k: 'DONE' };
export const ISL_EXPLORE = (a, rew) => ({ k: 'EXPLORE', a, rew });

export const Lang = {
  ITEM_NAMES: [
    'Cocktail', 'Grimoire', 'Chaussures', 'Miroir', 'Trèfle', 'Poupée vaudou', 'Masque vaudou',
    'Baguette', 'Lunettes', 'Radar', 'Prisme', 'FeverX', 'Parapluie', 'Dé',
    'Moulin à vent', 'Glace chimique', 'Sablier', 'ChromaX', 'Bague magique', 'Fourchette enchantée', "Fil d'ariane",
    'Rune Ini', 'Rune Sed', 'Rune Aarg', 'Rune Olh', 'Rune Al', 'Rune Laf', 'Rune Hep',
  ],
  ITEM_DESC: [
    'Diminue de 10° la température au début du match',
    'Notez un jeu que vous voulez interdire',
    'Double la vitesse de marche',
    'Les méduses ne peuvent plus vous paralyser',
    'Détecte les cartouches de jeu à proximité',
    'Les monstres démarrent avec un coeur en moins',
    'Touche [V] durant une épreuve :\nFuyez le mini-jeu gratuitement',
    'Ouvre les coffres verts',
    'Dévoile la liste des jeux du monstre le plus proche',
    'Indique votre position et les îles découvertes',
    "Transforme un glaçon en trois\narc-en-ciel",
    'La célèbre console FeverX !',
    '+1 arc-en-ciel supplémentaire chaque jour',
    'Faites 1 pour gagner un glaçon\nChaque essai coûte un arc-en-ciel',
    'Lorsque vous perdez un duel, la température ne monte pas',
    '+1 glaçon supplémentaire chaque jour',
    '+25% de temps sur les jeux de réflexion',
    'La FeverX consomme en priorité des arcs-en-ciel',
    'Les monstres brutaux vous infligent un dégât de moins',
    '10% de chance de briser 2 coeurs en une attaque',
    'Vous téléporte à la dernière statue touchée pour un arc-en-ciel',
    'Une pierre étrange...',
    'Une pierre mystérieuse...',
    'Une pierre énigmatique...',
    'Une pierre inconnue...',
    'Une pierre obscure...',
    'Une pierre singulière...',
    'Une pierre inquiétante...',
  ],
  BONUS_ISLAND_NAMES: ['Fulgo', 'Ignik', 'Rasen'],
  BONUS_ISLAND_DESC: ['Détruit le monstre le plus proche', "Détruit tous les monstres sur l'île", 'Détruit les monstres sur une ligne'],
  BONUS_GAME_NAMES: ['Camembeurk', 'Vol-o-vent', 'Burilame'],
  BONUS_GAME_DESC: [
    'Touche [C] entre deux épreuves :\nRegagnez tous vos coeurs',
    'Touche [V] durant une épreuve :\nFuyez le mini-jeu en cours',
    "Touche [B] entre deux épreuves :\nInflige un dégât à l'adversaire",
  ],
  BONUS_DAILY_NAMES: ['abonnement arc-en-ciel', 'abonnement glaçon'],
  BONUS_DAILY_DESC: [
    'Récupérez un Camembeurk, un Vol-o-vent et un Burilame pour recevoir un arc-en-ciel supplémentaire chaque jour.',
    'Récupérez un Fulgo, un Ignik et un Rasen pour recevoir un glaçon supplémentaire chaque jour.',
    '+1 arc-en-ciel supplémentaire chaque jour',
    '+1 glaçon supplémentaire chaque jour',
  ],
  HEARTS_DESC: ['réceptacle cardiaque', 'Espace de stockage pour coeurs abandonnés', ' quarts de coeurs', 'Retrouver les quarts manquants pour gagner une vie supplémentaire'],
  GODS: [
    'Koan', 'Barchenold', 'Piluvien', 'Dumerost',
    'Chankron', 'Malvenel', 'Lifolet', 'Tarabluff',
    'Sidron', 'Chomniber', 'Pata', 'Droenix',
    'Lancurno', 'Jomil', 'Tokepo', 'Grazuli',
  ],
  BLESS: "L'oeil de %1 veille sur toi",
  PERMANENT_OBJECT: 'objet utilisé en permanence',
  NO_MORE_ICECUBE: "vous n'avez plus de glaçons !",
  NO_MORE_RAINBOW: "vous n'avez plus d'arc-en-ciel !",
  NO_CARTRIDGE: 'Pas de cartouche de jeu !',
  NO_STATUE: 'Aucune statue découverte !',
  // partie reprise dans un autre onglet : celui-ci montre une île déjà quittée
  STALE_TAB: "vous n'êtes plus ici !",
  BAD_SAVE: 'partie resynchronisée...',
  TOO_MUCH_RAINBOW: 'vous en avez déjà assez !',
  NEED_KEY: "Vous avez besoin d'une clé !",
  NEED_WAND: "Vous avez besoin d'une baguette !",
  GENERIC_ERROR: 'Une erreur est survenue. Merci de relancer le jeu.',
  CREATE_WORLD: 'génération du monde...',
  CHECK_INVENTORY: "voir l'inventaire",
  BACK_TO_GAME: 'retourner au jeu',
  ISLAND: 'ile',
  FEVER_X_LABELS: ['jouer', 'étape'],
  SELECT_STEP: 'selectionnez\n  une étape',
  NO_MONSTER: 'pas de monstre en vue !',
  SERVER_CNX: 'connexion au serveur...',
  ENDING_TEXT: "Le grand bakélite Sargon anéanti, le portail dimensionnel tend désormais les bras à Pousty.\nLe plus valeureux des pingouins n'hésite pas : malgré les blessures de son dernier combat, c'est d'un pied palmé décidé qu'il franchit la mystérieuse porte...\nUn maelström de couleurs enveloppe Pousty ! Peu à peu, les énergies refluent. A quelques mètres, le passage semble ouvrir sur un autre monde ! Un monde semblable mais...\nMême d'ici, on sent une atmosphère bien moins accueillante. Notre héros palmipède ressent déjà la menace Bakélite, et cette fois, ça ne sera pas une partie de plaisir !",
  ENDING_QUESTION: "Voulez-vous rester sur l'archipel de %1 pour éliminer vos derniers ennemis, ou faire le grand saut et rejoindre %2 pour une nouvelle aventure ?",
  ENDING_EXPLORE: "Retourner à %1",
  ENDING_LEAVE_TO: "Partir à %1",
  ARCHIPELS: ['Gonkrogme', 'Sultura', 'Baniflok', 'Grizantol', 'Marshoukrev', 'Dishigan', 'Lakulite', 'Koleporsh', 'Murumuru', 'Frisantheme', 'Zulebi'],
  rep(str, a, b = 'b') { return str.replace('%1', a).replace('%2', b); },
};

// Lang.rep : substitution des marqueurs %1, %2… d'un libellé
export function langRep(str, ...args) {
  let out = String(str);
  args.forEach((v, i) => { out = out.split('%' + (i + 1)).join(v); });
  return out;
}

// ===== Anglais : LangEn.hx du jeu d'origine, appliqué sur Lang quand la langue est 'en'
// (même mécanisme que LangEn.init() qui recopiait ses champs dans Lang) =====
const LANG_EN = {
  ITEM_NAMES: [
    'Cocktail', 'Spell Book', 'Shoes', 'Mirror', 'Clover', 'Voodoo Doll', 'Voodoo Mask',
    'Wand', 'Sunglasses', 'Radar', 'Prism', 'FeverX', 'Umbrella', 'Dice',
    'Windmill', 'Synthetic Ice Lolly', 'Hourglass', 'ChromaX', 'Magic Wand', 'Enchanted Fork', "Ariadne's Thread",
    'Ini Rune', 'Sed Rune', 'Arg Rune', '01h Rune', 'Al Rune', 'Laf Rune', 'Hep Rune',
  ],
  ITEM_DESC: [
    'Lowers the temperature at the start of the match by 10°',
    'Select a game you wish to block',
    'Doubles walking speed',
    'Jellyfish can no longer paralyse you',
    'Detects nearby game cartridges',
    'Monsters start with one less heart',
    'Hit [V] during a challenge:\nEscape from the mini-game for free',
    'Opens green chests',
    'Reveals the game list for the closest monster',
    'Shows your position and the islands you have discovered',
    'Transforms an ice cube into three\nrainbows',
    'The awesome FeverX console!',
    'An extra rainbow every day',
    'Get 1 to win an ice cube\nEach attempt costs one rainbow',
    "When you lose a duel, the temperature doesn't increase",
    'An extra ice cube every day',
    '25% more time on puzzle games',
    'The FeverX uses rainbows first',
    'Brutal monsters inflict one point of damage less',
    '10% chance of breaking two hearts in one attack',
    'Teleports you to the last statue you touched. Costs one rainbow',
    'A strange stone...', 'A mysterious stone...', 'An enigmatic stone...', 'An unknown stone...',
    'An unusual stone...', 'A solitary stone...', 'A rolling stone...',
  ],
  BONUS_ISLAND_NAMES: ['Fulgor', 'Ignik', 'Razir'],
  BONUS_ISLAND_DESC: ['Destroy the closest monster', 'Destroy all monsters on the island', 'Destroy all the monsters on the same row'],
  BONUS_GAME_NAMES: ['Camemberk', 'Vol-au-vent', 'Blade'],
  BONUS_GAME_DESC: [
    'Hit [C] between two challenges:\nRestores all your hearts',
    'Hit [V] during a challenge:\nEscape from the mini-game in progress',
    'Hit [B] between two challenges:\nInflicts one point of damage on your enemy',
  ],
  BONUS_DAILY_NAMES: ['Rainbow subscription', 'Ice cube subscription'],
  BONUS_DAILY_DESC: [
    'Collect a Camemberk, a Vol-au-vent and a Blade to receive an extra rainbow every day.',
    'Collect a Fulgor, an Ignik and a Razir to receive an extra ice cube every day.',
    'One extra rainbow every day',
    'One extra ice cube every day',
  ],
  HEARTS_DESC: ['Cardiac Chamber', 'Warehouse of abandoned hearts', ' quarter hearts', 'Collect the missing quarters to earn an extra life'],
  BLESS: 'The eye of %1 watches over you',
  PERMANENT_OBJECT: 'Permanent object', NO_MORE_ICECUBE: 'You have no ice cubes remaining!', NO_MORE_RAINBOW: 'You have no rainbows remaining!',
  NO_CARTRIDGE: 'No game cartridges!', NO_STATUE: 'No statues discovered!', TOO_MUCH_RAINBOW: 'You already have enough!',
  NEED_KEY: 'You need a key!', NEED_WAND: 'You need a wand!',
  ENDING_TEXT: "With the great Bakelite sergeant destroyed, the dimensional portal reaches out to Pousty.\nThe bravest of penguins doesn't hesitate for a moment: despite the injuries sustained in his last fight, it is with a determined step forward that his webbed foot crosses the mysterious portal...\nA myriad of colour engulfs Pousty! Little by little, the energy field calms again. After a few metres, the passage seems to open into another world! It looks like this one, although... \nEven from here, the atmosphere feels less welcoming. Our web-footed hero senses the return of Bakelite, and this time, we're playing for keeps!",
  ENDING_QUESTION: 'Do you want to stay on %1 to eliminate the last remaining enemies, or take the leap to %2 for a new adventure?',
  ENDING_EXPLORE: 'Returning to %1', ENDING_LEAVE_TO: 'Leaving for %1',
  GENERIC_ERROR: 'An error has occurred. Please restart the game.',
  CREATE_WORLD: 'generating world...', CHECK_INVENTORY: 'show inventory', BACK_TO_GAME: 'back to the game', ISLAND: 'island',
  NO_MONSTER: 'no monsters in sight!', FEVER_X_LABELS: ['play', 'level'], SELECT_STEP: 'select\n  a level', SERVER_CNX: 'connecting to server...',
};
if (LANG === 'en') for (const k of Object.keys(LANG_EN)) if (k in Lang) Lang[k] = LANG_EN[k];
