# Databáze (Cloudflare D1 `herni-puls-db`)

Tabulky se vytvářejí v modulech, které je používají (`CREATE TABLE IF NOT EXISTS`). Migrace sloupců jsou rozdělené podle modulu a používají `PRAGMA table_info`; ne všechny migrace jsou součástí `zajistiSchemaTwitch()`. Ruční SQL není běžně potřeba. Data si můžeš prohlédnout v Cloudflare → D1 → herni-puls-db → Explore Data / Console.

## Novinky a články
- **`clanky`** – zprávy z RSS: `id` (hash URL), `url`, `nadpis`, `perex`, `obrazek`, `zdroj_id`, `jazyk`, `platformy` (JSON), `typ`, `datum`, `ziskano`. Mažou se po 90 dnech (`UCHOVAT_DNI` v `src/sber.js`).
- **`zdroje`** – stav RSS zdrojů: `posledni`, `chyby` (po 5 chybách se zdroj vypne), `etag`, `lastmod`, `stav`.
- **`prispevky`** – vlastní články (AI i ruční): `nadpis`, `perex`, `text` (jednoduchý markdown), `stav` (koncept/publikovano/zamitnuto), `autor` (ai/rucne), `poznamka` (co našla kontrola), `den`, časy.
- **`pouzite`** – ze kterých RSS zpráv už vznikl článek.

## Streameři
- **`streameri`** – jeden řádek na kanál. `id` (Twitch user id, Kick = `k` + id), `platforma`, `login`, `jmeno`, `popis`, `profilovka`, `banner`, `typ` (partner/affiliate), `sledujici` (+`sledujici_cas`), `prvni_videno`, `posledni_zive`, `posledni_stream`, `pocet_streamu`, `max_divaku`, `posledni_hra`, `profil_cas`, `skryty`, `overeno`, `odkazy` (JSON), `rozvrh_cas`, aktuální živé údaje `zive_cas`, `zive_hra`, `zive_titulek`, `zive_divaci`, `zive_zacatek`, `zive_nahled`.
- **`snimky`** – denní statistiky `(user_id, den)`: `sledujici`, `max_divaku`, `minut` (odvysíláno).
- **`hry_streamera`** – `(user_id, hra)`: `minut`, `posledni`.
- **`hry`** – seznam her: `slug`, `nazev`, `posledni`.
- **`scena`** – `(cas, platforma)`: počet streamů a diváků v každém běhu (graf scény). Maže se po 400 dnech (kód v `src/twitch.js`; dřív tu chybně stálo 35).
- **`udalosti`** – `(typ, user_id, den)`: `rekord` (nový rekord diváků) a `milnik` (překonaný počet sledujících), `hodnota`, `cas`.
- **`rozvrh`** – `(user_id, zacatek)`: plánované streamy z Twitche na 7 dní.

## Upozornění
- **`push_odbery`** – `id` (hash endpointu), `endpoint`, `oblibeni` (JSON), časy.
- **`push_zpravy`** – fronta zpráv pro odběr (`titulek`, `text`, `url`, `odeslano`). Mažou se po 2 dnech nebo po vyzvednutí.

## Systémové
- **`nastaveni`** – klíč/hodnota: `twitch_token`, `kick_token`, `twitch_stav`, `kick_stav`, `twitch_zamek`, `vapid` (klíče pro push – **neměnit**, jinak přestanou fungovat existující odběry).

## `katalog` (src/katalog.js)
| sloupec | význam |
|---|---|
| `klic` | např. `steam_slevy`, `epic_zdarma`, `stav` |
| `data` | JSON pole her (u `stav` objekt s chybami) |
| `cas` | čas uložení (ms) |

## `videa`, `klipy`, `obsah_stav` (src/obsah.js)
- `videa`: id videa (Shorts s předponou `s:`), streamer_id, nazev, cas. Maže se po 60 dnech.
- `klipy`: id, streamer_id, url, nazev, nahled, zhlednuti, delka, hra_id, cas. Maže se po 14 dnech.
- `obsah_stav`: `yt:<streamer_id>` = ID YouTube kanálu nebo chyba (+ odkaz, ze kterého se hledal), `kl:<streamer_id>` = čas posledních klipů.

## `hry_den` (src/prehled.js)
Klíč (den, hra, platforma). `divako_minut` (÷60 = hodiny sledování), `minut` (minuty vysílání všech streamů), `max_divaku`, `max_streamu`, `slot` (15min běh – brání dvojímu započtení). Drží se 400 dní.

