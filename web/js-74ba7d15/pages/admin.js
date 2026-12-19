// Page d'administration (uid 0) : comptes, glaçons et sauvegardes.
// Le harnais de test des mini-jeux vit sur la page « Développement ».
// Le masquage côté client n'est que cosmétique : les routes /admin/* revérifient
// l'identité côté serveur.
import { api, esc, me } from '../site.js';
import { t } from '../tidbar.js';
import { fillTokens } from '../chrome.js';
import { GAMES as ODS, MONSTERS } from '../odsdata.js';

const root = document.getElementById('admin-root');
const MSG_HOLD = 4000;

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const icon = (f, h = 18) => `<img src="img/site/help/${f}" height="${h}" alt="" style="vertical-align:middle;image-rendering:pixelated">`;
// liste des mini-jeux (data.ods) : le premier nom rencontré fait foi, comme sur la
// page Développement — quelques ids y apparaissent deux fois (variantes non portées)
const GAME_LIST = (() => {
  const seen = new Map();
  for (const g of ODS) if (!seen.has(g._id)) seen.set(g._id, g);
  return [...seen.keys()].sort((a, b) => a - b).map(id => seen.get(id));
})();
// archipels : même liste que Ma fiche et le classement
const ARCHIPELS = ['Gonkrogme', 'Sultura', 'Baniflok', 'Grizantol', 'Marshoukrev', 'Dishigan',
  'Lakulite', 'Koleporsh', 'Murumuru', 'Frisantheme', 'Zulebi'];
// archipels déjà découpés en tuiles (tools/render_world_tiles.mjs)
const MAPPED_WORLDS = [0];
const WORLD_OPTIONS = ARCHIPELS.map((n, i) =>
  `<option value="${i}"${MAPPED_WORLDS.includes(i) ? '' : ' disabled'}>n°${i + 1} — ${n}`
  + `${MAPPED_WORLDS.includes(i) ? '' : ' ' + t('(pas encore rendu)')}</option>`).join('');

const GAME_OPTIONS = GAME_LIST
  .map(g => `<option value="${g._id}">${g._id} — ${g._name}</option>`).join('');
const gameDesc = (id) => (GAME_LIST.find(g => g._id === Number(id)) || {})._desc || '';
// même jeton que sur les autres jeux, collé à la valeur dans la colonne
const TOKEN_ICON = '<img class="tok-ico" src="img/site/token.png" width="12" height="12" alt="">';

// la liste tient sur 15 lignes ; au-delà, une pagination apparaît sous le tableau
const PAGE_SIZE = 15;
let page = 0;
let filter = '';
let players = [];

// recherche insensible à la casse et aux accents
const norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let msgText = '', msgErr = false, msgTimer = null;

/* Le message vit hors du DOM : render() le recrée à chaque rafraîchissement. */
function paintMsg() {
  const el = document.getElementById('adm-msg');
  if (!el) return;
  el.textContent = msgText;
  el.classList.toggle('on', !!msgText);
  el.classList.toggle('err', msgErr);
}
function msg(text, isErr = false) {
  msgText = text; msgErr = isErr;
  paintMsg();
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { msgText = ''; paintMsg(); }, MSG_HOLD);
}

// ---- boîtes de dialogue ------------------------------------------------------
function modal(inner, wire) {
  const back = document.createElement('div');
  back.className = 'fv-modal';
  back.innerHTML = `<div class="fv-modal-box">${inner}</div>`;
  document.body.appendChild(back);
  return new Promise(resolve => {
    const close = (v) => { document.removeEventListener('keydown', onKey); back.remove(); resolve(v); };
    function onKey(e) { if (e.key === 'Escape') close(null); else if (e.key === 'Enter') wire.accept(back, close); }
    back.addEventListener('mousedown', e => { if (e.target === back) close(null); });
    document.addEventListener('keydown', onKey);
    wire.init(back, close);
  });
}

/* Saisie d'un nombre, pré-remplie : la valeur saisie remplace le total. */
function askNumber(title, sub, current, unit) {
  return modal(`
    <h2>${esc(title)}</h2>
    <p class="adm-sub">${sub}</p>
    <input type="number" class="fv-input adm-input" id="adm-v" value="${current}" min="0" step="1">
    <p class="adm-hint">${t('la valeur saisie remplace le total (%1)', esc(unit))}</p>
    <div class="adm-acts">
      <button class="fv-btn" id="adm-ok">${t('valider')}</button>
      <button class="fv-btn alt" id="adm-no">${t('annuler')}</button>
    </div>`, {
    accept(back, close) {
      const input = back.querySelector('#adm-v');
      const v = parseInt(input.value);
      if (!Number.isFinite(v) || v < 0) { input.classList.add('bad'); input.focus(); return; }
      close(v);
    },
    init(back, close) {
      const input = back.querySelector('#adm-v');
      back.querySelector('#adm-ok').onclick = () => this.accept(back, close);
      back.querySelector('#adm-no').onclick = () => close(null);
      input.oninput = () => input.classList.remove('bad');
      input.focus(); input.select();
    },
  });
}

