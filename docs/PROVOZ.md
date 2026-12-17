# Provoz a řešení problémů

## Rychlá kontrola stavu
Otevři `https://web.hernipuls.workers.dev/api/stav`:
- `twitch.nastaveno` / `kick.nastaveno` – vidí Worker klíče? (`false` = Secret chybí nebo je v sekci Build)
- `twitch.posledni_beh.ok` / `kick.posledni_beh.ok` – poslední sběr proběhl? Při `false` je v `chyba` důvod.
- `zdroje[]` – stav každého RSS zdroje (`chyby` ≥ 5 = vypnutý).
- `zprav_z_rss`, `vlastnich_clanku`, `streameru_celkem`.

Logy: Cloudflare → Workers & Pages → web → **Logs** (observability je zapnutá).

## Časté problémy
| Příznak | Příčina / řešení |
|---|---|
| Nasazení selže „binding name already in use“ | Stejná proměnná je ve `vars` i jako Secret – jednu smaž. |
| Streameři prázdní | Zkontroluj `/api/stav` → `twitch` a `kick`. `/api/zive` čte přímo obě API; při výpadku obou použije D1 zálohu označenou `zaloha: true`, `zastarale: true` (nejvýše 40 min). `stav: "castecny"` znamená, že jeden zdroj neodpověděl. |
| Twitch `chyba: Twitch token HTTP 400/403` | Špatný `TWITCH_CLIENT_SECRET` – vygeneruj nový na dev.twitch.tv. |
| Kick nic nevrací | `kick.nastaveno` false nebo chyba tokenu – zkontroluj `KICK_CLIENT_SECRET`. |
| Počty sledujících „–“ | Kick je přes API nedává; u Twitche se doplňují postupně (15 kanálů na běh). |
| České novinky chybí | Zkontroluj v `/api/stav` zdroje s `jazyk: cs`. Pokud web změnil adresu RSS, oprav ji v `src/zdroje.js` a dej zdroji nové `id` (staré chyby by ho blokovaly). |
| D1 „daily limit exceeded“ / streameři zmizí odpoledne | Vyčerpaný denní limit zapsaných řádků (Free 100 000; od 4. 12. Paid = `D1_DENNI_LIMIT` 1 500 000; reset 01:00). Kolik se dnes zapsalo, ukazuje deník na `/stav` („Zápisy do databáze dnes“). Nad 55 000 se sám zapne úsporný režim (`USPORA_OD` v `src/prehled.js`); rytmus zápisů je v `rytmusZapisu()`. Živý seznam `/api/zive` jde i bez zápisů (přímo z Twitche/Kicku). Trvalé řešení: Workers Paid (5 $/měs.). Proměnná `MIN_STATISTIKY` už neexistuje. |
| Admin „Přístup odepřen“ | Zkontroluj Secret `ADMIN_HESLO` a přihlášení jménem `admin`; pokud používáš Cloudflare Access, ověř také jeho JWT nastavení (viz `NASTAVENI.md`). |
| Upozornění nechodí na iPhonu | iOS podporuje web push jen u webu přidaného na plochu. |

## Údržba
- **CHANGELOG.md** – po každé změně přidat záznam nahoru, nic nemazat.
- **docs/PRO-NOVY-CHAT.md** – aktualizovat stav a rozhodnutí.
- Data se uklízejí sama: RSS zprávy 90 dní (`UCHOVAT_DNI` v `src/sber.js`), scéna 35 dní, push zprávy 2 dny.


## Zálohy databáze (D1 Time Travel)
- Cloudflare D1 si sám pamatuje stav databáze po minutách: **na Free plánu 7 dní zpět** (Paid 30 dní). Nic se nenastavuje.
- Obnova (z počítače s Node.js, příkazy Wrangleru):
  1. `npx wrangler d1 time-travel info herni-puls-db --timestamp="2026-11-26T10:00:00+01:00"` – zjistí záložku k času.
  2. `npx wrangler d1 time-travel restore herni-puls-db --timestamp="2026-11-26T10:00:00+01:00"` – obnoví. Vrátí záložku, kterou jde obnovu vrátit zpět.
- Úplná kopie mimo Cloudflare: `npx wrangler d1 export herni-puls-db --remote --output=zaloha.sql` (doporučeno jednou za čas, soubor do repa nedávat – jsou v něm odběry upozornění).

## Hlídání chodu – stránka /stav
- Každá automatická úloha (RSS, Twitch, Kick, katalog, obsah, psaní) po doběhnutí zapíše větu do tabulky `denik` (src/denik.js).
- `/stav` ukazuje u každé úlohy Běží / Zpožděno / Stojí / Chyba podle stáří posledního záznamu a počet chyb za 24 h, pod tím deník AI.
- Když něco stojí: podívej se do Cloudflare → Worker `web` → Logs, a do deníku (text chyby).


## Rozpočet zápisů D1 (aktualizováno 2026-12-03 – platí tohle, ne starší popis)
- **Měří se všechny zápisy** (`src/mereni.js` obaluje `env.DB` u každého požadavku i Cronu, sčítá `meta.rows_written`
  vč. indexů). Součet dne je v `nastaveni.d1_zapisy_<YYYY-MM-DD>` – **UTC den**, protože D1 nuluje limit v 00:00 UTC (01:00 u nás v zimě).
  Instance drží neuložené zápisy v paměti nejvýš ~30 s / 50 řádků, po Cronu se ukládá vždy → součet může chvíli zaostávat o desítky řádků.
