import { openPdf, closePdf, getPdfjs, convertDocument, inspectPage, JSZip, host, pause } from './engine.js';
import { buildReport, buildOutline } from './report.js';
import * as nat from './bridge.js';
import samplePdf from './sample.pdf';
import fallbacks from './fallbacks.txt';

const $ = (id) => document.getElementById(id);
const DEFAULTS = { reflow: true, useTags: true, mapSubstitutes: true, replaceMissingFonts: true, detectMaster: true, detectTables: true, textInShapes: true, exactSpacing: true };
const MODE_NOTE = {
  hybrid: 'Artwork becomes the slide background and every text box stays editable. Closest to the original.',
  editable: 'Text, shapes, pictures and tables become PowerPoint objects. Repeated logos and footers go to the slide master.',
  image: 'One picture per slide. Looks identical, nothing can be edited.',
};
const MODE_SHORT = { hybrid: 'Exact look', editable: 'Editable', image: 'Picture' };
const S = { mode: 'hybrid', dpi: 150, where: 'beside', folder: null, outlines: true, size: 250, opts: { ...DEFAULTS } };
const st = { docs: [], cur: null, pdf: null, gen: 0, run: 0, optGen: 0, focus: -1, job: null, powerpoint: false, keynote: false };
let uid = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtBytes = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const baseName = (n) => (n || 'deck').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'deck';

// ------------------------------------------------------------------ settings
function loadSettings(json) {
  let v = null;
  try { v = JSON.parse(json || 'null'); } catch (e) { /* damaged settings: start from the defaults */ }
  if (!v || typeof v !== 'object') return;
  if (MODE_NOTE[v.mode]) S.mode = v.mode;
  if ([110, 150, 220, 300].includes(v.dpi)) S.dpi = v.dpi;
  if (['beside', 'folder', 'ask'].includes(v.where)) S.where = v.where;
  if (v.folder && typeof v.folder.path === 'string') S.folder = v.folder;
  if (S.where === 'folder' && !S.folder) S.where = 'beside';
  if (typeof v.outlines === 'boolean') S.outlines = v.outlines;
  if (v.size >= 150 && v.size <= 420) S.size = v.size;
  for (const k of Object.keys(DEFAULTS)) if (v.opts && typeof v.opts[k] === 'boolean') S.opts[k] = v.opts[k];
}
const persist = () => nat.saveSettings(JSON.stringify(S));
function showSettings() {
  document.querySelector(`input[name=mode][value=${S.mode}]`).checked = true;
  $('m-note').textContent = MODE_NOTE[S.mode];
  $('dpi').value = String(S.dpi);
  const chosen = $('where').querySelector('[value=folder]');
  chosen.textContent = S.folder ? `“${S.folder.name}” folder` : 'Choose a folder…';
  let other = $('where').querySelector('[value=other]');
  if (S.folder && !other) $('where').insertAdjacentHTML('beforeend', '<option value="other">Choose another folder…</option>');
  $('where').value = S.where;
  for (const i of document.querySelectorAll('[data-o]')) i.checked = S.opts[i.dataset.o];
  const changed = Object.keys(DEFAULTS).filter((k) => S.opts[k] !== DEFAULTS[k]).length + (S.dpi !== 150 ? 1 : 0);
  $('opts-n').textContent = changed ? `${changed} changed` : '';
  $('ov').setAttribute('aria-pressed', String(S.outlines));
  document.body.classList.toggle('no-ov', !S.outlines);
  $('size').value = S.size; $('grid').style.setProperty('--w', `${S.size}px`);
  for (const c of ['s', 'p', 'b']) $('legend').querySelector(`.${c}`).hidden = S.mode !== 'editable';
  $('legend').hidden = S.mode === 'image';
}
const engineOpts = (mode) => ({ mode: mode || S.mode, dpi: S.dpi, ...S.opts });

// ------------------------------------------------------------------ list of PDFs
function addFiles(files) {
  const fresh = [];
  for (const f of files || []) {
    if (!/\.pdf$/i.test(f.name)) continue;
    const same = f.path && st.docs.find((d) => d.src.path === f.path);
    if (same) { fresh.push(same); continue; }
    const d = { key: ++uid, name: f.name, src: f, state: 'new', pages: null, count: 0, selected: null, modes: {}, facts: null, result: null, error: null, password: undefined, thumb: null };
    st.docs.push(d); fresh.push(d);
  }
  if (!fresh.length) { if (files && files.length) showError('Those files are not PDFs. Add .pdf files exported from your slides.'); return; }
  drawDocs();
  if (!st.job || !st.cur) select(fresh[0]); else drawAction();
  fillThumbs();
}
async function choose() { addFiles(await nat.pickFiles()); }