/* Confirmation : détaille ce qui va être fait avant de valider. */
function askConfirm(title, bodyHtml, okLabel) {
  return modal(`
    <h2>${esc(title)}</h2>
    ${bodyHtml}
    <div class="adm-acts">
      <button class="fv-btn" id="adm-ok">${esc(okLabel)}</button>
      <button class="fv-btn alt" id="adm-no">${t('annuler')}</button>
    </div>`, {
    accept(back, close) { close(true); },
    init(back, close) {
      back.querySelector('#adm-ok').onclick = () => close(true);
      back.querySelector('#adm-no').onclick = () => close(null);
      back.querySelector('#adm-no').focus();
    },
  });
}

/* Téléportation : coordonnées de jeu, avec les repères de l'archipel en raccourcis.
   Un raccourci ne fait que remplir les champs — il faut toujours valider. */
async function askTeleport(p) {
  const m = await api(`/admin/marks/${p.wid || 0}`).catch(() => null);
  const puce = (label, x, y, titre) =>
    `<button type="button" class="fv-btn alt adm-tp" data-x="${x}" data-y="${y}"`
    + ` title="${esc(titre)}">${esc(label)}</button>`;
  const groupe = (titre, boutons) => (boutons
    ? `<p class="adm-tpttl">${titre}</p><p class="adm-tprow">${boutons}</p>` : '');
  const raccourcis = m ? [
    groupe(t('Départ'), puce(t('ile [0,0]'), 0, 0, t("île de départ de l'archipel"))),
    groupe(t('Statues (%1)', m.statues.length), m.statues.map(r =>
      puce(`n°${r.n + 1}`, r.x, r.y, t('statue n°%1 — [%2,%3]', r.n + 1, r.x, r.y))).join('')),
    groupe(t('Runes (%1)', m.runes.length), m.runes.map(r =>
      puce(`n°${r.n + 1}`, r.x, r.y, t('rune n°%1 — [%2,%3]', r.n + 1, r.x, r.y))).join('')),
    groupe(t('Portail'), m.portal
      ? puce(t('ile [%1,%2]', m.portal.x, m.portal.y), m.portal.x, m.portal.y, t('portail dimensionnel')) : ''),
  ].join('') : `<p class="adm-hint">${t('repères indisponibles pour cet archipel')}</p>`;

  return modal(`
    <h2>${t('Téléporter')}</h2>
    <p class="adm-sub">${t('%1 — archipel n°%2', esc(p.login), (p.wid || 0) + 1)}</p>
    <p class="adm-tpxy">
      <label>x <input type="number" class="fv-input adm-input" id="adm-x" value="0" step="1"></label>
      <label>y <input type="number" class="fv-input adm-input" id="adm-y" value="0" step="1"></label>
    </p>
    <p class="adm-hint">${t("coordonnées du jeu, comptées depuis l'île de départ [0,0]")}</p>
    <div class="adm-tp-list">${raccourcis}</div>
    <div class="adm-acts">
      <button class="fv-btn" id="adm-ok">${t('valider')}</button>
      <button class="fv-btn alt" id="adm-no">${t('annuler')}</button>
    </div>`, {
    accept(back, close) {
      const ex = back.querySelector('#adm-x'), ey = back.querySelector('#adm-y');
      const x = parseInt(ex.value), y = parseInt(ey.value);
      const demi = m ? Math.trunc(m.size / 2) : 50;
      const mauvais = (v) => !Number.isFinite(v) || v < -demi || v >= demi;
      if (mauvais(x)) { ex.classList.add('bad'); ex.focus(); return; }
      if (mauvais(y)) { ey.classList.add('bad'); ey.focus(); return; }
      close({ x, y });
    },
    init(back, close) {
      const ex = back.querySelector('#adm-x'), ey = back.querySelector('#adm-y');
      back.querySelector('#adm-ok').onclick = () => this.accept(back, close);
      back.querySelector('#adm-no').onclick = () => close(null);
      for (const el of [ex, ey]) el.oninput = () => el.classList.remove('bad');
      // un raccourci remplit les champs et met en évidence celui qui est retenu
      back.querySelectorAll('.adm-tp').forEach(b => {
        b.onclick = () => {
          ex.value = b.dataset.x; ey.value = b.dataset.y;
          ex.classList.remove('bad'); ey.classList.remove('bad');
          back.querySelectorAll('.adm-tp').forEach(o => o.classList.toggle('on', o === b));
        };
      });
      ex.focus(); ex.select();
    },
  });
}

// ---- actions -----------------------------------------------------------------
async function post(path, body) {
  const r = await api(path, { method: 'POST', body: JSON.stringify(body) });
  return r || { error: 'server' };
}
const ERR = {
  no_save: "ce joueur n'a pas de partie en cours",
  unknown_player: 'compte inconnu',
  forbidden: "réservé à l'administrateur",
  hors_monde: "ces coordonnées sortent de l'archipel",
};
const errText = (e) => (ERR[e] ? t(ERR[e]) : e);

