// Fever (muxxu) — serveur de jeu
// Port 5001, relayé par le serveur web sous /api/
// Table users COMMUNE avec Snake/Intrusion ; tables spécifiques mt_fever_*.
//
// La partie est générée et jouée côté client (monde procédural seedé) : le
// serveur stocke la sauvegarde (_DataGame compacté) et calcule le score du
// classement avec la formule de Common.majScore du jeu d'origine.
import express from 'express';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { rateLimit, clientIp } from './ratelimit.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { checkSave, worldIndex, marks, world } from './worldcheck.mjs';
import { computeStats } from './stats.mjs';
// liste des monstres du jeu (ids 0..13) : sert au barème de jetons par monstre
import { MONSTERS } from '../web/js/odsdata.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ===== .env (même convention que snake/intrusion) =====
(function loadEnv() {
  try {
    const p = path.join(__dirname, '.env');
    if (!fs.existsSync(p)) return;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (e) { /* pas de .env */ }
})();
const DATABASE_URL = process.env.DATABASE_URL;
// Avatars partagés entre les jeux : dossier sur disque + URL publique qui le sert.
const AVATAR_DIR = process.env.AVATAR_DIR || path.join(__dirname, '..', 'avatars');
const AVATAR_URL = (process.env.AVATAR_URL || '/avatars').replace(/\/$/, '');
if (!DATABASE_URL) {
  console.error('DATABASE_URL manquant : copiez le .env du intrusion-server.');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: DATABASE_URL });


// garde-fou sur la forme de la sauvegarde (tout le gameplay est côté client)
// Bornes absolues sur les compteurs de la sauvegarde (tout le gameplay est côté client :
// ce sont des plafonds de vraisemblance, les incohérences fines sont vues par checkSave
// et par la comparaison avec la sauvegarde précédente dans /save).
const SAVE_MAX = { islands: 300 * 300, wid: 10, frags: 200000, plays: 9999, chests: 20000, hearts: 20000,
  statues: 5000, carts: 5000, items: 64, json: 1500000 };
const intIn = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
function validSave(data) {
  if (!data || typeof data !== 'object') return false;
  if (!Array.isArray(data._islands) || data._islands.length > SAVE_MAX.islands) return false;
  if (!Array.isArray(data._road) || !Array.isArray(data._items)) return false;
  if (data._items.length > SAVE_MAX.items || !data._items.every(it => intIn(it, 63))) return false;
  if (data._statues != null && (!Array.isArray(data._statues) || data._statues.length > SAVE_MAX.statues)) return false;
  if (data._carts != null && (!Array.isArray(data._carts) || data._carts.length > SAVE_MAX.carts)) return false;
  for (const [k, max] of [['_wid', SAVE_MAX.wid], ['_frags', SAVE_MAX.frags], ['_plays', SAVE_MAX.plays],
    ['_dailyPlays', 99], ['_rainbows', 99], ['_chests', SAVE_MAX.chests], ['_hearts', SAVE_MAX.hearts]])
    if (data[k] != null && !intIn(data[k], max)) return false;
  // détail des monstres vaincus : objet id -> compteur, ids connus seulement
  if (data._fragsBy != null) {
    const by = data._fragsBy;
    if (typeof by !== 'object' || Array.isArray(by)) return false;
    for (const [k, v] of Object.entries(by)) {
      if (!/^\d{1,2}$/.test(k) || !MONSTER_IDS.includes(parseInt(k))) return false;
      if (!intIn(v, SAVE_MAX.frags)) return false;
    }
  }
  if (JSON.stringify(data).length > SAVE_MAX.json) return false;
  return true;
}
// Comparaison avec la sauvegarde précédente : les ressources ne tombent pas du ciel.
// `seen` = îles atteintes. Renvoie les raisons de refus (liste vide = cohérent).
function compareSaves(prev, data, seenPrev, seenNow) {
  const bad = [];
  if (!prev) return bad;
  const newly = Math.max(0, seenNow - seenPrev);
  const frags = data._frags || 0, pf = prev._frags || 0;
  if (frags < pf) bad.push('monstres vaincus en baisse (' + pf + ' -> ' + frags + ')');
  if (frags > pf + 60) bad.push('monstres vaincus +' + (frags - pf) + ' depuis la dernière sauvegarde');
  // détail par monstre : jamais en baisse, et pas plus de hausses que le total —
  // c'est lui qui fixe les jetons crédités, il doit rester cohérent avec _frags
  const by = data._fragsBy || {}, pby = prev._fragsBy || {};
  let dBy = 0;
  for (const k of new Set([...Object.keys(by), ...Object.keys(pby)])) {
    const n = by[k] || 0, p = pby[k] || 0;
    if (n < p) bad.push('détail du monstre ' + k + ' en baisse (' + p + ' -> ' + n + ')');
    dBy += Math.max(0, n - p);
  }
  if (dBy > Math.max(0, frags - pf))
    bad.push('détail des monstres +' + dBy + ' pour ' + Math.max(0, frags - pf) + ' vaincu(s)');
  const plays = (data._plays || 0) + (data._dailyPlays || 0), pp = (prev._plays || 0) + (prev._dailyPlays || 0);
  // glaçons : un gros bloc vaut 20 parties, une île peut en porter ; +2 îles de marge
  if (plays > pp + 20 * (newly + 2)) bad.push('glaçons +' + (plays - pp) + ' pour ' + newly + ' île(s) nouvelle(s)');
  const rb = data._rainbows || 0, prb = prev._rainbows || 0;
  if (rb > Math.max(prb, RAINBOW_MAX) + 3 * (newly + 1)) bad.push('arcs-en-ciel +' + (rb - prb));
  if ((data._wid || 0) > (prev._wid || 0) + 1) bad.push('saut de ' + (prev._wid || 0) + ' à l\'archipel ' + data._wid);
  if ((data._wid || 0) < (prev._wid || 0)) bad.push('retour à l\'archipel ' + data._wid);
  return bad;
}

// ===== App =====

const app = express();
app.set('trust proxy', 'loopback');   // derrière Apache (127.0.0.1)
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => { if (!req.body || typeof req.body !== 'object') req.body = {}; next(); });
// limites de débit : anti force brute (login par IP et par compte), anti fermes de comptes
const limitLogin = rateLimit({ name: 'login', windowMs: 15 * 60000, max: 20 });
const limitLoginUser = rateLimit({ name: 'login-user', windowMs: 15 * 60000, max: 10,
  key: (req) => String((req.body || {}).username || '').trim().toLowerCase() });
const limitRegister = rateLimit({ name: 'register', windowMs: 60 * 60000, max: 5 });
const limitAccount = rateLimit({ name: 'account', windowMs: 15 * 60000, max: 30 });
const limitPassword = rateLimit({ name: 'password', windowMs: 15 * 60000, max: 5 });
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