function drawDocs() {
  const ul = $('docs');
  ul.textContent = '';
  for (const d of st.docs) {
    const li = document.createElement('li');
    li.className = 'doc';
    if (d === st.cur) li.setAttribute('aria-current', 'true');
    li.innerHTML = '<button class="open" type="button"></button><span class="th"></span><span class="tx"><p class="nm"></p><p class="st"></p></span><button class="rm" type="button"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="m2 2 6 6M8 2 2 8"/></svg></button>';
    li.querySelector('.open').setAttribute('aria-label', `Show ${d.name}`);
    li.querySelector('.open').onclick = () => select(d);
    li.querySelector('.rm').setAttribute('aria-label', `Remove ${d.name} from the list`);
    li.querySelector('.rm').onclick = () => remove(d);
    li.querySelector('.nm').textContent = baseName(d.name); li.title = d.src.path || d.name;
    if (d.thumb) { const im = new Image(); im.src = d.thumb; im.alt = ''; li.querySelector('.th').append(im); }
    d.li = li; ul.append(li); drawDocState(d);
  }
}
function drawDocState(d) {
  if (!d.li) return;
  const p = d.li.querySelector('.st'), busy = st.job && st.job.docs.includes(d);
  p.className = 'st';
  if (st.job && st.job.now === d) p.textContent = `Converting, ${Math.round(100 * st.job.part)}%`;
  else if (busy && !st.job.done.has(d)) p.textContent = 'Waiting';
  else if (d.state === 'locked') p.textContent = 'Needs a password';
  else if (d.error) { p.textContent = d.state === 'bad' ? 'Not a readable PDF' : 'Conversion failed'; p.classList.add('bad'); }
  else if (d.result) { p.textContent = 'Converted'; p.classList.add('ok'); }
  else p.textContent = d.count ? plural(d.count, 'slide') : 'Reading…';
  d.li.querySelector('.rm').hidden = !!busy;
}
function remove(d) {
  if (st.job && st.job.docs.includes(d)) return;
  const i = st.docs.indexOf(d);
  if (i < 0) return;
  st.docs.splice(i, 1);
  for (const p of d.pages || []) if (p.url) URL.revokeObjectURL(p.url);
  if (d === st.cur) { st.cur = null; select(st.docs[Math.min(i, st.docs.length - 1)] || null); }
  drawDocs(); drawAction();
}
// first-slide pictures and page counts for the files that have not been opened yet
let filling = false;
async function fillThumbs() {
  if (filling) return;
  filling = true;
  try {
    for (;;) {
      await quiet();
      const d = st.docs.find((x) => !x.count && x.state === 'new' && x !== st.cur);
      if (!d) break;
      let pdf = null;
      try {
        pdf = await openPdf(await nat.readFile(d.src));
        d.count = pdf.numPages; d.thumb = d.thumb || (await turn(async () => thumb(await pdf.getPage(1), 120))).url;
      } catch (e) { markOpenError(d, e); }
      await closePdf(pdf);
      if (st.docs.includes(d)) drawDocs();
    }
  } finally { filling = false; }
}
function markOpenError(d, e) {
  if (e && e.name === 'PasswordException') { d.state = 'locked'; return; }
  d.state = 'bad'; d.error = `${e && e.message ? e.message : e}`;
}