const ACTIONS = {
  async plays(p) {
    if (!p.hasSave) { msg(`${p.login} : ${t(ERR.no_save)}`, true); return false; }
    const v = await askNumber(t('Glaçons roses'),
      t('%1 — actuellement <b>%2</b>', esc(p.login), fmt(p.plays)) + ` ${icon('glacon_rose.png', 16)}`,
      p.plays, t('parties'));
    if (v === null) return false;
    if (v === p.plays) { msg(t('glaçons roses inchangés')); return false; }
    const r = await post('/admin/plays', { uid: p.uid, value: v });
    if (r.error) { msg(t('erreur : %1', errText(r.error)), true); return false; }
    msg(t('glaçons roses de %1 : %2', p.login, fmt(r.plays)));
    return true;
  },

  async daily(p) {
    if (!p.hasSave) { msg(`${p.login} : ${t(ERR.no_save)}`, true); return false; }
    const r = await post('/admin/daily', { uid: p.uid });
    if (r.error) { msg(t('erreur : %1', errText(r.error)), true); return false; }
    msg(t('glaçons bleus de %1 remis au maximum (%2)', p.login, r.dailyMax));
    return true;
  },

  async teleport(p) {
    if (!p.hasSave) { msg(`${p.login} : ${t(ERR.no_save)}`, true); return false; }
    const c = await askTeleport(p);
    if (c === null) return false;
    const r = await post('/admin/teleport', { uid: p.uid, x: c.x, y: c.y });
    if (r.error) { msg(t('erreur : %1', errText(r.error)), true); return false; }
    msg(t("%1 téléporté sur l'ile [%2,%3]", p.login, r.x, r.y));
    return true;
  },

  async rainbows(p) {
    if (!p.hasSave) { msg(`${p.login} : ${t(ERR.no_save)}`, true); return false; }
    const r = await post('/admin/rainbows', { uid: p.uid });
    if (r.error) { msg(t('erreur : %1', errText(r.error)), true); return false; }
    if (r.rainbows === r.before) msg(t("%1 a déjà sa réserve d'arcs-en-ciel (%2)", p.login, r.before));
    else msg(t('arcs-en-ciel de %1 : %2 → %3', p.login, r.before, r.rainbows));
    return true;
  },

  async tokens(p) {
    const v = await askNumber(t('Jetons'),
      t('%1 — actuellement <b>%2</b>', esc(p.login), fmt(p.tokens)), p.tokens, t('jetons'));
    if (v === null) return false;
    if (v === p.tokens) { msg(t('jetons inchangés')); return false; }
    const r = await post('/admin/tokens', { uid: p.uid, value: v });
    if (r.error) { msg(t('erreur : %1', errText(r.error)), true); return false; }
    msg(t('jetons de %1 : %2', p.login, fmt(r.tokens)));
    return true;
  },

  async reset(p) {
    const ok = await askConfirm(t('Remise à zéro de la partie'),
      `<p>${t('Pour <b>%1</b> :', esc(p.login))}</p>
       <ul class="adm-list">
         <li>${t('la sauvegarde est <b>supprimée</b>')}${p.hasSave
           ? ' ' + t('(monde %1, %2 île(s) pacifiée(s), %3 glaçon(s) rose(s))', p.wid + 1, p.islDone, fmt(p.plays))
           : ' ' + t('(aucune partie en cours)')} ;</li>
         <li>${t('les statistiques du classement (score %1) repartent de zéro.', fmt(p.score || 0))}</li>
       </ul>
       <p class="adm-hint">${t('Les jetons ne sont pas touchés. Le joueur recommencera au début du premier monde à sa prochaine visite.')}</p>
       <p class="adm-warn">${t('Cette action est irréversible.')}</p>`,
      t('remettre à zéro'));
    if (!ok) return false;
    const r = await post('/admin/reset', { uid: p.uid });
    if (r.error) { msg(t('erreur : %1', errText(r.error)), true); return false; }
    msg(t('partie de %1 remise à zéro', p.login));
    return true;
  },
};