function parseCookies(req) {
  const h = req.headers.cookie || '';
  const out = {};
  h.split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

// ===== Session commune aux jeux (Snake, Intrusion, Fever) =====
// Un seul cookie, posé sur le domaine parent, et une seule table `mt_sessions` :
// se connecter à un jeu ouvre la session sur les trois, se déconnecter la ferme
// partout. L'ancien cookie propre au jeu reste accepté le temps que les sessions
// déjà ouvertes s'éteignent.
const SESSION_COOKIE = 'mt_token';
const LEGACY_COOKIE = 'mt_fever_token';
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || '';   // ex. .exemple.com pour partager la session entre sous-domaines
const SESSION_DAYS = 30;

function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; ${COOKIE_DOMAIN ? `Domain=${COOKIE_DOMAIN}; ` : ''}Path=/; HttpOnly; Secure;`
    + ` SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
// on efface aussi l'ancien cookie, sans quoi il ressusciterait la session
function clearSessionCookies() {
  return [`${SESSION_COOKIE}=; ${COOKIE_DOMAIN ? `Domain=${COOKIE_DOMAIN}; ` : ''}Path=/; Max-Age=0`,
    `${LEGACY_COOKIE}=; Path=/; Max-Age=0`];
}
function sessionToken(req) {
  const c = parseCookies(req);
  return c[SESSION_COOKIE] || c[LEGACY_COOKIE] || null;
}
// Mots de passe : les comptes importés de Motion Twin ($2y$) étaient comparés en
// MAJUSCULES. On accepte toujours ces hashes, mais tout nouveau hash conserve la casse
// (coût bcrypt 10) et un ancien hash est re-haché à la première connexion réussie.
// Même logique sur les trois serveurs (la table users est commune).
const BCRYPT_COST = 10;
const DUMMY_HASH = bcrypt.hashSync('kitsune-dummy-password', BCRYPT_COST);
async function checkPassword(uid, password, hashed) {
  const hash = (hashed || '').replace(/^\$2y\$/, '$2b$');
  if (!hash) return false;
  const pw = String(password).trim();
  if (await bcrypt.compare(pw, hash)) return true;
  if (pw !== pw.toUpperCase() && await bcrypt.compare(pw.toUpperCase(), hash)) {
    const nh = await bcrypt.hash(pw, BCRYPT_COST);
    await pool.query('UPDATE users SET hashed_secret=$2 WHERE uid=$1', [uid, nh]).catch(() => {});
    return true;
  }
  return false;
}
async function newSession(uid) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('INSERT INTO mt_sessions (token, uid) VALUES ($1,$2)', [token, uid]);
  await pool.query('DELETE FROM mt_sessions WHERE expires < now()');
  return token;
}

async function auth(req, res, next) {
  try {
    const tok = sessionToken(req);
    if (!tok) return res.status(401).json({ error: 'not_logged' });
    const r = await pool.query(
      `SELECT s.uid, c.login, c.rights FROM mt_sessions s JOIN users c ON c.uid = s.uid
       WHERE s.token = $1 AND s.expires > now() AND NOT c.disabled`, [tok]);
    if (r.rowCount === 0) return res.status(401).json({ error: 'not_logged' });
    // session ouverte avant la fusion : on pose le cookie commun au passage
    if (!parseCookies(req)[SESSION_COOKIE]) res.append('Set-Cookie', sessionCookie(tok));
    req.uid = r.rows[0].uid;
    req.userName = r.rows[0].login;
    req.rights = r.rows[0].rights || {};
    next();
  } catch (e) { next(e); }
}