// ------------------------------------------------------------------ showing one PDF
const quiet = async () => { while (st.job) await sleep(120); };
// Pages are drawn and read strictly one at a time: two jobs on the same page mix their drawings
let lastTurn = Promise.resolve();
function turn(work) {
  const mine = lastTurn.then(work);
  lastTurn = mine.then(() => {}, () => {});
  return mine;
}
function show(what) {
  for (const id of ['empty', 'lock', 'bad', 'grid', 'focus']) $(id).hidden = id !== what;
  $('pick').hidden = what !== 'grid';
  $('tools').hidden = !(what === 'grid' || what === 'focus');
  $('nav').hidden = $('back').hidden = $('g-slide').hidden = what !== 'focus';
  $('size-w').hidden = what !== 'grid';
}
async function select(d) {
  if (d && d === st.cur) { if (st.focus >= 0) closeFocus(); return; }
  const gen = ++st.gen;
  st.cur = d; st.focus = -1;
  $('grid').textContent = '';
  const old = st.pdf; st.pdf = null;
  closePdf(old);
  drawDocs(); drawAction(); drawTitle(); drawFacts();
  if (!d) { show('empty'); return; }
  if (d.state === 'bad') { showBad(d); return; }
  if (d.state === 'locked' && d.password === undefined) { askPassword(d); return; }
  let pdf;
  try { pdf = await openPdf(await nat.readFile(d.src), d.password); } catch (e) {
    if (gen !== st.gen) return;
    markOpenError(d, e); drawDocState(d);
    if (d.state === 'locked') { const again = d.password !== undefined; d.password = undefined; askPassword(d, again); } else showBad(d);
    return;
  }
  if (gen !== st.gen) { closePdf(pdf); return; }
  st.pdf = pdf; d.state = 'open'; d.count = pdf.numPages;
  if (!d.pages) { d.pages = Array.from({ length: d.count }, () => ({ url: null, info: null, ratio: 0 })); d.selected = new Set(d.pages.keys()); }
  try { if (!d.facts) d.facts = await readFacts(pdf); } catch (e) { d.facts = []; }
  if (gen !== st.gen) return;
  drawGrid(d); show('grid'); drawDocState(d); drawTitle(); drawFacts(); drawAction();
  scan();
}
function showBad(d) {
  $('bad-msg').textContent = `“${d.name}” isn't a complete PDF (${(d.error || 'unknown error').replace(/\.$/, '')}). Export it again and add the new file.`;
  show('bad');
}
function askPassword(d, again) {
  $('lock-msg').textContent = again ? "That password didn't open it. Try again." : 'Enter the password that opens it. It is used only to read the slides and is not stored.';
  $('pw').value = ''; show('lock'); $('pw').focus();
}
function drawTitle() {
  const d = st.cur;
  $('ttl').textContent = d ? baseName(d.name) : 'Deck Rebuilder';
  $('sub').textContent = !d || !d.count ? '' : st.focus >= 0 ? `Slide ${st.focus + 1} of ${d.count}` : `${plural(d.count, 'slide')}${d.src.size ? `, ${fmtBytes(d.src.size)}` : ''}`;
}
const RATIOS = [[16 / 9, '16:9'], [4 / 3, '4:3'], [16 / 10, '16:10'], [1, '1:1'], [9 / 16, '9:16'], [297 / 210, 'A4 landscape'], [210 / 297, 'A4 portrait'], [11 / 8.5, 'Letter landscape'], [8.5 / 11, 'Letter portrait']];
async function readFacts(pdf) {
  const page = await pdf.getPage(1), v = page.getViewport({ scale: 1 });
  const inch = (x) => (x / 72).toFixed(2).replace(/\.?0+$/, '');
  const r = RATIOS.find(([a]) => Math.abs(v.width / v.height - a) < 0.01);
  let made = '', tagged = false;
  try { const m = await pdf.getMetadata(); made = [...new Set([m?.info?.Creator, m?.info?.Producer].filter(Boolean))].join(', ').replace(/®/g, ''); } catch (e) { /* optional */ }
  try { tagged = !!(await pdf.getMarkInfo())?.Marked; } catch (e) { /* optional */ }
  if (!tagged) try { const t = await page.getStructTree(); tagged = !!(t && t.children && t.children.length); } catch (e) { /* optional */ }
  return [['Slide size', `${inch(v.width)} × ${inch(v.height)} in${r ? ` (${r[1]})` : ''}`], ['Made with', made || 'Not stated'], ['Structure', tagged ? 'Tagged: titles and lists are marked' : 'Not tagged: read from the layout']];
}
function fillFacts(dl, rows) {
  dl.textContent = '';
  for (const [k, v] of rows) { const w = document.createElement('div'); w.innerHTML = '<dt></dt><dd></dd>'; w.firstChild.textContent = k; w.lastChild.textContent = v; dl.append(w); }
}
function drawFacts() { const f = st.cur && st.cur.facts; $('g-facts').hidden = !(f && f.length); fillFacts($('facts'), f || []); }

