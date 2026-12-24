#!/bin/bash
# Cross-compiles the Mac host for both Mac processor types. Usage: build.sh outfile
set -e; cd "$(dirname "$0")"; mkdir -p obj/fw
for f in Foundation CoreFoundation AppKit WebKit CoreText UniformTypeIdentifiers; do
  mkdir -p obj/fw/$f.framework
  case $f in WebKit|Foundation|CoreText|UniformTypeIdentifiers|CoreFoundation|AppKit) v=/Versions/A; [ $f = AppKit ] && v=/Versions/C; [ $f = Foundation ] && v=/Versions/C;; esac
  printf -- "--- !tapi-tbd\ntbd-version: 4\ntargets: [ x86_64-macos, arm64-macos ]\ninstall-name: '/System/Library/Frameworks/$f.framework$v/$f'\ncurrent-version: 1\ncompatibility-version: 1\nexports:\n  - targets: [ x86_64-macos, arm64-macos ]\n    symbols: [ _deck_stub_$f ]\n...\n" > obj/fw/$f.framework/$f.tbd
done
printf -- "--- !tapi-tbd\ntbd-version: 4\ntargets: [ x86_64-macos, arm64-macos ]\ninstall-name: '/usr/lib/libobjc.A.dylib'\ncurrent-version: 228\ncompatibility-version: 1\nexports:\n  - targets: [ x86_64-macos, arm64-macos ]\n    symbols: [ _deck_stub_objc ]\n...\n" > obj/libobjc.tbd
for a in aarch64 x86_64; do
  python3 -m ziglang cc -target $a-macos.13.0 -x objective-c -fobjc-arc -fblocks -O2 -Wall -Wno-multichar -Wno-unused-function -Wno-objc-root-class -Wno-incomplete-implementation -c main.m -o obj/main-$a.o
  python3 -m ziglang cc -target $a-macos.13.0 obj/main-$a.o -o obj/deck-$a -Lobj -lobjc -F obj/fw -framework AppKit -framework Foundation -framework CoreFoundation -framework WebKit -framework CoreText -framework UniformTypeIdentifiers -undefined dynamic_lookup -Wl,-headerpad_max_install_names
done
rcodesign macho-universal-create -o "$1" obj/deck-aarch64 obj/deck-x86_64