// ---- réglages du jeu ---------------------------------------------------------
// Panneau persistant : render() recrée tout le contenu à chaque frappe dans la
// recherche, on garde donc le même nœud DOM (les valeurs saisies survivent) et on
// le raccroche au passage.
let setBox = null;
const SET_ERRS = {
  bad_bonus_range: 'bonus : min > max',
  bad_boxWeights: 'glacière du jour : poids invalides',
  bad_boxWeights_total: 'glacière du jour : le total des poids doit faire 100',
  bad_tiers: 'glacières : valeurs invalides',
  bad_monsterTokens: 'jetons par monstre : valeurs invalides',
};
function buildSettings(s) {
  setBox = document.createElement('div');
  setBox.innerHTML = `<div class="fv-panel adm-panel adm-settings">
    <h2>${t('Réglages du jeu')}</h2>
    <div class="adm-set-grid">
      <fieldset class="adm-set-even"><legend>${t('Bonus jetons du jour')}</legend>
        <label>min <input type="number" class="fv-input adm-setin" id="set-bonusMin" value="${s.bonusMin}" min="0" step="1"></label>
        <label>max <input type="number" class="fv-input adm-setin" id="set-bonusMax" value="${s.bonusMax}" min="0" step="1"></label>
      </fieldset>
      <fieldset class="adm-set-grow"><legend>${t('Glacière du jour — poids des lots')} ${icon('glacon_rose.png', 14)}</legend>
        <div class="adm-set-weights">${s.boxWeights.map((w, i) => `
          <label>${i} <span class="adm-set-group"><input type="text" inputmode="numeric" pattern="[0-9]*"
            maxlength="3" class="fv-input adm-setin adm-set-wval" id="set-w${i}" value="${w}"><span
            class="adm-set-suffix">%</span></span></label>`).join('')}
        </div>
        <p class="adm-hint">${t("poids relatifs de 0 à 5 glaçons roses (d'origine 10/30/20/20/15/5)")}</p>
        <p class="adm-hint adm-set-wleft" id="set-wleft"></p>
      </fieldset>
      <fieldset class="adm-set-even"><legend>${t('Glacières de la boutique')}</legend>
        ${s.tiers.map((t2, i) => `
        <label>n°${i + 1} : ${t('prix')} <input type="number" class="fv-input adm-setin" id="set-t${i}c" value="${t2.cost}" min="0" step="1">
          ${t('jetons')} → <input type="number" class="fv-input adm-setin" id="set-t${i}p" value="${t2.plays}" min="0" step="1"> ${icon('glacon_rose.png', 14)}</label>`).join('')}
      </fieldset>
      <fieldset class="adm-set-grow adm-set-fit"><legend>${t('Jetons par monstre vaincu')}</legend>
        <div class="adm-set-monsters">${ORDERED_MONSTERS.map(m => `
          <label class="adm-set-mon" title="${esc(monsterLabel(m))}">
            <span class="adm-set-monico" data-mid="${m._id}">${esc(monsterLabel(m))}</span>
            <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="7"
              class="fv-input adm-setin adm-set-monval" id="set-m${m._id}"
              value="${(s.monsterTokens || {})[m._id] != null ? s.monsterTokens[m._id] : 10}">
          </label>`).join('')}
        </div>
      </fieldset>
    </div>
    <p class="adm-set-act"><button type="button" class="fv-btn" id="set-save">${t('enregistrer')}</button>
      <span class="adm-msg adm-set-msg" id="set-msg"></span></p>
  </div>`;
  setBox.querySelector('#set-save').onclick = saveSettings;
  // champs des monstres et des poids : champ texte sans flèches haut/bas, mais qui
  // n'accepte que des entiers positifs (tout autre caractère est retiré à la saisie)
  setBox.querySelectorAll('.adm-set-monval, .adm-set-wval').forEach(inp => {
    inp.addEventListener('input', () => {
      const v = inp.value.replace(/\D/g, '');
      if (v !== inp.value) inp.value = v;
    });
  });
  // glacière du jour : 100 points de poids à répartir sur les 6 lots, pas plus —
  // le compteur suit la saisie et l'enregistrement refuse un total au-dessus de 100
  for (let i = 0; i < 6; i++) {
    setBox.querySelector('#set-w' + i).addEventListener('input', paintWeightsLeft);
  }
  paintWeightsLeft();
  fillMonsterIcons();
}
function weightsSum() {
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += parseInt(setBox.querySelector('#set-w' + i).value) || 0;
  return sum;
}
function paintWeightsLeft() {
  const left = 100 - weightsSum();
  const el = setBox.querySelector('#set-wleft');
  el.textContent = left >= 0
    ? t('%1 poids restant à allouer', left)
    : t('total au-dessus de 100 : retirez %1', -left);
  // le total doit faire exactement 100 : trop OU pas assez, le compteur alerte
  el.classList.toggle('bad', left !== 0);
}
// le retour d'enregistrement s'affiche à côté du bouton, pas dans le message de la
// liste des joueurs (le panneau persiste, l'élément n'est jamais recréé)
let setMsgTimer = null;
function setMsg(text, isErr = false) {
  const el = setBox.querySelector('#set-msg');
  el.textContent = text;
  el.classList.toggle('err', isErr);
  el.classList.add('on');
  clearTimeout(setMsgTimer);
  setMsgTimer = setTimeout(() => el.classList.remove('on'), MSG_HOLD);
}
// mêmes noms officiels que la carte du monde (worldmap.js)
const MONSTER_LABELS = {
  'Blob jaune': 'Blob jaune', 'Blob vert': 'Blob vert', 'Blob rose': 'Blob rose',
  Piaf: 'Aiglon', Scarab: 'Croquepattes', Poulpe: 'Octorock', Red: 'Tomate mexicaine',
  Stinky: 'Mandragore', Ghost: 'Petsec', Medusa: 'Gorgone', Naram: 'Sorcier',
  Sargon: 'Sargon', Braino: 'Purple Brain', Kourou: 'Tas de boue',
};
const monsterLabel = (m) => MONSTER_LABELS[m._name] || m._name;
// ordre d'affichage de la Twinpedia (difficulté croissante, Sargon en dernier)
const MONSTER_ORDER = [0, 8, 4, 1, 3, 7, 12, 5, 2, 13, 9, 6, 10, 11];
const ORDERED_MONSTERS = MONSTER_ORDER
  .map(id => MONSTERS.find(m => m._id === id))
  .concat(MONSTERS.filter(m => !MONSTER_ORDER.includes(m._id)))   // au cas où
  .filter(Boolean);
