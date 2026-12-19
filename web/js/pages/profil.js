// Ma fiche : profil du joueur (score, monde, exploration, objets) depuis /me
// et le détail de la sauvegarde depuis /load. Icônes d'époque : img/site/help
// (aide) et img/site/items (objets découpés d'inter.png).
import { api, esc, me } from '../site.js';
import { t, LANG } from '../tidbar.js';

const root = document.getElementById('profil-root');

// noms d'objets, dans l'ordre de l'enum _Item (Lang.ITEM_NAMES)
const ITEM_NAMES = [
  'Cocktail', 'Grimoire', 'Chaussures', 'Miroir', 'Trèfle', 'Poupée vaudou', 'Masque vaudou',
  'Baguette', 'Lunettes', 'Radar', 'Prisme', 'FeverX', 'Parapluie', 'Dé',
  'Moulin à vent', 'Glace chimique', 'Sablier', 'ChromaX', 'Bague magique', 'Fourchette enchantée', "Fil d'ariane",
  'Rune Ini', 'Rune Sed', 'Rune Aarg', 'Rune Olh', 'Rune Al', 'Rune Laf', 'Rune Hep',
];
const ARCHIPELS = ['Gonkrogme', 'Sultura', 'Baniflok', 'Grizantol', 'Marshoukrev', 'Dishigan', 'Lakulite', 'Koleporsh', 'Murumuru', 'Frisantheme', 'Zulebi'];

// carte de stat : icône (zone à hauteur fixe pour l'alignement) + valeur + libellé
function card(icon, val, label, w = 24) {
  return `<div class="fv-scard">
    <span class="ic"><img src="img/site/help/${icon}" height="${w}" alt=""></span>
    <b>${val}</b><span>${label}</span>
  </div>`;
}

async function render() {
  const p = await me();
  if (!p || p.error) {
    root.innerHTML = `<div class="fv-panel">
      <h2>${t('Ma fiche')}</h2>
      <p>${t('Connectez-vous pour consulter votre fiche et enregistrer votre progression sur le serveur.')}</p>
      <p style="margin-top:12px"><a class="fv-btn" href="connexion">${t('Connexion')}</a></p>
    </div>`;
    return;
  }

  const st = p.stats;
  if (!st) {
    root.innerHTML = `<div class="fv-panel">
      <div class="fv-fiche-head">
        <img src="img/site/help/pousty.png" width="48" height="48" alt="">
        <div><h2>${esc(p.login)}</h2>
        <p>${t("Aucune partie enregistrée pour l'instant : la fiche se remplit dès que vous jouez connecté.")}</p></div>
      </div>
      <p style="margin-top:12px;text-align:center"><a class="fv-btn" href="./">${t('Jouer')}</a></p></div>`;
    return;
  }

  const monde = ARCHIPELS[st.wid % ARCHIPELS.length] || '?';
  let html = `<div class="fv-panel fv-fiche">
    <div class="fv-fiche-head">
      <img src="img/site/help/pousty.png" width="56" height="56" alt="">
      <div>
        <h2>${esc(p.login)}</h2>
        <p class="fv-fiche-sub"><img src="img/site/help/portail.png" height="16" alt="">
          ${t('Archipel de')} <b>${esc(monde)}</b> (${t('n°')}${st.wid + 1})</p>
      </div>
      <div class="fv-fiche-score">
        <b>${st.score}</b><span>${t('points')}</span>
        <em>${p.rank ? t('classé #') + p.rank : t('non classé')}</em>
      </div>
    </div>

    <h3 class="fv-fiche-t">${t('Exploration')}</h3>
    <div class="fv-statgrid">
      ${card('ile_visitee.png', st.isl_visited, t('îles visitées'))}
      ${card('ile_liberee.png', st.isl_done, t('îles libérées'))}
      ${card('monstre.png', st.frags, t('monstres vaincus'))}
      ${card('statue.png', st.statues, t('statues'), 28)}
    </div>

    <h3 class="fv-fiche-t">${t('Trésors')}</h3>
    <div class="fv-statgrid">
      ${card('coffre.png', st.chests || 0, t('coffres ouverts'))}
      ${card('coeur_q1.png', st.hearts, t('quarts de cœur'), 22)}
      ${card('cartouche.png', st.carts, t('cartouches'))}
    </div>`;

  if (p.saveDate) {
    const d = new Date(p.saveDate);
    html += `<p class="fv-fiche-save">${t('Dernière sauvegarde :')} ${d.toLocaleString(LANG === 'en' ? 'en-GB' : 'fr-FR')}</p>`;
  }
  html += '</div>';

  // détail de l'inventaire depuis la sauvegarde
  const l = await api('/load');
  if (l && l.data) {
    const d = l.data;
    html += `<div class="fv-panel fv-fiche"><h2>${t('Inventaire')}</h2>
      <div class="fv-statgrid">
        ${card('glacon_rose.png', d._plays || 0, t('glaçons roses'), 22)}
        ${card('glacon_bleu.png', d._dailyPlays || 0, t('glaçons du jour'), 22)}
        ${card('rainbow.png', d._rainbows || 0, t('arcs-en-ciel'), 16)}
        ${card('cle.png', (d._inv && d._inv._key) || 0, t('clés'))}
      </div>`;
    const items = (d._items || []).slice().sort((a, b) => a - b);
    html += `<h3 class="fv-fiche-t"><img src="img/site/help/sac.png" height="18" alt=""> ${t('Objets')} (${items.length})</h3>`;
    html += items.length
      ? `<div class="fv-itemgrid">${items.map(i => ITEM_NAMES[i] == null ? '' :
          `<div class="fv-item" title="${esc(t(ITEM_NAMES[i]))}">
            <img src="img/site/items/i${i}.png" width="32" height="32" alt="">
            <span>${esc(t(ITEM_NAMES[i]))}</span>
          </div>`).join('')}</div>`
      : `<p>${t("Aucun objet pour l'instant — explorez les îles !")}</p>`;
    // (le bouton « Abandonner la partie » a été retiré : la remise à zéro reste
    // possible côté serveur via /reset, mais n'est plus proposée aux joueurs)
    html += '</div>';
  }
  root.innerHTML = html;
}

render().catch(e => {
  root.innerHTML = `<div class="fv-panel"><p>${t('Erreur de chargement.')}</p></div>`;
  throw e;
});
