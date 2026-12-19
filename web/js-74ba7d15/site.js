// Fever — utilitaires site (auth, profil, helpers), même modèle qu'Intrusion.
// Racine du jeu : vide sur fever.kitsune.ovh, '/fever' sur l'ancienne adresse.
const BASE = location.pathname.startsWith('/fever/') ? '/fever' : '';
const API = BASE + '/api';

export async function api(path, opts) {
  if (opts && opts.method && opts.method !== 'GET') mePromise = null;
  const r = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    ...opts,
  });
  if (r.status === 401) return { error: 'not_logged' };
  try { return await r.json(); } catch (e) { return { error: 'server' }; }
}

// /me est demandé par le bandeau et par la page : une seule requête par chargement
let mePromise = null;
export function me(force = false) {
  if (force || mePromise == null) mePromise = api('/me');
  return mePromise;
}

export function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
