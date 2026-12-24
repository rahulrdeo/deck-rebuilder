#!/bin/bash
# Builds the app and its .dmg on a Mac. Needs the Xcode command line tools, Node 20+ and Python 3.
set -euo pipefail; cd "$(dirname "$0")"
V=$(cat VERSION); mkdir -p native/obj out/stage
(cd web && npm ci --silent && node build.mjs)
# declares the macOS 15.5 SDK, whichever Xcode is used: it decides the window style macOS gives the app
clang -arch arm64 -arch x86_64 -mmacosx-version-min=13.3 -Wl,-platform_version,macos,13.3,15.5 \
  -fobjc-arc -fblocks -O2 -Wall -Wno-multichar -Wno-incomplete-implementation native/main.m -o native/obj/DeckRebuilder \
  -framework AppKit -framework Foundation -framework CoreFoundation -framework WebKit -framework CoreText -framework UniformTypeIdentifiers
APP=$(python3 package/bundle.py native/obj/DeckRebuilder out/stage)
# SIGN_ID: a "Developer ID Application" identity, for builds that open without a warning once notarized
codesign --force --timestamp=none --sign "${SIGN_ID:--}" "$APP"; codesign --verify --strict --verbose=2 "$APP"
ln -sfn /Applications out/stage/Applications
hdiutil create -quiet -ov -fs HFS+ -format UDZO -volname "Deck Rebuilder" -srcfolder out/stage "out/Deck-Rebuilder-$V.dmg"
ls -l "out/Deck-Rebuilder-$V.dmg"
