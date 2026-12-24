# Deck Rebuilder

Turns PDF slides back into PowerPoint decks you can edit. A small native Mac app: PDFs are read and rebuilt on your Mac, and the app makes no network connections.

![Deck Rebuilder with a sample deck](docs/screenshot.png)

## Install

1. Download the `.dmg` from [Releases](../../releases/latest).
2. Open it and drag Deck Rebuilder onto Applications.
3. The first time you open it, macOS says it can't verify the app, because it isn't signed with a paid Apple Developer ID. Go to System Settings > Privacy & Security and choose **Open Anyway**.

It needs macOS 13.3 or later and is built for Apple Silicon and Intel.

## What it does

- **Three ways to rebuild**
  - *Exact look*: the artwork becomes the slide background and the text stays editable.
  - *Fully editable*: text, shapes, pictures and tables become PowerPoint objects. Repeated logos and footers go to the slide master.
  - *Pictures*: one picture per slide.
- **Several PDFs at once**, each saved next to its PDF, in a folder you choose, or where you say each time.
- **Slide by slide control**: choose which slides to include and how each one is rebuilt, and see what will be editable before converting.
- **Font matching**: a font your Mac doesn't have becomes the closest one it does, with spacing adjusted to keep the line breaks.
- **Extra exports**: a conversion report, a text outline (Markdown) and slide images.

## What a PDF can't give back

Animations, transitions, speaker notes, chart data and SmartArt structure aren't stored in a PDF. Charts and SmartArt come back as shapes and text. Scanned pages without a text layer stay pictures.

## Build it

On a Mac with the Xcode command line tools, Node 20 or later and Python 3:

```sh
./build-mac.sh
```

The `.dmg` lands in `out/`. `build-linux.sh` cross-builds the same app on Linux; the tools it needs are listed at the top of the file.

To sign with your own Developer ID, set `SIGN_ID` before running `build-mac.sh`.

## Test it

The tests run the app's page in WebKitGTK on Linux with the Mac side emulated, and save real files:

```sh
pip install reportlab pikepdf pillow
python3 tests/make_pdfs.py
tests/run.sh tests/test_app.py
```

## How it is put together

| Folder | What is in it |
|---|---|
| `native/` | The Mac host in Objective-C: window, menus, files, fonts |
| `web/src/app.js`, `index.html`, `app.css` | The interface |
| `web/src/bridge.js` | Messages between the page and the Mac host |
| `web/src/engine.js` | The converter, together with PDF.js and JSZip |
| `package/` | Icon, Info.plist and packaging |
| `tests/` | Test host, generated test PDFs and the end-to-end test |

`engine.js` was recovered from a production build, so its local names are short and unhelpful. The logic is complete, and giving it readable names again is a good first contribution.

## Licence

[MIT](LICENSE). It includes PDF.js (Apache 2.0) and other open-source work listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

PowerPoint is a trademark of Microsoft. This project is not affiliated with Microsoft.
