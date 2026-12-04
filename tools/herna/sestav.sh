#!/usr/bin/env bash
# Sestaví Hernu (3D vrstva) do public/js/herna3d.js. Spouští se ručně po změně tools/herna/herna3d.src.js; výsledek se commituje.
# Pevné verze: three 0.187.0, esbuild 0.25 (sdílí dočasnou složku se sestavením 3D města).
set -euo pipefail
cd "$(dirname "$0")"
TMP=/tmp/herni-puls-mesto; mkdir -p "$TMP"
[ -d "$TMP/node_modules/three" ] || (cd "$TMP" && npm init -y >/dev/null && npm i --silent three@0.187.0 esbuild@0.25)
cp herna3d.src.js "$TMP/herna-vstup.js"
"$TMP/node_modules/.bin/esbuild" "$TMP/herna-vstup.js" --bundle --format=esm --minify --target=es2020 --legal-comments=eof --outfile=../../public/js/herna3d.js
ls -la ../../public/js/herna3d.js
