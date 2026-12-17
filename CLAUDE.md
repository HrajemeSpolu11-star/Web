# Pokyny pro AI asistenta (Claude) v tomto repozitáři

> **Aktuální opravy 2026-12-17 (samostatná větev):** viz [docs/AUDIT-2026-12-17.md](docs/AUDIT-2026-12-17.md). Nepřepisuj historické záznamy. Nové regresní testy: `node --test tools/audit-regrese.mjs`, součást `bash tools/kontrola.sh`, bez GitHub Actions. D1 měření je interní odhad, ne garance nulových doplatků. Nepřidávej Azure secret bez skutečného klíče a souhlasu; nasazení jen po schválení.


Projekt **Herní puls** – český web s herními novinkami a přehledem českých streamerů (Twitch + Kick).
Majitel: Michal (GitHub `HrajemeSpolu11-star`). Komunikace **vždy česky**.

**Než začneš, přečti `docs/PRO-NOVY-CHAT.md`.** Tam je kontext, stav a rozhodnutí.

## Pravidla
0. **Z toho, co je hotové, se nic nemaže.** Žádná hotová funkce, stránka, sekce, text, data ani vzhled se neodstraní
   ani nenahradí bez výslovného souhlasu uživatele. Úpravy se dělají přidáním nebo vylepšením, ne odebráním.
   Když je změna vzhledu velká (logo, barvy, rozložení), nejdřív ukaž návrh(y) a počkej na schválení – teprve pak měň.
   Když je něco potřeba kvůli chybě odebrat, napiš to uživateli předem a zapiš do `CHANGELOG.md`.
1. **`CHANGELOG.md` se nikdy nemaže ani nepřepisuje.** Každou změnu zapiš jako nový záznam nahoru.
2. **Nespouštěj zbytečně testy** a nespotřebovávej GitHub Actions – projekt žádné Actions nepoužívá a mít je nemá.
   Stačí `node --check` na změněné soubory; vizuální kontrolu dělej jen u větších změn vzhledu.
3. **Tajné klíče nikdy do repozitáře ani do chatu.** Patří do Cloudflare (Worker `web` → Settings → Runtime variables and secrets → Secret).
   Veřejná ID (Twitch/Kick Client ID) jsou ve `wrangler.jsonc`. Stejný název nesmí být zároveň ve `vars` a jako Secret.
4. **Bezpečnost**: veškerý text z databáze/API se do HTML vkládá přes `esc()`, odkazy přes `bezpecnaUrl()`/`https()`,
   SQL jen přes `.bind()`. Žádné inline skripty ani styly (CSP je přísná – viz `public/_headers`); barvy a šířky se nastavují přes JS (CSSOM).
5. **Limity Cloudflare** – od 4. 12. 2026 **Workers Paid** (5 $/měsíc): D1 50 mil. zápisů/měsíc v ceně (pak 1 $/milion),
   CPU až 30 s na požadavek, víc podrequestů a Cronů. Denní rozpočet zápisů je `D1_DENNI_LIMIT` ve `wrangler.jsonc` (1 500 000 = měsíc
   se vejde do ceny); pojistky se z něj počítají: 70 % úsporný sběr, 80 % stop veřejným zápisům, 90 % stop vedlejším Cronům.
   Při návratu na Free nastav `D1_DENNI_LIMIT` na 100000 (tam platí i 50 podrequestů a 10 ms CPU na běh, 5 Cronů).
   Všechny zápisy do D1 se měří (`src/mereni.js` obaluje `env.DB`, součet dne je v `nastaveni.d1_zapisy_<UTC den>`);
   pojistky v `src/ochrana.js` (procenta z `D1_DENNI_LIMIT`, viz výše).
   Při každé změně sběru spočítej požadavky a zápisy (viz `docs/ARCHITEKTURA.md`).
   **Nikdy automaticky nezakládej index nad velkou existující tabulkou** (snimky, hry_den, ceny_historie, scena, hry_streamera…):
   D1 počítá založení indexu jako zápis za každý řádek a vyčerpá denní limit (stalo se 2026-11-27 – sběr streamerů přestal fungovat).
   `INDEXED BY` používej jen přes `src/indexy.js` (napoveda/maIndex), aby chybějící index nic nerozbil.
6. **Přesnost dat o streamerech**: čísla jen z oficiálních API, nic nedomýšlet; u lidí jen veřejné profesní informace.
7. **Web se otevřeně hlásí jako AI web** (uvítací karta, štítek, `/o-webu`). Nic nepřikrašluj, AI články vždy označuj.
8. Nasazení: push do `main` → Cloudflare Workers Builds nasadí samo (bez build kroku). Commity piš česky.
   **Před KAŽDÝM pushem spusť `bash tools/kontrola.sh`** (syntaxe + sestavení Workeru nanečisto). 1. 12. 2026 se pushnul kód
   s chybějícím exportem, Cloudflare ho nedokázal sestavit a web 2 dny běžel na staré verzi, aniž by si toho kdo všiml.
   Po změně `wrangler.jsonc` (nebo nových souborů v `src/`) před pushem ověř `npx wrangler deploy --dry-run --outdir /tmp/wr`
   – odhalí chyby, kvůli kterým by Cloudflare build selhal (např. v `run_worker_first` nesmí být `/x/` vedle `/x/*`).
9. Uživatel pracuje z mobilu – návody piš krok za krokem, krátce, s přesnými názvy tlačítek.

## Rychlá orientace
- `src/` – Cloudflare Worker (API, sběr, AI, SEO, push). Vstup: `src/index.js`.
- `public/` – statický web (SPA bez frameworku): `index.html`, `js/app.js`, `css/style.css`, admin v `public/admin/`.
- `wrangler.jsonc` – nastavení Workeru, D1, Cronů, proměnných.
- `docs/` – podrobná dokumentace.
- `public/js/jazyk-preklad.js` – překlad rozhraní do SK/EN (malý `jazyk.js` ho načte jen pro SK/EN). **Každý nový text v rozhraní doplň i sem** (SLOVNIK nebo FRAZE).
  Kontrola: `python3 tools/testovaci-server.py &` a `python3 tools/kontrola-prekladu.py en` (a `sk`) – vypíše, co zůstalo česky.
  Data formátuj přes `LOC` (ne napevno "cs-CZ").
