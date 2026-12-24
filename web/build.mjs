import { build } from 'esbuild';
import fs from 'fs';
fs.rmSync('dist', { recursive: true, force: true }); fs.mkdirSync('dist');
// Plain-JavaScript picture decoders for WebKit versions that cannot run pdf.js's WebAssembly ones (they use
// relaxed SIMD). Added to the worker's source: a worker of a local page may not load further scripts.
const parts = ['openjpeg_nowasm_fallback.js', 'jbig2_nowasm_fallback.js'].map((f) => {
  const t = fs.readFileSync(`node_modules/pdfjs-dist/wasm/${f}`, 'utf8').replace('import.meta.url', '""').replace(/export default (\w+);/, 'return $1;');
  if (/import\.meta|\bexport default/.test(t)) throw new Error('unexpected module code in ' + f);
  return `${JSON.stringify(f)}:()=>{${t}\n}`;
});
fs.writeFileSync('src/fallbacks.txt', `\nself.__fallbacks={${parts.join(',\n')}};`);
await build({ entryPoints: ['src/app.js'], bundle: true, format: 'iife', minify: true, target: 'safari16.4', outfile: 'dist/app.js', loader: { '.pdf': 'binary', '.txt': 'text' }, define: { 'import.meta.url': 'document.baseURI' }, logLevel: 'error', legalComments: 'none', charset: 'utf8' });
for (const f of ['index.html', 'app.css']) fs.copyFileSync(`src/${f}`, `dist/${f}`);
const P = 'node_modules/pdfjs-dist', out = {};
for (const [d, ok] of [['cmaps', /\.bcmap$/], ['standard_fonts', /\.(pfb|ttf)$/], ['wasm', /^(openjpeg|jbig2|qcms_bg)\.wasm$/]]) for (const f of fs.readdirSync(`${P}/${d}`)) if (ok.test(f)) out[f] = fs.readFileSync(`${P}/${d}/${f}`).toString('base64');
fs.writeFileSync('dist/pdfdata.js', `window.__pdfdata=${JSON.stringify(out)};`);
for (const f of fs.readdirSync('dist')) console.log(f, fs.statSync(`dist/${f}`).size);