// ---- grid
const modeOf = (d, i) => d.modes[i] || S.mode;
const infoKey = (d, i) => `${st.optGen}|${modeOf(d, i)}`;
function drawGrid(d) {
  const ol = $('grid');
  ol.textContent = '';
  d.pages.forEach((p, i) => {
    const li = document.createElement('li');
    li.className = 'card';
    li.innerHTML = '<button class="fr wait" type="button"><svg class="ov" preserveAspectRatio="none" aria-hidden="true"></svg></button><div class="c"><input type="checkbox"><span class="n"></span><span class="t"></span><span class="m"></span></div>';
    const fr = li.querySelector('.fr');
    fr.setAttribute('aria-label', `Look at slide ${i + 1}`);
    fr.style.aspectRatio = p.ratio || d.pages[0].ratio || '16 / 9';
    fr.onclick = () => openFocus(i);
    const c = li.querySelector('input');
    c.setAttribute('aria-label', `Include slide ${i + 1}`);
    c.onchange = () => { if (c.checked) d.selected.add(i); else d.selected.delete(i); drawPick(true); };
    li.querySelector('.n').textContent = i + 1;
    p.li = li; ol.append(li);
    if (p.url) putImage(p);
    drawCard(d, i);
  });
  drawPick(true);
}
function putImage(p) {
  const fr = p.li.querySelector('.fr');
  let im = fr.querySelector('img');
  if (!im) { im = new Image(); im.alt = ''; fr.prepend(im); }
  im.src = p.url; fr.classList.remove('wait'); fr.style.aspectRatio = p.ratio;
}
function drawCard(d, i) {
  const p = d.pages[i];
  if (!p.li) return;
  const t = p.failed ? 'Could not read this page' : !p.info ? '' : p.info.titleText || p.info.firstText || (p.info.pictures.length ? 'Picture' : 'No text');
  p.li.querySelector('.t').textContent = t; p.li.querySelector('.t').title = t;
  p.li.querySelector('.m').textContent = d.modes[i] ? MODE_SHORT[d.modes[i]] : '';
  if (p.info) overlay(p.li.querySelector('.ov'), p.info, modeOf(d, i), false);
}
function drawPick(writeRange) {
  const d = st.cur;
  if (!d || !d.pages) return;
  d.pages.forEach((p, i) => { const on = d.selected.has(i); if (p.li) { p.li.classList.toggle('off', !on); p.li.querySelector('input').checked = on; } });
  $('pick-n').textContent = d.selected.size === d.count ? 'All slides included' : `${d.selected.size} of ${d.count} slides included`;
  if (writeRange) $('range').value = d.selected.size === d.count ? '' : compact([...d.selected].sort((a, b) => a - b));
  if (st.focus >= 0) $('sl-inc').checked = d.selected.has(st.focus);
  drawAction();
}
function compact(l) {
  const out = [];
  for (let i = 0; i < l.length; i++) { let j = i; while (l[j + 1] === l[j] + 1) j++; out.push(j > i ? `${l[i] + 1}-${l[j] + 1}` : `${l[i] + 1}`); i = j; }
  return out.join(', ');
}
function parseRange(text, n) {
  const set = new Set();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:[-–](\d+)?)?$/.exec(part);
    if (!m) return null;
    let a = +m[1], b = m[2] ? +m[2] : a;
    if (a > b) [a, b] = [b, a];
    for (let k = Math.max(1, a); k <= Math.min(n, b); k++) set.add(k - 1);
  }
  return set;
}
// pictures first, then what each slide contains; stops when another PDF is shown or a setting changes
async function scan() {
  const gen = st.gen, run = ++st.run, d = st.cur, pdf = st.pdf;
  const stale = () => gen !== st.gen || run !== st.run || !pdf;
  if (!d || !pdf) return;
  for (let i = 0; i < d.pages.length; i++) {
    const p = d.pages[i];
    if (p.failed || (p.url && p.info && p.info.key === infoKey(d, i))) continue;
    await quiet(); if (stale()) return;
    try {
      const page = await pdf.getPage(i + 1);
      if (!p.url) {
        const t = await turn(() => (stale() || p.url ? null : thumb(page, 440)));
        if (!t) { i--; continue; }
        if (stale()) { URL.revokeObjectURL(t.url); return; }
        p.url = t.url; p.ratio = t.ratio; putImage(p);
        if (i === 0 && !d.thumb) { d.thumb = t.url; drawDocs(); }
      }
      await quiet(); if (stale()) return;
      const key = infoKey(d, i), info = await turn(() => (stale() ? null : inspectPage(getPdfjs(), page, engineOpts(modeOf(d, i)))));
      if (stale() || !info) return;
      info.key = key; p.info = info;
    } catch (e) { if (stale()) return; p.failed = true; p.li.querySelector('.fr').classList.remove('wait'); }
    drawCard(d, i);
    await pause();
  }
}
async function thumb(page, px) {
  const v1 = page.getViewport({ scale: 1 });
  const v = page.getViewport({ scale: (px * Math.min(2, devicePixelRatio || 1)) / Math.max(v1.width, v1.height) });
  const c = document.createElement('canvas');
  c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
  await page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v, background: '#ffffff', intent: 'print' }).promise;
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
  c.width = c.height = 0;
  return { url: URL.createObjectURL(blob), ratio: v1.width / v1.height };
}
const SVG = 'http://www.w3.org/2000/svg';
function overlay(svg, info, mode, handles) {
  svg.setAttribute('viewBox', `0 0 ${info.width} ${info.height}`); svg.textContent = '';
  if (mode === 'image') return;
  const add = (b, cls) => {
    if (!b) return;
    const r = document.createElementNS(SVG, 'rect');
    const at = { x: b[0], y: b[1], width: Math.max(1, b[2] - b[0]), height: Math.max(1, b[3] - b[1]), class: cls };
    for (const k in at) r.setAttribute(k, at[k]);
    svg.append(r);
  };
  if (mode === 'editable') { info.shapes.forEach((b) => add(b, 's')); info.pictures.forEach((b) => add(b, 'p')); info.tables.forEach((b) => add(b, 'b')); }
  info.text.forEach((b) => add(b, 'x'));
  add(info.title, 't');
  if (handles && info.title) {
    const [x0, y0, x1, y1] = info.title, s = info.width / 260;
    for (const x of [x0, (x0 + x1) / 2, x1]) for (const y of [y0, (y0 + y1) / 2, y1]) if (x !== (x0 + x1) / 2 || y !== (y0 + y1) / 2) add([x - s, y - s, x + s, y + s], 'h');
  }
}