## `hra_info` (src/hra-data.js)
slug → JSON s daty ze Steamu, GOGu a Epicu, `cas`. Platnost 12 h, obnova na pozadí.

## `hry.twitch_id`
Twitch ID hry (z /streams), páruje klipy ke hře.

## `steam_hry`, `ceny_historie`, `hlidani` (src/hlidac.js)
- `steam_hry`: id (Steam appid), nazev, norm (pro hledání), obrazek, cestina (0/1/2/null), cena, puvodni, sleva, zdarma, vychazi,
  kladne, recenzi, jazyky_cas (ověřeno – znovu po 30 dnech), cena_cas (znovu po 6 h, hlídané každou hodinu), pridano.
- `ceny_historie`: (id, den) → nejnižší cena dne a sleva. 400 dní.
- `hlidani`: (odber_id, steam_id) → nazev, cil, upozorneno (cena, při které už upozornění odešlo), cas. Maže se s odběrem.


## Další provozní tabulky a sloupce (doplněno 2026-12-01)
- **`hraci_den`** (`src/trendy.js`) – `(id, den)` je primární klíč; `spicka` uchovává nejvyšší hodnotu Steam `peak_in_game`, kterou jsme během daného kalendářního dne pozorovali. Steam údaj sám představuje klouzavou špičku za posledních 24 hodin, nikoli přesné kalendářní maximum. Uchovává se top 10 her a 400 dní historie.
- **`mezipamet`** (`src/mezipamet.js`) – sdílené výsledky drahých výpočtů v D1: `klic`, JSON `data`, čas `cas` a časový zámek `zamek`.
- **`streameri.minut30`, `streameri.rust30`, `streameri.souhrn_den`** (`src/souhrny.js`) – předpočítané minuty vysílání a změna sledujících za 30 dní a datum posledního výpočtu.
- **`nastaveni.d1_zapisy_<YYYY-MM-DD>`** (UTC den, od 3. 12. 2026) – změřený součet VŠECH zápisů do D1 (`src/mereni.js`); z něj počítají pojistky
  (procenta z `D1_DENNI_LIMIT`). **`d1_rozpis_<den>`** – totéž rozepsané podle úloh (JSON), **`d1_rezervace_<den>`** – atomické rezervace formulářů
  a importů, **`ai_<den>`** – spotřeba AI (Groq 120B/20B, Workers AI, podle účelu), **`gamepass`** – katalog Xbox Game Pass (normalizované názvy).
- *(Starší, stále používané sběrem streamerů jako dílčí údaj:)* **`nastaveni.zapisy_<YYYY-MM-DD>`** – denní počítadlo skutečných zápisů ze sběru a konzervativního odhadu veřejných operací. Wishlist import si předem rezervuje až 1 000 jednotek; opakované beze změny existujících položek `sledovane` nevytvářejí UPDATE zápisy.
- **`hraci_hodiny`** (`src/hraci.js`, od 4. 12. 2026) – počet hráčů ze Steamu po hodinách: `id` (Steam appid), `hod` (epoch hodina), `hraci`.
  Hry = top 100 Steam žebříčku, počet hráčů přes GetNumberOfCurrentPlayers (Cron obchodů, 100 řádků/h), drží se 90 dní (úklid 1× denně ve 3:xx UTC). Jen primární klíč, žádný index navíc.
- **`hra_info` klíč `ach-<appid>`** – achievementy hry (procenta + názvy, mezipaměť 7 dní, `src/achievementy.js`).
- **`katalog` klíče `speedrun`** (čeští speedrunneři, každou hodinu 10 her po jedné – od 4. 12.) a **`esport`** (zápasy týmů CZ/SK, každou hodinu, jen s `PANDASCORE_TOKEN`).
- **`katalog` klíč `zacinajici`** (od 5. 12. 2026, `src/zacinajici.js`) – denní přehled začínajících streamerů (rostou / nejpilnější / noví).
- **`nastaveni` zámky** `speedrun_hod` (50 min, od 4. 12. večer; starý `speedrun_beh` už se nepoužívá) a `zacinajici_beh` (20 h).

