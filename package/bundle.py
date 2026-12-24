"""Puts "Deck Rebuilder.app" together from the compiled host and the built page (standard library only).
Usage: bundle.py <executable> <output folder>"""
import os, shutil, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); NAME = 'Deck Rebuilder'

def bundle(exe, out):
    ver = open(f'{ROOT}/VERSION').read().strip()
    app = f'{out}/{NAME}.app'; con = f'{app}/Contents'; res = f'{con}/Resources'
    if os.path.exists(app): shutil.rmtree(app)
    os.makedirs(f'{con}/MacOS'); shutil.copytree(f'{ROOT}/web/dist', f'{res}/app')
    with open(f'{ROOT}/package/Info.plist', encoding='utf-8') as f: plist = f.read()
    with open(f'{con}/Info.plist', 'w', encoding='utf-8') as f: f.write(plist.replace('@VERSION@', ver))
    with open(f'{con}/PkgInfo', 'w') as f: f.write('APPL????')
    shutil.copy(f'{ROOT}/package/AppIcon.icns', res)
    text = ['Deck Rebuilder\n\n' + open(f'{ROOT}/LICENSE', encoding='utf-8').read(), '\nIt includes the work below, each under its own licence.\n']
    for f in sorted(os.listdir(f'{ROOT}/licenses')):
        text.append(f'\n{"=" * 70}\n{f[:-4]}\n{"=" * 70}\n' + open(f'{ROOT}/licenses/{f}', encoding='utf-8', errors='replace').read())
    with open(f'{res}/Acknowledgements.txt', 'w', encoding='utf-8') as f: f.write('\n'.join(text))
    shutil.copy(exe, f'{con}/MacOS/{NAME}')
    for d, ds, fs in os.walk(app):
        for x in ds: os.chmod(os.path.join(d, x), 0o755)
        for x in fs: os.chmod(os.path.join(d, x), 0o755 if d.endswith('/MacOS') else 0o644)
    return app

if __name__ == '__main__': print(bundle(sys.argv[1], sys.argv[2]))