// ---- one slide, large
let drawing = null, wanted = 0;
async function openFocus(i) {
  const d = st.cur;
  if (!d || !st.pdf || i < 0 || i >= d.count) return;
  const from = st.focus, token = ++wanted;
  st.focus = i;
  if (from < 0) { st.scroll = $('board').scrollTop; show('focus'); $('back').focus({ preventScroll: true }); }
  drawTitle(); drawSlidePanel();
  $('prev').disabled = i === 0; $('next').disabled = i === d.count - 1;
  $('cv-ov').textContent = '';
  const page = await st.pdf.getPage(i + 1);
  if (token !== wanted || st.focus !== i) return;
  const v1 = page.getViewport({ scale: 1 }), box = $('focus').getBoundingClientRect();
  const k = Math.max(0.05, Math.min((box.width - 52) / v1.width, (box.height - 52) / v1.height));
  $('big').style.width = `${v1.width * k}px`; $('big').style.height = `${v1.height * k}px`;
  if (drawing) { drawing.cancel(); try { await drawing.promise; } catch (e) { /* replaced */ } }
  if (token !== wanted) return;
  await turn(async () => {
    if (token !== wanted) return;
    const v = page.getViewport({ scale: k * Math.min(2, devicePixelRatio || 1) }), c = $('cv');
    c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
    const task = page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v, background: '#ffffff', intent: 'print' });
    drawing = task;
    try { await task.promise; } catch (e) { if (e?.name !== 'RenderingCancelledException') console.error(e); } finally { if (drawing === task) drawing = null; }
  });
  if (token !== wanted) return;
  const p = d.pages[i];
  if (!p.info || p.info.key !== infoKey(d, i)) {
    await quiet(); if (token !== wanted) return;
    try {
      const key = infoKey(d, i), info = await turn(() => (token !== wanted ? null : inspectPage(getPdfjs(), page, engineOpts(modeOf(d, i)))));
      if (token !== wanted || !info) return;
      info.key = key; p.info = info; drawCard(d, i);
    } catch (e) { return; }
  }
  overlay($('cv-ov'), p.info, modeOf(d, i), true);
  drawSlidePanel();
}
function drawSlidePanel() {
  const d = st.cur, i = st.focus;
  if (i < 0) return;
  $('sl-h').textContent = `Slide ${i + 1}`;
  $('sl-mode').value = d.modes[i] || ''; $('sl-inc').checked = d.selected.has(i);
  const n = d.pages[i].info, m = modeOf(d, i);
  if (!n || n.key !== infoKey(d, i)) { fillFacts($('sl-facts'), []); return; }
  const rows = [['Title', n.titleText || 'None found']];
  if (m === 'image') rows.push(['Editable', 'Nothing: the slide is one picture']);
  else {
    rows.push(['Text boxes', String(n.text.length + (n.title ? 1 : 0))]);
    if (m === 'editable') rows.push(['Shapes', n.tooManyVectors ? 'Kept as one picture: very detailed artwork' : String(n.shapes.length)], ['Pictures', String(n.pictures.length)], ['Tables', String(n.tables.length)]);
    if (n.links) rows.push(['Links', String(n.links)]);
    if (n.keptText) rows.push(['Not editable', `${plural(n.keptText, 'character')} (covered, vertical, clipped or without a usable text code)`]);
  }
  fillFacts($('sl-facts'), rows);
}
function closeFocus() {
  const i = st.focus;
  if (i < 0) return;
  st.focus = -1; wanted++;
  if (drawing) drawing.cancel();
  show('grid'); drawTitle();
  $('board').scrollTop = st.scroll || 0;
  const li = st.cur.pages[i].li;
  li.scrollIntoView({ block: 'nearest' }); li.querySelector('.fr').focus({ preventScroll: true });
}