// ===== Schéma =====
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mt_sessions (
      token text PRIMARY KEY,
      uid int NOT NULL,
      expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
    );
    CREATE TABLE IF NOT EXISTS mt_fever_sessions (
      token text PRIMARY KEY,
      uid int NOT NULL,
      expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
    );
    CREATE TABLE IF NOT EXISTS mt_fever_saves (
      uid int PRIMARY KEY,
      data jsonb NOT NULL,
      updated timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS mt_fever_players (
      uid int PRIMARY KEY,
      wid int NOT NULL DEFAULT 0,
      score int NOT NULL DEFAULT 0,
      frags int NOT NULL DEFAULT 0,
      isl_visited int NOT NULL DEFAULT 0,
      isl_done int NOT NULL DEFAULT 0,
      carts int NOT NULL DEFAULT 0,
      statues int NOT NULL DEFAULT 0,
      items int NOT NULL DEFAULT 0,
      chests int NOT NULL DEFAULT 0,
      hearts int NOT NULL DEFAULT 0,
      updated timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS mt_fever_players_score ON mt_fever_players (score DESC);
    ALTER TABLE mt_fever_players ADD COLUMN IF NOT EXISTS last_daily timestamptz;
    ALTER TABLE mt_fever_players ADD COLUMN IF NOT EXISTS chests int NOT NULL DEFAULT 0;
    ALTER TABLE mt_fever_players ADD COLUMN IF NOT EXISTS runes int NOT NULL DEFAULT 0;
    -- révision de la sauvegarde : deux onglets ouverts sur la même partie ne
    -- doivent pas s'écraser l'un l'autre (le second reçoit « stale »)
    ALTER TABLE mt_fever_saves ADD COLUMN IF NOT EXISTS rev int NOT NULL DEFAULT 1;
    -- sauvegardes incohérentes avec le monde généré : gardées pour examen
    CREATE TABLE IF NOT EXISTS mt_fever_anomalies (
      id serial PRIMARY KEY,
      uid int NOT NULL,
      seen timestamptz NOT NULL DEFAULT now(),
      refused boolean NOT NULL,
      reasons text NOT NULL,
      data jsonb
    );
    -- personne n'est déconnecté par la fusion : les sessions en cours sont reprises
    INSERT INTO mt_sessions (token, uid, expires)
      SELECT token, uid, expires FROM mt_fever_sessions ON CONFLICT (token) DO NOTHING;
    -- jetons : monnaie commune à tous les jeux, pas propre à l'un d'eux
    -- langue choisie dans les Paramètres (fr/en), null = détection du navigateur
    ALTER TABLE users ADD COLUMN IF NOT EXISTS lang text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tokens int NOT NULL DEFAULT 400;
    -- onglet « + de parties » : bonus quotidien de jetons et glacière du jour
    CREATE TABLE IF NOT EXISTS mt_fever_daily_bonus (
      day date NOT NULL, uid int NOT NULL, amount int NOT NULL,
      PRIMARY KEY (day, uid)
    );
    CREATE TABLE IF NOT EXISTS mt_fever_daily_box (
      day date NOT NULL, uid int NOT NULL, amount int NOT NULL, slot int,
      PRIMARY KEY (day, uid)
    );
    -- réglages ajustables depuis la page d'administration (une seule ligne jsonb)
    CREATE TABLE IF NOT EXISTS mt_fever_settings (
      id int PRIMARY KEY,
      data jsonb NOT NULL
    );
    -- droits d'administration par compte : { global, snake, intrusion, fever }
    -- (l'uid 0 reste administrateur permanent, sans passer par cette colonne)
    ALTER TABLE users ADD COLUMN IF NOT EXISTS rights jsonb NOT NULL DEFAULT '{}';
  `);
}

// ===== Réglages ajustables (page d'administration) =====
// Une seule ligne jsonb en base, recopiée en mémoire au démarrage : le code lit SET.*
// partout, et /admin/settings modifie les deux à la fois. Tout champ absent de la base
// retombe sur sa valeur d'origine.
const MONSTER_IDS = MONSTERS.map(m => m._id);
const SET_DEFAULTS = {
  bonusMin: 20, bonusMax: 200,               // bonus quotidien de jetons
  boxWeights: [10, 30, 20, 20, 15, 5],       // glacière du jour : poids de 0 à 5 glaçons
  tiers: [{ cost: 50, plays: 2 }, { cost: 200, plays: 10 }, { cost: 500, plays: 30 }],
  // jetons crédités par monstre vaincu, id -> valeur (10 partout pour l'instant)
  monsterTokens: Object.fromEntries(MONSTER_IDS.map(id => [id, 10])),
};
const SET = JSON.parse(JSON.stringify(SET_DEFAULTS));

/* Applique un objet partiel (venant de la base ou de /admin/settings) après
   validation : renvoie null si tout est bon, sinon le nom de l'erreur — et dans ce
   cas SET n'est pas modifié. En mode non strict (chargement), les règles ajoutées
   après coup (total des poids <= 100) ne rejettent pas une valeur déjà en base. */
function applySettings(d, strict = true) {
  if (!d || typeof d !== 'object') return 'bad_params';
  const out = JSON.parse(JSON.stringify(SET));
  const okInt = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  for (const k of ['bonusMin', 'bonusMax']) {
    if (d[k] === undefined) continue;
    const v = parseInt(d[k]);
    if (!okInt(v, 1000000)) return 'bad_' + k;
    out[k] = v;
  }
  if (d.monsterTokens !== undefined) {
    const m = d.monsterTokens;
    // ancien format (une seule valeur pour tous) : accepté et étendu à chaque monstre
    if (typeof m === 'number') {
      if (!okInt(m, 1000000)) return 'bad_monsterTokens';
      out.monsterTokens = Object.fromEntries(MONSTER_IDS.map(id => [id, m]));
    } else if (m && typeof m === 'object' && !Array.isArray(m)) {
      const next = { ...out.monsterTokens };
      for (const [k, raw] of Object.entries(m)) {
        const id = parseInt(k), v = parseInt(raw);
        if (!MONSTER_IDS.includes(id) || !okInt(v, 1000000)) return 'bad_monsterTokens';
        next[id] = v;
      }
      out.monsterTokens = next;
    } else return 'bad_monsterTokens';
  }
  if (d.boxWeights !== undefined) {
    const w = Array.isArray(d.boxWeights) ? d.boxWeights.map(x => parseInt(x)) : null;
    if (!w || w.length !== 6 || !w.every(x => okInt(x, 1000))) return 'bad_boxWeights';
    if (w.reduce((a, b) => a + b, 0) <= 0) return 'bad_boxWeights';
    // exactement 100 points de poids à répartir (règle vérifiée aussi côté page) ;
    // un lot peut être à 0, mais le total doit faire 100
    if (strict && w.reduce((a, b) => a + b, 0) !== 100) return 'bad_boxWeights_total';
    out.boxWeights = w;
  }
  if (d.tiers !== undefined) {
    const ts = Array.isArray(d.tiers) ? d.tiers : null;
    if (!ts || ts.length !== 3) return 'bad_tiers';
    const next = [];
    for (const t of ts) {
      const cost = parseInt(t && t.cost), plays = parseInt(t && t.plays);
      if (!okInt(cost, 1000000) || !okInt(plays, PLAYS_MAX)) return 'bad_tiers';
      next.push({ cost, plays });
    }
    out.tiers = next;
  }
  if (out.bonusMin > out.bonusMax) return 'bad_bonus_range';
  Object.assign(SET, out);
  return null;
}
async function loadSettings() {
  const r = await pool.query('SELECT data FROM mt_fever_settings WHERE id=1');
  if (r.rowCount) applySettings(r.rows[0].data, false);
}
async function saveSettings() {
  await pool.query(
    `INSERT INTO mt_fever_settings (id, data) VALUES (1, $1)
     ON CONFLICT (id) DO UPDATE SET data = $1`, [JSON.stringify(SET)]);
}

// ===== Recharge quotidienne (Data.hx : DAILY_TOKEN=3, DAILY_RAINBOW=2 ;
// items : Glace chimique +1 glaçon/jour, Parapluie +1 arc-en-ciel/jour) =====
const DAILY_TOKEN = 3;
const DAILY_RAINBOW = 2;
// Réserve d'arcs-en-ciel que le jeu permet d'atteindre : le Prisme accepte tant
// qu'on en a 3 ou moins (Inter.useItem : refus si > 3) et en donne 3 d'un coup
// (Loader.majAction, _Prism). La recharge quotidienne s'y tient elle aussi.
const RAINBOW_MAX = 6;
const ITEM_UMBRELLA = 12;
const ITEM_ICECREAM = 15;

function todayParis() {
  return new Date().toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
}

// applique la recharge si le jour a changé ; renvoie ce qui a été crédité
async function applyDaily(uid, data) {
  const p = await pool.query('SELECT last_daily FROM mt_fever_players WHERE uid=$1', [uid]);
  const last = p.rowCount > 0 && p.rows[0].last_daily
    ? new Date(p.rows[0].last_daily).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' })
    : null;
  if (last === todayParis()) return null;
  const items = data._items || [];
  const plays = DAILY_TOKEN + (items.includes(ITEM_ICECREAM) ? 1 : 0);
  const dus = DAILY_RAINBOW + (items.includes(ITEM_UMBRELLA) ? 1 : 0);
  data._dailyPlays = Math.max(data._dailyPlays || 0, plays);
  // la recharge s'arrête à la réserve maximale : sans cela elle s'empilait sans
  // fin, jour après jour
  const avant = data._rainbows || 0;
  data._rainbows = Math.max(avant, Math.min(RAINBOW_MAX, avant + dus));
  const rainbows = data._rainbows - avant;      // ce qui a réellement été crédité
  await pool.query('UPDATE mt_fever_saves SET data=$2 WHERE uid=$1', [uid, JSON.stringify(data)]);
  await pool.query(
    `INSERT INTO mt_fever_players (uid, last_daily) VALUES ($1, now())
     ON CONFLICT (uid) DO UPDATE SET last_daily=now()`, [uid]);
  return { plays, rainbows };
}

// ===== Auth (mêmes conventions que snake/intrusion, table users partagée) =====
app.post('/login', limitLogin, limitLoginUser, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password)
      return res.status(400).json({ error: 'missing' });
    // login insensible à la casse : les deux côtés sont comparés en minuscules
    const r = await pool.query('SELECT uid, hashed_secret, disabled FROM users WHERE lower(login)=lower($1)', [username.trim()]);
    // compte inconnu : comparaison factice pour ne pas révéler l'existence par le temps de réponse
    if (r.rowCount !== 1 || r.rows[0].disabled) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({ error: 'bad_credentials' });
    }
    const ok = await checkPassword(r.rows[0].uid, password, r.rows[0].hashed_secret);
    if (!ok) return res.status(401).json({ error: 'bad_credentials' });
    const uid = r.rows[0].uid;
    const token = await newSession(uid);
    res.setHeader('Set-Cookie', sessionCookie(token));
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/register', limitRegister, async (req, res) => {
  try {
    let { username, password, email } = req.body || {};
    username = String(username || '').trim();
    email = String(email || '').trim();
    password = String(password || '').trim();
    if (!username || !password || !email) return res.status(400).json({ error: 'missing' });
    if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    if (password.length < 8 || password.length > 72) return res.status(400).json({ error: 'bad_password' });
    if (email.length > 254) return res.status(400).json({ error: 'bad_email' });
    const login = username;          // casse conservée ; l'unicité est vérifiée sans la casse
    const dup = await pool.query('SELECT 1 FROM users WHERE lower(login)=lower($1) OR lower(email)=lower($2)', [login, email]);
    if (dup.rowCount > 0) return res.status(409).json({ error: 'exists' });
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    const ins = await pool.query(
      `INSERT INTO users (uid, login, email, hashed_secret, disabled)
       VALUES (nextval('users_uid_seq'), $1, $2, $3, false) RETURNING uid`,
      [login, email, hash]);
    const uid = ins.rows[0].uid;
    const token = await newSession(uid);
    res.setHeader('Set-Cookie', sessionCookie(token));
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Compte (modale « Paramètres » de la barre Twinoid) =====
// Routes identiques sur les trois serveurs (le compte `users` est commun) : le modal
// appelle l'API du site courant. Suppression : toutes les tables de la base qui
// portent une colonne uid sont purgées (les trois jeux + sessions), puis `users`.
const ACCOUNT_DELETE_PHRASE = 'SUPPRIMER MON COMPTE';
// phrase de confirmation selon la langue du site ; le client affiche celle de sa langue,
// la suppression accepte l'une ou l'autre
const ACCOUNT_DELETE_PHRASES = { fr: ACCOUNT_DELETE_PHRASE, en: 'DELETE MY ACCOUNT' };
app.get('/account', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT login, email, avatar, created_at FROM users WHERE uid=$1', [req.uid]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown' });
    const u = r.rows[0];
    res.json({ uid: req.uid, login: u.login, email: u.email || '',
      avatar: u.avatar || null,
      created: u.created_at, admin: req.uid === 0, deletePhrase: ACCOUNT_DELETE_PHRASE, deletePhrases: ACCOUNT_DELETE_PHRASES });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/login', auth, limitAccount, async (req, res) => {
  try {
    const username = String((req.body || {}).username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
    const login = username;          // casse conservée ; unicité vérifiée sans la casse
    const dup = await pool.query('SELECT 1 FROM users WHERE lower(login)=lower($1) AND uid<>$2', [login, req.uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET login=$2 WHERE uid=$1', [req.uid, login]);
    res.json({ login });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/email', auth, limitAccount, async (req, res) => {
  try {
    const email = String((req.body || {}).email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    const dup = await pool.query('SELECT 1 FROM users WHERE email=$1 AND uid<>$2', [email, req.uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET email=$2 WHERE uid=$1', [req.uid, email]);
    res.json({ email });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/password', auth, limitPassword, async (req, res) => {
  try {
    const cur = String((req.body || {}).current || '');
    const pw = String((req.body || {}).password || '');
    if (pw.length < 8 || pw.length > 72) return res.status(400).json({ error: 'bad_password' });
    const r = await pool.query('SELECT hashed_secret FROM users WHERE uid=$1', [req.uid]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown' });
    const ok = await checkPassword(req.uid, cur, r.rows[0].hashed_secret);
    if (!ok) return res.status(400).json({ error: 'bad_current' });
    const nh = await bcrypt.hash(pw, BCRYPT_COST);
    await pool.query('UPDATE users SET hashed_secret=$2 WHERE uid=$1', [req.uid, nh]);
    // les autres sessions (autres appareils, cookie volé) sont fermées ; celle-ci reste ouverte
    await pool.query('DELETE FROM mt_sessions WHERE uid=$1 AND token<>$2', [req.uid, sessionToken(req)]);
    res.json({ changed: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
// ===== Langue du compte (fr / en ; null = détection navigateur) =====
app.post('/account/lang', auth, async (req, res) => {
  try {
    let lang = (req.body || {}).lang;
    lang = lang === 'fr' || lang === 'en' ? lang : null;
    await pool.query('UPDATE users SET lang=$2 WHERE uid=$1', [req.uid, lang]);
    res.json({ lang });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/avatar', auth, limitAccount, async (req, res) => {
  try {
    let avatar = (req.body || {}).avatar;
    const dir = AVATAR_DIR;                                   // dossier servi publiquement sous AVATAR_URL
    const exts = ['png', 'gif', 'jpg', 'webp'];
    const wipe = () => { for (const e of exts) { try { fs.unlinkSync(`${dir}/${req.uid}.${e}`); } catch (_) { /* absent */ } } };
    if (avatar == null || avatar === '') {
      wipe();
      await pool.query('UPDATE users SET avatar=NULL WHERE uid=$1', [req.uid]);
      return res.json({ avatar: null });
    }
    // data URL -> octets ; le type est lu dans les octets eux-mêmes (signature), pas
    // dans l'en-tête. PNG (transparence conservée) et GIF (animations conservées) sont
    // stockés tels quels, JPEG/WebP aussi ; 512 Ko max.
    const m = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(avatar));
    if (!m) return res.status(400).json({ error: 'bad_avatar' });
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 8 || buf.length > 512 * 1024) return res.status(400).json({ error: 'bad_avatar' });
    let ext = null;
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png';
    else if (buf.slice(0, 6).toString('latin1') === 'GIF89a' || buf.slice(0, 6).toString('latin1') === 'GIF87a') ext = 'gif';
    else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ext = 'jpg';
    else if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') ext = 'webp';
    if (!ext) return res.status(400).json({ error: 'bad_avatar' });
    fs.mkdirSync(dir, { recursive: true });
    wipe();
    fs.writeFileSync(`${dir}/${req.uid}.${ext}`, buf);
    // ?v= : l'URL change à chaque envoi, sinon le CDN/navigateur resservirait l'ancienne image
    const url = `${AVATAR_URL}/${req.uid}.${ext}?v=${Date.now().toString(36)}`;
    await pool.query('UPDATE users SET avatar=$2 WHERE uid=$1', [req.uid, url]);
    res.json({ avatar: url });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/account/delete', auth, limitAccount, async (req, res) => {
  try {
    if (req.uid === 0) return res.status(403).json({ error: 'admin' });
    const phrase = String((req.body || {}).phrase || '').trim().toUpperCase();
    if (!Object.values(ACCOUNT_DELETE_PHRASES).includes(phrase)) return res.status(400).json({ error: 'bad_phrase' });
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema='public' AND column_name='uid' AND table_name<>'users' ORDER BY 1`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const t of tables.rows) await client.query(`DELETE FROM "${t.table_name}" WHERE uid=$1`, [req.uid]);
      await client.query('DELETE FROM users WHERE uid=$1', [req.uid]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    console.log('[compte] suppression uid=' + req.uid + ' (' + tables.rowCount + ' tables)');
    res.json({ deleted: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/logout', auth, async (req, res) => {
  try {
    const tok = sessionToken(req);
    await pool.query('DELETE FROM mt_sessions WHERE token=$1', [tok]);
    res.setHeader('Set-Cookie', clearSessionCookies());
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Profil =====
app.get('/me', auth, async (req, res) => {
  try {
    const p = await pool.query('SELECT * FROM mt_fever_players WHERE uid=$1', [req.uid]);
    const s = await pool.query('SELECT updated FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    const rank = p.rowCount > 0
      ? await pool.query('SELECT COUNT(*)+1 AS r FROM mt_fever_players WHERE score > $1', [p.rows[0].score])
      : null;
    const tok = await pool.query('SELECT tokens, avatar, lang FROM users WHERE uid=$1', [req.uid]);
    res.json({
      login: req.userName,
      // admin = gestion de CE jeu ; siteAdmin = panneau Administration de la barre
      admin: gameAdmin(req),
      siteAdmin: siteAdmin(req),
      // jetons : monnaie commune du compte (users.tokens), partagée avec Snake et Intrusion
      tokens: tok.rowCount ? tok.rows[0].tokens : 0,
      avatar: tok.rowCount ? tok.rows[0].avatar : null,
      lang: tok.rowCount ? tok.rows[0].lang : null,
      stats: p.rowCount > 0 ? p.rows[0] : null,
      rank: rank ? Number(rank.rows[0].r) : null,
      hasSave: s.rowCount > 0,
      saveDate: s.rowCount > 0 ? s.rows[0].updated : null,
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Sauvegarde =====
// Révision courante de la sauvegarde, sans les données : sert à vérifier qu'un
// onglet est encore à jour avant d'engager une action qui coûte (un combat).
app.get('/rev', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT rev FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    res.json({ rev: r.rowCount > 0 ? r.rows[0].rev : 0 });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.get('/load', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT data, rev FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    const data = r.rowCount > 0 ? r.rows[0].data : null;
    const rev = r.rowCount > 0 ? r.rows[0].rev : 0;
    let daily = null;
    if (data) daily = await applyDaily(req.uid, data);
    // barème des jetons par monstre (réglable) : le client affiche « +X » à l'explosion
    res.json({ data, daily, rev, monsterTokens: SET.monsterTokens });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.post('/save', auth, async (req, res) => {
  try {
    const data = req.body && req.body.data;
    if (!validSave(data)) return res.status(400).json({ error: 'bad_save' });

    // Deux onglets ouverts sur la même partie : celui qui écrit doit partir de la
    // version qu'il a chargée. Sinon on refuse — il est resté sur une île que le
    // joueur a quittée ailleurs — et il rechargera pour se remettre à jour.
    const cur = await pool.query('SELECT rev, data FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    const curRev = cur.rowCount > 0 ? cur.rows[0].rev : 0;
    const prev = cur.rowCount > 0 ? cur.rows[0].data : null;
    const sent = parseInt(req.body.rev);
    if (Number.isInteger(sent) && curRev > 0 && sent !== curRev)
      return res.status(409).json({ error: 'stale', rev: curRev });

    // Le monde est régénéré côté serveur : un objet, une statue ou une cartouche
    // qui ne se trouve sur aucune île visitée ne peut pas avoir été gagné.
    const chk = checkSave(data);
    // taille de monde invalide : rien n'est vérifiable, on refuse (sinon checkSave se
    // contournait avec un tableau d'îles de longueur non carrée)
    if (chk.wid < 0) chk.bad.push('taille du monde invalide (' + data._islands.length + ' îles)');
    else if ((data._wid || 0) !== chk.wid) chk.bad.push('archipel déclaré ' + data._wid + ' pour un monde de rang ' + chk.wid);
    const seenCount = (d) => (d && d._islands || []).reduce((n, st) => n + (st !== 0 ? 1 : 0), 0);
    chk.bad.push(...compareSaves(prev, data, seenCount(prev), seenCount(data)));
    if (chk.bad.length || chk.warn.length) {
      const why = chk.bad.concat(chk.warn.map(w => '(?) ' + w)).join(' | ').slice(0, 2000);
      // journal borné : extrait de la sauvegarde seulement, et 50 anomalies par joueur
      await pool.query(
        'INSERT INTO mt_fever_anomalies (uid, refused, reasons, data) VALUES ($1,$2,$3,$4)',
        [req.uid, chk.bad.length > 0, why, chk.bad.length ? JSON.stringify(data).slice(0, 4000) : null])
        .catch(() => {});
      await pool.query(
        `DELETE FROM mt_fever_anomalies WHERE uid=$1 AND id NOT IN
         (SELECT id FROM mt_fever_anomalies WHERE uid=$1 ORDER BY id DESC LIMIT 50)`, [req.uid]).catch(() => {});
      console.warn('[fever] sauvegarde suspecte uid=' + req.uid + ' : ' + why);
      // refus : le client recharge et repart de la dernière sauvegarde valable
      if (chk.bad.length) return res.status(422).json({ error: 'invalid_save' });
    }

    const st = computeStats(data);
    await pool.query(
      `INSERT INTO mt_fever_saves (uid, data, updated) VALUES ($1,$2,now())
       ON CONFLICT (uid) DO UPDATE SET data=$2, updated=now(),
         rev = mt_fever_saves.rev + 1`,
      [req.uid, JSON.stringify(data)]);
    await pool.query(
      `INSERT INTO mt_fever_players (uid, wid, score, frags, isl_visited, isl_done, carts, statues, items, runes, hearts, chests, updated, last_daily)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now(),now())
       ON CONFLICT (uid) DO UPDATE SET wid=$2, score=$3, frags=$4, isl_visited=$5,
         isl_done=$6, carts=$7, statues=$8, items=$9, runes=$10, hearts=$11, chests=$12, updated=now(),
         last_daily=COALESCE(mt_fever_players.last_daily, now())`,
      [req.uid, st.wid, st.score, st.frags, st.isl_visited, st.isl_done, st.carts, st.statues,
        st.items, st.runes, st.hearts, st.chests]);
    const nr = await pool.query('SELECT rev FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    // jetons par monstre vaincu : la hausse de _frags depuis la sauvegarde précédente
    // est déjà bornée par compareSaves (+60 max, détail _fragsBy <= total), donc
    // créditable sans risque. Pas de crédit sur la toute première sauvegarde (aucun
    // repère de comparaison). Chaque monstre paie au barème SET.monsterTokens[id] ;
    // une hausse sans détail (ancien onglet) paie au barème le plus bas.
    const fragsGained = prev ? Math.max(0, (data._frags || 0) - (prev._frags || 0)) : 0;
    let tokensEarned = 0, tokens = null;
    if (fragsGained > 0) {
      const by = data._fragsBy || {}, pby = prev._fragsBy || {};
      let attributed = 0;
      for (const id of MONSTER_IDS) {
        const d2 = Math.max(0, (by[id] || 0) - (pby[id] || 0));
        if (d2 > 0) { tokensEarned += d2 * (SET.monsterTokens[id] || 0); attributed += d2; }
      }
      const rest = Math.max(0, fragsGained - attributed);
      if (rest > 0) tokensEarned += rest * Math.min(...Object.values(SET.monsterTokens));
      if (tokensEarned > 0) {
        const u = await pool.query(
          'UPDATE users SET tokens = tokens + $2 WHERE uid=$1 RETURNING tokens',
          [req.uid, tokensEarned]);
        tokens = u.rowCount ? u.rows[0].tokens : null;
      }
    }
    res.json({ success: true, score: st.score, rev: nr.rows[0].rev, tokensEarned, tokens });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// abandon de partie (retour au début du monde)
app.post('/reset', auth, async (req, res) => {
  try {
    await pool.query('DELETE FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Administration =====
// Comme sur Snake et Intrusion : masquer le lien côté client ne protège rien, chaque
// route revérifie l'identité.
// L'uid 0 est l'administrateur permanent (admin partout, intouchable) ; les autres
// comptes portent leurs droits dans users.rights : { global, snake, intrusion,
// fever }. « global » donne l'administration de tous les jeux ET du site (panneau
// Administration de la barre) ; un droit de jeu n'ouvre que la gestion de ce jeu.
const ADMIN_UID = 0;
const GAME_KEY = 'fever';
const gameAdmin = (req) => req.uid === ADMIN_UID || !!(req.rights && (req.rights.global || req.rights[GAME_KEY]));
const siteAdmin = (req) => req.uid === ADMIN_UID || !!(req.rights && req.rights.global);
function adminOnly(req, res, next) {
  if (!gameAdmin(req)) return res.status(403).json({ error: 'forbidden' });
  next();
}
function siteAdminOnly(req, res, next) {
  if (!siteAdmin(req)) return res.status(403).json({ error: 'forbidden' });
  next();
}

// ---- comptes du site (modale « Administration » de la barre Twinoid) ----
// Routes identiques sur les trois serveurs (la table users est commune), réservées
// aux administrateurs globaux. L'uid 0 est intouchable d'ici : ni pseudo, ni
// e-mail, ni droits, ni suppression.
const RIGHT_KEYS = ['global', 'snake', 'intrusion', 'fever'];
app.get('/admin/site/users', auth, siteAdminOnly, async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT uid, login, email, rights, disabled FROM users ORDER BY lower(login)');
    res.json({
      // permanentAdmin : le panneau ne propose le retrait du droit global qu'à lui
      permanentAdmin: req.uid === ADMIN_UID,
      users: r.rows.map(u => ({
        uid: u.uid, login: u.login, email: u.email || '',
        rights: u.rights || {}, disabled: u.disabled,
        protected: u.uid === ADMIN_UID,
      })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
/* Cible d'une action : uid valide, existant, et jamais l'administrateur permanent.
   Répond soi-même en cas de refus et renvoie null. */
async function siteTarget(req, res) {
  const uid = parseInt((req.body || {}).uid);
  if (!Number.isInteger(uid)) { res.status(400).json({ error: 'bad_params' }); return null; }
  if (uid === ADMIN_UID) { res.status(403).json({ error: 'protected' }); return null; }
  const r = await pool.query('SELECT uid FROM users WHERE uid=$1', [uid]);
  if (!r.rowCount) { res.status(404).json({ error: 'unknown_player' }); return null; }
  return uid;
}
app.post('/admin/site/login', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const username = String((req.body || {}).username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,20}$/.test(username)) return res.status(400).json({ error: 'bad_username' });
    const dup = await pool.query('SELECT 1 FROM users WHERE lower(login)=lower($1) AND uid<>$2', [username, uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET login=$2 WHERE uid=$1', [uid, username]);
    res.json({ login: username });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/admin/site/email', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const email = String((req.body || {}).email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    const dup = await pool.query('SELECT 1 FROM users WHERE email=$1 AND uid<>$2', [email, uid]);
    if (dup.rowCount) return res.status(400).json({ error: 'exists' });
    await pool.query('UPDATE users SET email=$2 WHERE uid=$1', [uid, email]);
    res.json({ email });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/admin/site/rights', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const b = (req.body || {}).rights;
    if (!b || typeof b !== 'object') return res.status(400).json({ error: 'bad_params' });
    const rights = {};
    for (const k of RIGHT_KEYS) if (b[k]) rights[k] = true;
    // le droit global ne se retire pas d'ici, sauf par l'administrateur permanent :
    // un admin global ne peut dégrader ni un autre admin global, ni lui-même
    if (!rights.global && req.uid !== ADMIN_UID) {
      const cur = await pool.query('SELECT rights FROM users WHERE uid=$1', [uid]);
      if (cur.rowCount && (cur.rows[0].rights || {}).global) {
        return res.status(403).json({ error: 'global_locked' });
      }
    }
    await pool.query('UPDATE users SET rights=$2 WHERE uid=$1', [uid, JSON.stringify(rights)]);
    res.json({ rights });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
// même purge que la suppression de compte par son propriétaire : toutes les tables
// portant une colonne uid (les trois jeux + sessions), puis users
app.post('/admin/site/delete', auth, siteAdminOnly, async (req, res) => {
  try {
    const uid = await siteTarget(req, res);
    if (uid == null) return;
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema='public' AND column_name='uid' AND table_name<>'users' ORDER BY 1`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const t of tables.rows) await client.query(`DELETE FROM "${t.table_name}" WHERE uid=$1`, [uid]);
      await client.query('DELETE FROM users WHERE uid=$1', [uid]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    console.log('[admin] suppression du compte uid=' + uid + ' par uid=' + req.uid);
    res.json({ deleted: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// nombre de glaçons bleus qu'une journée redonne : 3, +1 avec la Glace chimique
function dailyMax(data) {
  return DAILY_TOKEN + ((data && data._items || []).includes(ITEM_ICECREAM) ? 1 : 0);
}

async function loadSave(uid) {
  const r = await pool.query('SELECT data FROM mt_fever_saves WHERE uid=$1', [uid]);
  return r.rowCount ? r.rows[0].data : null;
}
async function storeSave(uid, data) {
  // la révision avance : un onglet resté ouvert sur l'ancien état se resynchronise
  // au lieu d'écraser la modification
  await pool.query('UPDATE mt_fever_saves SET data=$2, updated=now(), rev = rev + 1 WHERE uid=$1',
    [uid, JSON.stringify(data)]);
}

app.get('/admin/players', auth, adminOnly, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT u.uid, u.login, u.tokens, p.wid, p.score, p.isl_done, p.isl_visited,
              p.statues, p.frags, p.last_daily, s.data, s.updated
       FROM users u
       LEFT JOIN mt_fever_players p ON p.uid = u.uid
       LEFT JOIN mt_fever_saves s ON s.uid = u.uid
       WHERE p.uid IS NOT NULL OR s.uid IS NOT NULL
       ORDER BY COALESCE(p.score, 0) DESC, u.login`);
    res.json({
      players: r.rows.map(x => {
        const d = x.data;
        return {
          uid: x.uid, login: x.login, tokens: x.tokens,
          wid: x.wid, score: x.score, islDone: x.isl_done, islVisited: x.isl_visited,
          statues: x.statues, frags: x.frags,
          hasSave: !!d,
          plays: d ? (d._plays || 0) : null,
          dailyPlays: d ? (d._dailyPlays || 0) : null,
          dailyMax: d ? dailyMax(d) : null,
          rainbows: d ? (d._rainbows || 0) : null,
          saveDate: x.updated || null,
        };
      }),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// Où en sont les joueurs sur un archipel : position courante et îles libérées.
// Sert à la carte du monde de l'administration, qui couvre l'archipel entier.
app.get('/admin/world/:wid', auth, adminOnly, async (req, res) => {
  try {
    const wid = parseInt(req.params.wid) || 0;
    const size = 100 + wid * 20;
    const mid = Math.trunc(size / 2);
    // la carte couvre désormais l'archipel entier : plus de fenêtre à découper

    const r = await pool.query(
      `SELECT u.login, p.wid, s.data FROM mt_fever_saves s
       JOIN users u ON u.uid = s.uid
       LEFT JOIN mt_fever_players p ON p.uid = s.uid`);
    const players = [];
    for (const row of r.rows) {
      const d = row.data;
      if (!d || (d._wid || 0) !== wid) continue;
      const pos = (d._road && d._road[0]) || null;
      const done = [];
      const isl = d._islands || [];
      for (let i = 0; i < isl.length; i++) {
        if (isl[i] !== 1) continue;                 // 1 = île libérée
        const x = Math.trunc(i / size), y = i % size;
        done.push([x - mid, y - mid]);
      }
      players.push({
        login: row.login,
        pos: pos ? { x: pos._x - mid, y: pos._y - mid } : null,
        done,
      });
    }
    res.json({ wid, size, players });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// glaçons roses = parties permanentes (_plays de la sauvegarde) ; la valeur remplace le total
app.post('/admin/plays', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    const n = parseInt((req.body || {}).value);
    if (!Number.isFinite(uid) || !Number.isFinite(n)) return res.status(400).json({ error: 'bad_params' });
    const data = await loadSave(uid);
    if (!data) return res.status(404).json({ error: 'no_save' });
    data._plays = Math.max(0, Math.min(9999, n));
    await storeSave(uid, data);
    res.json({ plays: data._plays });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// glaçons bleus = parties du jour : remises à leur maximum (recharge quotidienne)
app.post('/admin/daily', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    if (!Number.isFinite(uid)) return res.status(400).json({ error: 'bad_params' });
    const data = await loadSave(uid);
    if (!data) return res.status(404).json({ error: 'no_save' });
    const max = dailyMax(data);
    data._dailyPlays = max;
    await storeSave(uid, data);
    res.json({ dailyPlays: max, dailyMax: max });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// Repères d'un archipel : statues, runes et portail, en coordonnées de jeu.
// Sert de raccourcis à la téléportation.
app.get('/admin/marks/:wid', auth, adminOnly, async (req, res) => {
  try {
    const wid = Math.max(0, Math.min(10, parseInt(req.params.wid) || 0));
    res.json(marks(wid));
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// Téléportation : on pose le joueur sur l'île voulue, exactement comme le fait un
// déplacement en jeu (Loader.majAction, _MoveTo) — la position s'empile sur la
// route, et une île encore inconnue s'ouvre avec sa récompense.
app.post('/admin/teleport', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    const gx = parseInt((req.body || {}).x);
    const gy = parseInt((req.body || {}).y);
    if (!Number.isFinite(uid) || !Number.isFinite(gx) || !Number.isFinite(gy))
      return res.status(400).json({ error: 'bad_params' });
    const data = await loadSave(uid);
    if (!data) return res.status(404).json({ error: 'no_save' });

    const w = world(data._wid || 0);
    const size = w.size, mid = Math.trunc(size / 2);
    const x = gx + mid, y = gy + mid;
    if (x < 0 || y < 0 || x >= size || y >= size)
      return res.status(400).json({ error: 'hors_monde' });

    data._road = data._road || [];
    data._road.unshift({ _x: x, _y: y });
    const k = x * size + y;
    const isl = data._islands || [];
    if (isl[k] === 0) isl[k] = { a: [], rew: w.getIslandData(x, y).rew };
    data._islands = isl;

    await storeSave(uid, data);
    res.json({ x: gx, y: gy });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// Arcs-en-ciel : +2, sans dépasser la réserve maximale (RAINBOW_MAX)
app.post('/admin/rainbows', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    if (!Number.isFinite(uid)) return res.status(400).json({ error: 'bad_params' });
    const data = await loadSave(uid);
    if (!data) return res.status(404).json({ error: 'no_save' });
    const avant = data._rainbows || 0;
    // jamais en retirer : un joueur qui en a davantage (recharges quotidiennes
    // cumulées) les garde
    data._rainbows = Math.max(avant, Math.min(RAINBOW_MAX, avant + 2));
    await storeSave(uid, data);
    res.json({ rainbows: data._rainbows, before: avant, max: RAINBOW_MAX });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// jetons : colonne partagée users.tokens (Snake, Intrusion, Fever)
app.post('/admin/tokens', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    const n = parseInt((req.body || {}).value);
    if (!Number.isFinite(uid) || !Number.isFinite(n)) return res.status(400).json({ error: 'bad_params' });
    const v = Math.max(0, Math.min(99999999, n));
    const r = await pool.query('UPDATE users SET tokens=$2 WHERE uid=$1 RETURNING tokens', [uid, v]);
    if (!r.rowCount) return res.status(404).json({ error: 'unknown_player' });
    res.json({ tokens: r.rows[0].tokens });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// réglages du jeu : bonus quotidien, glacière du jour, glacières de la boutique,
// jetons par monstre — voir SET_DEFAULTS pour la liste des champs
app.get('/admin/settings', auth, adminOnly, (req, res) => {
  res.json({ settings: SET, defaults: SET_DEFAULTS });
});
app.post('/admin/settings', auth, adminOnly, async (req, res) => {
  try {
    const err = applySettings(req.body || {});
    if (err) return res.status(400).json({ error: err });
    await saveSettings();
    res.json({ settings: SET });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// remise à zéro de la partie : même effet que « Abandonner la partie » côté joueur
// (la sauvegarde est supprimée), plus les statistiques du classement.
app.post('/admin/reset', auth, adminOnly, async (req, res) => {
  try {
    const uid = parseInt((req.body || {}).uid);
    if (!Number.isFinite(uid)) return res.status(400).json({ error: 'bad_params' });
    const s = await pool.query('DELETE FROM mt_fever_saves WHERE uid=$1 RETURNING uid', [uid]);
    const p = await pool.query(
      `UPDATE mt_fever_players SET wid=0, score=0, frags=0, isl_visited=0, isl_done=0,
       carts=0, statues=0, items=0, hearts=0, chests=0, updated=now(), last_daily=NULL
       WHERE uid=$1 RETURNING uid`, [uid]);
    res.json({ ok: true, saveDeleted: s.rowCount > 0, statsReset: p.rowCount > 0 });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

// ===== Classement =====
// ===== « + de parties » : jetons offerts et glacières =====
// Jetons du jour : toute valeur de min à max possible ; max garde ~5,5 % de chances
// (une loi uniforme lui en laisserait bien moins), le reste est uniforme sur
// min..max-1. Bornes réglables en administration (SET.bonusMin/bonusMax).
const BONUS_MAX_P = 0.055;
function drawTokenBonus() {
  if (Math.random() < BONUS_MAX_P) return SET.bonusMax;
  return SET.bonusMin + Math.floor(Math.random() * (SET.bonusMax - SET.bonusMin));
}
// Glacière du jour : 0 à 5 glaçons roses, poids réglables (SET.boxWeights, d'origine
// 10/30/20/20/15/5 %). Chaque jour, une liste de 10 lots — LA MÊME POUR TOUT LE
// MONDE — est tirée avec ces probabilités (générateur semé par la date) puis
// mélangée ; le joueur gagne une case de la liste tirée au hasard, et la roulette
// s'arrête dessus.
const BOX_POOL_SIZE = 10;
function seededRand(seedStr) {
  // mulberry32 semé par les 4 premiers octets du sha256 de la chaîne
  let a = crypto.createHash('sha256').update(seedStr).digest().readUInt32LE(0);
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function drawWeighted(rnd) {
  const w = SET.boxWeights;
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { if (r < w[i]) return i; r -= w[i]; }
  return 0;
}
function boxPool(day) {
  const rnd = seededRand('fever-box-' + day);
  const lots = [];
  for (let i = 0; i < BOX_POOL_SIZE; i++) lots.push(drawWeighted(rnd));
  for (let i = lots.length - 1; i > 0; i--) {   // mélange (Fisher-Yates)
    const j = Math.floor(rnd() * (i + 1));
    [lots[i], lots[j]] = [lots[j], lots[i]];
  }
  return lots;
}
// Glacières à acheter (jetons → glaçons roses) : contenu et prix dans SET.tiers
const PLAYS_MAX = 9999;

function msUntilTomorrowParis() {
  // minuit Europe/Paris : même repère que todayParis()
  const now = new Date();
  const paris = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const next = new Date(paris.getFullYear(), paris.getMonth(), paris.getDate() + 1, 0, 0, 0, 0);
  return next - paris;
}
async function tokensOf(uid) {
  const r = await pool.query('SELECT tokens FROM users WHERE uid=$1', [uid]);
  return r.rowCount ? r.rows[0].tokens : 0;
}
// ajoute n glaçons roses à la sauvegarde ; renvoie {plays, rev} ou null sans sauvegarde
async function addPlays(uid, n) {
  const r = await pool.query(
    `UPDATE mt_fever_saves
       SET data = jsonb_set(data, '{_plays}', to_jsonb(LEAST($3::int, COALESCE((data->>'_plays')::int, 0) + $2::int))),
           updated = now(), rev = rev + 1
     WHERE uid=$1 RETURNING (data->>'_plays')::int AS plays, rev`, [uid, n, PLAYS_MAX]);
  return r.rowCount ? { plays: r.rows[0].plays, rev: r.rows[0].rev } : null;
}
app.get('/bonus', auth, async (req, res) => {
  try {
    const t = todayParis();
    const b = await pool.query('SELECT amount FROM mt_fever_daily_bonus WHERE day=$1 AND uid=$2', [t, req.uid]);
    const x = await pool.query('SELECT amount, slot FROM mt_fever_daily_box WHERE day=$1 AND uid=$2', [t, req.uid]);
    const sv = await pool.query(`SELECT (data->>'_plays')::int AS plays, rev FROM mt_fever_saves WHERE uid=$1`, [req.uid]);
    res.json({
      tokens: await tokensOf(req.uid),
      plays: sv.rowCount ? (sv.rows[0].plays || 0) : 0,
      rev: sv.rowCount ? sv.rows[0].rev : 0,
      nextIn: Math.round(msUntilTomorrowParis() / 1000),
      claimed: b.rowCount > 0, amount: b.rowCount ? b.rows[0].amount : null,
      box: { claimed: x.rowCount > 0, amount: x.rowCount ? x.rows[0].amount : null,
        slot: x.rowCount ? x.rows[0].slot : null, weights: SET.boxWeights, pool: boxPool(t) },
      tiers: SET.tiers, min: SET.bonusMin, max: SET.bonusMax,
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/bonus/claim', auth, async (req, res) => {
  try {
    const t = todayParis();
    const amount = drawTokenBonus();
    // deux onglets : seule l'insertion qui passe crédite
    const ins = await pool.query(
      `INSERT INTO mt_fever_daily_bonus (day, uid, amount) VALUES ($1,$2,$3)
       ON CONFLICT (day, uid) DO NOTHING RETURNING amount`, [t, req.uid, amount]);
    if (ins.rowCount === 0) {
      const cur = await pool.query('SELECT amount FROM mt_fever_daily_bonus WHERE day=$1 AND uid=$2', [t, req.uid]);
      return res.status(400).json({ error: 'already', amount: cur.rowCount ? cur.rows[0].amount : null,
        tokens: await tokensOf(req.uid) });
    }
    const u = await pool.query('UPDATE users SET tokens = tokens + $2 WHERE uid=$1 RETURNING tokens', [req.uid, amount]);
    res.json({ amount, tokens: u.rows[0].tokens, nextIn: Math.round(msUntilTomorrowParis() / 1000) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/bonus/box', auth, async (req, res) => {
  try {
    const t = todayParis();
    // la case gagnante est tirée dans la liste du jour (le client ne choisit rien)
    const lots = boxPool(t);
    const slot = Math.floor(Math.random() * lots.length);
    const amount = lots[slot];
    const ins = await pool.query(
      `INSERT INTO mt_fever_daily_box (day, uid, amount, slot) VALUES ($1,$2,$3,$4)
       ON CONFLICT (day, uid) DO NOTHING RETURNING amount`, [t, req.uid, amount, slot]);
    if (ins.rowCount === 0) {
      const cur = await pool.query('SELECT amount, slot FROM mt_fever_daily_box WHERE day=$1 AND uid=$2', [t, req.uid]);
      return res.status(400).json({ error: 'already', amount: cur.rowCount ? cur.rows[0].amount : null,
        slot: cur.rowCount ? cur.rows[0].slot : null });
    }
    const p = amount > 0 ? await addPlays(req.uid, amount) : null;
    if (amount > 0 && !p) return res.status(404).json({ error: 'no_save', amount });
    res.json({ amount, slot, pool: lots, plays: p ? p.plays : null, rev: p ? p.rev : null,
      nextIn: Math.round(msUntilTomorrowParis() / 1000) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});
app.post('/bonus/buy', auth, async (req, res) => {
  try {
    const tier = SET.tiers[parseInt(req.body && req.body.tier)];
    if (!tier) return res.status(400).json({ error: 'bad_tier' });
    const sv = await pool.query('SELECT 1 FROM mt_fever_saves WHERE uid=$1', [req.uid]);
    if (sv.rowCount === 0) return res.status(404).json({ error: 'no_save' });
    // la garde tokens >= cost est rejouée par la base : pas de double dépense entre onglets
    const u = await pool.query(
      'UPDATE users SET tokens = tokens - $2 WHERE uid=$1 AND tokens >= $2 RETURNING tokens', [req.uid, tier.cost]);
    if (u.rowCount === 0) return res.status(400).json({ error: 'no_tokens', tokens: await tokensOf(req.uid) });
    const p = await addPlays(req.uid, tier.plays);
    res.json({ tokens: u.rows[0].tokens, plays: p.plays, rev: p.rev, added: tier.plays });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.get('/ranking', async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT c.login, c.avatar, p.wid, p.score, p.isl_visited, p.isl_done, p.items,
              p.runes, p.statues, p.hearts, p.chests, p.frags
       FROM mt_fever_players p JOIN users c ON c.uid = p.uid
       WHERE p.uid <> 0                       -- le compte d'administration n'est jamais classé
       ORDER BY p.score DESC, p.isl_done DESC LIMIT 50`);
    res.json({
      players: r.rows.map((x, i) => ({
        rank: i + 1, login: x.login, avatar: x.avatar || null, wid: x.wid, score: x.score,
        visited: x.isl_visited, done: x.isl_done,
        items: x.items, runes: x.runes, statues: x.statues, hearts: x.hearts,
        chests: x.chests, frags: x.frags,
      })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: 'server' }); }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'server' });
});

const PORT = process.env.PORT || 5001;
initDb().then(loadSettings).then(() => {
  app.listen(PORT, '127.0.0.1', () => console.log('fever-server sur 127.0.0.1:' + PORT));
}).catch(e => {
  console.error('initDb failed', e);
  process.exit(1);
});
