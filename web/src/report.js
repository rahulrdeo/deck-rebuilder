// Conversion report (HTML) and text outline (Markdown)
var PO = (e) => String(e ?? ``).replace(/[&<>"]/g, (e) => ({ '&': `&amp;`, '<': `&lt;`, '>': `&gt;`, '"': `&quot;` })[e]);
export function buildReport({ slides: e, pages: t, opts: n, substitutions: r, uncommonFonts: i, secs: a, size: o, name: s }) {
  let c = { hybrid: `Exact look, editable text`, editable: `Fully editable`, image: `Picture only` },
    l = e
      .map((e, n) => {
        let r = e.stats || {},
          i = [];
        return (
          e.mode === `image` && i.push(`whole slide is a picture`),
          r.keptText && i.push(`${r.keptText} character${r.keptText === 1 ? `` : `s`} kept as artwork (covered, vertical, clipped, or without a usable text code)`),
          e.mode !== `image` && !r.text && i.push(`no editable text found`),
          r.tables && i.push(`${r.tables} native table${r.tables === 1 ? `` : `s`}`),
          e.mode === `editable` && r.shapes > 400 && i.push(`many shapes: check grouping`),
          `<tr><td class="n">${n + 1}${t[n] === n ? `` : ` <small>(page ${t[n] + 1})</small>`}</td><td>${PO(e.title || ``)}</td><td>${c[e.mode] || e.mode}</td><td class="n">${r.text || 0}</td><td class="n">${r.shapes || 0}</td><td class="n">${r.images || 0}</td><td class="n">${r.tables || 0}</td><td>${PO(i.join(`; `))}</td></tr>`
        );
      })
      .join(``),
    u = r.map((e) => `<tr><td>${PO(e.from)}</td><td>${PO(e.to)}</td><td class="n">${(100 * (e.error || 0)).toFixed(1)} %</td></tr>`).join(``),
    d = [
      [`Mode`, c[n.mode]],
      [`Join wrapped lines`, n.reflow],
      [`Use structure tags`, n.useTags],
      [`Restore Office fonts`, n.mapSubstitutes],
      [`Replace missing fonts`, n.replaceMissingFonts],
      [`Detect slide master`, n.detectMaster],
      [`Rebuild tables`, n.detectTables],
      [`Lock line spacing`, n.exactSpacing],
      [`Text inside shapes`, n.textInShapes],
      [`Resolution`, `${n.dpi} dpi`],
    ]
      .map(([e, t]) => `<tr><th>${e}</th><td>${t === !0 ? `on` : t === !1 ? `off` : PO(t)}</td></tr>`)
      .join(``),
    f = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Conversion report</title>
<style>body{font:14px/1.45 system-ui,-apple-system,Segoe UI,Arial,sans-serif;margin:32px auto;max-width:1100px;padding:0 16px;color:#1b1d22;background:#fff}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px}p{margin:4px 0;color:#555}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid #e3e5ea;padding:6px 8px;text-align:left;vertical-align:top}thead th{background:#f4f5f7;font-weight:600}td.n{text-align:right;font-variant-numeric:tabular-nums}table.kv{width:auto}table.kv th{font-weight:500;color:#555;padding-right:24px}</style>

<h1>Conversion report</h1><p>${PO(s)} · ${e.length} slide${e.length === 1 ? `` : `s`} · ${(o / 1048576).toFixed(1)} MB · ${a.toFixed(1)} s · ${new Date().toLocaleString()}</p>
<h2>Fonts</h2>${u ? `<p>These fonts were not installed on the computer that ran the conversion. Each was replaced by the installed standard font whose character widths are closest, with character spacing adjusted towards the original widths.</p><table><thead><tr><th>Font in the PDF</th><th>Used in the deck</th><th>Width difference before spacing</th></tr></thead><tbody>${u}</tbody></table>` : `<p>No fonts needed replacing.</p>`}
${i.length ? `<p>Kept by name, install on the computer that opens the deck: ${PO(i.join(`, `))}.</p>` : ``}
<h2>Slides</h2><table><thead><tr><th>Slide</th><th>Title</th><th>Rebuilt as</th><th>Text boxes</th><th>Shapes</th><th>Pictures</th><th>Tables</th><th>Notes</th></tr></thead><tbody>${l}</tbody></table>
<h2>Settings</h2><table class="kv"><tbody>${d}</tbody></table>
<h2>What a PDF can't give back</h2><p>Animations, transitions, speaker notes, chart data and SmartArt structure are not stored in a PDF. Charts and SmartArt come back as shapes and text.</p>
</body></html>`;
  return new Blob([f], { type: `text/html` });
}
export function buildOutline(e, t) {
  let n = [`# ${t.replace(/\.pptx$/i, ``)}`, ``];
  return (
    e.forEach((e, t) => {
      let r = e.outline,
        i = (r && r.title) || e.title;
      (n.push(`## Slide ${t + 1}${e.page != null && e.page !== t ? ` (PDF page ${e.page + 1})` : ``}${i ? `: ${i.replace(/\s+/g, ` `).trim()}` : ``}`, ``),
        e.mode === `image` ? n.push(`_Picture slide: no text was rebuilt._`, ``) : r && r.lines.length ? n.push(...r.lines, ``) : n.push(`_No text._`, ``));
    }),
    new Blob(
      [
        n
          .join(
            `
`,
          )
          .replace(
            /\n{3,}/g,
            `

`,
          ),
      ],
      { type: `text/markdown` },
    )
  );
}