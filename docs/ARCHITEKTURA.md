# Architektura

```
            ┌──────────────── Cloudflare Worker „web“ (src/index.js) ────────────────┐
návštěvník →│ statické soubory (public/)   ← servíruje Cloudflare Assets přímo        │
            │ /zive, /streamer/… , /hra/…  → SEO: index.html + meta tagy (src/seo.js) │
            │ /api/*                        → veřejné API (většinou čtení; wishlist má řízené zápisy) │
            │ /api/push/*                   → upozornění (src/push.js)                │
            │ /admin, /api/admin/*          → jen s Cloudflare Access (src/access.js) │
            │ Cron                          → sběr dat                                 │
            └───────────────┬───────────────────────────────────┬────────────────────┘
                            │                                   │
                 Cloudflare D1 (herni-puls-db)        externí API: RSS weby, Twitch Helix,
                                                      Kick Public API, Groq / Workers AI,
                                                      Web Push služby, Discord webhook
```

## Plánované úlohy (Cron, UTC) – `wrangler.jsonc`
| Cron | Co dělá | Kód |
|---|---|---|
| `*/15 * * * *` | RSS novinky (10 z 22 zdrojů na běh, každý ≈ 30 min; vypnutý zdroj se zkusí znovu po 24 h) + studia a platformy (2 na běh) | `sber()` v `src/sber.js`, `sberStudii()` v `src/studia.js` |
| `7 * * * *` | AI psaní (jen v hodinách `HODINY`, max `CLANKU_DENNE`), ranní přehled, kalendář + výročí, aktualizace her (seznam + AI shrnutí), **trendy a cenový radar (každé 3 h)** | `napisClanek()`, `generujRanni()`, `sberVydani()`, `sestavTrendy()` … |
| `5,20,35,50 * * * *` | Twitch + Kick streameři, rekordy, milníky, rozvrhy, push | `sberTwitch()`, `sberKick()` |
| `25 * * * *` | Herní katalog: Steam (slevy, top, nové, brzy, nejhranější + hodnocení hráčů), Epic (zdarma), GOG (trendy, slevy) – ≈33 požadavků. Navíc při každém hodinovém sběru uloží nejvyšší pozorovanou denní špičku top 10 hráčů do `hraci_den` | `sberKatalogu()` v `src/katalog.js` |
| `40 * * * *` | Videa z YouTube RSS (8 kanálů), Twitch klipy (8 streamerů), ceny her (≤3 × 100) a čeština (12 her) + upozornění hlídače – ≈34 požadavků | `sberObsahu()` v `src/obsah.js`, `sberHlidace()` v `src/hlidac.js` |

**Crony: 5 běhů** (na Free strop; od 4. 12. Paid). (Na Paid by šlo přidat další Crony; nové úlohy se zatím dál přidávají do stávajících běhů – hlavně Cron psaní `7 * * * *` se zámky.) Další pravidelná úloha se musí přidat do některého stávajícího běhu.

Navíc: když návštěvník otevře `/api/zive`, `/api/streameri` nebo `/api/hry` a poslední sběr je starší než 35 min (jen záchrana, když Cron vynechal – od 4. 12., dřív 10 min a zdvojnásobovalo zápisy),
spustí se sběr hned na pozadí (`sberTwitchPokudStary`, zámek `nastaveni.twitch_zamek`).

## Sběr streamerů (jeden běh Twitch)
1. `/streams?language=cs` – až 6 stránek po 100.
2. Porovnání s předchozím stavem → kdo **nově začal vysílat** (upozornění), kdo **překonal rekord** (událost).
3. Zápis: `streameri` (upsert), `snimky` + `hry_streamera` (jen streamy ≥ 3 diváky), `hry`, `scena`.
4. Profily: `/users` (100 nejstarších profilů, 1 požadavek).
5. Sledující: `/channels/followers` (15 kanálů, 1 požadavek každý) + milníky.
6. Rozvrhy: `/schedule` (5 kanálů s nejvíc sledujícími, obnova po 12 h) → tabulka `rozvrh`.
7. Odeslání upozornění (max. 10 push na běh).

Kick je jednodušší: nejdřív Livestreams V2 (`/public/v2/livestreams`, cursor, max. 2 stránky), při chybě V1 `/livestreams?language=cs&limit=100` (řazení podle diváků + podle začátku), profily `/channels?slug=…` (25 na běh). Kick API nevrací sledující.

## Rozpočet limitů (Free plán) – hlídat při změnách!
> ⚠️ Od 4. 12. 2026 je web na **Workers Paid** (viz „Limity a náklady“ a doplnění 5. 12. dole): D1 50 mil. zápisů/měsíc v ceně, denní rozpočet `D1_DENNI_LIMIT` 1 500 000, CPU až 30 s, víc podrequestů. Čísla v této sekci platí pro návrat na Free.
- **Podrequesty (fetch) na běh: max 50.** Twitch běh: token (≤1) + streamy (≤6) + users (1) + followers (15) + schedule (5) + push (≤10) ≈ 38.
- **CPU 10 ms na běh** – parsování je lehké, čekání na síť se nepočítá.
- **D1 zápisy ~100 tis. řádků/den.** Sběr ukládá živý stav všech kanálů; denní statistiky se v běžném režimu sbírají pro všechny streamy. Při úsporném režimu (nad `USPORA_OD = 55 000`) se statistické snímky a hodiny u her ukládají jen pro streamy se 3+ diváky. `MIN_STATISTIKY` se už nepoužívá.
- **D1 čtení 5 mil./den** – veřejné API je cachované 60–300 s v Cloudflare cache.
- **Workers AI 10 000 neuronů/den** (záloha pro psaní).

