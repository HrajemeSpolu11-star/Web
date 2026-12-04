# 3D Město české scény – ODLOŽENO (archiv)

Stránka `/mesto` (čtvrť = hra, dům = streamer, svítící okna = živě) byla na webu 3.–4. 12. 2026.
**4. 12. 2026 ji Michal nechal úplně odebrat** – vrátí se, až bude propracovaná.

Co je tady schované, aby se dalo navázat:
- `mesto3d.src.js` – 3D vykreslení (Three.js 0.187 + OrbitControls), sestavení `bash tools/mesto/sestav.sh` → `public/js/mesto3d.js` (~148 kB gzip).
- `mesto-stranka-archiv.js` – kód stránky z `public/js/app.js` (data z `/api/zive` + `/api/streameri`, 2D SVG náhrada, ovládání).
- `mesto-archiv.css` – styly z `public/css/style.css`.

Jak vrátit: zkopírovat blok zpět do app.js (před „Pruh Právě teď“) a CSS na konec style.css, přidat route `else if (sekce === "mesto")`,
záložku `["mesto", "/mesto", "Město"]` v `hubHlava`, `"mesto"` do seznamu sekcí Streamerů, `/mesto` do `src/seo.js` (jeStranka, OG, meta, sitemap)
a `"/mesto", "/mesto/"` do `run_worker_first` ve `wrangler.jsonc`, sestavit `mesto3d.js`. Překlady (SLOVNIK/FRAZE) v jazyk-preklad.js zůstaly.

Co zlepšit, než se vrátí (poznámky z vývoje): vyzkoušet na skutečných telefonech (výkon, zahřívání), výraznější světla/odrazy,
popisky jmen streamerů, plynulejší přechody den/noc, události (ohňostroj u rekordu).