- **Hranice** (od 4. 12. procenta z `D1_DENNI_LIMIT`, na Workers Paid 1 500 000; níže čísla pro Free 100 000) (`src/ochrana.js`, `src/prehled.js`): **70 000** úsporný sběr streamerů · **80 000** `VEREJNE_STOP` – formuláře a importy
  odmítnuty (503), stránky her se zobrazí bez ukládání · **90 000** `CRONY_STOP` – vedlejší Crony se přeskočí, běží jen sběr streamerů.
- **Atomická rezervace** (`rezervujVerejneZapisy`): anketa, všechny POST trasy upozornění, import seznamu přání (1 000) a knihovny (250)
  si nejdřív podmíněným `UPDATE` rezervují jednotky v `nastaveni.d1_rezervace_<UTC den>`; podmínka = změřeno + rezervace ≤ 80 000.
  Dva souběžné požadavky si nevezmou stejný zbytek. Rezervace je horní odhad a do změřeného součtu se nepřičítá.
- **Při chybě čtení počítadla se zavírá** (fail-closed): formuláře odmítnuty, vedlejší Crony přeskočeny. Sběr streamerů běží dál
  (bere 0) – je to hlavní funkce webu a má vlastní ochranu.
- Rate-limit bindingy: `LIMIT_ZAPIS` (formuláře, hesla do adminu) při chybě odmítá; `LIMIT_DRAHE` (stránky her, hledání) při chybě pustí
  dál, aby výpadek limitu nezablokoval web.
- Kontrola stavu: `/stav` → řádek Twitch/Kick „Zápisy do databáze dnes: celkem X ze 100 000 (z toho sběr streamerů Y)“. Od 4. 12. přehlednější: admin → „Spotřeba limitů dnes“ (rozpočet 1 500 000, rozpis podle úloh, AI).


## Spotřeba limitů v adminu (od 2026-12-04)
Admin → rozbalit **Spotřeba limitů dnes**:
- **Zápisy do databáze** z denního rozpočtu (`D1_DENNI_LIMIT`), pojistky 80 % / 90 %.
- **Kdo dnes zapisoval** – rozpis po úlohách (od začátku měření). Když jedna úloha nečekaně roste, je to první místo, kam se podívat.
- **Groq** – požadavky z 1 000, tokeny z 200 000, „Groq sám hlásí: zbývá X“, chyby/limit.
- **Workers AI (záloha)** – volání z 40 (strop), tokeny; přesné neurony: Cloudflare → AI → Workers AI.
- **Na co se AI použila** a **tabulka 7 dní**.
Když panel ukazuje starý vzhled: zavřít záložku a otevřít admin znovu (rozbalení načte jen čísla, ne nový kód).

## Časté problémy (doplněno 2026-12-04)
| Příznak | Příčina / řešení |
|---|---|
| Zápisy D1 rostou nečekaně rychle | Admin → „Kdo dnes zapisoval“. 4. 12. to byl sběr na vyžádání v `/api/zive` (opraveno). |
| Článek má model `cf:…` místo `groq:…` | Groq selhal (limit, klíč). Admin → Groq řádek „selhal X×“; ověř `GROQ_API_KEY`. |
| Výtky kontroly faktů anglicky | Starší články (před 4. 12. 10:25); nové jsou česky. |
| Článek čeká „plný text nemá ani jeden zdroj“ | V poznámce je web, ze kterého se text nenačetl – oprav čtení webu (`textStranky` v `src/psani.js`) nebo zveřejni ručně po kontrole. |
| AI záloha „Denní strop dosažen“ | Workers AI se 40× denně nepovolá kvůli nákladům; zítra se obnoví, případně zvednout `CF_AI_DENNE`. |
| Admin hlásí Groq 0 % ale D1 vysoko | Jsou to dva různé limity – D1 = databáze, Groq = AI. |

## Přímý přístup k D1 z Claude (od 2026-12-04)
Konektor „Cloudflare Developer Platform“: `d1_database_query` s id `c2962ce9-e393-4606-8734-b517dff06679`. Jen čtecí dotazy, např.:
`SELECT klic, hodnota FROM nastaveni WHERE klic IN ('d1_zapisy_<den>','d1_rozpis_<den>','ai_<den>','twitch_stav','kick_stav')`.

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

Po nasazení zkontrolovat: redakci query v nastavení Workeru, OBS přesměrování a cookie (i s pruhledne/karta), admin a TV, import wishlist přes POST, push na reálném zařízení, smazání a retry po 429, kontrolu nejstarších sledovaných her, D1 skutečné metriky vs admin. Interní pojistky nejsou záruka účtu: neměří všechny fakturační položky, při havárii před zápisem mohou chybět data. Nejdřív lokální `node --test tools/audit-regrese.mjs` a `bash tools/kontrola.sh`, následně smoke a zátěž na lokální kopii, ne na produkci. Při rollbacku verze s původním push kódem neumí nové timestampy odeslano; před rollbackem prověřit frontu na izolované kopii a plán převodu, neprovádět neověřené produkční SQL. Podrobnosti [audit](AUDIT-2026-12-17.md).
