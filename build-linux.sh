#!/bin/bash
# Cross-builds the same app and .dmg on Linux. Needs Node 20+, Python 3 with ziglang and ds_store, rcodesign,
# mkfs.hfsplus, and libdmg-hfsplus with LIBDMG set to its build folder.
set -euo pipefail; cd "$(dirname "$0")"
(cd web && npm ci --silent && node build.mjs)
native/build-linux.sh "$PWD/native/obj/DeckRebuilder" > /dev/null
python3 package/dmg-linux.py
