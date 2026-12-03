#!/usr/bin/env bash
# Sestaví 3D město (Three.js + OrbitControls) do jednoho malého souboru public/js/mesto3d.js.
# Spouští se ručně jen po změně tools/mesto/mesto3d.src.js; výsledek se commituje (Cloudflare nic nesestavuje).
# Pevné verze kvůli opakovatelnosti: three 0.187.0, esbuild 0.25.
set -euo pipefail
cd "$(dirname "$0")"
TMP=/tmp/herni-puls-mesto; mkdir -p "$TMP"
[ -d "$TMP/node_modules/three" ] || (cd "$TMP" && npm init -y >/dev/null && npm i --silent three@0.187.0 esbuild@0.25)
cp mesto3d.src.js "$TMP/vstup.js"
"$TMP/node_modules/.bin/esbuild" "$TMP/vstup.js" --bundle --format=esm --minify --target=es2020 --legal-comments=eof \
  --outfile=../../public/js/mesto3d.js
ls -la ../../public/js/mesto3d.js
