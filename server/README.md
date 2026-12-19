# Fever — portage JS du jeu Flash de Motion Twin

- **Client** (statique) : `web/` → https://fever.kitsune.ovh/
- **Serveur** (Node + PostgreSQL) : `server/`, port **5001** (127.0.0.1)
- **Source d'origine** (Haxe/AS3, 110 mini-jeux) : `<sources Flash>/Fever_flash/`
  (`clients/games/*.hx`, socle `clients/com/`, enveloppe `clients/run/src/`)

Les trois jeux du site partagent la base `kitsune`, la table `users` (comptes), la
table `mt_sessions` (cookie `mt_token` sur `.kitsune.ovh`) et les jetons
(`users.tokens`). Fever n'a **aucune sauvegarde navigateur** : un compte est obligatoire,
la partie (`_DataGame`) vit dans `mt_fever_saves` (jsonb, révision anti-écrasement).

## 1. Prérequis

| Composant | Version testée | Rôle |
|---|---|---|
| Debian | 13 | hôte |
| Node.js | 20.x | serveur API (`server.js`, ES modules) |
| PostgreSQL | 17 | base `kitsune` |
| Apache 2.4 | + `mod_proxy`, `mod_proxy_http`, `mod_rewrite`, `mod_headers`, `mod_ssl` | sert le client, proxifie `/api/` |
| Certificat TLS | Let's Encrypt | HTTPS obligatoire (cookie `Secure`) |
| Python 3 + Pillow | 3.13 / 12 | `bust_cache.py`, outillage d'assets |
| Java + JPEXS ffdec | `~/tools/jre`, `~/tools/ffdec/ffdec.jar` | **uniquement** pour régénérer les atlas depuis les SWF |

Paquets npm : `express`, `pg`, `bcryptjs`. `node_modules` est un lien symbolique vers
`twinoid-intrusion/server/node_modules` (mêmes dépendances) : sur une machine
neuve, faire `npm install express pg bcryptjs` ici ou recréer le lien.

## 2. Base de données

```bash
sudo -u postgres createdb kitsune
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/schema.sql   # rejouable, commun aux 3 jeux
```

`schema.sql` : `users`, `users_uid_seq`, `mt_sessions`, `mt_fever_sessions` (ancien
cookie), `mt_fever_players` (score du classement, recharge quotidienne), `mt_fever_saves`
(la partie), `mt_fever_daily_bonus` / `mt_fever_daily_box` (page « + de parties »),
`mt_fever_anomalies`. Ces tables sont aussi créées au démarrage si absentes.
Conventions des comptes : login en minuscules, mot de passe comparé en majuscules,
bcrypt ; `uid 0` = administration.

## 3. Serveur

```bash
cd server/
npm install            # ou ln -s ../intrusion-server/node_modules node_modules
cp ../snake-server/.env.example .env   # puis DATABASE_URL
./start.sh             # nohup PORT=5001 node server.js ; log : logs/fever-server.log
```

| Variable | Défaut | Rôle |
|---|---|---|
| `DATABASE_URL` | — (obligatoire) | connexion Postgres |
| `PORT` | 5001 | port d'écoute (127.0.0.1) |
| `COOKIE_DOMAIN` | `.kitsune.ovh` | domaine du cookie `mt_token` |
| `MAIL_SMTP_*` | vides | mails d'inscription (optionnel) |

Redémarrage : tuer le `node server.js` dont le cwd est `fever-server`
(`pkill -f` tue aussi son propre shell, préférer la recherche par `/proc/<pid>/cwd`),
puis `./start.sh` (refuse de relancer si déjà lancé).

## 4. Serveur web (Apache / nginx)

Voir les modèles prêts à adapter dans [`deploy/`](../deploy/) et la section « Serveur web » du README principal.

## 5. Publication du client (IMPORTANT)

Cloudflare cache js/css/png ~4 h. Après toute modification de `js/` ou `css/fever.css` :

```bash
python3 server/bust_cache.py
```

(`js/` → `js-<hash>/`, `css/fever.css` → `css/fever-<hash>.css`, pages réécrites).
Les atlas (`gfx/atlas_*.png/json`) et la carte du monde sont chargés avec `?v=<hash>` :
une republication suffit après un rebuild d'atlas.

## 6. Assets (optionnel — déjà construits dans `gfx/`)

Le client est **piloté par les bibliothèques des SWF** : `tools/build_assets.py`
(dans `Fever_flash/tools/`) aplatit les clips, exporte les rendus via ffdec et décrit
chaque clip dans `gfx/atlas_<nom>.json` (frames, labels, enfants nommés, masques,
couches). Un atlas par paquet de mini-jeux (`games…games13`, `white`, `hiko`, `com`,
`feverx`, `world`).

```bash
cd <sources Flash>/Fever_flash/tools
python3 build_assets.py hiko --roots Car,CarBg,CarFighter,… --out hiko --zoom 1 \
    --nostrip '^(?!(c2|sub|cursor|path|road|skin|_w[1-4])$)' --freeze-ids 79 --force
```

Options importantes : `--roots` (fermeture des symboles exportés), `--zoom`,
`--nostrip <regex>` (noms cosmétiques laissés aplatis), `--freeze` / `--freeze-ids`
(sous-clips animés gelés à leur 1ʳᵉ image). **Purger `render_<swf>[_zN]/` avant un
rebuild** : le cache de rendu n'est jamais régénéré sinon. Données des mini-jeux :
`js/odsdata.js` (liste des 100 jeux), `js/worlddata.js`.

Tuiles de la carte du monde (`img/site/maps/`, déjà générées) : `node tools/render_world_tiles.mjs [wid]`
(rendu dans un Chromium headless : `npm install puppeteer` au préalable).

## 7. Sauvegarde / restauration

- Archive : `tar -czf fever_AAAAMMJJ.tar.gz --exclude=node_modules -C <racine du site>/ fever -C ~ fever-server`
- Base : `pg_dump kitsune -t users -t mt_sessions -t 'mt_fever_*' > fever.sql`
- Restauration : recopier `client/` et `server/`, `npm install`, `.env`, `psql -f`,
  `bust_cache.py`, `start.sh`.