## Frontend
- SPA bez frameworku: `public/js/app.js`. Routování přes `history.pushState`, skutečné adresy.
- Staré odkazy `/#/…` se přesměrují.
- **Nová stránka = přidat ji do tří míst**: `route()` v `app.js`, `jeStranka()` v `src/seo.js` a `assets.run_worker_first` ve `wrangler.jsonc`. Bez posledního vrátí obnovení stránky 404 (Cloudflare při navigaci servíruje `404.html` bez Workeru).
- Žádné inline skripty/styly (CSP) – barvy přes `data-a`/`data-b` a `obarvi()`.
- Lokální úložiště prohlížeče: `hp_uvitani` (zavřené uvítání), `hp_oblibeni` (oblíbení), `hp_push` (upozornění zapnutá).

## Bezpečnost
- `public/_headers`: CSP (`default-src 'none'`, `script-src 'self'`, `img-src 'self' data: https:`, `worker-src 'self'`…), HSTS, X-Frame-Options DENY aj.
- API: jen GET (kromě push a adminu), SQL přes `bind()`, validace vstupů, mezipaměť.
- Admin: JWT z Cloudflare Access ověřené ve Workeru (podpis RS256, aud, iss, exp) + kontrola Origin a hlavičky `X-Admin` proti CSRF.
- Push: povolené jen endpointy známých push služeb (ochrana proti SSRF), max. 100 oblíbených na odběr, strop 20 000 odběrů.
- Mezipaměť API: klíč jen ze známých parametrů (`POVOLENE` v `verejneApi`). Nový parametr API = doplnit tam.
- Kalendář vydání (`src/vydani.js`): IGDB `release_dates` + `game.first_release_date`; porty a plné verze po předběžném přístupu se označí `uz_vyslo` (i podle Steamu). Až 3 dotazy na IGDB (zjednodušení při chybě 400) + 1–2 na token.

## Souběžné běhy a přesnost statistik (od 2026-11-26)
- Sběr Twitch/Kick běží z Cronu (`5,20,35,50`) i na vyžádání (`sberTwitchPokudStary`, když je poslední sběr starší než 10 min – kontroluje se až po neúspěchu mezipaměti).
  Živá data (kdo vysílá) se jen přepisují, takže souběh nevadí.
- **Minuty a hodiny sledování** (`snimky.minut`, `hry_streamera.minut`, `hry_den`) se navyšují o **skutečně uplynulý čas**
  od posledního započteného běhu (max. 15 min) – `rezervujMinuty()` v `src/prehled.js`, klíč `nastaveni.beh_twitch` / `beh_kick`.
  Rezervace je atomická (`UPDATE … WHERE plati_do = předchozí`), dva souběžné běhy tedy nezapočítají stejný čas dvakrát.
- **AI psaní** má zámek `nastaveni.psani_zamek` (5 min) – plánované a ruční spuštění neběží zároveň.
  Rozvrh `HODINY` se porovnává s pražskou hodinou (`hodinaPraha`) a Cron běží každou hodinu, takže letní/zimní čas nevadí.
- **Stahování textu článků pro AI** jen přes https a jen z domény webu, odkud zpráva přišla (i u přesměrování, max. 3 kroky).

## Fronta push upozornění
- `zaradUpozorneni()` vloží zprávu do `push_zpravy`, `odesliFrontu()` (v každém běhu Twitch sběru, max. 10 odběrů) pošle
  prázdný push; service worker si text vyzvedne z `/api/push/zpravy`.
- Výsledek odeslání: 2xx = odesláno; 404/410/403 = odběr zanikl → smaže se; síťová chyba, 429, 5xx = **zůstane ve frontě**
  a zkusí se znovu v dalším běhu. Zprávy starší 2 dnů se mažou.


## Zápisy D1 – odhad (2026-11-26)
- Streameři (Twitch+Kick): řádek streamera + snímek dne + hra streamera u **každého** živého streamu (od 26. 11. i 0–2 diváci) ≈ 35–45 tis./den.
- `hry_den` ≈ 6 tis., `scena` ≈ 200, katalog + steam_hry + ceny ≈ 8–10 tis., studia/videa/klipy jen nové řádky, deník ≈ 400.
- Celkem zhruba 55–65 tis. z limitu 100 tis. denně. Při dalším růstu hlídat v Cloudflare → D1 → Metrics.

## Nové části (2026-11-26 večer)
| Část | Soubor | Kdy běží | Požadavky |
|---|---|---|---|
| Ranní přehled (AI) | `src/ranni.js`, tabulka `ranni` | Cron psaní „7“, od 6:00 Praha, 1× denně | 1 AI volání |
| Aktualizace her | `src/patche.js`, tabulky `patche`, `sledovane` | seznam her 1× denně (Cron psaní), kontrola v Cronu novinek „*/15“ (15 her), shrnutí v Cronu psaní (2/h) | 15 Steam / 15 min; ~7 IGDB/den; 2 AI/h |
| Seznam přání | `src/wishlist.js` | jen na žádost (10/min) | až 7 Steam |
| Výročí | `src/vyroci.js`, katalog `vyroci` | Cron psaní „7“ (úloha kalendar), 1× denně | 1–3 IGDB |
| Co hrát, Vyšší/nižší (Rádce pro streamery odstraněn) | `src/nastroje.js` | jen na žádost (mezipaměť 30 min) | 0 externích |
| Česká scéna | `apiCeskaScena` v `src/studia.js` | jen na žádost | 0 externích |
| Rozjede se mi to? | `public/js/hw.js` | v prohlížeči | 0 |

Kontrola AI textů (ranní přehled, aktualizace): každé číslo v AI textu musí být i ve zdroji, jinak se bod/řádek vyřadí.
Rozcestník Hry: `SKUPINY_HER` v `app.js` – nová stránka sekce Hry se přidá do jedné skupiny.