// les vignettes sont découpées de l'atlas du jeu : chargé en tâche de fond, le nom
// reste affiché tant que l'image n'est pas prête (ou si l'atlas manque)
async function fillMonsterIcons() {
  try {
    const [wm, gfx] = await Promise.all([import('./worldmap.js'), import('../gfx.js')]);
    if (!gfx.Gfx.monsters) await gfx.initGfx(0, window.FEVER_V || '');
    setBox.querySelectorAll('.adm-set-monico').forEach(el => {
      const url = wm.monsterIcon(parseInt(el.dataset.mid));
      if (!url) return;
      el.innerHTML = `<img src="${url}" alt="${esc(el.textContent)}">`;
      // sprite affiché à 1,5× sa taille d'atlas (pixelisé, proportions conservées)
      const im = el.querySelector('img');
      im.onload = () => {
        im.style.width = im.naturalWidth * 1.5 + 'px';
        im.style.height = im.naturalHeight * 1.5 + 'px';
      };
    });
  } catch (e) { console.warn('vignettes des monstres indisponibles', e); }
}
async function saveSettings() {
  const btn = setBox.querySelector('#set-save');
  const num = (id) => parseInt(setBox.querySelector('#' + id).value);
  const body = {
    bonusMin: num('set-bonusMin'), bonusMax: num('set-bonusMax'),
    boxWeights: [0, 1, 2, 3, 4, 5].map(i => num('set-w' + i)),
    tiers: [0, 1, 2].map(i => ({ cost: num('set-t' + i + 'c'), plays: num('set-t' + i + 'p') })),
    monsterTokens: Object.fromEntries(MONSTERS.map(m => [m._id, num('set-m' + m._id)])),
  };
  const wsum = weightsSum();
  if (wsum !== 100) {
    setMsg(t('glacière du jour : %1 de poids au total, il en faut exactement 100', wsum), true);
    return;
  }
  btn.disabled = true;
  try {
    const r = await post('/admin/settings', body);
    setMsg(r.error ? t('erreur : %1', SET_ERRS[r.error] ? t(SET_ERRS[r.error]) : errText(r.error)) : t('réglages enregistrés'), !!r.error);
  } finally { btn.disabled = false; }
}

