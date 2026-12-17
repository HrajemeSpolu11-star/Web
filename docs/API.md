# API (`/api/…`)

Veřejné API používá převážně GET a vrací krátce cachované JSON. Od opravy 2026-12-17 ve větvi audit/2026-12-17-opravy je import Steamu `POST /api/wishlist` s JSON a bez veřejné cache. Původní GET bude po nasazení vracet 405. Další zápisy jsou v `/api/push/*` (POST) a `/api/admin/*`.

## Novinky
| Metoda a cesta | Popis |
|---|---|
| `GET /api/clanky?limit=1–100&platforma=PC\|PS5\|Xbox\|Switch&jazyk=cs\|en&q=text` | Vlastní články + RSS zprávy, nejnovější první |
| `GET /api/clanek/:id` | Jeden článek (`p…` = vlastní, 24 hex = RSS) |

## Streameři a hry
| Metoda a cesta | Popis |
|---|---|
| `GET /api/zive` | `{ streamy, hry, cas, primo, stav, zdroje }` při přímém načtení; D1 nouzová záloha vrací také `zaloha: true`, `zastarale: true`. Platnost D1 zálohy je nejvýše 40 min |
| `GET /api/streameri?razeni=sledujici\|divaci\|hodiny\|rust&platforma=twitch\|kick&q=&hra=` | Žebříček (max 300), živí nahoře |
| `GET /api/streamer/:platforma/:login` | Profil: statistiky, `snimky` (90 dní), `hry`, `odkazy` |
| `GET /api/streamer-extra/twitch/:login` | `{ rozvrh, klipy }` z Twitche (cache 1 h) |
| `GET /api/hry` | Hry za 30 dní: kolik živě, diváci, počet streamerů |
| `GET /api/hra/:slug` | Detail hry: `zive`, `nejvic`, `clanky` |
| `GET /api/prehled` | `{ graf, tyden: { rust, divaci, hodiny, hry }, milniky, kalendar }` |
| `GET /api/stav` | Stav sběru: RSS zdroje, Twitch, Kick, počty |

## Upozornění (Web Push)
| Metoda a cesta | Tělo | Popis |
|---|---|---|
| `GET /api/push/klic` | – | Veřejný VAPID klíč |
| `POST /api/push/odber` | `{ endpoint, oblibeni: ["twitch:login", …] }` | Uloží/aktualizuje odběr |
| `POST /api/push/zrusit` | `{ endpoint }` | Smaže odběr |
| `POST /api/push/zpravy` | `{ endpoint, potvrzeni: true }` | Service worker vyzvedne připravené zprávy bez smazání; starší klient bez příznaku zachová původní smazání při vyzvednutí. |
| `POST /api/push/potvrdit` | `{ endpoint, ids: [1,2] }` | Po zobrazení smaže maximálně 4 potvrzené zprávy daného odběru. |

## Admin (Cloudflare Access, nebo – dokud Access není nastaven – heslo `ADMIN_HESLO` přes Basic Auth se jménem `admin`; POST navíc `Origin` = web a hlavička `X-Admin: 1`)
- `GET /api/admin/limity` (od 4. 12. 2026) – spotřeba limitů: zápisy D1 a rozpis po úlohách, Groq (oba modely), Workers AI, 7 dní.
| Metoda a cesta | Popis |
|---|---|
| `GET /api/admin/ja` | Přihlášený e-mail, stav AI |
| `GET /api/admin/prispevky?stav=koncept\|publikovano\|zamitnuto` | Seznam článků |
| `GET /api/admin/prispevek/:id` | Jeden článek |
| `POST /api/admin/prispevek` / `POST /api/admin/prispevek/:id` | Vytvořit / upravit (`stav: koncept\|publikovano`) |
| `POST /api/admin/prispevek/:id/stav` | Změna stavu |
| `POST /api/admin/napis-ted` | Nechat AI napsat článek hned |
| `GET /api/admin/streameri?q=` | Seznam streamerů pro správu |
| `POST /api/admin/streamer/:id` | `{ skryty, overeno, odkazy: { web, youtube, instagram, tiktok, x, discord } }` |

## Ostatní
- `GET /sitemap.xml`, `GET /robots.txt` – generuje Worker.