## Herní pas, pulsometr, radar, trendy, srovnávač (2026-11-27)
| Část | Soubor | Kdy běží | Externí požadavky | Zápisy D1 |
|---|---|---|---|---|
| Herní radar `/radar`, `/api/radar` | `src/radar.js` | na žádost (mezipaměť 10 min) | 0 | 0 |
| Trendy `/trendy` + cenový radar | `src/trendy.js` → katalog `trendy`, `cenovy_radar` | Cron psaní, každé 3 h (zámek `trendy_beh`) | 0 | 2 řádky/běh |
| Denní špička hráčů Steamu | `prikazyHraciDen` v `src/trendy.js`, tabulka `hraci_den` | Cron katalogu, první běh dne | 0 (data z žebříčku) | ~100/den |
| Pulsometr | `src/puls.js` | se stránkou hry / srovnávačem | 0 | 0 |
| Herní pas (stránka hry) | `src/pas.js` + `src/igdb-hra.js` (tabulka `igdb_hry`, 7 dní) | se stránkou hry | IGDB 2–4 při prvním zobrazení hry | 1 řádek/hra/týden |
| Srovnávač `/porovnat-hry`, `/api/srovnani` | `src/pas.js` | na žádost (mezipaměť 30 min), max. 4 hry | jako 4 stránky her (≤ ~30) | jako výše |
| Co hrát s přáteli (`?n=`) | `src/nastroje.js` + `hraciZIgdb` (tabulka `igdb_hraci`, 30 dní) | na žádost | IGDB 2–3 při prázdné mezipaměti | ≤ 40 řádků/dotaz, pak nic |
| Cenový rozbor | `src/ceny.js` (čistá funkce) | – | 0 | 0 |

**Čtení D1**: trendy čtou `hry_den` za 45 dní a historii cen 150 her ve slevě → do ~90 tis. řádků na běh, 8× denně
(limit Free 5 mil./den). Stránky čtou jen jeden řádek katalogu. Indexy: `hry_den(hra, den)`, `hry_streamera(hra)`,
`patche(appid, datum)`, `hraci_den(den)` – na sloupcích, které se po vložení nemění.

**Pravidla poctivosti**: pulsometr a trendy počítají jen z naměřených / oficiálních čísel (váhy a pásma v kódu i na `/o-webu#pulsometr`);
chybějící ukazatel se nepočítá a skóre se ukáže až od 3 ukazatelů. Cenový radar vždy uvádí „od kdy měříme“. Herní DNA jen z polí Steamu
a IGDB. Štítek původu dat (`puvod()` v `app.js`): Změřeno námi / Oficiální data / Databáze IGDB / AI souhrn.

## Stránka hry – obrázky (2026-11-27)
Pozadí, screenshoty a trailery jdou z odpovědi Steam `appdetails`, kterou stránka hry už stahuje (`src/hra-data.js`, pole
`pozadi`, `screenshoty`, `videa`) – žádné požadavky navíc. CSP v `public/_headers` má `media-src` jen pro Steam CDN (videa).
Galerie a prohlížeč: `galerieHry()` / `otevriProhlizec()` v `app.js`, bez inline stylů.

## Databáze her (2026-11-27)
- `src/databaze.js`: `/api/databaze?q=` (hledání IGDB, mezipaměť 1 h), `/api/databaze` (populární, katalog `igdb_popularni`),
  `/api/databaze/:slug` (profil, D1 `igdb_detail` 7 dní, při chybějícím překladu mezipaměť jen 2 min).
- IGDB dotazy mají záložní varianty polí (nové schéma `game_type`, `age_ratings.rating_category` / staré `category`).
- Překlad popisů: `prelozHru()` přes `zeptejSe(..., { bezSlabych: true })`, denní limit `PREKLADU_DENNE` (počítadlo
  v `nastaveni`, klíč `preklad_YYYY-MM-DD`), kontrola čísel. Cron psaní: úloha „databaze“ (populární 1× denně ~5 dotazů IGDB,
  2 překlady/h). Odhad: zápisy ≤ ~300 řádků/den, AI ≤ 250 volání/den.
- Trasy: `/databaze`, `/databaze/*` ve `wrangler.jsonc` i v `jeStranka()` (jinak F5 vrací 404).

## Jedno ID hry, sledování, chytré hledání, nákupní poradce, analytika (2026-11-27)
- **Jedno ID hry = IGDB slug** (`src/propojeni.js`). Vazby jen z oficiálních zdrojů, žádné hádání podle názvu:
  - kategorie Twitche → `igdb_id` z Twitch Helix `/games` → slug z IGDB → `hry.igdb_id`, `hry.igdb_slug` (0 = Twitch vazbu nemá),
  - hra ze Steamu → IGDB `external_games` (zdroj Steam) → `steam_hry.igdb_slug`, `igdb_cas` (nenalezené znovu po 30 dnech).
  - Běží každou hodinu v úloze `databaze` (Cron psaní): max. 100 kategorií + 400 her ze Steamu, ~6 požadavků (1 Twitch + ~5 IGDB).
    Zápisy: jen kontrolované řádky (první dny stovky za hodinu, pak jednotky).
  - Použití: hry streamera a stránka hry z Twitche odkazují na `/databaze/<slug>`, karta v databázi hledá kategorii Twitche
    a hru ze Steamu nejdřív podle slugu, článek ukazuje „Hry v článku“ (`hryVTextu()` – celé názvy propojených a populárních her v nadpisu/perexu).