// ---- rendu -------------------------------------------------------------------
function render() {
  const q = norm(filter.trim());
  const found = players.map((p, i) => [p, i]).filter(([p]) => !q || norm(p.login).includes(q));
  const pageCount = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  if (page >= pageCount) page = pageCount - 1;         // la liste a pu raccourcir
  const shown = found.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const rows = shown.map(([p, i]) => {
    const save = p.hasSave
      ? t('monde %1', p.wid + 1)
      : `<span class="adm-none">${t('aucune partie')}</span>`;
    const iles = p.hasSave ? `${fmt(p.islDone || 0)}/${fmt(p.islVisited || 0)}` : '—';
    return `<tr data-i="${i}">
      <td>${esc(p.login)}</td>
      <td class="adm-num">${fmt(p.score || 0)}</td>
      <td>${save}</td>
      <td class="adm-mid">${iles}</td>
      <td class="adm-mid">${fmt(p.frags || 0)}</td>
      <td class="adm-mid">${fmt(p.statues || 0)}</td>
      <td class="adm-mid">${p.hasSave ? fmt(p.plays) : '—'}</td>
      <td class="adm-mid">${p.hasSave ? `${p.dailyPlays} / ${p.dailyMax}` : '—'}</td>
      <td class="adm-mid">${p.hasSave ? fmt(p.rainbows || 0) : '—'}</td>
      <td class="adm-num tok">${fmt(p.tokens)}${TOKEN_ICON}</td>
      <td class="adm-act">
        <span class="adm-dd">
          <button type="button" class="fv-btn alt adm-toggle">${t('Actions')} ▾</button>
          <span class="adm-menu">
            <button type="button" class="fv-btn alt" data-a="plays"
              title="${t('Modifier les glaçons roses')}">${t('Modifier')} ${icon('glacon_rose.png', 14)}</button>
            <button type="button" class="fv-btn alt" data-a="daily"
              title="${t('Remet les glaçons du jour à leur maximum')}">${t('Renouveler')} ${icon('glacon_bleu.png', 14)}</button>
            <button type="button" class="fv-btn alt" data-a="rainbows"
              title="${t('Ajoute 2 arcs-en-ciel, sans dépasser la réserve normale')}">${t('Recharger')} ${icon('rainbow.png', 14)}</button>
            <button type="button" class="fv-btn alt" data-a="teleport"
              title="${t('Déplacer le joueur sur une île de son archipel')}">${t('Téléporter')}</button>
            <button type="button" class="fv-btn alt" data-a="tokens">${t('Modifier jetons')}</button>
            <button type="button" class="fv-btn alt" data-a="reset"
              title="${t('Supprime la sauvegarde et les statistiques')}">${t('Reset progression')}</button>
          </span>
        </span>
      </td></tr>`;
  }).join('');

  root.innerHTML = `<div class="fv-panel adm-panel">
    <h2>${t('Liste des joueurs')}</h2>
    <p class="adm-search">
      <input type="search" id="adm-q" class="fv-input" placeholder="${t('rechercher un joueur')}"
        value="${esc(filter)}" autocomplete="off">
      ${q ? `<span>${t('%1 résultat(s) sur %2', found.length, players.length)}</span>` : ''}
    </p>
    <table class="fv-table adm-table">
      <tr><th>${t('joueur')}</th><th class="adm-num">${t('score')}</th><th>${t('partie')}</th>
        <th class="adm-mid" title="${t('îles libérées / visitées')}">${icon('ile_liberee.png', 16)}</th>
        <th class="adm-mid" title="${t('monstres vaincus')}">${icon('monstre.png', 16)}</th>
        <th class="adm-mid" title="${t('statues')}">${icon('statue.png', 26)}</th>
        <th class="adm-mid" title="${t('glaçons roses')}">${icon('glacon_rose.png', 16)}</th>
        <th class="adm-mid" title="${t('glaçons du jour')}">${icon('glacon_bleu.png', 16)}</th>
        <th class="adm-mid" title="${t('arcs-en-ciel')}">${icon('rainbow.png', 16)}</th>
        <th class="adm-num">${t('jetons')}</th><th class="adm-act">${t('actions')}</th></tr>
      ${rows || `<tr><td colspan="11" class="adm-none">${t('aucun joueur ne correspond')}</td></tr>`}
    </table>
    ${pageCount > 1 ? `<div class="adm-pager">
      <button class="fv-btn alt" data-p="prev"${page === 0 ? ' disabled' : ''}>‹</button>
      <span>${t('page %1 / %2 — %3 joueurs', page + 1, pageCount, players.length)}</span>
      <button class="fv-btn alt" data-p="next"${page >= pageCount - 1 ? ' disabled' : ''}>›</button>
    </div>` : ''}
    <div class="adm-msg" id="adm-msg"></div>
  </div>
  <div id="adm-set-slot"></div>
  <div class="adm-cols">
    <div class="fv-panel adm-panel adm-dev">
      <h2>${t('Liste des mini-jeux')}</h2>
      <p>${t('Harnais de test des mini-jeux portés : partie relancée en boucle, aucun glaçon consommé, aucune sauvegarde touchée.')}</p>
      <p class="adm-devline">
        <select id="dev-game" class="fv-input">${GAME_OPTIONS}</select>
        <button class="fv-btn" id="dev-go">${t('ouvrir')}</button>
      </p>
      <p class="adm-devdesc" id="dev-desc"></p>
    </div>
    <div class="fv-panel adm-panel adm-map">
      <h2>${t('Carte du monde')}</h2>
      <p>${t("Archipel entier, rendu à l'avance avec le générateur du jeu : même graine, même contenu que la partie d'un joueur. La carte est découpée en tuiles et seules celles que vous regardez sont chargées.")}</p>
      <p class="adm-devline">
        <select id="map-wid" class="fv-input">${WORLD_OPTIONS}</select>
        <button class="fv-btn" id="map-go">${t('afficher')}</button>
      </p>
      <div class="adm-maprow">
        <div class="adm-mapbox"><canvas id="map-cv" width="820" height="560"></canvas></div>
        <div class="adm-mapside">
          <p class="adm-mapttl">${t('Repères')}</p>
          <p class="adm-mapbtns">
            <button class="fv-btn alt" data-layer="links">${t('liaisons')}</button>
            <button class="fv-btn alt" data-layer="statues">${t('statues')}</button>
            <button class="fv-btn alt" data-layer="portal">${t('portail')}</button>
            <button class="fv-btn alt" data-layer="runes">${t('runes')}</button>
            <button class="fv-btn alt" data-layer="items">${t('objets')}</button>
            <button class="fv-btn alt" data-layer="carts">${t('cartouches')}</button>
            <button class="fv-btn alt" data-layer="players">${t('joueurs')}</button>
          </p>
          <div id="map-marks"></div>
          <div id="map-cell" class="adm-mapcell"><p class="adm-none">${t("Cliquez une île pour voir ce qu'elle contient.")}</p></div>
        </div>
      </div>
      <p class="adm-devdesc" id="map-info"></p>
      <p class="adm-devdesc">${t("Survoler une île l'encadre, cliquer la sélectionne ; les coordonnées sont celles du jeu, comptées depuis l'île de départ [0,0]. Glisser pour se déplacer, molette pour zoomer, double-clic pour revenir au départ, <a href=\"#\" id=\"map-all\">tout l'archipel</a> pour prendre du recul. Les îles sont dessinées avec leurs décors, sans Pousty ni interface.")}</p>
    </div>
  </div>`;

  // le panneau des réglages est un nœud persistant : on le raccroche tel quel
  if (setBox) root.querySelector('#adm-set-slot').appendChild(setBox);

  root.querySelectorAll('button[data-a]').forEach(b => {
    b.onclick = async () => {
      const p = players[parseInt(b.closest('tr').dataset.i)];
      closeMenus();
      b.disabled = true;
      try {
        const changed = await ACTIONS[b.dataset.a](p);
        if (changed) await load();
      } finally { b.disabled = false; }
    };
  });

  // le champ est recréé à chaque rendu : on lui rend le focus et le curseur
  const qEl = document.getElementById('adm-q');
  if (qEl) {
    qEl.oninput = () => { filter = qEl.value; page = 0; render(); };
    if (filter) { qEl.focus(); qEl.setSelectionRange(qEl.value.length, qEl.value.length); }
  }

  root.querySelectorAll('button[data-p]').forEach(b => {
    b.onclick = () => { page += b.dataset.p === 'next' ? 1 : -1; render(); };
  });

  // carte Développement : ouvre le harnais sur le mini-jeu choisi
  const go = document.getElementById('dev-go');
  const selGame = document.getElementById('dev-game');
  const descEl = document.getElementById('dev-desc');
  if (selGame && descEl) {
    // objectif du mini-jeu, tel qu'il est écrit dans data.ods
    const paintDesc = () => { descEl.textContent = gameDesc(selGame.value); };
    selGame.onchange = paintDesc;
    paintDesc();
  }
  if (go) go.onclick = () => {
    location.href = 'developpement?game=' + encodeURIComponent(selGame.value);
  };

  const mapGo = document.getElementById('map-go');
  if (mapGo) mapGo.onclick = () => drawWorld(parseInt(document.getElementById('map-wid').value) || 0);

  // dropdown « Actions » : ouvre celui de la ligne, referme les autres
  root.querySelectorAll('.adm-toggle').forEach(t => {
    t.onclick = (e) => {
      e.stopPropagation();
      const dd = t.closest('.adm-dd');
      const open = dd.classList.contains('open');
      closeMenus();
      if (!open) dd.classList.add('open');
    };
  });
  paintMsg();
}