## `GET /api/katalog`
Herní katalog pro hlavní stránku. Klíče: `epic_zdarma`, `epic_brzy`, `steam_zdarma`, `steam_slevy`, `steam_top`,
`steam_nove`, `steam_brzy`, `steam_hrane`, `gog_trend`, `gog_slevy` (pole her: `nazev`, `url`, `obrazek`, `obchod`,
`cena`, `puvodni`, `mena`, `sleva`, `od`/`do`, `hracu`), `stav.chyby`, `cas`. Cache 10 min. Když data chybí, sběr se spustí hned.

## `GET /api/obsah`
`videa` (YouTube: `url`, `nahled`, `nazev`, `cas`, `streamer`), `klipy` (Twitch, 7 dní, podle zhlédnutí), `recenze` (články typu Recenze, české první). Cache 10 min.

## `GET /api/cesko`
Co hraje Česko: `od`, `do`, `data_od`, `celkem {hodin, hodin_pred, zmena}`, `hry[]` (`hra`, `slug`, `poradi`, `hodin`, `hodin_pred`, `zmena` %, `novinka`, `spicka`, `kick_podil` %, `streameru`), `nahoru[]`, `novinky[]`. Cache 15 min.

## `GET /api/report?tyden=2026-W48 | aktualni`
Týdenní report (bez parametru poslední celý týden): `souhrn` (hodin, zmena, hodin_twitch/kick, prumer_divaku, spicka, kanalu, pokryti %), `vety[]`, `hry[]`, `streameri {divaci, hodiny, rust}`, `udalosti[]`, `tydny[]`. Cache 30 min (běžící týden) / 1 den.

## `GET /api/hra/:slug` (rozšířeno)
Navíc `info {steam, gog, epic, cas}` z obchodů, `statistiky {hodin7, spicka7, dny[]}` a `klipy[]`.

## `GET /api/cestina?q=… | filtr=sleva|zdarma|dabing|vse`
Hry ze Steamu s češtinou (`cestina`: 0 bez, 1 titulky, 2 dabing, null neověřeno), cenou a `min90`. S `q` hledá v databázi a případně na Steamu (max. 4 požadavky). Cache 1 h (hledání) / 15 min.

## `GET /api/steam-hry?ids=1,2,3`
Aktuální údaje her podle Steam ID (max. 300).

## `POST /api/push/hlidat` / `POST /api/push/nehlidat`
Tělo `{endpoint, steam_id, nazev, cil}` (cil = cílová cena v Kč, null = jakákoliv sleva). Odběr musí být platná push adresa.


## Další veřejné endpointy (aktuální stav)
| Metoda a cesta | Popis |
|---|---|
| `GET /api/servery` | Stavové informace herních služeb a platforem. |
| `GET /api/studia`, `GET /api/studio/:slug` | Česká studia a detail studia. |
| `GET /api/akce`, `GET /api/oficialni`, `GET /api/youtube-zive` | Herní akce, oficiální Twitch kanály a živá YouTube videa. |
| `GET /api/vydani`, `GET /api/ranni`, `GET /api/aktualizace`, `GET /api/vyroci` | Vydání, ranní přehled, aktualizace her a výročí. |
| `POST /api/wishlist` | JSON `{ steam: "…", druh: "knihovna" nebo "" }`. Same-origin Origin, nejvýš 1024 B tělo, 200 znaků profilu; bez cache. Načte veřejný seznam přání nebo knihovnu (knihovna vyžaduje `STEAM_API_KEY`). Do D1 se ukládají jen herní ID/názvy. |
| `GET /api/databaze`, `GET /api/databaze-filtry`, `GET /api/databaze/:slug` | Hledání, filtry a detail databáze her. |
| `GET /api/radar`, `GET /api/trendy`, `GET /api/cenovy-radar`, `GET /api/analytika` | Herní radar, trendy, cenový radar a analytika. |
| `GET /api/ceska-scena`, `GET /api/stav-systemu`, `GET /api/moje-hry` | Česká scéna, deník/stav systému a přehled lokálně sledovaných her. |
| `GET /api/ceny-obchodu/:steamAppId`, `GET /api/hra-steam/:steamAppId` | Ceny v dalších obchodech a detail hry podle Steam ID. |

