// chrome.js — habillage du site Fever (bandeau, navigation, pied de page)
// reconstruit depuis les assets d'origine (www/img). L'entrée « Glaçons »
// (boutique premium d'époque) reste décorative.
import { me, esc, api } from './site.js';
import { buildTidBar, fillTidBar, setTidTokens, t } from './tidbar.js';

// nav d'époque (capture jeux-alternatifs) : Jouer + Ma fiche + Forum ; le forum
// n'existant plus, son entrée est remplacée par l'Aide (icône menu_aide d'origine).
// Histoire/Classement/+ de parties restent les onglets de la colonne de droite.
const NAV = [
  { id: 'jouer', label: 'Jouer', icon: 'menu_glacons.png', href: './' },
  { id: 'fiche', label: 'Ma fiche', icon: 'menu_mafiche.png', href: 'profil' },
  { id: 'aide', label: 'Aide', icon: 'menu_aide.png', href: 'aide' },
];

export function initChrome(current) {
  buildTidBar('fever');               // barre Twinoid, tout en haut de la page
  const head = document.getElementById('fv-head');
  if (head) {
    // les liens sont posés sur le bas de la bannière, comme à l'époque
    head.innerHTML = '<a class="home" href="./" title="Fever"></a>' +
      // badge de jetons, identique à celui des portages Snake et Intrusion : les jetons
      // sont la monnaie commune du compte, pas une ressource du jeu
      '<div id="tokens-badge" hidden>' +
        `<a id="admin-link" href="gestion">${t('Gestion')}</a>` +
      '</div>' +
      '<div class="head-nav">' + NAV.map(n => {
        const icon = `<img src="img/site/${n.icon}" alt="">`;
        if (!n.href) return `<a class="off" title="le forum d'époque n'est plus">${icon}${n.label}</a>`;
        const cls = n.id === current ? ' class="on"' : '';
        return `<a${cls} href="${n.href}">${icon}${t(n.label)}</a>`;
      }).join('') + '</div>';
  }

  // onglets de la colonne de droite (index.html) : libellés traduits en place
  document.querySelectorAll('a[data-tab]').forEach(a => {
    const txt = [...a.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    if (txt) txt.textContent = t(txt.textContent.trim());
  });
  const foot = document.getElementById('fv-foot');
  if (foot) {
    foot.innerHTML = `<p>Fever — ${t('code originel')} <a href="https://motion-twin.com" target="_blank" rel="noopener">Motion Twin</a>` +
      ` — ${t('portage par')} <a href="https://kitsune.ovh/">Kitsune</a><span id="fv-foot-who"></span></p>`;
  }

  fillWho();
}

// état de connexion : jetons et barre du haut (la déconnexion est dans la barre)
async function fillWho() {
  const el = document.getElementById('fv-foot-who');
  if (!el) return;
  const p = await me();
  if (p && !p.error) {
    // La barre de la bannière garde trois entrées (Jouer, Ma fiche, Aide) : les
    // pages d'administration vivent dans le badge de jetons.
    fillTokens(p);
    // (la déconnexion est dans la barre du haut ; plus de lien en pied de page)
    el.innerHTML = '';
    const logout = async (e) => {
      if (e) e.preventDefault();
      await api('/logout', { method: 'POST' });
      location.reload();
    };
    const lg = document.getElementById('fv-logout');
    if (lg) lg.onclick = logout;
    fillTidBar({ login: p.login, tokens: p.tokens, avatar: p.avatar, siteAdmin: !!p.siteAdmin },
      { settingsHref: 'profil', onLogout: logout });
  } else {
    fillTokens(null);
    fillTidBar(null, { loginHref: 'connexion' });
  }
  return p;
}

// Badge de jetons : valeur du compte, plus les pages réservées à l'administrateur.
// Le masquage n'est que cosmétique, les routes /admin/* revérifient l'identité.
export function fillTokens(profile) {
  const badge = document.getElementById('tokens-badge');
  if (!badge) return;
  if (!profile || profile.error || profile.tokens == null) { badge.hidden = true; return; }
  setTidTokens(profile.tokens);       // le compteur vit dans la barre Twinoid
  // le badge ne porte plus que le lien d'administration : admin seulement
  badge.hidden = !profile.admin;
  const a = document.getElementById('admin-link');
  if (a) a.classList.toggle('on', /\/gestion(\.html)?$/.test(location.pathname));
}