## Další tabulky (doplněno 5. 12. 2026 podle kódu)
⚠️ = roste průběžně, **nikdy nad ní automaticky nezakládat index** (viz `CLAUDE.md`, bod 5).
- **`ankety`** (`src/anketa.js`) – otázka týdne: `tyden`, `otazka`, `moznosti` (JSON). **`anketa_hlasy`** ⚠️ – hlasy: `tyden`, `zarizeni`, `volba`, otisk `ip`.
- **`cestina_zmeny`** (`src/hlidac.js`) – kdy hra dostala/ztratila češtinu: `id`, `nazev`, `den`, `z`, `na`.
- **`denik`** ⚠️ (`src/denik.js`) – deník AI pro `/stav`: `cas`, `uloha`, `ok`, `text`.
- **`hitparada`** (`src/hitparada.js`) – týdenní hitparáda her: `tyden`, `druh`, `od`, `data` (JSON).
- **`igdb_hry`**, **`igdb_hraci`** (`src/igdb-hra.js`), **`igdb_detail`**, **`igdb_preklad`** ⚠️ (`src/databaze.js`) – mezipaměť IGDB
  (JSON `data`, `cas`) a český AI popis hry (`popis`, `pribeh`, `model`). Rostou s počtem otevřených her.
- **`patche`** ⚠️ (`src/patche.js`) – aktualizace her ze Steamu: `gid`, `appid`, `hra`, `nadpis`, `url`, …
- **`nastaveni` klíč `gamepass_zmeny`** (od 5. 12., `src/gamepass.js`) – co přibylo/odešlo z Game Passu za 30 dní (max. 200), 1 zápis denně; `gamepass` nově obsahuje i `t` (ID → název).
- **`nastaveni` klíč `hlas_<YYYY-MM>`** – počet znaků, které Puls tento měsíc nechal přečíst (Azure), 1 zápis na novou větu.
- **`nastaveni` klíč `zajimavosti`** – zajímavosti pro TV od AI (posledních 48, JSON), 1 zápis za hodinu.
- **`nastaveni` klíč `tv_klic`** – tajný klíč adresy Herní puls TV pro OBS (32 hex znaků, mění se tlačítkem „Nová adresa“ v adminu).
- **`nastaveni` klíč `tv_rezie`** (od 5. 12., `src/tv.js`) – režie Herní puls TV, 1 řádek, zapisuje se jen při kliknutí v adminu.
- **`provoz_chyby`** (od 7. 12., `src/provoz.js`) – provozní log: `den` (UTC), `druh` (`server` = odpovědi 5xx, `prohlizec` = chyby z prohlížečů), `klic` (stav + adresa bez proměnných částí / stránka + text chyby), `pocet`, `zprava` (poslední příčina, očištěná `verejnyText`), `posledni`. Stejná chyba = 1 řádek s počtem. Pevný denní strop přímo v SQL: server 500, prohlížeče 50 započtení; nad ním se nezapíše nic. Bez IP adres. Maže se po 30 dnech.
- **`provoz_souhrn`** (od 7. 12., `src/provoz.js`) – `den`, `data` (JSON souhrn dne: úlohy z `denik`, chyby, zápisy D1, AI, zprávy, články, špička `scena`, hodnocení 🟢/🟡/🔴). 1 řádek denně (první běh `*/15` po půlnoci UTC), drží se 30 dní.
- **`ranni`** (`src/ranni.js`) – ranní přehled po dnech: `den`, `data` (JSON).
- **`sledovani`** (`src/sledovani.js`) – „Sledovat hru“: `odber_id` (push odběr), `slug`, `nazev`, `steam_id`. **`sledovani_hry`** – stav sledovaných her: `posledni`, `sleva`, `vydani_ozn`.
- **`studia_zpravy`** ⚠️ (`src/studia.js`) – zprávy českých studií: `id`, `studio`, `druh`, `nazev`, …

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

Bez přidávání tabulek nebo indexů: nastaveni.d1_rezervace_v2_<UTC den> obsahuje aktivní rezervace, po ukončení požadavku se odečtou ve stejné dávce jako součet d1_zapisy_<den> a rozpis d1_rozpis_<den>. Starý klíč d1_rezervace_<den> se nepoužívá v nové implementaci; neodstraňovat ručně, doběhne běžná expirace. Push_zpravy.odeslano: 0 = čeká, >0 = čas připravení v ms (historická 1 je expirovaný lease); potvrzené zprávy se smažou, nepotvrzené lze znovu poslat po 15 min, retence 2 dny. sledovani_hry.posledni nyní skutečný checkpoint každé hry; historické nastaveni.sledovani_beh je pouze spodní hranice, již se neposouvá. D1 produkce se přímo neměnila.