`/api/streameri` vrací nejvýše 300 položek; řazení živých kanálů je vždy před zvoleným kritériem. `peak_in_game` ve Steam API je klouzavá špička za 24 hodin, nikoli kalendářní maximum.

## Nové (2026-12-04)
| Endpoint | Popis |
|---|---|
| `GET /api/speedrun` | Čeští a slovenští speedrunneři ze speedrun.com (záznamy: hráč, země, hra, kategorie, místo, čas, video, propojení se streamerem). |
| `GET /api/esport` | Zápasy českých a slovenských týmů z PandaScore: `zive`, `pristi`, `vysledky`, `tymy`, `zapnuto` (je klíč). |
| `GET /api/hra/:slug`, `/api/hra-steam/:id` | Navíc `pas.hraci` (historie počtu hráčů: `hodiny` 48 h, `dny` max/průměr 90 dní, `rekord`) a `pas.achievementy` (`celkem`, `prumer`, `pasma`, `nejvzacnejsi`, `nejcastejsi`, `dohrani`). |

## Nové (2026-12-05)
| Endpoint | Popis |
|---|---|
| `GET /api/zacinajici` | Začínající streameři (průměrná denní špička ≤ 15): `rostou`, `pilni`, `novi`, `aktivnich`, `hranice`, `cas`. Počítá se 1× denně. |

## Další adresy (doplněno 5. 12. 2026 podle `src/index.js`)
| Metoda a cesta | Popis |
|---|---|
| `GET /api/anketa`, `POST /api/anketa` | Anketa týdne; hlasování je veřejný zápis (limit `LIMIT_ZAPIS` + rezervace rozpočtu D1) |
| `GET /api/co-hrat?n=…` | Co hrát (i s přáteli – počet hráčů `n`) |
| `GET /api/hitparada` | Týdenní hitparáda her |
| `GET /api/zprava` | Měsíční zpráva o české scéně |
| `GET /api/nove-cesky` | Hry, které nově dostaly češtinu |
| `GET /api/srovnani?ids=…` | Srovnávač her (`/porovnat-hry`) |
| `GET /api/vyssi-nizsi` | Data pro denní minihru Vyšší, nebo nižší? |
| `GET /api/zajimavosti` | Zajímavosti pro Herní puls TV – napsala AI z dat webu (posledních 12 neskrytých) |
| `GET /tv/rezie` | Režie Herní puls TV (pauza, skryté položky, vypnuté bloky, schvalování, „Puls řekne“, pruh, připnutí) – jen čtení, bez mezipaměti | (od 10. 12. jen s klíčem TV, dřív veřejně /api/tv)
| `GET/POST /api/admin/tv` | Admin: čtení a změna režie TV (`{"akce":"pauza|dalsi|blok|skryt|schvalit|schvalovani|rekni|pruh|pripnout|vychozi", …}`) |
| `GET /rss-facebook.xml` | Kanál pro Facebook (Zapier → příspěvky na stránce): ranní přehled, AI článek dne, nové hry zdarma; posledních 3 dní, mezipaměť 15 min |
| `POST /api/chyba-prohlizece` | Provozní log: hlášení chyby z prohlížeče (`{zprava, soubor, radek, stranka}`, max 2 KB). Jen s `Origin` webu, limit `LIMIT_ZAPIS` na IP, strop 50/den, vždy `204` |
| `GET /api/admin/provoz` | Admin, záložka Provoz: `{dnes, dny}` – dnešek počítaný živě + uložené souhrny posledních 30 dní |
| `GET /rss.xml` | RSS kanál webu – jen naše zveřejněné články (AI označené „[Napsala AI]“), mezipaměť 30 min |

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

Kanonické parametry definuje src/api-parametry.js; stejný výběr používá handler i cache. q a dotaz se normalizují, ids/s mají nejvýš 4100 znaků, ostatní parametry 200; nadlimitní vstup 400. Neznámé parametry ignorovány. Push /zrusit může při vyčerpání rozpočtu vrátit 503; klient smazání nepotvrdí falešně. TV po autorizovaném GET s klíčem přesměruje na čistou /tv/ s cookie a zachová ostatní parametry. Stav jen ve větvi, viz [audit](AUDIT-2026-12-17.md).