- **Sledovat hru** (`src/sledovani.js`): seznam v prohlížeči (`localStorage hp_sledovane`), se zapnutými upozorněními ještě tabulka
  `sledovani (odber_id, slug, nazev, steam_id)` přes `POST /api/push/sledovat|nesledovat` (stejné pojistky jako hlídání ceny, max. 100 her).
  Kontrola každou hodinu v úloze `databaze`: nová aktualizace (patche), začátek slevy (steam_hry), den vydání (igdb_detail), zpráva s názvem
  v nadpisu (clanky). Zprávy jdou do `push_zpravy`, odešle je stávající fronta; max. 3 na odběr za běh. Jen D1, žádné externí požadavky.
  Zápisy: 1 řádek `nastaveni.sledovani_beh` + řádek hry jen při změně slevy / dni vydání + zprávy.
  `GET /api/moje-hry?s=slug,slug` – stav sledovaných her z uložených dat (sleva, aktualizace 14 dní, živé streamy, vydání) pro blok „Moje hry“ na Domů.
- **Chytré hledání** (`src/hledani.js`): `/api/databaze?dotaz=…&platforma=&zanr=&rezim=&tema=&od=&do=&hodnoceni=&cz=&cena=`.
  Česká věta → filtry pevnými pravidly (`rozeberDotaz`, ne AI); zbytek věty = hledaný název. Seznamy filtrů z IGDB (`katalog igdb_filtry`, 7 dní,
  `/api/databaze-filtry`). Čeština a cena jen u her propojených se Steamem (ostatní filtr vyřadí). U výsledků „proč se hodí“ (splněné podmínky).
  Požadavky: 1–2 na IGDB za hledání (mezipaměť 30 min).
- **Nákupní poradce** (`src/ceny.js` → `rozbor.poradce`): průměr 30/90 dní, běžná cena = medián dní bez slevy (aspoň 3 dny),
  „nafouknutá“ sleva = původní cena o víc než 5 % nad běžnou, skutečná sleva proti běžné ceně. Doporučení koupit / dobrá cena / spíš počkat /
  zatím nevíme + důvody (pevná pravidla, ne předpověď). Na stránce hry ze Steamu, v databázi a ve srovnávači.
- **Analytika** (`src/analytika.js`, katalog `analytika`, `/api/analytika`, záložka „Žánry a komunity“ na `/trendy?o=analytika`): počítá se
  s trendy každé 3 h (jen čtení D1 + 1 zápis). Žánry podle Steamu (`steam_hry.zanry`) s podílem spárovaných hodin, rostoucí komunity
  (max. souběžných streamů na jedné platformě, týden proti týdnu), nejčastěji ve slevě (90 dní), nejvíc aktualizací (30 dní).

## Hitparáda, odznaky, historie v Česku, měsíční zpráva (2026-11-27)
- **Česká herní hitparáda** (`src/hitparada.js`, tabulka `hitparada (tyden, druh, od, data, uzavreno, cas)`): týden pondělí–neděle (Praha).
  Hry = hodiny sledování z `hry_den` (top 20), streameři = nejvíc diváků najednou ze `snimky` (top 20), `stredni` (špička 51–300)
  a `mali` (špička do 50) = průměr denních špiček, aspoň 3 h a 2 dny vysílání (top 20 každý). Posun proti minulému týdnu,
  týdny v hitparádě a nejlepší pozice se berou z archivu. Uzavřený týden se zapíše jednou a už se nemění (`uzavreno = 1`),
  rozběhnutý se přepisuje. Počítá se v úloze `trendy` (každé 3 h); první běh doplní nejvýš 8 chybějících uzavřených týdnů.
  Zápisy: 4 řádky na běh (+ 4 za každý doplněný týden). `GET /api/hitparada?tyden=2026-W48|aktualni`, stránky `/hitparada`, `/hitparada/<týden>`.
  Týden, kdy měření začalo uprostřed, má příznak `nastaveni.hitparada_neuplny_<týden>`.
- **Odznak pro streamery**: `apiStreamer` vrací `hitparada` (pozice v poslední uzavřené, jinak rozběhnuté hitparádě). Odznak 640×360 PNG
  se kreslí v prohlížeči (canvas, `stahniOdznak`), nic se neposílá na server.
- **Historie v Česku** (`scenaHry().historie`): hodiny sledování hry po týdnech od začátku měření (`hry_den`, max. 60 týdnů) + pozice
  v hitparádě; na stránce hry a v databázi se k týdnům přidají značky aktualizace (pas.patche) a začátku slevy (historie cen).
- **Měsíční zpráva** (`src/zprava.js`): `GET /api/zprava?mesic=2026-11`, stránky `/zprava`, `/zprava/<měsíc>`. Hodiny Twitch/Kick, podíl Kicku,
  aktivní kanály, špička scény, top 15 her, skokani, nově v top 15, top streameři, věty bez AI. Srovnání jen s celým změřeným měsícem,
  u rozběhnutého měsíce se stejným počtem dní. Jen čtení D1 (6 dotazů × 2 měsíce), mezipaměť 30 min / 1 den.

## Výkon a limity D1 – výsledky zátěžového testu (2026-11-27)
Podrobně v `docs/ZATEZOVY-TEST.md`, skripty v `tools/zatez/` (spouštět jen ručně, lokálně).
- **Sdílená mezipaměť v D1** (`src/mezipamet.js`, tabulka `mezipamet (klic, data, cas, zamek)`): Přehled (30 min), Co hraje Česko
  (15 min), Týden na scéně (rozběhnutý 1 h, uzavřený 1 den), Měsíční zpráva (rozběhnutý měsíc 12 h, uzavřený rok), počty streamerů
  u her (6 h). Zestárlá data přepočítá jen držitel zámku, ostatní dostanou poslední verzi. Zápis: 1 řádek na přepočet.
- **Index `idx_snimky_den`** na `snimky(den)`; týdenní/měsíční výběry snímků jdou přes `INDEXED BY idx_snimky_den` a nejdřív
  sečtou snímky, až pak připojí streamery (`topStreameru()` ve `statistiky.js`).
