// bonus.js — onglet « + de parties » : jetons offerts du jour et glacières
// (roses). Même principe que la page Bonus de Snake : le serveur tire, le
// client met en scène (roulette de glacières « en carré », comme les cartes).
import { setTidTokens, t } from './tidbar.js';
const API = (location.pathname.startsWith('/fever/') ? '/fever' : '') + '/api';

async function api(path, opts) {
  const r = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...opts,
  });
  let j = null;
  try { j = await r.json(); } catch (e) { j = { error: 'server' }; }
  return j;
}
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
function countdown(sec) {
  sec = Math.max(0, sec | 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}
const IMG = {};
function img(src) {
  if (!IMG[src]) IMG[src] = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return IMG[src];
}

// répercute jetons / glaçons roses dans la page (badge, HUD du jeu, réserve)
function applyTokens(tokens) {
  if (tokens != null) setTidTokens(tokens);   // compteur de la barre Twinoid
}
function applyPlays(plays, rev) {
  const w = window.__fever && window.__fever.world;
  if (w && w.loader && w.loader.data && plays != null) {
    w.loader.data._plays = plays;
    if (typeof rev === 'number') w.loader.rev = rev;
    if (w.inter && w.inter.majStatus) w.inter.majStatus();
  }
  if (typeof onStock === 'function') onStock();
}
let onStock = null;
// Avant de faire modifier la sauvegarde par le serveur (glaçons crédités) :
// on pousse d'abord ce que l'onglet a en attente (et on crée la sauvegarde
// d'un tout nouveau joueur), sinon la révision divergerait (409 « stale »).
async function syncSave() {
  const w = window.__fever && window.__fever.world;
  const l = w && w.loader;
  if (!l || !l.data) return;
  if (!l.rev) l.save();
  if (l.__saveTimer) { clearTimeout(l.__saveTimer); l.__saveTimer = null; }
  if (l.__pending != null && typeof l.__envoyer === 'function') await l.__envoyer();
}

// ---------------------------------------------------------------- modale
function openModal(inner, cls = '') {
  const back = document.createElement('div');
  back.className = 'fv-modal';
  back.innerHTML = `<div class="fv-modal-box fv-bonus ${cls}"><a class="fv-bonus-x" title="fermer">✕</a>${inner}</div>`;
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  back.querySelector('.fv-bonus-x').onclick = close;
  document.addEventListener('keydown', esc);
  document.body.appendChild(back);
  return { box: back.firstElementChild, close };
}

// ---------------------------------------------------------------- jetons
async function openTokens() {
  const { box } = openModal(`<h2>${t('Obtenir des jetons')}</h2><p class="fv-bonus-wait">${t('Un instant…')}</p>`);
  const data = await api('/bonus');
  if (data.error) { box.querySelector('p').textContent = data.error === 'not_logged' ? t('Connectez-vous pour réclamer vos jetons.') : t('Serveur indisponible.'); return; }
  const render = (state) => {
    box.innerHTML = `<a class="fv-bonus-x" title="fermer">✕</a><h2>${t('Obtenir des jetons')}</h2>` + (
      !state.claimed
        ? `<p>${t('Un lot de jetons vous attend <b>chaque jour</b> : de <b>%1</b> à <b>%2</b> jetons, n\'importe quelle valeur — et le gros lot n\'est pas si rare.', data.min, data.max)}</p>
           <p class="fv-bonus-big"><img src="img/site/token.png" width="36" height="36" alt="jeton"></p>
           <p class="fv-bonus-act"><button class="fv-btn" id="bn-claim">${t('Réclamer')}</button></p>`
        : `<p>${t(state.fresh ? 'Bonus du jour réclamé.' : 'Bonus du jour déjà réclamé.')}</p>
           <p class="fv-bonus-gain${state.fresh ? ' pop' : ''}">+${fmt(state.amount)} <img src="img/site/token.png" width="18" height="18" alt="jetons"></p>
           <p class="fv-bonus-sub">${t('Prochain bonus dans %1', countdown(state.nextIn))}</p>`
    ) + `<p class="fv-bonus-foot" id="bn-foot">${state.msg || t('Vous avez %1 jetons.', fmt(state.tokens))}</p>`;
    box.querySelector('.fv-bonus-x').onclick = () => box.parentElement.remove();
    const btn = box.querySelector('#bn-claim');
    if (btn) btn.onclick = async () => {
      btn.disabled = true; btn.textContent = t('patientez');
      const r = await api('/bonus/claim', { method: 'POST' });
      if (r.error && r.error !== 'already') { render({ ...state, msg: t('Erreur serveur, réessayez.') }); return; }
      const st = { claimed: true, amount: r.amount, tokens: r.tokens != null ? r.tokens : state.tokens,
        nextIn: r.nextIn != null ? r.nextIn : state.nextIn, fresh: !r.error,
        msg: r.error === 'already' ? t('Bonus déjà réclamé aujourd\'hui (autre onglet ?).') : null };
      applyTokens(st.tokens);
      render(st);
    };
  };
  render({ claimed: data.claimed, amount: data.amount, tokens: data.tokens, nextIn: data.nextIn });
}

// ---------------------------------------------------------------- glacières
// Glacière du jour, façon « Coffre du jour » de Snake : une liste de 10 lots
// (la même pour tous, tirée par le serveur avec les probabilités du jour) défile
// comme une caisse de lootbox, ralentit et s'arrête sur la case gagnante (tirée
// PAR LE SERVEUR au clic). La durée varie d'une seconde au plus, pour le réalisme.
const CW = 340, CH = 96, REEL_Y = 14, ITEM_W = 44, REEL_H = 52, ITEM_PITCH = 50;
const SPIN_MS = 2600, SPIN_JITTER = 1000, FILLERS = 26;

async function openBoxes() {
  const { box } = openModal(`<h2>${t('Obtenir plus de glaçons')}</h2><p class="fv-bonus-wait">${t('Un instant…')}</p>`, 'wide');
  const [data, ico] = await Promise.all([api('/bonus'), img('img/site/glacon_rose.png')]);
  if (data.error) { box.querySelector('p').textContent = data.error === 'not_logged' ? t('Connectez-vous pour ouvrir les glacières.') : t('Serveur indisponible.'); return; }
  const tiers = data.tiers || [];
  const pool = (data.box && data.box.pool) || [0, 1, 1, 1, 2, 2, 3, 3, 4, 5];
  box.innerHTML = `<a class="fv-bonus-x" title="fermer">✕</a><h2>${t('Obtenir plus de glaçons')}</h2>
    <h3>${t('Glacière du jour')}</h3>
    <p class="fv-bonus-sub" id="bx-hint"></p>
    <canvas id="bx-cv" width="${CW * 2}" height="${CH * 2}" style="width:${CW}px;height:${CH}px"></canvas>
    <p class="fv-bonus-act" id="bx-act"><button class="fv-btn" id="bx-open">${t('Ouvrir la glacière')}</button></p>
    <p class="fv-bonus-sub" id="bx-msg"></p>
    <h3>${t('Glacières')}</h3>
    <div class="fv-bonus-tiers">${tiers.map((tier, i) =>
      `<div class="fv-bonus-tier"><div class="ic"><img src="img/site/glacon_rose.png" width="30" height="30" alt=""><b>×${tier.plays}</b></div>
         <div>${t('%1 glaçons roses', tier.plays)}</div>
         <button class="fv-btn" data-tier="${i}"><img src="img/site/token.png" width="9" height="9" alt=""> ${t('%1 jetons', fmt(tier.cost))}</button></div>`).join('')}</div>
    <p class="fv-bonus-foot" id="bx-foot">${t('Vous avez %1 jetons et %2 glaçons roses en réserve.', fmt(data.tokens), fmt(data.plays))}</p>`;
  box.querySelector('.fv-bonus-x').onclick = () => box.parentElement.remove();
  const hint = box.querySelector('#bx-hint'), msg = box.querySelector('#bx-msg'), foot = box.querySelector('#bx-foot');
  const openBtn = box.querySelector('#bx-open');
  let tokens = data.tokens, plays = data.plays;
  const refoot = () => { foot.textContent = t('Vous avez %1 jetons et %2 glaçons roses en réserve.', fmt(tokens), fmt(plays)); };

  // ---- achats
  for (const b of box.querySelectorAll('button[data-tier]')) b.onclick = async () => {
    const tier = tiers[Number(b.dataset.tier)];
    if (!tier) return;
    for (const o of box.querySelectorAll('button[data-tier]')) o.disabled = true;
    await syncSave();
    const r = await api('/bonus/buy', { method: 'POST', body: JSON.stringify({ tier: Number(b.dataset.tier) }) });
    for (const o of box.querySelectorAll('button[data-tier]')) o.disabled = false;
    if (r.error === 'no_tokens') { if (r.tokens != null) { tokens = r.tokens; applyTokens(tokens); } foot.textContent = t('Pas assez de jetons (il en faut %1).', fmt(tier.cost)); return; }
    if (r.error === 'no_save') { foot.textContent = t('Commencez une partie avant d\'acheter des glaçons.'); return; }
    if (r.error) { foot.textContent = t('Erreur serveur, réessayez.'); return; }
    tokens = r.tokens; plays = r.plays;
    applyTokens(tokens); applyPlays(plays, r.rev);
    foot.textContent = t('+%1 glaçons roses ! Vous avez %2 jetons et %3 glaçons roses.', r.added, fmt(tokens), fmt(plays));
  };

  // ---- reel
  const cv = box.querySelector('#bx-cv'), ctx = cv.getContext('2d');
  const RA = data.box && data.box.claimed;
  let phase = RA ? 'done' : 'idle';       // idle | spin | done
  let reel = [], reelStop = 0, t0 = 0, spinMs = SPIN_MS, amount = RA ? data.box.amount : null, nextIn = data.nextIn;
  // ruban : la liste du jour recopiée en boucle, la case gagnante après FILLERS cases
  function buildReel(win) {
    reel = [];
    // départ décalé pour que le ruban commence sur une case différente à chaque fois
    const start = Math.floor(Math.random() * pool.length);
    for (let i = 0; i < FILLERS; i++) reel.push(pool[(start + i) % pool.length]);
    reelStop = reel.length;
    reel.push(win);
    for (let i = 1; i <= 5; i++) reel.push(pool[(start + FILLERS + i) % pool.length]);
  }
  function drawItem(v, x, y, hot) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.beginPath(); ctx.roundRect(0, 0, ITEM_W, REEL_H, 6);
    const g = ctx.createLinearGradient(0, 0, 0, REEL_H);
    if (v > 0) { g.addColorStop(0, '#dff3ff'); g.addColorStop(1, '#8fc6ea'); } else { g.addColorStop(0, '#cfd6dc'); g.addColorStop(1, '#8e9aa5'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = hot ? '#feba2b' : '#3a6f96'; ctx.stroke();
    if (v > 0) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(ico, ITEM_W / 2 - 8, 6, 16, 16);
      ctx.imageSmoothingEnabled = true;
      ctx.fillStyle = '#243d55'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('×' + v, ITEM_W / 2, 34);
    } else {
      ctx.fillStyle = '#5c6a78'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('0', ITEM_W / 2, 24);
    }
    ctx.restore();
  }
  function render() {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.roundRect(0, REEL_Y - 6, CW, REEL_H + 12, 8); ctx.fill();
    const tt = phase === 'spin' ? Math.min(1, (performance.now() - t0) / spinMs) : 1;
    const ease = 1 - Math.pow(1 - tt, 3);            // décélération franche sur la fin
    const centre = CW / 2 - ITEM_W / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(0, REEL_Y - 4, CW, REEL_H + 8); ctx.clip();
    if (phase === 'idle') {
      // au repos : la liste du jour défile lentement en boucle
      const off = ((performance.now() / 40) % (pool.length * ITEM_PITCH));
      for (let i = -1; i < pool.length + CW / ITEM_PITCH + 1; i++) {
        const x = i * ITEM_PITCH - off;
        if (x > -ITEM_PITCH && x < CW) drawItem(pool[((i % pool.length) + pool.length) % pool.length], x, REEL_Y, false);
      }
    } else {
      const off = ease * reelStop * ITEM_PITCH;
      for (let i = 0; i < reel.length; i++) {
        const x = centre + i * ITEM_PITCH - off;
        if (x > -ITEM_PITCH && x < CW) drawItem(reel[i], x, REEL_Y, phase === 'done' && i === reelStop);
      }
    }
    // estompage aux deux bouts
    const gl = ctx.createLinearGradient(0, 0, 40, 0); gl.addColorStop(0, 'rgba(47,26,20,1)'); gl.addColorStop(1, 'rgba(47,26,20,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, REEL_Y - 6, 40, REEL_H + 12);
    const gr = ctx.createLinearGradient(CW - 40, 0, CW, 0); gr.addColorStop(0, 'rgba(47,26,20,0)'); gr.addColorStop(1, 'rgba(47,26,20,1)');
    ctx.fillStyle = gr; ctx.fillRect(CW - 40, REEL_Y - 6, 40, REEL_H + 12);
    ctx.restore();
    // repère central
    if (phase !== 'idle') {
      ctx.fillStyle = '#feba2b';
      ctx.beginPath(); ctx.moveTo(CW / 2 - 6, REEL_Y - 6); ctx.lineTo(CW / 2 + 6, REEL_Y - 6); ctx.lineTo(CW / 2, REEL_Y); ctx.fill();
      ctx.beginPath(); ctx.moveTo(CW / 2 - 6, REEL_Y + REEL_H + 6); ctx.lineTo(CW / 2 + 6, REEL_Y + REEL_H + 6); ctx.lineTo(CW / 2, REEL_Y + REEL_H); ctx.fill();
    }
    // légende
    ctx.fillStyle = '#feba2b'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let label = '';
    if (phase === 'idle') label = t('Les 10 lots du jour, les mêmes pour tous — un tirage par jour.');
    else if (phase === 'done') label = amount > 0 ? t(amount > 1 ? '+%1 glaçons roses !  Prochaine glacière dans %2' : '+%1 glaçon rose !  Prochaine glacière dans %2', amount, countdown(nextIn)) : t('Glacière vide aujourd\'hui… Prochaine dans %1', countdown(nextIn));
    let fs = 11; ctx.font = `bold ${fs}px sans-serif`;
    while (fs > 8 && ctx.measureText(label).width > CW - 20) { fs--; ctx.font = `bold ${fs}px sans-serif`; }
    ctx.fillText(label, CW / 2, CH - 8);
  }
  let playsAfter = null, revAfter = null;
  function loop() {
    if (!cv.isConnected) return;
    if (phase === 'spin' && performance.now() - t0 >= spinMs) {
      phase = 'done';
      applyPlays(playsAfter, revAfter);
      refoot();
    }
    render();
    if (phase !== 'done') requestAnimationFrame(loop);
  }
  if (RA) {
    // déjà ouverte aujourd'hui : on remonte l'état final sans rejouer le défilement
    buildReel(amount);
    openBtn.disabled = true; openBtn.textContent = t('Glacière déjà ouverte');
  }
  openBtn.onclick = async () => {
    if (phase !== 'idle') return;
    openBtn.disabled = true; openBtn.textContent = t('patientez');
    await syncSave();
    const r = await api('/bonus/box', { method: 'POST' });
    if (r.error && r.error !== 'already') {
      msg.textContent = r.error === 'no_save' ? t('Commencez une partie avant d\'ouvrir la glacière.') : t('Erreur serveur, réessayez.');
      openBtn.disabled = false; openBtn.textContent = t('Ouvrir la glacière');
      return;
    }
    if (r.error === 'already') msg.textContent = t('Glacière déjà ouverte aujourd\'hui (autre onglet ?).');
    amount = r.amount;
    playsAfter = r.plays; revAfter = r.rev; if (r.nextIn != null) nextIn = r.nextIn;
    if (r.plays != null) plays = r.plays;
    openBtn.textContent = t('Glacière ouverte');
    buildReel(amount);
    spinMs = SPIN_MS + Math.random() * SPIN_JITTER;
    phase = 'spin'; t0 = performance.now();
  };
  hint.textContent = RA ? t('Vous avez déjà ouvert votre glacière du jour.') : t('De 0 à 5 glaçons roses : la caisse défile et s\'arrête sur votre lot.');
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- init
// Deux boutons côte à côte dans l'onglet « + de parties ».
export function initBonus(container, onStockChange) {
  onStock = onStockChange || null;
  container.innerHTML = `
    <button class="fv-btn fv-bonus-btn" id="bn-tokens"><img src="img/site/token.png" width="18" height="18" alt=""><span>${t('Obtenir des jetons')}</span></button>
    <button class="fv-btn fv-bonus-btn" id="bn-boxes"><img src="img/site/glacon_rose.png" width="20" height="20" alt=""><span>${t('Obtenir plus de glaçons')}</span></button>`;
  container.querySelector('#bn-tokens').onclick = openTokens;
  container.querySelector('#bn-boxes').onclick = openBoxes;
}