// ------------------------------------------------------------------ converting
function showError(t) { $('err').textContent = t || ''; $('err').hidden = !t; }
function drawAction() {
  const d = st.cur, job = st.job;
  $('run').hidden = !job;
  $('go').hidden = $('go-all').hidden = !!job;
  $('res').hidden = !!job || !(d && d.result);
  if (job) return;
  const n = d && d.selected ? d.selected.size : 0;
  $('go').disabled = !d || !d.pages || !n;
  $('go').textContent = !d || !d.pages || n === d.count ? 'Convert' : `Convert ${plural(n, 'slide')}`;
  $('go').classList.toggle('primary', !(d && d.result));
  if (d && d.result) $('go').textContent = 'Convert again';
  const open = st.docs.filter(convertible);
  $('go-all').hidden = open.length < 2 || open.every((x) => x.result); $('go-all').textContent = `Convert all ${open.length} PDFs`;
  if (d && d.result) drawResult(d);
}
const convertible = (d) => d.state !== 'bad' && !(d.state === 'locked') && !(d.selected && !d.selected.size);
function drawResult(d) {
  const r = d.result;
  $('res-t').textContent = `Saved “${r.name}” in ${r.folder}`;
  $('res-n').textContent = r.note;
  $('res-open').hidden = $('res-show').hidden = !r.path;
  $('res-open').textContent = st.powerpoint ? 'Open in PowerPoint' : st.keynote ? 'Open in Keynote' : 'Open';
}
function resultNote({ slides, substitutions = [], uncommonFonts = [] }) {
  const t = { text: 0, shapes: 0, tables: 0, images: 0, kept: 0 };
  for (const s of slides) { for (const k of ['text', 'shapes', 'tables', 'images']) t[k] += s.stats[k] || 0; if (s.stats.keptText) t.kept++; }
  const parts = [t.text && plural(t.text, 'text box').replace('boxs', 'boxes'), t.shapes && plural(t.shapes, 'shape'), t.images && plural(t.images, 'picture'), t.tables && plural(t.tables, 'table')].filter(Boolean);
  const more = (l, n) => `${l.slice(0, n).join(', ')}${l.length > n ? ` and ${l.length - n} more` : ''}`;
  let out = parts.length ? `${more(parts, 4)}.` : 'Every slide is a picture.';
  if (t.kept) out += ` Some text on ${plural(t.kept, 'slide')} stays a picture; the report says which.`;
  if (substitutions.length) out += ` Replaced fonts this Mac doesn't have: ${more(substitutions.map((x) => `${x.from} → ${x.to}`), 3)}.`;
  if (uncommonFonts.length) out += ` Uses ${more(uncommonFonts, 4)}. Other computers need ${uncommonFonts.length === 1 ? 'this font' : 'these fonts'} to show it the same way.`;
  return out;
}
function progress(frac, msg) {
  const j = st.job;
  if (!j) return;
  j.part = Math.max(0, Math.min(1, frac));
  const all = (j.done.size + j.part) / j.docs.length;
  $('run-bar').style.width = `${(100 * all).toFixed(1)}%`;
  $('run-msg').textContent = j.docs.length > 1 ? `${j.done.size + 1} of ${j.docs.length}: ${msg}` : msg;
  drawDocState(j.now);
  const pct = Math.floor(100 * all);
  if (pct !== j.pct) { j.pct = pct; nat.setBusy(true, all); }
}
async function convert(docs) {
  if (st.job || !docs.length) return;
  showError(null);
  const job = st.job = { docs, now: docs[0], done: new Set(), part: 0, pct: -1, abort: new AbortController() };
  $('cancel').disabled = false;
  drawAction(); docs.forEach(drawDocState);
  const failed = [];
  try {
    await lastTurn; // a slide that is being read finishes first; new ones wait for the conversion
    for (const d of docs) {
      job.now = d;
      progress(0, 'Opening the PDF');
      try {
        await convertOne(d, job);
      } catch (e) {
        if (e?.name === 'AbortError') throw e;
        console.error(e);
        if (e && e.name === 'PasswordException') { d.state = 'locked'; failed.push(`“${d.name}” needs a password. Select it and enter the password first.`); } else { d.error = e?.message || String(e); failed.push(`“${d.name}” could not be converted (${d.error}). Try Pictures, or a lower picture quality.`); }
      }
      job.done.add(d); job.part = 0;
    }
  } catch (e) {
    if (e?.name === 'AbortError') failed.push(docs.length > 1 && job.done.size ? `Stopped. ${plural(job.done.size, 'deck')} already saved.` : 'Stopped. Nothing was saved.');
    else failed.push(`Conversion stopped: ${e?.message || e}`);
  }
  st.job = null;
  nat.setBusy(false);
  drawDocs(); drawAction();
  showError(failed.slice(0, 3).join(' '));
}
async function convertOne(d, job) {
  const signal = job.abort.signal, t0 = performance.now();
  const stop = () => { if (signal.aborted) throw new DOMException('Stopped', 'AbortError'); };
  const pdf = await openPdf(await nat.readFile(d.src), d.password);
  try {
    stop();
    d.count = pdf.numPages; d.error = null;
    const opts = { ...engineOpts(), signal };
    const pages = d.selected && d.selected.size < d.count ? [...d.selected].sort((a, b) => a - b) : null;
    if (pages) opts.pages = pages;
    opts.pageModes = Array.from({ length: d.count }, (_, i) => d.modes[i] || null);
    const res = await convertDocument(getPdfjs(), pdf, opts, (p) => {
      if (p.phase === 'analyze') progress(0.85 * ((p.page - 1) / p.total), `Rebuilding slide ${p.page} of ${p.total}`);
      else if (p.phase === 'write') progress(0.85 + 0.08 * (p.page / p.total), `Writing slide ${p.page} of ${p.total}`);
      else if (p.phase === 'zip') progress(0.93 + 0.04 * (p.fraction || 0), 'Packing the deck');
    });
    stop();
    progress(0.97, 'Saving');
    const saved = await save(res.blob, `${baseName(d.name)}.pptx`, d);
    if (!saved) throw new DOMException('Stopped', 'AbortError');
    const list = pages || [...Array(d.count).keys()];
    d.result = {
      ...saved, pages: list, dpi: opts.dpi, note: resultNote(res), outline: buildOutline(res.slides, saved.name),
      report: buildReport({ slides: res.slides, pages: list, opts, substitutions: res.substitutions || [], uncommonFonts: res.uncommonFonts || [], secs: (performance.now() - t0) / 1000, size: res.blob.size, name: saved.name }),
    };
  } finally { await closePdf(pdf); }
}
async function save(blob, name, d) {
  const where = S.where === 'beside' && !d.src.path ? 'ask' : S.where;
  const at = { where, near: d.src.id, folder: S.folder && S.folder.path };
  try { return await nat.saveBlob(blob, name, at); } catch (e) {
    if (where === 'ask') throw e;
    return nat.saveBlob(blob, name, { ...at, where: 'ask' }); // read-only or refused folder: let the person choose
  }
}
async function exportMore(kind) {
  const d = st.cur, r = d && d.result;
  if (!r || st.job) return;
  const base = r.name.replace(/\.pptx$/i, '');
  const put = async (blob, name) => { const s = await nat.saveBlob(blob, name, { where: 'ask', near: d.src.id }); if (s && s.path) nat.reveal(s.path); };
  try {
    if (kind === 'report') await put(r.report, `${base} - conversion report.html`);
    if (kind === 'outline') await put(r.outline, `${base} - outline.md`);
    if (kind === 'images') {
      const job = st.job = { docs: [d], now: d, done: new Set(), part: 0, pct: -1, abort: new AbortController() };
      $('cancel').disabled = false; drawAction();
      let blob = null;
      const pdf = await openPdf(await nat.readFile(d.src), d.password);
      try {
        const zip = new JSZip(), w = String(r.pages.length).length;
        for (let k = 0; k < r.pages.length; k++) {
          if (job.abort.signal.aborted) return;
          progress(k / r.pages.length, `Drawing slide ${k + 1} of ${r.pages.length}`);
          const page = await pdf.getPage(r.pages[k] + 1), v1 = page.getViewport({ scale: 1 });
          const v = page.getViewport({ scale: Math.min(r.dpi / 72, Math.sqrt(16e6 / (v1.width * v1.height))) });
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(v.width)); c.height = Math.max(1, Math.round(v.height));
          await page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v, background: '#ffffff', intent: 'print' }).promise;
          const png = await new Promise((ok) => c.toBlob(ok, 'image/png'));
          c.width = c.height = 0;
          if (!png) throw new Error(`slide ${k + 1} could not be drawn`);
          zip.file(`slide-${String(k + 1).padStart(w, '0')}.png`, png);
        }
        blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      } finally { st.job = null; nat.setBusy(false); closePdf(pdf); drawDocs(); drawAction(); }
      if (blob) await put(blob, `${base} - slides.zip`);
    }
  } catch (e) { console.error(e); showError(`That could not be saved: ${e?.message || e}`); }
}

