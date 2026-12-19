// Page de connexion/inscription, sur le modèle des autres portages : un seul
// formulaire à la fois (le compte s'appuie sur la table users partagée).
import { api, esc, me } from '../site.js';
import { t, langLinkHtml, wireLangLinks } from '../tidbar.js';

const root = document.getElementById('login-root');
const PARAMS = new URLSearchParams(location.search);
let mode = PARAMS.get('mode') === 'register' ? 'register' : 'login';

const ERRORS = {
  missing: 'Tous les champs sont requis.',
  bad_credentials: 'Identifiant ou mot de passe incorrect.',
  bad_username: 'Identifiant invalide (3 à 20 caractères : lettres, chiffres, . _ -).',
  bad_email: 'Adresse e-mail invalide.',
  bad_password: 'Mot de passe trop court (8 caractères minimum).',
  exists: 'Cet identifiant ou cet e-mail est déjà utilisé.',
  server: 'Erreur du serveur, réessayez.',
};

function value(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

async function submit() {
  const isReg = mode === 'register';
  const err = document.getElementById('lg-err');
  const btn = document.getElementById('lg-btn');
  err.textContent = '';
  btn.disabled = true;
  const body = { username: value('lg-user'), password: value('lg-pass') };
  if (isReg) body.email = value('lg-mail');
  try {
    const r = await api(isReg ? '/register' : '/login', { method: 'POST', body: JSON.stringify(body) });
    if (r && r.success) { location.href = './'; return; }
    err.textContent = ERRORS[r && r.error] || (isReg ? 'Inscription impossible.' : 'Identifiants invalides.');
  } catch (e) {
    err.textContent = 'Serveur injoignable.';
  }
  btn.disabled = false;
}

function render(profile) {
  if (profile && !profile.error) {
    root.innerHTML = `<div class="fv-panel">
      <h2>Déjà connecté</h2>
      <p>Vous êtes identifié en tant que <b>${esc(profile.login)}</b>.
      Votre progression est enregistrée sur le serveur.</p>
      <p style="margin-top:12px"><a class="fv-btn" href="./">Jouer</a></p>
    </div>`;
    return;
  }

  const isReg = mode === 'register';
  root.innerHTML = `<div class="fv-panel fv-login" id="lg-box">
    <h2>${t(isReg ? 'Inscription' : 'Connexion')}</h2>
    <p>${t(isReg
      ? 'Créez votre compte pour explorer le monde de Fever.'
      : 'Connectez-vous pour retrouver votre partie.')}</p>
    <p style="margin-top:10px"><input class="fv-input" id="lg-user" style="width:230px"
      placeholder="${t('Identifiant')}" autocomplete="username"></p>
    <p style="margin-top:6px"><input class="fv-input" id="lg-pass" type="password" style="width:230px"
      placeholder="${t('Mot de passe')}" autocomplete="${isReg ? 'new-password' : 'current-password'}"></p>
    ${isReg ? `<p style="margin-top:6px"><input class="fv-input" id="lg-mail" type="email" style="width:230px"
      placeholder="${t('Adresse e-mail')}" autocomplete="email"></p>` : ''}
    <p style="margin-top:12px"><button class="fv-btn lg-b" id="lg-btn">${t(isReg ? "S'inscrire" : 'Entrer')}</button></p>
    <p><button class="fv-btn alt lg-b" id="lg-toggle">${t(isReg ? "← J'ai déjà un compte" : 'Créer un compte')}</button></p>
    ${isReg ? '' : `<p><button class="fv-btn alt lg-b" id="lg-help">${t("C'est quoi Fever ?")}</button></p><p class="lg-lang">${langLinkHtml()}</p>`}
    <p class="fv-err" id="lg-err"></p>
  </div>`;

  document.getElementById('lg-btn').onclick = submit;
  const help = document.getElementById('lg-help');
  if (help) help.onclick = () => { location.href = 'aide'; };
  wireLangLinks(root);
  document.getElementById('lg-toggle').onclick = () => {
    mode = isReg ? 'login' : 'register';
    render(null);
  };
  root.querySelectorAll('input').forEach(i => {
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  });
}

me().then(render).catch(() => render(null));