function closeMenus() {
  root.querySelectorAll('.adm-dd.open').forEach(d => d.classList.remove('open'));
}
document.addEventListener('click', closeMenus);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });

async function load() {
  const r = await api('/admin/players');
  if (!r || r.error) {
    root.innerHTML = `<div class="fv-panel"><h2>Administration</h2>
      <p class="fv-err">${t('Chargement impossible (%1).', esc(errText((r && r.error) || 'erreur')))}</p></div>`;
    return;
  }
  players = r.players || [];
  render();
  // le badge du bandeau suit les modifications faites ici
  fillTokens(await me(true));
}

async function main() {
  const p = await me();
  if (!p || p.error) {
    root.innerHTML = '<div class="fv-panel"><h2>Administration</h2>'
      + `<p>${t('<a href="connexion">Connectez-vous</a> pour accéder à cette page.')}</p></div>`;
    return;
  }
  if (!p.admin) {
    root.innerHTML = '<div class="fv-panel"><h2>Administration</h2>'
      + `<p class="fv-err">${t("Cette page est réservée à l'administrateur.")}</p></div>`;
    return;
  }
  const sr = await api('/admin/settings');
  if (sr && sr.settings) buildSettings(sr.settings);
  await load();
}

main().catch(e => {
  console.error(e);
  root.innerHTML = '<div class="fv-panel"><h2>Erreur</h2><p class="fv-err">' + esc(e.message) + '</p></div>';
});


// ===== Carte d'un archipel =====
// Les tuiles sont rendues à l'avance (tools/render_world_tiles.mjs). La page y ajoute les
// repères — liaisons, statues, portail, runes, joueurs — et un panneau qui détaille
// l'île choisie : le contenu vient du générateur du jeu, les joueurs du serveur.
let mapWorld = null;

async function drawWorld(wid) {
  const cv = document.getElementById('map-cv');
  const info = document.getElementById('map-info');
  const say = (x) => { info.textContent = x; };
  try {
    const wm = await import('./worldmap.js');
    mapWorld = wm;
    await wm.showWorldMap(cv, `img/site/maps/w${wid}`, say, wid, window.FEVER_V || '');
    say(t("lecture du contenu de l'archipel…"));
    await wm.loadCells(wid, window.FEVER_V || '');
    // avancement des joueurs sur ce monde
    const w = await api(`/admin/world/${wid}`).catch(() => null);
    wm.setPlayers(w && w.players ? w.players : []);
    // les liaisons sont le repère le plus utile : on les montre d'emblée
    wm.setLayer('links', true);
    const lb = document.querySelector('[data-layer="links"]');
    if (lb) lb.classList.add('on');
    wm.repaint(cv);
    wm.onPick((c) => showCell(wm, c));
    showCell(wm, wm.startCell());
    say(t('île de départ au centre — glisser pour se déplacer, molette pour zoomer, double-clic pour revenir au départ'));

    document.querySelectorAll('[data-layer]').forEach(b => {
      b.onclick = () => {
        const on = b.classList.toggle('on');
        wm.setLayer(b.dataset.layer, on);
        wm.repaint(cv);
        showMarks(wm, cv);
      };
    });
    showMarks(wm, cv);
    const tout = document.getElementById('map-all');
    if (tout) tout.onclick = (e) => { e.preventDefault(); wm.showAll(cv); };
  } catch (e) {
    console.error(e);
    say(t('tuiles introuvables pour cet archipel — à produire avec tools/render_world_tiles.mjs'));
  }
}