- Počty streamerů z `hry_streamera` jen pro vyjmenované hry (index `idx_hry_streamera_hra`), ne celá tabulka.
- Analytika: „nejčastěji ve slevě“ a „nejvíc aktualizací“ 1× denně. Sitemap v mezipaměti 6 h.
- Rozeslání upozornění sledovaných her: `INSERT … SELECT` na událost (max. 100 událostí a 3 zprávy na odběr za běh).
- Chyby API: chybějící tabulka = 503 „připravuje se“, výpadek externí služby = 503, jinak 500. Hledání v IGDB: 429 nad 40 nových
  hledání/min v instanci, dotaz `q`/`dotaz` se sjednocuje (malá písmena, mezery) pro mezipaměť.
- Zbývající riziko při roce dat: `/api/streameri` (30denní součty pro každého streamera při každém načtení). Návrh: denní souhrny.

## Dárky zdarma – GamerPower (2026-11-28)
- `darky()` v `src/katalog.js`: `GET https://www.gamerpower.com/api/giveaways?sort-by=date` (veřejné, bez klíče, povinné uvedení zdroje).
  Katalog `darky_hry` (hry zdarma, max. 40) a `darky_ostatni` (DLC/klíče/předměty a bety, max. 60). Vypršelé se vyřadí.
  Na `/obchody` se hry spojí s Epic/Steam zdarma (bez duplicit podle názvu), ostatní v sekci „Klíče, DLC a bety zdarma“.
  Konec nabídky se ukazuje jen jako datum (časové pásmo GamerPower neověřeno). 1 podrequest, 2 zápisy na běh katalogu.
- Kolečka streamerů u her ve slevě: `ziveHry()` v `app.js` – shoda `normNazev` hry živého streamu s názvem hry v obchodě.

## CheapShark – ceny v dalších obchodech (2026-11-28)
- `src/cheapshark.js`. Rozhraní zdarma, bez klíče; ceny v USD (obchody pro USA). Odkazy na nabídky musí vést přes
  `cheapshark.com/redirect?dealID=…`.
- Katalog (hodinový cron): `/stores` + `/deals?onSale=1&sortBy=Deal Rating&steamRating=75` → klíče `cs_obchody`, `cs_slevy`
  (+2 požadavky, 2 zápisy).
- `/api/ceny-obchodu/<steamAppID>`: `/games?steamAppID` + `/games?id` → `zMezipameti("cs:<id>", 12 h)`.
- Ověření: sleva Steamu v CheapShark (storeID 1) ±1 % = naše naměřená sleva → „ověřeno druhým zdrojem“. Jinak poctivá poznámka.
- **IsThereAnyDeal** (`src/itad.js`, od 2026-11-28): s Secretem `ITAD_KEY` nahradí CheapShark. `country=CZ`.
  Katalog: `/deals/v2` (1 požadavek) → `cs_slevy` + `cs_zdroj`. Hra: `/games/lookup/v1?appid` + `POST /games/prices/v3`
  → `zMezipameti("itad:<id>", 12 h)`. Steam = obchod 61. Bez klíče CheapShark a web ceny v USD neukazuje.

## Oficiální kanály (2026-11-28)
- `src/oficialni.js`: seznam `KANALY` (login Twitche, jméno). `/streams?user_login=…` v `zMezipameti("oficialni_zive", 3 min)`,
  `/users` + `/schedule` za každý kanál v `zMezipameti("oficialni_plan", 6 h)` – jen jednorázové segmenty (`is_recurring=false`)
  na 30 dní, max 3 na kanál. `apiAkce` je přidá jako akce typu „prenos“ (bez duplicit s pevným seznamem ±3 h).
- Přehrávač: iframe `player.twitch.tv/?channel=…&parent=<host>` vytvořený JS až po klepnutí; CSP `frame-src https://player.twitch.tv`.

## Ochrana proti vyčerpání zápisů D1 (2026-11-28)
- `prehled.js`: `zapsanoVDavce`, `zapisyDnes`, `pripisZapisy`, `USPORA_OD = 55000`. Twitch i Kick po dávce přičtou `meta.rows_written`.
- Úsporný režim: snímky + hry_streamera jen pro streamy s 3+ diváky (hitparáda malých stejně začíná na 3 divácích).
- `/api/zive` záloha: `ziveTwitchPrimo` + `ziveKickPrimo` (jen čtení tokenu z D1), `caches.default` 120 s, příznak `zaloha: true`.

## Ochrana a bezpečnost (audit 2026-11-29) – `src/ochrana.js`
- **Hlavičky HTML z Workeru**: `public/_headers` platí jen pro statické soubory, ne pro HTML, které vytváří Worker (`vykresliStranku()`,
  admin). Stejné hlavičky (CSP, HSTS, X-Frame-Options…) proto nastavuje `pridejHlavicky()`. **Při změně CSP uprav obě místa.**
- **Limit na IP** (Rate Limiting binding ve `wrangler.jsonc`): `LIMIT_ZAPIS` 20/min – POST anketa a upozornění, špatná hesla do adminu;
  `LIMIT_DRAHE` 30/min – necachované stránky her, databáze, srovnávač, seznam přání, co hrát, ceny obchodů. Při chybě nebo chybějícím bindingu se chráněná operace odmítne.
- **Pojistka denních zápisů**: limit `VEREJNE_STOP = 85 000` jednotek/den kombinuje skutečné zápisy sběru (`nastaveni.zapisy_<den>`) a atomické veřejné rezervace (`nastaveni.verejne_zapisy_<den>`). Veřejný handler se spustí až po úspěšné podmíněné rezervaci; při vyčerpání nebo chybě D1 vrací 503. Veřejný čítač je oddělený, aby se odhady po pozdějším zapsání počítadla sběru nezdvojily.
- **Upozornění**: opakované `/api/push/odber` beze změny oblíbených už nic nezapisuje.
- **Anketa**: otisk IP s tajnou solí (`ANKETA_SUL` nebo vygenerovaná v `nastaveni.anketa_sul`), po skončení týdne se maže (Cron novinek).
- **Admin**: bez Cloudflare Access jde otevřít heslem ze Secretu `ADMIN_HESLO` (HTTP Basic přes HTTPS, jméno `admin`).

