#!/usr/bin/env python3
"""Publication du client Fever avec contournement du cache CDN.

Même principe que intrusion-server/bust_cache.py : Cloudflare met en cache les
.js/.png ~4 h, donc on publie sous des URL versionnées par chemin.

    js/            sources (servent aussi aux tests Node)
    js-<version>/  copie publiée, référencée par index.html
    css/fever-<version>.css

Les données gfx/ sont chargées par fetch/Image : versionnées par query string
via window.FEVER_V, injecté dans index.html.

Usage :
    python3 bust_cache.py            publie une nouvelle version
    python3 bust_cache.py --check    affiche la version calculée
    python3 bust_cache.py --clean    supprime les copies publiées obsolètes
"""
import hashlib, os, re, shutil, sys

SITE = os.environ.get('WEB_ROOT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
HTML = ['index.html', 'aide.html', 'connexion.html', 'profil.html', 'classement.html',
        'gestion.html', 'developpement.html']


def walk_files(root, exts):
    out = []
    for base, _, files in os.walk(root):
        out += [os.path.join(base, f) for f in files if f.endswith(exts)]
    return sorted(out)


def compute_version():
    h = hashlib.sha1()
    paths = walk_files(os.path.join(SITE, 'js'), ('.js',))
    paths += [os.path.join(SITE, f) for f in HTML]
    paths += [os.path.join(SITE, 'css', 'fever.css')]
    paths += walk_files(os.path.join(SITE, 'gfx'), ('.json', '.png'))
    for p in paths:
        if not os.path.exists(p):
            continue
        with open(p, 'rb') as fh:
            data = fh.read()
        # neutralise les références de version pour que le hash soit stable
        data = re.sub(rb'js-[0-9a-f]{8}/', b'js/', data)
        data = re.sub(rb'fever-[0-9a-f]{8}\.css', b'fever.css', data)
        data = re.sub(rb"FEVER_V='[^']*'", b"FEVER_V=''", data)
        h.update(os.path.relpath(p, SITE).encode())
        h.update(data)
    return h.hexdigest()[:8]


def clean(keep=None):
    removed = []
    for name in os.listdir(SITE):
        if re.fullmatch(r'js-[0-9a-f]{8}', name) and name != keep:
            shutil.rmtree(os.path.join(SITE, name))
            removed.append(name)
    cssdir = os.path.join(SITE, 'css')
    if os.path.isdir(cssdir):
        for name in os.listdir(cssdir):
            m = re.fullmatch(r'fever-([0-9a-f]{8})\.css', name)
            if m and (keep is None or m.group(1) != keep.replace('js-', '')):
                os.remove(os.path.join(cssdir, name))
                removed.append('css/' + name)
    return removed


V = compute_version()
if '--check' in sys.argv:
    print(V)
    sys.exit(0)
if '--clean' in sys.argv:
    print('supprimé :', ', '.join(clean()) or '(rien)')
    sys.exit(0)

jsdir = f'js-{V}'
dst = os.path.join(SITE, jsdir)

if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(os.path.join(SITE, 'js'), dst)

shutil.copyfile(os.path.join(SITE, 'css', 'fever.css'),
                os.path.join(SITE, 'css', f'fever-{V}.css'))

changed = []
for name in HTML:
    p = os.path.join(SITE, name)
    if not os.path.exists(p):
        continue
    s = open(p, encoding='utf-8').read()
    orig = s
    s = re.sub(r'(src=")(?:js|js-[0-9a-f]{8})/', rf'\1{jsdir}/', s)
    s = re.sub(r"(from\s+'\./)(?:js|js-[0-9a-f]{8})/", rf"\1{jsdir}/", s)
    s = re.sub(r'css/(?:fever|fever-[0-9a-f]{8})\.css', f'css/fever-{V}.css', s)
    s = re.sub(r"FEVER_V='[^']*'", f"FEVER_V='?v={V}'", s)
    if s != orig:
        open(p, 'w', encoding='utf-8').write(s)
        changed.append(name)

removed = clean(keep=jsdir)

print('version publiée :', V)
print('dossier         :', jsdir)
print('pages réécrites :', ', '.join(changed) or '(aucune)')
if removed:
    print('anciennes copies supprimées :', ', '.join(removed))