// ------------------------------------------------------------------ events
let rereadT = 0;
const reread = () => { clearTimeout(rereadT); rereadT = setTimeout(() => { if (st.focus >= 0) openFocus(st.focus); scan(); }, 200); };
for (const r of document.querySelectorAll('input[name=mode]')) r.onchange = () => {
  S.mode = r.value; persist(); showSettings();
  if (st.cur && st.cur.pages) st.cur.pages.forEach((p, i) => drawCard(st.cur, i));
  reread();
};
for (const i of document.querySelectorAll('[data-o]')) i.onchange = () => {
  S.opts[i.dataset.o] = i.checked; persist(); showSettings();
  if (['reflow', 'useTags', 'detectTables', 'mapSubstitutes'].includes(i.dataset.o)) { st.optGen++; reread(); }
};
$('dpi').onchange = () => { S.dpi = +$('dpi').value; persist(); showSettings(); };
$('where').onchange = async () => {
  const v = $('where').value;
  if (v === 'other' || (v === 'folder' && !S.folder)) {
    const f = await nat.pickFolder().catch(() => null);
    if (f) { S.folder = f; S.where = 'folder'; }
  } else S.where = v;
  persist(); showSettings();
};
$('reset').onclick = () => { S.opts = { ...DEFAULTS }; S.dpi = 150; st.optGen++; persist(); showSettings(); setAll(true); reread(); };
$('range').oninput = () => {
  const d = st.cur; if (!d || !d.pages) return;
  const t = $('range').value.trim(), set = t ? parseRange(t, d.count) : new Set(d.pages.keys());
  $('range').setAttribute('aria-invalid', String(!set));
  if (set) { d.selected = set; drawPick(false); }
};
const setAll = (on) => { const d = st.cur; if (d && d.pages) { d.selected = new Set(on ? d.pages.keys() : []); drawPick(true); } };
$('all').onclick = () => setAll(true); $('none').onclick = () => setAll(false);
const toggleOutlines = () => { S.outlines = !S.outlines; persist(); showSettings(); };
$('ov').onclick = toggleOutlines;
$('size').oninput = () => { S.size = +$('size').value; $('grid').style.setProperty('--w', `${S.size}px`); };
$('size').onchange = persist;
const bigger = (k) => { S.size = Math.max(150, Math.min(420, S.size + k * 40)); persist(); showSettings(); };
$('back').onclick = closeFocus; $('prev').onclick = () => openFocus(st.focus - 1); $('next').onclick = () => openFocus(st.focus + 1);
$('sl-inc').onchange = () => { const d = st.cur; if ($('sl-inc').checked) d.selected.add(st.focus); else d.selected.delete(st.focus); drawPick(true); };
$('sl-mode').onchange = () => {
  const d = st.cur, v = $('sl-mode').value;
  if (v) d.modes[st.focus] = v; else delete d.modes[st.focus];
  drawCard(d, st.focus); openFocus(st.focus);
};
$('add').onclick = $('choose').onclick = choose;
$('sample').onclick = () => addFiles([{ name: 'Quarterly Business Review (sample).pdf', size: samplePdf.length, bytes: samplePdf }]);
$('bad-rm').onclick = () => remove(st.cur);
$('lock').onsubmit = (e) => { e.preventDefault(); const d = st.cur; if (!d || !$('pw').value) return; d.password = $('pw').value; st.cur = null; select(d); };
$('go').onclick = () => { if (st.cur && !$('go').disabled) convert([st.cur]); };
const convertAll = () => { const l = st.docs.filter(convertible); if (l.length) convert(l); };
$('go-all').onclick = convertAll;
$('cancel').onclick = () => { if (st.job) { st.job.abort.abort(); $('cancel').disabled = true; $('run-msg').textContent = 'Stopping'; } };
const act = (f) => async () => { const r = st.cur && st.cur.result; if (!r || !r.path) return; try { await f(r.path); } catch (e) { showError(`${e?.message || e}`); } };
$('res-open').onclick = act(nat.openFile); $('res-show').onclick = act(nat.reveal);
$('res-more').onchange = () => { const v = $('res-more').value; $('res-more').value = ''; exportMore(v); };