### Pozor: úlohy jednoho Cronu sdílejí limity
Cron `7` spouští najednou psaní, ranní přehled, kalendář, databázi, souhrny, trendy a patche; Cron `*/15` RSS, studia a patche.
**Limit 50 podrequestů a 10 ms CPU platí pro celý běh dohromady**, ne pro každou úlohu zvlášť. Odhad nejhorší hodiny Cronu `7`:
≈ 35–45 požadavků. Kontrola: Cloudflare → Workers → `web` → Observability → filtr na chyby „exceeded“ (CPU / subrequests) a deník na `/stav`.
Když se tam objeví, rozložit úlohy Cronu `7` podle sudé/liché hodiny.


## Opravy provozního auditu (2026-12-01)
- `/api/streameri`: předpočítaná i záložní SQL větev mají stejné řazení živých kanálů, zvolené pořadí a limit 300; bind parametr času živého stavu je přítomen v obou větvích.
- `/api/zive`: úspěšná prázdná odpověď Twitch/Kick se považuje za aktuální stav a krátce cachuje. Výpadek jednoho zdroje je označen jako částečný; D1 se použije až při výpadku obou a odpověď je označena `zaloha` + `zastarale`.
- Veřejná ochrana D1 při chybě čtení počítadla přechází do úsporného režimu (fail-closed). Import Steam wishlistu/knihovny rezervuje konzervativní rozpočet až 1 000 zápisových jednotek; opakovaný import již sledovaných her nepřepisuje beze změny.
- Denní historie Steamu uchovává nejvyšší pozorovanou hodnotu `peak_in_game` během dne (Steam API poskytuje klouzavou 24hodinovou špičku, nikoli přesné kalendářní maximum); sběr zůstává na top 10 her kvůli limitu 50 subrequestů na běh Workeru.
- `/servery/` je výslovně směrováno přes Worker stejně jako `/servery`.

## Měření zápisů do D1 (audit 2026-12-03) – `src/mereni.js`
- Vstup Workeru (`export default` na konci `src/index.js`) obalí `env.DB` funkcí `meranaDB()`. Každý `run()`, `all()`, `batch()`
  (a `first()` u příkazů s `RETURNING`) přičte `meta.rows_written` – to je přesně to, co D1 účtuje, včetně zápisů do indexů.
- Součet se drží v paměti instance a ukládá do `nastaveni.d1_zapisy_<YYYY-MM-DD>` (UTC den = den limitu D1) nejvýš
  jednou za 30 s, po Cronu vždy (1 řádek za uložení).
- Pojistky (`src/ochrana.js`): **70 000** úsporný sběr streamerů, **80 000** stop veřejným zápisům (formuláře 503,
  stránky her bez ukládání), **90 000** vedlejší Crony (obchody, RSS, patche, psaní…) se přeskočí – běží jen sběr streamerů.
- Deník na `/stav` u Twitche/Kicku ukazuje „celkem X ze 100 000 (z toho sběr streamerů Y)“.
- Proč: 29. 11. 2026 přetekl denní limit, i když stará pojistka počítala jen zápisy sběru streamerů a veřejných formulářů.
- Lokálně ověřeno: 2 000 veřejných požadavků + 47 fuzz vstupů zapsalo do D1 jen ~200 řádků (hlavně zakládání tabulek) –
  běžné prohlížení webu limit nevyčerpá; hlavní zapisovači jsou Crony.

## Město české scény (/mesto, 2026-12-03)
- Stránka v SPA (`strankaMesto` v `public/js/app.js`): data z `/api/zive` + `/api/streameri`, žádné zápisy.
- 3D vykreslení je samostatný ES modul `public/js/mesto3d.js` (Three.js + OrbitControls, sestavený esbuildem z `tools/mesto/mesto3d.src.js`
  skriptem `tools/mesto/sestav.sh`; výsledek se commituje). Načítá se dynamickým `import()` jen na /mesto, CSP `script-src 'self'` stačí.
- Výkon: domy jsou 2 sloučené geometrie (svítící / tmavé), majáky InstancedMesh, světla Points – pár vykreslovacích volání.
  Smyčka se zastaví, když město není vidět nebo je karta na pozadí; po odchodu ze stránky se vše uvolní (`zrus`).
- 2D náhrada (SVG v app.js) při ≤2 jádrech/≤2 GB paměti, chybějícím WebGL, „omezit pohyb“ nebo volbě návštěvníka (`hp_mesto_2d`).


## Pruh „Právě teď“ (2026-12-03/04)
- Prvek `#pruh` v `public/index.html`, logika `polozkyPruhu`/`vykresliPruh` v `app.js`. Data: `state.zive` (obnova 2 min) a `/api/radar`
  (stahuje se bez `no-store`, prohlížeč drží 10 min). Žádné zápisy do D1. Profilovky streamerů (živí s červeným kroužkem), jinak ikony.
- Pohyb přes CSS animaci, délka nastavená přes CSSOM; zastavení tlačítkem (`hp_pruh_stop`), myší/fokusem; při „omezit pohyb“ bez animace.

## Barvy podle hry (2026-12-03)
- `barvyHry()` v `app.js` po vykreslení stránky hry: barva z obrázku hry přes canvas (CORS), jinak z `data-a` (barva z názvu).
  Nastaví `--accent`/`--accent2` na `.hra-stranka` (CSSOM), pomalý pohyb pozadí, náhradní rozmazané pozadí z obalu.

