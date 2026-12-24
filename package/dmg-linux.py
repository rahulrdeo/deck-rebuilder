"""Bundles, signs (ad hoc) and packs the app on Linux. Run by build-linux.sh."""
import os, shutil, struct, subprocess, sys
from ds_store import DSStore
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bundle import bundle, ROOT, NAME
LIBDMG = os.environ['LIBDMG']; OUT = f'{ROOT}/out'; STAGE = f'{OUT}/stage'; VER = open(f'{ROOT}/VERSION').read().strip()
run = lambda *a: subprocess.run(a, check=True, stdout=subprocess.DEVNULL)
if os.path.exists(OUT): shutil.rmtree(OUT)
os.makedirs(STAGE)
# declare macOS 15.5 as the SDK (it decides the window style macOS gives the app) and 13.3 as the minimum
exe = f'{ROOT}/native/obj/DeckRebuilder'; b = bytearray(open(exe, 'rb').read())
for i in range(struct.unpack('>I', b[4:8])[0]):
    off = struct.unpack('>I', b[16 + 20 * i:20 + 20 * i])[0]; p = off + 32
    for _ in range(struct.unpack('<I', b[off + 16:off + 20])[0]):
        cmd, size = struct.unpack('<II', b[p:p + 8])
        if cmd == 0x32: b[p + 12:p + 20] = struct.pack('<II', 13 << 16 | 3 << 8, 15 << 16 | 5 << 8)
        p += size
open(exe, 'wb').write(b)
app = bundle(exe, STAGE)
subprocess.run(['rcodesign', 'sign', '--binary-identifier', 'com.deckrebuilder.app', app], check=True, capture_output=True)
# an HFS+ volume with the app, a link to Applications and a tidy window
size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(STAGE) for f in fs)
img = f'{OUT}/volume.img'
with open(img, 'wb') as f: f.truncate((size // (1 << 20) + 12) << 20)
run('mkfs.hfsplus', '-v', NAME, img)
with DSStore.open(f'{STAGE}/.DS_Store', 'w+') as d:
    d['.']['bwsp'] = {'ShowStatusBar': False, 'ShowToolbar': False, 'ShowTabView': False, 'ShowSidebar': False, 'ShowPathbar': False, 'ContainerShowSidebar': False, 'WindowBounds': '{{240, 180}, {560, 340}}'}
    d['.']['icvp'] = {'viewOptionsVersion': 1, 'backgroundType': 1, 'backgroundColorRed': 0.93, 'backgroundColorGreen': 0.94, 'backgroundColorBlue': 0.98, 'gridOffsetX': 0.0, 'gridOffsetY': 0.0, 'gridSpacing': 100.0, 'arrangeBy': 'none', 'showIconPreview': True, 'showItemInfo': False, 'labelOnBottom': True, 'textSize': 13.0, 'iconSize': 112.0, 'scrollPositionX': 0.0, 'scrollPositionY': 0.0}
    d['.']['vSrn'] = ('long', 1); d[f'{NAME}.app']['Iloc'] = (150, 150); d['Applications']['Iloc'] = (410, 150)
h = f'{LIBDMG}/hfs/hfsplus'
run(h, img, 'addall', STAGE); run(h, img, 'symlink', '/Applications', '/Applications')
for d, ds, fs in os.walk(STAGE):
    r = '/' + os.path.relpath(d, STAGE) if d != STAGE else ''
    for x in ds: run(h, img, 'chmod', '40755', f'{r}/{x}')
    for x in fs: run(h, img, 'chmod', '100755' if x == NAME else '100644', f'{r}/{x}')
dmg = f'{OUT}/Deck-Rebuilder-{VER}.dmg'; run(f'{LIBDMG}/dmg/dmg', 'dmg', img, dmg); print(dmg, os.path.getsize(dmg))