// Repères demandés, pour l'archipel entier. La carte ne montre que 17 îles de côté
// sur les 100 du monde : la plupart des statues, des runes et le portail tombent
// hors cadre. On les liste donc avec leurs coordonnées, celles qui sont sur la
// carte étant cliquables.
function showMarks(wm, cv) {
  const box = document.getElementById('map-marks');
  if (!box) return;
  const veut = (n) => {
    const b = document.querySelector(`[data-layer="${n}"]`);
    return !!(b && b.classList.contains('on'));
  };
  const parts = [];
  if (veut('statues') || veut('portal') || veut('runes') || veut('items') || veut('carts')) {
    const m = wm.worldMarks();
    if (!m) { box.innerHTML = ''; return; }
    const lien = (r, txt, col) => `<a href="#" class="adm-mark"
      data-cx="${r.cx}" data-cy="${r.cy}" style="color:${col}">${txt}</a>`;
    const pos = (r) => `[${r.gx},${r.gy}]`;
    if (veut('portal')) {
      parts.push(`<p class="adm-cellttl2">${t('Portail')}</p>`);
      parts.push(m.portal
        ? `<p class="adm-cellrow">${lien(m.portal, t('portail') + ' ' + pos(m.portal), '#c86ad6')}</p>`
        : `<p class="adm-cellrow"><span class="adm-none">${t('aucun portail')}</span></p>`);
    }
    if (veut('statues')) {
      parts.push(`<p class="adm-cellttl2">${t('Statues (%1)', m.statues.length)}</p>`);
      parts.push('<p class="adm-cellrow">' + m.statues.map(r =>
        lien(r, `n°${r.n + 1} ${pos(r)}`, '#f2f2f2')).join(' · ') + '</p>');
    }
    if (veut('runes')) {
      parts.push(`<p class="adm-cellttl2">${t('Runes (%1)', m.runes.length)}</p>`);
      parts.push('<p class="adm-cellrow">' + m.runes.map(r =>
        lien(r, `n°${r.n + 1} ${pos(r)}`, '#6ad6c8')).join(' · ') + '</p>');
    }
    if (veut('items')) {
      // chaque objet est unique sur l'archipel : icône + nom + coordonnées
      parts.push(`<p class="adm-cellttl2">${t('Objets (%1)', (m.items || []).length)}</p>`);
      parts.push('<p class="adm-cellrow">' + (m.items || []).map(r =>
        lien(r, `<img src="img/site/items/i${r.item}.png" height="12" alt=""
          style="vertical-align:-2px;image-rendering:pixelated"> ${esc(r.name)} ${pos(r)}`, '#f0a050'))
        .join(' · ') + '</p>');
    }
    if (veut('carts')) {
      parts.push(`<p class="adm-cellttl2">${t('Cartouches (%1)', (m.carts || []).length)}</p>`);
      parts.push('<p class="adm-cellrow">' + (m.carts || []).map(r =>
        lien(r, `n°${r.id + 1} ${pos(r)}`, '#8fe36e')).join(' · ') + '</p>');
    }
  }
  box.innerHTML = parts.join('');
  box.querySelectorAll('.adm-mark').forEach(a => {
    a.onclick = (e) => {
      e.preventDefault();
      wm.selectCell(cv, Number(a.dataset.cx), Number(a.dataset.cy));
    };
  });
}

// panneau de droite : ce que porte l'île choisie, et qui s'y trouve
function showCell(wm, c) {
  const box = document.getElementById('map-cell');
  if (!box) return;
  if (!c) { box.innerHTML = `<p class="adm-none">${t('Aucune île sélectionnée.')}</p>`; return; }
  const d = wm.cellInfo(c);
  const centre = wm.startCell();                   // l'île de départ est « [0,0] »
  const gx = c.cx - centre.cx, gy = c.cy - centre.cy;
  if (!d) { box.innerHTML = `<p><b>ile [${gx},${gy}]</b></p>`; return; }

  const contenu = [];
  if (d.portal) contenu.push(`${icon('portail.png', 16)} <b style="color:#c86ad6">${t('portail dimensionnel')}</b>`);
  if (d.statue != null) contenu.push(`<b style="color:#f2f2f2">${t('statue')}</b> n°${d.statue + 1}`);
  if (d.rune != null) contenu.push(`<b style="color:#6ad6c8">${t('rune')}</b> n°${d.rune + 1}`);
  // rewLabel est du HTML sûr (icône + nom du jeu), construit par worldmap.js
  if (!contenu.length && d.rew) contenu.push(d.rewLabel || esc(d.rew));

  // monstres regroupés par espèce, avec la vignette du jeu
  const compte = new Map();
  for (const id of d.monsters) compte.set(id, (compte.get(id) || 0) + 1);
  const monstres = [...compte].map(([id, k]) => {
    const ico = wm.monsterIcon(id);
    return `<span class="adm-mon">${ico ? `<img src="${ico}" alt="">` : ''}`
      + `${esc(wm.monsterName(id))}${k > 1 ? ' ×' + k : ''}</span>`;
  });

  const pl = wm.playersAt(gx, gy);

  box.innerHTML = `<p class="adm-cellttl">${t('ile [%1,%2]', gx, gy)}</p>
    <p class="adm-cellrow">${t('difficulté')} <b>${d.dif} %</b></p>
    ${contenu.length ? `<p class="adm-cellrow">${contenu.join(' · ')}</p>` : ''}
    <p class="adm-cellttl2">${t('Monstres (%1)', d.monsters.length)}</p>
    <p class="adm-cellrow">${monstres.length ? monstres.join(' ') : `<span class="adm-none">${t('aucun')}</span>`}</p>
    <p class="adm-cellttl2">${t('Joueurs')}</p>
    <p class="adm-cellrow">${pl.here.length
    ? t('sur place :') + ' <b>' + pl.here.map(esc).join(', ') + '</b>' : `<span class="adm-none">${t('personne sur place')}</span>`}</p>
    <p class="adm-cellrow">${pl.done.length
    ? t('île libérée par :') + ' ' + pl.done.map(esc).join(', ') : `<span class="adm-none">${t('île non libérée')}</span>`}</p>`;
}
