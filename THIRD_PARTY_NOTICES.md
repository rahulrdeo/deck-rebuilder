# Third-party software

Deck Rebuilder's own code is under the MIT License (see `LICENSE`). It includes or ships with the work below, which stays under its own licence. Full texts are in `licenses/`, and in the app under Help > Acknowledgements.

| Component | Where | Licence |
|---|---|---|
| [PDF.js](https://github.com/mozilla/pdf.js) 6.4.299 | inside `web/src/engine.js`; data files added at build time | Apache 2.0 |
| [core-js](https://github.com/zloirock/core-js) | inside PDF.js | MIT |
| [JSZip](https://github.com/Stuk/jszip) 3.10 | inside `web/src/engine.js` | MIT (chosen from MIT or GPLv3) |
| [pako](https://github.com/nodeca/pako) | inside JSZip | MIT and zlib |
| Foxit and Liberation fonts, Adobe character maps | PDF.js data files | see `licenses/` |
| OpenJPEG, PDFium JBIG2 decoder, qcms | PDF.js data files | see `licenses/` |

## Changes made to PDF.js

`web/src/engine.js` holds a modified copy of PDF.js:

- Drawing never waits for `requestAnimationFrame`, so work continues in a covered window.
- The worker loads its plain-JavaScript image decoders from its own source, not with `import()`.
- The code was minified and reformatted by the build that produced it.
