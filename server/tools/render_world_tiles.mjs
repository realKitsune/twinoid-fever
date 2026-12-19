// Découpe un archipel entier en tuiles, une bonne fois pour toutes.
//
//   source .chromedeps/env.sh
//   node tools/render_world_tiles.mjs [wid]        # 0 = monde 1 (Gonkrogme)
//
// Le rendu se fait dans un Chromium headless avec le moteur du jeu : chaque île
// est dessinée comme en partie. L'archipel fait 100 îles de côté, soit 25 600 px
// à pleine définition — impossible en une seule image. On procède donc rangée par
// rangée, et chaque rangée est découpée en tuiles de 256 px à quatre définitions
// (256, 128, 64 et 32 px par île). La page d'administration ne charge ensuite que
// les tuiles qu'elle affiche.
//
// Sortie : fever/img/site/maps/w<wid>/<px>/<tx>_<ty>.png  +  index.json
import puppeteer from 'puppeteer';
import pg from 'pg';
import fs from 'fs';
import path from 'path';

const WID = parseInt(process.argv[2] || '0');
const OUT = `${decodeURIComponent(new URL('../../web', import.meta.url).pathname)}/img/site/maps/w${WID}`;
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgresql://postgres:CHANGE_ME@localhost:5432/kitsune' });

const s = await pool.query('SELECT token FROM mt_sessions WHERE uid=0 ORDER BY expires DESC LIMIT 1');
if (s.rowCount === 0) {
  console.error('aucune session administrateur ouverte : connectez-vous à Fever avec le compte admin.');
  process.exit(1);
}

const b = await puppeteer.launch({
  protocolTimeout: 3600000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--ignore-certificate-errors',
    '--host-resolver-rules=MAP fever.kitsune.ovh 127.0.0.1'],
});
const p = await b.newPage();
p.on('console', m => { if (m.type() === 'error') console.error('  [page]', m.text().slice(0, 160)); });
p.on('pageerror', e => console.error('  [page]', String(e).slice(0, 200)));
await p.setCookie({ name: 'mt_token', value: s.rows[0].token, domain: 'fever.kitsune.ovh', path: '/' });
await p.goto('https://fever.kitsune.ovh/admin', { waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 2500));

console.log(`découpage de l'archipel n°${WID + 1}…`);
const info = await p.evaluate(async (wid) => {
  const base = './js-' + (document.querySelector('script[type=module][src*="pages/admin"]')
    ?.src.match(/js-([0-9a-f]+)/)?.[1] || '');
  const { createTiler } = await import(`${base}/pages/worldmap.js`);
  window.__tiler = await createTiler(wid, window.FEVER_V || '');
  const t = window.__tiler;
  return { size: t.size, levels: t.levels, tile: t.tile, counts: t.counts };
}, WID);

const total = info.counts.reduce((n, c) => n + c.nb * c.rows, 0);
console.log(`monde ${info.size} × ${info.size} îles — ${total} tuiles à produire`);

fs.rmSync(OUT, { recursive: true, force: true });
for (const px of info.levels) fs.mkdirSync(path.join(OUT, String(px)), { recursive: true });

let ecrites = 0, octets = 0;
const t0 = Date.now();
for (let y = 0; y < info.size; y++) {
  const lot = await p.evaluate((row) => window.__tiler.renderRow(row), y);
  for (const t of lot) {
    const buf = Buffer.from(t.png, 'base64');
    fs.writeFileSync(path.join(OUT, String(t.px), `${t.tx}_${t.ty}.png`), buf);
    ecrites++; octets += buf.length;
  }
  if (y % 5 === 4 || y === info.size - 1) {
    const pc = Math.round((y + 1) / info.size * 100);
    const reste = Math.round((Date.now() - t0) / (y + 1) * (info.size - y - 1) / 1000);
    console.log(`  rangée ${y + 1} / ${info.size} (${pc} %) — ${ecrites} tuiles,`
      + ` ${Math.round(octets / 1048576)} Mo — encore ~${reste} s`);
  }
}

// Empreinte du découpage : elle sert de version aux URL des tuiles. Elle ne change
// qu'ici, à un nouveau rendu — publier le site ne fait donc pas retélécharger les
// 13 000 tuiles, alors que les rerendre les remplace bien derrière le cache.
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({
  wid: WID, size: info.size, tile: info.tile, levels: info.levels,
  tiles: ecrites, bytes: octets, stamp: Date.now(),
}));
console.log(`écrit : ${OUT} — ${ecrites} tuiles, ${Math.round(octets / 1048576)} Mo,`
  + ` ${((Date.now() - t0) / 1000 / 60).toFixed(1)} min`);
await b.close();
await pool.end();
