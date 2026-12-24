// The page's only way out: the Mac app's native side when it is there, plain browser features when it is not.
const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native;
export const isNative = !!handler;
const call = (cmd, args = {}) => handler.postMessage({ cmd, ...args });
const CHUNK = 3 * 1024 * 1024; // a multiple of 3, so base64 pieces need no padding in between

function fromBase64(b64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const toBase64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});

export async function info() {
  return isNative ? call('info') : { version: 'preview', powerpoint: false, keynote: false, fonts: null, metrics: null, settings: localStorage.getItem('deck.settings') };
}
export const ready = () => (isNative ? call('ready') : Promise.resolve());
export function saveSettings(json) {
  if (isNative) call('settings', { json }).catch(() => {});
  else try { localStorage.setItem('deck.settings', json); } catch (e) { /* not essential */ }
}
export async function pickFiles() {
  if (isNative) return call('pick');
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.pdf,application/pdf'; i.multiple = true;
    i.onchange = () => ok([...i.files].map((f) => ({ name: f.name, size: f.size, file: f })));
    i.click();
  });
}
export const pickFolder = () => (isNative ? call('folder') : Promise.resolve(null));

export async function readFile(f) {
  if (f.bytes) return f.bytes.slice(0);
  if (f.file) return new Uint8Array(await f.file.arrayBuffer());
  const out = new Uint8Array(f.size);
  for (let at = 0; at < f.size; at += CHUNK) {
    const part = fromBase64(await call('read', { id: f.id, offset: at, length: Math.min(CHUNK, f.size - at) }));
    if (!part.length) throw new Error('the file changed while it was being read');
    out.set(part, at);
  }
  return out;
}

/** Saves a blob. where: 'beside' (next to the PDF), 'folder' or 'ask'. Returns {path, name, folder} or null when cancelled. */
export async function saveBlob(blob, name, { where = 'ask', near = null, folder = null } = {}) {
  if (!isNative) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return { path: null, name, folder: 'Downloads' };
  }
  const t = await call('saveBegin', { name, where, near: near || '', folder: folder || '' });
  if (!t) return null;
  try {
    for (let at = 0; at < blob.size; at += CHUNK) await call('saveWrite', { token: t, data: await toBase64(blob.slice(at, at + CHUNK)) });
    return await call('saveEnd', { token: t });
  } catch (e) {
    call('saveAbort', { token: t }).catch(() => {});
    throw e;
  }
}
export const reveal = (path) => call('reveal', { path });
export const openFile = (path) => call('open', { path });
export const setBusy = (on, fraction = 0) => { if (isNative) call('busy', { on, fraction }).catch(() => {}); };
export const windowDrag = () => { if (isNative) call('drag').catch(() => {}); };
export const windowZoom = () => { if (isNative) call('zoom').catch(() => {}); };

// pdf.js data files travel as one script, loaded only when a PDF needs one of them
let assets = null;
export function dataFile(name) {
  assets ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'pdfdata.js';
    s.onload = () => ok(window.__pdfdata || {});
    s.onerror = () => { assets = null; no(new Error('pdfdata.js could not be loaded')); };
    document.head.appendChild(s);
  });
  return assets.then((a) => (a[name] ? fromBase64(a[name]) : null));
}