## AI (stav 2026-12-04)
- `src/ai.js` `zeptejSe(env, messages, { ucel })`: 1) Groq (`GROQ_MODEL`), 2) Workers AI záloha (nejvýš `CF_AI_DENNE`/den).
- Groq: odhad tokenů (znaky/3), rovnoměrné zkrácení bloků „Text článku:“ (`zkratPodklady`), `max_completion_tokens` podle zbytku z `GROQ_TPM`,
  429 → čekat `retry-after` (≤ 25 s, max 2×), 413 → zkrátit, jinak záloha.
- Měření: každé volání připíše do `nastaveni.ai_<UTC den>` (JSON, atomicky `json_set`): `groq_poz/tok`, `cf_poz/tok`, `<ucel>_poz/tok`,
  `groq_zbyva` (z hlavičky Groq), chyby, `cf_strop`. Účely: `clanky`, `patche`, `preklady`, `ranni`, `jine`.

## Rozpis zápisů D1 podle úloh (2026-12-04)
- `src/mereni.js`: `sStitkem(stitek, fn)` (AsyncLocalStorage) – každý zápis se připíše štítku. Štítky: `behUlohy` = název úlohy
  (twitch, kick, rss, obsah, katalog, patche…), fetch = `api_<segment>` nebo `web_stranky`, Cron mimo úlohy = `cron_<název>`.
- Při ukládání měření se součty přičtou do `nastaveni.d1_rozpis_<UTC den>` (+1 zápis). Admin: tabulka „Kdo dnes zapisoval“.
- Zjištění 4. 12.: `api_zive` 46 % → `sberTwitchPokudStary` spouštěl sběr mezi Crony; práh zvýšen na 35 min.

## Rytmus sběru streamerů (stav 2026-12-04)
- `rytmusZapisu` (`src/prehled.js`): na Paid (rozpočet > 100 000) plný stav i statistiky v každém 15min běhu, minuty max. 20/běh.
  Na Free úsporně: plný stav po 30 min, statistiky po hodině.
- Odhad zápisů: Twitch + Kick ~2 000/h, obsah ~700/h, ostatní stovky → ~60–80 tis./den. ⚠️ Skutečnost 4.–5. 12. (Paid, sběr 15 min, nová data): 150–210 tis./den, z toho 74 % Twitch + Kick.

## Odebráno: 3D Město (2026-12-04)
- Stránka `/mesto` (Three.js) byla na webu 3.–4. 12.; na přání Michala odebrána. Archiv a postup vrácení: `tools/mesto/README.md`.

## Nové zdroje (2026-12-04)
- RSS Push Square + Pure Xbox (`src/zdroje.js`, 21 zdrojů).
- ProtonDB `https://www.protondb.com/api/v1/reports/summaries/<appid>.json` v `steamPodleId` (`src/hra-data.js`) → `steam.proton`.
- Xbox Game Pass `src/gamepass.js`: sigls (PC `fdd9e2a7-…`, konzole `f6f1f99f-…`) + displaycatalog (po 20, `fieldsTemplate=browse`),
  1× denně v Cronu psaní jen při `D1_LIMIT > 100000` (Paid), zámek `gamepass_beh` 20 h, výsledek `nastaveni.gamepass`
  (normalizované názvy po `cistyNazevMs`). Stránka hry: `info.gamepass = {pc, konzole}` podle přesné shody názvu.


## Herna – 3D vrstva (2026-12-04)
- Route `/herna` (`strankaHerna` v `app.js`): data `dataHerny()` z `state.zive`, `state.clanky`, `/api/akce`, `/api/katalog`, `/api/prehled`.
- 3D modul `public/js/herna3d.js` (`postavHernu(host, data, { onVyber, mobil })` → `{ zrus, zpet, jdiNa, obnov }`), zdroj `tools/herna/herna3d.src.js`.
  Předměty mají `userData.klic` (zive, novinky, akce, puls, slevy, hry, logo); `onVyber(klic)` → HTML panel `obsahPaneluHerny`.
- Textury obrazovek = plátno (canvas) s textem; cizí obrázky se do textur nekreslí (CORS by plátno zamkl).
- Pohledy kamery `POHLEDY`; při otevřeném panelu se předmět posune do volné části obrazu (PC vlevo, telefon nahoru).

- **Odebráno 4. 12. 2026** (pokyn Michala) – Herna už na webu není, archiv `tools/herna/`.

## Nová data: hráči, achievementy, speedrun, esport (2026-12-04)
- **Historie hráčů** (`src/hraci.js`): Cron obchodů už stahuje Steam žebříček (`GetMostPlayedGames`, 1 požadavek = 100 her). Nově se z něj
  každou hodinu uloží počet hráčů všech 100 her do `hraci_hodiny` → **0 požadavků navíc, ~2 400 zápisů/den + úklid** (pod 0,5 % rozpočtu).
  Graf na stránce hry (`/hra/…` i `/databaze/…`): denní maxima, dokud nejsou 2 dny, tak hodinový.
- **Achievementy** (`src/achievementy.js`): `GetGlobalAchievementPercentagesForApp` (bez klíče) + `GetSchemaForGame` (klíč `STEAM_API_KEY`, l=czech).
  Mezipaměť `hra_info` `ach-<appid>` 7 dní, obnova při zobrazení hry (1–2 požadavky, 1 zápis; při úsporném režimu se neukládá).
  „Kolik lidí hru dohrálo“ = achievement, jehož **popis na Steamu výslovně** mluví o dokončení hry/příběhu/kampaně (regex `DOKONCENI`,
  vyřazeny obtížnosti, časy, multiplayer). Když žádný takový není, ukáže se jen „Achievementy“ bez tvrzení o dohrání.