addEventListener('keydown', (e) => {
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !/^(checkbox|radio)$/.test(e.target.type);
  if (typing || e.metaKey || e.ctrlKey || e.altKey || st.focus < 0) return;
  if (e.key === 'Escape') closeFocus();
  else if (e.target.type === 'radio') return;
  else if (e.key === 'ArrowLeft') openFocus(st.focus - 1);
  else if (e.key === 'ArrowRight') openFocus(st.focus + 1);
  else return;
  e.preventDefault();
});
let rsz = 0;
addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => { if (st.focus >= 0) openFocus(st.focus); }, 120); });
addEventListener('contextmenu', (e) => { if (!e.target.closest('input[type=text],input[type=password],dd')) e.preventDefault(); });
// the top strip moves the window, as a title bar does
addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !e.target.closest('[data-drag]') || e.target.closest('button,input,select,label')) return;
  if (e.detail === 2) nat.windowZoom(); else nat.windowDrag();
});
// dropping: the Mac app takes the drop itself (so it knows where the file lives); this is the browser way
if (!nat.isNative) {
  addEventListener('dragover', (e) => { e.preventDefault(); $('veil').hidden = false; });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('veil').hidden = true; });
  addEventListener('drop', (e) => { e.preventDefault(); $('veil').hidden = true; addFiles([...e.dataTransfer.files].map((f) => ({ name: f.name, size: f.size, file: f }))); });
}

// ------------------------------------------------------------------ called by the Mac app
const commands = {
  convert: () => $('go').onclick(), convertAll: () => { if (!st.job) convertAll(); }, reveal: () => $('res-show').onclick(), outlines: toggleOutlines,
  bigger: () => bigger(1), smaller: () => bigger(-1), add: choose, selectAll: () => setAll(true), remove: () => { if (st.cur) remove(st.cur); },
};
window.DR = { addFiles, command: (c) => { if (commands[c]) commands[c](); }, drag: (on) => { $('veil').hidden = !on; }, full: (on) => document.body.classList.toggle('full', on), state: st, settings: S };

(async () => {
  document.body.classList.add(nat.isNative ? 'mac' : 'plain');
  host.data = nat.dataFile; host.workerExtra = fallbacks;
  let i = {};
  try { i = await nat.info(); } catch (e) { console.error(e); }
  loadSettings(i.settings);
  if (i.fonts && i.fonts.length) host.fonts = new Set(i.fonts);
  if (i.metrics) host.metrics = i.metrics;
  st.powerpoint = !!i.powerpoint; st.keynote = !!i.keynote;
  showSettings(); show('empty'); drawAction();
  await nat.ready();
})();
