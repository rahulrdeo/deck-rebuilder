"""End-to-end test of the app's page in WebKit, with the Mac host emulated (host.py) and real files saved.
Run: python3 tests/make_pdfs.py && tests/run.sh tests/test_app.py"""
import os, re, shutil, sys, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from host import *
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + '/out'; C = HERE + '/corpus/'
SAMPLE = ROOT + '/web/src/sample.pdf'
shutil.rmtree(OUT, ignore_errors=True)
bad = []
def check(name, ok, detail=''):
    print('ok  ' if ok else 'FAIL', name, detail if not ok else '')
    if not ok: bad.append(name)
def use(host):
    global h; h = host
job = lambda t=120: (h.spin(.3), h.until(lambda: not h.js('!!DR.state.job'), t))
opened = lambda: h.until(lambda: h.js("!!(DR.state.cur&&DR.state.cur.pages&&DR.state.pdf&&DR.state.cur.pages.every(p=>p.info||p.failed))"), 90)
add = lambda *p: h.js("DR.addFiles(%s)" % json.dumps([h.add(x if x[0] == '/' else C + x) for x in p]))
T = lambda i: h.js(f"document.getElementById('{i}').innerText")
mode = lambda m: h.js(f"document.querySelector('input[name=mode][value={m}]').click()")
slides = lambda f: [n for n in zipfile.ZipFile(f).namelist() if re.match(r'ppt/slides/slide\d+\.xml', n)]
text = lambda f, n=1: re.findall(r'<a:t>([^<]*)', zipfile.ZipFile(f).read(f'ppt/slides/slide{n}.xml').decode())

use(Host(OUT, fonts=['Arial', 'Times New Roman', 'Courier New', 'Calibri']))
add('special.pdf'); opened(); mode('editable'); h.js("DR.command('convert')"); job()
z = zipfile.ZipFile(OUT + '/special.pptx')
check('text without embedded character maps', '日本語のスライド' in text(OUT + '/special.pptx'), text(OUT + '/special.pptx'))
check('JPEG 2000 picture', any('media' in n for n in z.namelist()))
add('corrupt.pdf'); h.spin(2); check('broken PDF is explained', "couldn't be opened" in T('bad'))
add('locked.pdf'); h.spin(2); check('asks for a password', 'password' in T('lock'))
pw = lambda p: h.js(f"document.getElementById('pw').value='{p}';document.getElementById('lock').requestSubmit()")
pw('nope'); h.spin(2); check('wrong password', "didn't open" in T('lock-msg'))
pw('open123'); opened(); check('right password', T('sub').startswith('1 slide'), T('sub'))

add(SAMPLE); opened()
h.js("(r=>{r.value='2-3, 5';r.oninput()})(document.getElementById('range'))"); check('slide range', T('go') == 'Convert 3 slides', T('go'))
h.fail_beside = True; h.js("DR.command('convert')"); job(); h.fail_beside = False
check('read-only folder falls back to asking', len(slides(OUT + '/sample.pptx')) == 3)
h.js("DR.command('convert')"); job(); check('never overwrites', os.path.exists(OUT + '/sample 2.pptx'))
for k in ('report', 'outline', 'images'): h.js(f"(m=>{{m.value='{k}';m.onchange()}})(document.getElementById('res-more'))"); h.spin(1); job()
check('report', 'charset="utf-8"' in open(OUT + '/sample 2 - conversion report.html', encoding='utf-8').read(200))
check('outline', '## Slide 1' in open(OUT + '/sample 2 - outline.md', encoding='utf-8').read())
check('slide images', len(zipfile.ZipFile(OUT + '/sample 2 - slides.zip').namelist()) == 3)
h.js("DR.command('convertAll')"); h.spin(.1); h.js("document.getElementById('cancel').click()"); job(); check('cancel', 'Stopped' in T('err'), T('err'))
h.js("(m=>{m.value='folder';m.onchange()})(document.getElementById('where'))"); h.spin(.4)
h.js("DR.command('convertAll')"); job(240); check('all PDFs into a chosen folder', len(os.listdir(OUT + '/chosen')) == 3, os.listdir(OUT + '/chosen'))
check('settings are saved', json.loads(h.settings)['mode'] == 'editable')
check('nothing blocked or failed in the page', not [e for e in json.loads(h.js('JSON.stringify(__err)')) if 'font' not in e], h.js('JSON.stringify(__err)')[:500])

use(Host(OUT + '/covered', covered=True)); add(SAMPLE); opened(); mode('hybrid'); h.js("DR.command('convert')"); job()
check('works while the window is covered', len(slides(OUT + '/covered/sample.pptx')) == 7)
print(f'{len(bad)} failed' if bad else 'all passed'); sys.stdout.flush(); os._exit(1 if bad else 0)