- **Čeští speedrunneři** (`src/speedrun.js`, `/speedrun`): speedrun.com API v1 neumí hledat podle země → pevný seznam her `HRY_SPEEDRUN`
  (české hry + populární speedrunové), u každé `records?top=100&scope=full-game&embed=players,category`, filtr `location.country.code` CZ/SK.
  ⚠️ Od 4. 12. večer: každou hodinu 10 her po jedné s pauzou 1,5 s (speedrun.com vracel 420), zámek `speedrun_hod` 50 min, při odmítnutí konec běhu. Původně: 1× denně (Cron psaní, zámek `speedrun_beh` 20 h), ~45 požadavků, 1 zápis (`katalog.speedrun`). ID her se pamatují. Twitch účet z profilu
  speedrun.com se propojí s naším streamerem. Hry, které se na speedrun.com nenajdou podle přesného názvu, hlásí deník AI.
- **Esport** (`src/esport.js`, `/esport`): PandaScore (bezplatný tarif Fixtures, 1 000 požadavků/h). Týmy `filter[location]=CZ|SK` (1× denně),
  zápasy `running`/`upcoming`/`past` (30 dní) s `filter[opponent_id]` → každou hodinu ~3 požadavky, 1 zápis (`katalog.esport`).
  Jen se Secretem `PANDASCORE_TOKEN`. Streamy v češtině/slovenštině a propojení na naše streamery podle Twitch loginu.
- Stránky `/speedrun` a `/esport` jsou ve skupině „Zahraj si“ v rozcestníku Hry, v `run_worker_first`, `seo.js` (meta + sitemap).

## Herní puls TV (2026-12-04) – `public/tv/` (od 5. 12. řízené z adminu: Režie TV, `src/tv.js`, `/api/tv` čte overlay každých 15 s, mimořádné vstupy každé 2 min)
- Statická stránka 1920×1080 pro OBS (Browser Source), škáluje se na okno. Smyčka bloků z veřejných /api (ranni, katalog, vydani, aktualizace,
  esport, clanky, radar, vyssi-nizsi, vyroci, akce, servery, speedrun) – každé kolo načte data znovu, 1× za 6 h `location.reload()`.
- Maskot **Puls** = inline SVG, animace jen CSS (třídy `mluvi`, `radost`, `premysli`, `ukazuje` na `#robot`). Žádné zápisy, žádné streamery.
- Plán: hlas (Azure TTS, 0,5 mil. znaků/měsíc zdarma, každý text namluvit jednou a uložit), Puls jako maskot i na webu.

## Doplněno 5. 12. 2026
- **Historie hráčů**: žebříček `GetMostPlayedGames` už neposílá `concurrent_in_game` → `hraciTed()` v `src/hraci.js` zjistí počet hráčů
  přes `ISteamUserStats/GetNumberOfCurrentPlayers` (100 požadavků/h po 20 najednou, v Cronu obchodů).
- **Začínající streameři** (`src/zacinajici.js`, `/zacinajici`, `/api/zacinajici`): 1× denně v Cronu psaní (zámek `zacinajici_beh` 20 h)
  přečte `streameri` (předvýběr max_divaku ≤ 225) a `snimky` za 14 dní; začínající = průměrná denní špička ≤ `HRANICE` (15).
  Tabulky: rostou (7 dní vs. 7 dní před tím, aspoň 2 dny vysílání v obou), pilni (hodiny), novi (`prvni_videno` za 7 dní). 1 zápis `katalog.zacinajici`.
  Pás na Živě (`pasZacinajicich` v app.js): živí do 15 diváků mimo top 24, pořadí podle denního hashe (spravedlivé střídání).
- **Kontrola faktů AI článků** (`SYSTEM_KONTROLA` v `src/psani.js`): odpověď `{"chyby":[], "nejiste":[]}`; chyby (rozpor, vymyšlený údaj,
  špatný překlad, reklama/pokyny + kontext: přisouzení, názor vs. fakt, oznámeno vs. vydáno, míchání zpráv, přehnaný nadpis, čas, hodnocení AI)
  blokují zveřejnění, nejisté jen poznámka „ověřit:“. Bez AI navíc: štítek platformy musí mít oporu v podkladech (regex `OPORA`).
  Pozor: kontrola dostává podklady zkrácenější než pisatel (článek + podklady se musí vejít do 8 000 tokenů/min Groqu).
- **Účely AI**: každé volání `zeptejSe` musí mít `{ ucel }` (clanky, preklady, patche, ranni) – jinak jde do „jine“ a na velký model.
- **Herní puls TV**: obrázky her – karta `library_hero`, fronta `library_600x900`, pozadí = rozmazaný obrázek aktuální hry; zprávy berou
  obrázek z článku (`clanky[].obrazek` podle `ranni.body[].clanek`).
- **Jedna stránka hry**: `/hra/:slug` a `/hra/steam/:id` → klient přepíše adresu na `/databaze/<igdb_slug>` (`history.replaceState`), server
  dává canonical (`m.kanon` v `seo.js`), mapa webu má každou adresu jen jednou.

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

Aktuální návrh nahrazuje starší popisy měření a fronty: per-request proxy DB, účetní dávka po všech waitUntil úlohách, členění podle UTC, atomické vypořádání d1_rezervace_v2. Stav je odhad (ne skutečná faktura), při havárii může chybět poslední flush. Rezervace počítá uložené zápisy i aktivní rezervace; nezahrne všechny souběžné nerezervované Crony. Push zpráva je připravená časovým lease před signálem a po 15 min bez potvrzení znovu způsobilá; staré hodnoty 1 kompatibilní. Sledované hry kontrolujeme podle nejstaršího checkpointu po 90, nejvýš 100 událostí na běh, checkpoint a zprávy společně. CSS rozděleno do zaklad.css, sekce.css, rozsireni.css bez změny kaskády; style.css zůstává kompatibilní vstup. Synchronizace je v public/js/sled-sync.js a API normalizace v src/api-parametry.js. Větev, ne produkce. Viz [audit](AUDIT-2026-12-17.md).
