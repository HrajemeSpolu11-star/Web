#!/usr/bin/env bash
# Kontrola před každým pushem (audit 2026-12-03) – běží LOKÁLNĚ, žádné GitHub Actions.
# 1) syntaxe všech JS souborů, 2) sestavení Workeru nanečisto (odhalí chybějící importy/exporty – přesně to,
# kvůli čemu 1. 12. selhalo nasazení a web zůstal na staré verzi).
# Použití: bash tools/kontrola.sh   (potřebuje Node; wrangler 4.169.1 si stáhne npx – pevná verze kvůli opakovatelnosti)
set -u
cd "$(dirname "$0")/.."
chyby=0
for f in src/*.js public/js/*.js public/sw.js public/admin/*.js public/tv/*.js; do
  node --check "$f" 2>/tmp/kontrola-chyba.txt || { echo "✘ syntaxe: $f"; cat /tmp/kontrola-chyba.txt; chyby=1; }
done
echo "→ regresní testy (lokální Node, bez GitHub Actions)…"
if ! node --test tools/audit-regrese.mjs; then chyby=1; fi
echo "→ sestavení Workeru nanečisto…"
if npx -y wrangler@4.169.1 deploy --dry-run --outdir /tmp/herni-puls-build >/tmp/kontrola-build.txt 2>&1; then
  echo "✔ Worker jde sestavit"
else
  echo "✘ Worker NEJDE sestavit – Cloudflare by nic nenasadil:"; grep -E "ERROR|No matching|Could not resolve" -A4 /tmp/kontrola-build.txt | head -30; chyby=1
fi
[ $chyby = 0 ] && echo "✔ Vše v pořádku – můžeš pushnout." || { echo "✘ Oprav chyby výše, než pushneš."; exit 1; }
