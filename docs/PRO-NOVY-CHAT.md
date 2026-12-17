# Podklady pro nový chat (předání projektu)

> **Nejnovější opravná větev 2026-12-17:** [AUDIT-2026-12-17.md](AUDIT-2026-12-17.md). Opravy 1–13 a 15–20 dle původního auditu jsou implementované nebo ošetřené v rozsahu popsaném v záznamu; Azure klíč chybí. Main a Cloudflare produkce se neměnily. Osm izolovaných mock scénářů prošlo, plný Node/Worker build a E2E nejsou potvrzené. Nenavazuj na staré GET wishlist, společný checkpoint ani staré počítadlo rezervací v nové větvi.


Tento dokument vlož (nebo odkaž) na začátek nového chatu s AI. Obsahuje vše podstatné, aby se dalo
navázat bez čtení celé historie. **Aktualizuj ho, když se změní stav nebo rozhodnutí.**


> **Stav 5. 12. 2026 (odpoledne) – PŘEČTI ÚPLNĚ PRVNÍ, přepisuje starší údaje níže (blok „Stav 4. 12.“ i sekce dál).**
>
> **Adresa a provoz**
> - Web: **https://web.hernipuls.workers.dev** (od 5. 12.; Michal změnil podadresu účtu `hrajemespolu11` → `hernipuls`, stará adresa
>   nefunguje a týká se všech 11 Workerů účtu). Vlastní doména zatím není – doporučena `hernipuls.cz` u VEDOSu (160 Kč/rok); Michal
>   ji koupí sám, pak: Cloudflare → doména, NSSET u VEDOSu, custom domain pro Worker `web`, přesměrování z workers.dev, `SITE_URL`, nová vlastnost GSC.
> - Google Search Console: ověřená stará adresa (soubor `/googled8b360c29b8c39fa.html`, NEMAZAT). Na novou adresu přidat novou vlastnost + sitemap.xml.
> - Skutečné zápisy D1 (bez návštěvníků!): 4. 12. = 208 806/den, 5. 12. ~150 tis. → 4,5–6,3 mil./měsíc = 9–13 % z 50 mil. v ceně.
>   74 % dělá sběr Twitch + Kick (snímky po 15 min). Návštěvníci hlavně čtou – i 10 000/den by zápisy zvedli jen o jednotky procent;
>   rostly by požadavky Workeru (10 mil./měsíc v ceně, statické soubory zdarma) – odhad ~3 mil./měsíc. Úspora, kdyby bylo potřeba:
>   ukládat snímek streamera jen při změně (nabídnuto, NErealizováno). Sběr na 30 min NEvracet (Michal chce 15).
> - Groq: velký model ~15 % tokenů/den, záloha Cloudflare AI 0×. Přechod na vlastní server (VPS) Michalovi nedoporučen – limity jsou
>   v cizích službách (Groq, speedrun.com, Twitch, Steam), ne v Cloudflaru; Hetzner v 2026 zdražil a omezuje nové servery.
>
> **Klíče (Cloudflare Secret)**: `GROQ_API_KEY`, `ADMIN_HESLO`, `TWITCH_CLIENT_SECRET`, `KICK_CLIENT_SECRET`, **`STEAM_API_KEY` a `PANDASCORE_TOKEN`
> (oba vložil Michal 4. 12.)**. Azure (hlas pro Pulse) zatím ne.
>
> **Co přibylo 4.–5. 12. (podrobně CHANGELOG.md)**
> 1. **Uvítací karta** – lidštější text („Ahoj! Všechno o hrách máš tady pohromadě.“ + 3 štítky + upřímná AI poznámka; jméno Michala tam NENÍ).
> 2. **Navigace A + C** (schválil Michal): lišta **Domů · Novinky · Hry · Slevy · Streameři · Soutěže**, každá karta malé menu (`MENU_KARET`,
>    `KARTA_SEKCE` v app.js); záložky pod nadpisy stránek se berou z menu karty (`hubHry`). Domů: **12 dlaždic** s živými čísly
>    (Hry zdarma, Slevy, Kdo je živě, Vychází, Aktualizace, Stav serverů – při výpadku červeně, Esport, Speedrun + bývalé „Vyzkoušej“).
>    Z Domů odebráno se souhlasem: řada 3 čísel v úvodu (počet zpráv je ve větě „Tep…“), pruh výpadku serverů, sekce „Vyzkoušej“.
> 3. **Jedna stránka hry**: `/hra/…` přesměruje na `/databaze/<igdb_slug>`, když hru známe v databázi (canonical + mapa webu jen jednou).
>    Co dnes hrát má svislé obaly ze Steamu (`library_600x900`). Kalendář a Co dnes hrát si nechaly tlačítka (malé plakáty by je odebraly).
> 4. **Nová data**: historie počtu hráčů (top 100 Steamu po hodinách, `hraci_hodiny`, 90 dní – `GetNumberOfCurrentPlayers`, protože žebříček už
>    neposílá „teď“), achievementy „kolik lidí hru dohrálo“ (jen když to výslovně říká popis achievementu), **čeští speedrunneři** `/speedrun`
>    (každou hodinu 10 her po jedné – speedrun.com jinak vrací 420; zámek `speedrun_hod`), **esport** `/esport` (PandaScore, 109 týmů CZ/SK).
> 5. **Začínající streameři** (5. 12., Michal: „nediskriminovat, povzbudit sdílení“): pás „Začínající streameři“ na Živě pod velkými –
>    živí **do 15 diváků**, pořadí se denně zamíchá; stránka **`/zacinajici`** (záložka Začínající): průměrná denní špička za 14 dní ≤ 15,
>    tabulky Kdo nejvíc roste / Nejpilnější / Nově u nás, sdílení jako obrázek. Výpočet 1× denně (`src/zacinajici.js`). Filtr „Malí (do 50)“ na Živě zůstal.
> 6. **Herní puls TV** `/tv/` – overlay 1920×1080 pro OBS (`?pruhledne=1`, `?karta=N`), maskot **Puls** (žlutý robot s EKG pusou, BEZ sluchátek,
>    jméno „Puls“, ne Pulsík), 13 bloků z dat webu (zprávy, zdarma, slevy, radar, nejhranější, kvíz vyšší/nižší, vydání, aktualizace, akce,
>    historie, esport, speedrun, servery), obrázky her ze Steamu + rozmazané pozadí hry. Bez streamerů a bez cizích videí (DMCA).
>    Další možné kroky: hlas Azure TTS (0,5 mil. znaků/měsíc zdarma), Puls jako maskot i na webu, okno „Puls hraje“ (vlastní minihra) – nic neschváleno.
> 7. **AI články**: kontrola faktů vrací `{"chyby", "nejiste"}` – chyby blokují zveřejnění, nejisté jsou jen poznámka „ověřit:“
>    (dřív hlásila i převyprávění a věci ze zkrácených zdrojů). Nově hlídá **kontext**: kdo co řekl, názor ≠ fakt, oznámeno ≠ vydáno,
>    míchání nesouvisejících zpráv, přehnaný nadpis, čas, vlastní hodnocení AI; štítek platformy musí mít oporu v podkladech.
> 8. **Opravy**: aktualizace her šly omylem na velký model a v adminu jako „Ostatní“ (štítek `ucel` byl u `db.batch`) – opraveno;
>    hodinový speedrun držel starý 20h zámek – nový klíč.
>
> 9. **Odpoledne 5. 12.**: strukturovaná data pro Google (JSON-LD u Domů, `/databaze/…`, `/clanek/…`), vlastní RSS kanál `/rss.xml`
>    (jen naše články), Game Pass přibylo/odešlo v Herním radaru (`gamepass_zmeny`), kontrola faktů už neblokuje „článek neuvádí…“
>    ani krátkou shodu (název hry); nalezené chyby AI 1× sama opraví a znovu zkontroluje; kontrola vidí stejný zdroj jako pisatel;
>    články jen přes Groq (bez zálohy Mistral); 30 z 34 konceptů je ze starého modelu Mistral (do 3. 12.) – nic se nemazalo.
>
> 10. **Večer 5. 12.: Herní puls TV v reálném čase + Režie TV** (`/admin#tv`): náhled, přestávka, další blok, skrýt/schválit položky, vypnout bloky,
>    „Puls řekne“, pruh, připnutí; mimořádné vstupy (nově zdarma, výpadek, nový článek). Plán dál: „Puls listuje webem“ (stránky webu v okně
>    overlaye s kurzorem), chatové příkazy, případně hlas. **/tv/ je tajná** (Michal nechce diváky ani návštěvníky): bez `?klic=` 404,
>    adresu pro OBS ukazuje admin → Režie TV. Michal chce TV vysílat dlouhodobě na Twitchi i Kicku kvůli propagaci webu.
>
> **Rozhodnutí Michala 4.–5. 12.**: 25 nápadů od ChatGPT zatím NE (polovinu web už má, část jsou nesmysly – vyhodnoceno v chatu 5. 12.).
> Streamovat Herní puls TV jako automatický kanál – hlavně na akce; v názvu „automatický přehled“, hudba bez práv, žádné cizí trailery.
> **Čeká na Michala**: GSC pro novou adresu, adresa v OBS (`…hernipuls.workers.dev/tv/`), doména,
> projít AI články s výtkami (např. „Co hrají redaktoři tento víkend“ – špatně přeložené „Knives Out-ish“, smíchané rubriky dvou webů).

> **Stav 4. 12. 2026 (dopoledne) – starší, viz blok 5. 12. výše:**
> - **Workers Paid** (5 $/měsíc, Michal zaplatil 4. 12.). Denní rozpočet zápisů D1 = `D1_DENNI_LIMIT` 1 500 000 (měsíc se vejde do
>   50 mil. v ceně). Pojistky v procentech: 70 % úsporný sběr, 80 % stop formulářům, 90 % stop vedlejším Cronům.
>   Spend limit Workers v Cloudflare = 1 $ (hlídá jen požadavky a CPU Workerů, NE D1 ani Workers AI).
> - **AI = Groq** (`GROQ_API_KEY` nastaven 4. 12., model GPT OSS 120B). Cloudflare Workers AI jen záloha, nejvýš `CF_AI_DENNE` (40) volání/den,
>   aby se nic neplatilo (na Paid se nad 10 000 neuronů/den účtuje a spend limit to nehlídá).
> - **Měření spotřeby v adminu**: panel „Spotřeba limitů dnes“ (D1 zápisy, rozpis „Kdo dnes zapisoval“ po úlohách, Groq požadavky/tokeny,
>   záloha, 7 dní). Data: `nastaveni.d1_zapisy_<UTC den>`, `d1_rozpis_<den>`, `ai_<den>`.
> - **Nalezený žrout zápisů (4. 12.)**: `/api/zive` spouštěl sběr streamerů navíc každých 10 min (46 % zápisů). Teď jen záchrana po 35 min.
>   Sběr streamerů zase zapisuje každých 15 min (Paid). Odhad ~60–80 tis. zápisů/den. ⚠️ Skutečnost 4.–5. 12.: 150–210 tis./den (viz blok 5. 12.).
> - **AI články**: k automatickému zveřejnění stačí 1 plný text + potvrzení druhým webem + kontrola faktů (rozhodnutí Michala 4. 12.);
>   oficiální zdroj (PS Blog, Xbox Wire) s plným textem stačí sám (3. 12.). Výtky kontroly jsou česky.
> - **Nové na webu 3.–4. 12.**: pruh „Právě teď“ s profilovkami streamerů (všechny stránky), barvy stránky hry podle obrázku hry.
>   **3D Město bylo 4. 12. na přání Michala úplně odebráno** – archiv v `tools/mesto/` (vrátí se, až bude propracované).
> - **Michal má připojený konektor „Cloudflare Developer Platform“** – AI může přímo číst D1 (`d1_database_query`, id níže) a seznam
>   Workerů. V D1 jen ČÍST, nic neměnit bez souhlasu. Cloudflare konektor označuje za zastaralý (nástupce: Cloudflare API MCP).
> - **Čeká na Michala**: příjmení správce na `/soukromi` (GDPR), projít 5 zveřejněných AI článků s výtkou kontroly (Dispatch – opsaný text,
>   Maximum Thunderness – coop lokálně/online), případně Budget alert v Cloudflare (Billing → Billable Usage → Create budget alert),
>   rozhodnutí o tlačítku „Nahlásit chybu“ pro testery. Web je podle kontroly 4. 12. připravený na testovací diváky (po těchto bodech).
> - **Nové zdroje 4. 12.**: RSS Push Square a Pure Xbox, ProtonDB (Steam Deck/Linux na stránce hry), Xbox Game Pass (denní katalog CZ).
>   Vortex.cz NEnavrhovat – ukončil provoz. Sector.sk a GamesIndustry.biz nešly načíst.
> - Podrobný seznam všech změn a důvodů: `CHANGELOG.md` (záznamy 3.–4. 12.), shrnutí v sekci „Co se řešilo 3.–4. 12. 2026“ níže.

> **Stav 3. 12. 2026:** pushe od 1. 12. (z jiného AI nástroje) nešly sestavit – chyběly exporty v `src/ochrana.js`.
> Opraveno, přidán `tools/kontrola.sh` (spouštět před každým pushem). Zápisy do D1 se nově měří všechny (`src/mereni.js`).

## Stav oprav auditu (2026-12-01)
- Opraven SQL žebříčku `/api/streameri`: obě větve mají správné bind parametry, řazení a limit 300.
- `/api/zive` rozlišuje čerstvou prázdnou odpověď, částečný výpadek Twitch/Kick a D1 nouzovou zálohu; záloha nese `zaloha: true` a `zastarale: true`.
- Veřejný rozpočet D1 používá atomickou rezervaci před zápisem; počítadlo veřejných rezervací je oddělené od počítadla skutečných zápisů sběru. Při limitu nebo chybě rezervace se handler nespustí.
- Wishlist rezervuje až 1 000 jednotek, knihovna 250; POST ankety, všechny POST trasy Push a první GET VAPID klíče mají vlastní rezervaci.
- Sdílená mezipaměť má single-flight i na úrovni isolate; napříč datacentry se cold-cache výpočet spustí pouze držiteli D1 zámku. Při platném cizím zámku se vrátí stale data, nebo 503 při cold cache – druhý výpočet se nespouští.
- Steam trendy ukládají nejvyšší pozorovanou rolling-24h špičku za kalendářní den a sběr top 10 her odpovídá dokumentaci. Opraveno routování `/servery/`; aktualizovány zásady soukromí a dokumentace.
- Zbývající rizika: souběžné DDL migrace nejsou sjednocené do verzovaného systému. Browser/produkční D1 test vyžaduje samostatné ověření v Cloudflare.

## Kdo, co, kde
- **Majitel:** Michal, Česko. Píše česky, pracuje hlavně z **mobilu**. GitHub: `HrajemeSpolu11-star`.
- **Projekt:** Herní puls (pracovní název, dá se změnit v `public/js/config.js` a v `src/seo.js`).
- **Repo:** `HrajemeSpolu11-star/Web` (dříve `web`; stará adresa GitHub přesměruje).
- **Web běží na:** https://web.hernipuls.workers.dev (Cloudflare Worker `web`). Vlastní doména zatím **není**.
- **Databáze:** Cloudflare D1 `herni-puls-db`, id `c2962ce9-e393-4606-8734-b517dff06679`.
- **Nasazení:** push do `main` → Cloudflare Workers Builds nasadí automaticky. Žádné GitHub Actions.

## Co web umí (stav k 2026-11-26)
0. **Struktura (od 26. 11. večer)**: menu Domů / Novinky / Hry / Streameři. Domů = rozcestník (ranní přehled, živě, zprávy,
   4 nástroje, jedna hra týdne, týden na scéně, výročí) – **ne katalog obchodů** (uživatel nechce, aby web působil jako prodejní).
   Obchody jsou na `/obchody`. Hry = rozcestník `/pruvodce` se skupinami. Nové: `/ranni`, `/aktualizace`, `/ceska-scena`,
   `/co-hrat`, `/rozjede-se`, `/vyssi-nizsi`. Přání uživatele: nic nezahlcovat, přehlednost přede vším. Rádce pro streamery
   uživatel nechtěl – odstraněn, nevracet.
   **Vzhled „tep“**: slogan „Hry mají tep. My ho měříme.“, pulzující EKG křivky (u streamerů rychlost podle diváků),
   písmo nadpisů Bricolage Grotesque, na mobilu spodní lišta. Uživatel chce moderní, ne strohý web.
   **Na Domů NESMÍ být streameři** (výslovné přání). EKG musí vypadat jako skutečné a tepat klidně (60–130/min).
1. **Novinky** – sběr z RSS (22 zdrojů od 5. 12.: Nintendo Life, Push Square a Pure Xbox vypnuty – blokují Workery (403); náhrada Nintendo Everything, PlayStation LifeStyle, XboxEra, GameSpot – `src/zdroje.js`) každých 15 min, jen zprávy mladší 12 h.
   Přepínač České weby / Ze zahraničí, kategorie, platformy, hledání. RSS zprávy odkazují na původní článek
   a mají `noindex`. České zdroje (Games.cz, Zing, Hrej, Doupě, Spite, Gaming Professors, PCTuning) ověřené 26. 11. 2026.
2. **Streameři** (Twitch + Kick, jen čeština) – sběr každých 15 min z oficiálních API:
   - Živě (karty, „živé bubliny“, kategorie, malí streameři, „Teď se děje“, hledání, přepínač platformy)
   - Žebříček (sledující, rekord diváků, hodiny za 30 dní, růst za 30 dní)
   - Hry (`/hry`, `/hra/:slug`), Přehled (`/prehled` – graf scény, týden, milníky, kalendář)
   - Profil (`/streamer/:platforma/:login`) – statistiky, graf, hry, rozvrh a klipy (Twitch), odkazy na sítě,
     oblíbení, upozornění „je živě“, porovnání (`/porovnat`).
3. **AI web** – uvítací karta, štítek „AI web“, stránka `/o-webu`. Web se otevřeně hlásí jako dělaný AI.
4. **AI psaní článků** – ⚠️ zastaralé, od 4. 12. píše Groq (viz blok 5. 12.). Původně: připravené (`src/psani.js`): 5 článků denně, kontrola faktů. **Aktuálně píše jen záložní
   Cloudflare Workers AI** (bez klíče). Groq nefungoval (přihlášení do Groq konzole se zacyklilo).
   Probírané varianty: OpenRouter (zdarma 50 požadavků/den), Claude Haiku (placené, ~8 Kč/měsíc). Uživatel řekl „AI zatím necháme“.
5. **Admin** `/admin` – editor článků, fronta ke schválení, správa streamerů (skrýt, ověřit, odkazy).
   **Od 29. 11. jde otevřít heslem** (Secret `ADMIN_HESLO`, jméno `admin` – viz `docs/NASTAVENI.md`); bez Secretu zůstává zamčený. Dřív: **zamčený**, dokud se nenastaví Cloudflare Access → to čeká na **vlastní doménu** (Access na `workers.dev`
   by zamkl celý web). Alternativa: vlastní přihlášení heslem + TOTP (nerozhodnuto).
6. **Bezpečnost** – přísná CSP, bezpečné SQL, escapování, žádné cookies ani sledování.

## Nastavené tajné klíče (Cloudflare → Worker `web` → Settings → Runtime variables and secrets)
- `TWITCH_CLIENT_SECRET` ✅ (Client ID je ve `wrangler.jsonc`)
- `KICK_CLIENT_SECRET` ✅ (Client ID je ve `wrangler.jsonc`)
- `GROQ_API_KEY` ✅ (od 4. 12. 2026), `ADMIN_HESLO` ✅ (od 3. 12.), `DISCORD_WEBHOOK_URL` ❌ (nepovinné)
- Pozor: uživatel jednou omylem dal proměnné do sekce **Build** – ty Worker nevidí.

## Rozhodnutí a přání uživatele (důležité)
- **PRAVIDLO: z hotového se nic nemaže** (výslovné přání 27. 11.). Nic hotového neodstraňovat ani nenahrazovat bez souhlasu;
  velké změny vzhledu (logo, barvy, rozložení) nejdřív ukázat jako návrh a počkat na schválení.
- Logo: návrh „přehrávací trojúhelník + EKG“ (27. 11.) uživatel odmítl („hnus“). Pak si sám vybral **herní ovladač s pulzující EKG křivkou** – to je aktuální logo (`.logo-ovladac`, `ikona.svg`). Neměnit bez souhlasu.
- Streameři se mají ukazovat **hned**, bez čekání na počet streamů; živí nahoře.
- Data o streamerech musí být **naprosto přesná** – jen z oficiálních API, nic nedomýšlet.
- ~~Horní menu jen **Novinky** a **Streameři**~~ – původní přání, už neplatí; aktuální lišta viz „Navigace (od 2026-11-27)“ níže.
- Vzhled **přívětivý**: indigová noc, mango akcent, písmo Rubik, kulaté tvary (viz komentář v `css/style.css`).
- **Herní prvky** (EKG logo, achievementy, animace) – vždy střídmě a s vypnutím pro „omezit pohyb“.
- Web má jasně říkat, že je **AI web**, a prosit o chvilku pozornosti a důvěry.
- **Šetřit limity** (Actions, testy, chat). Vlastní doména až později.
- AI články: nekopírovat cizí texty, vždy uvádět zdroje, cizí fotky nepoužívat.

## Kde hledat co
| Co | Soubor |
|---|---|
| Vstup Workeru, API, routování | `src/index.js` |
| Sběr RSS | `src/sber.js`, `src/rss.js`, `src/zdroje.js` |
| Twitch / Kick | `src/twitch.js`, `src/kick.js`, `src/extra.js` |
| Přehled, milníky, kalendář | `src/prehled.js` |
| Upozornění (push) | `src/push.js`, `public/sw.js` |
| AI psaní | `src/psani.js`, `src/ai.js` |
| Admin | `src/admin.js`, `src/access.js`, `public/admin/` |
| SEO, sitemap | `src/seo.js` |
| Web (frontend) | `public/js/app.js`, `public/css/style.css`, `public/index.html` |

Podrobnosti: `docs/ARCHITEKTURA.md`, `docs/API.md`, `docs/DATABAZE.md`, `docs/NASTAVENI.md`, `docs/PROVOZ.md`.

## Hlavní stránka (od 2026-11-26) – ⚠️ zastaralé: Domů už NENÍ katalog obchodů (ten je na `/obchody`), viz bod 0 nahoře
- `/` = Domů: herní katalog ze Steamu, Epicu a GOGu (`src/katalog.js`, Cron `25 * * * *`, `/api/katalog`). Novinky jsou na `/novinky`.
- Menu: Domů · Novinky · Streameři. Uživatel chtěl na hlavní stránce obsah o hrách a herní scéně, ne o streamerech.

- Domů má i Hru týdne, Recenze, Klipy týdne a Videa streamerů (`src/obsah.js`, Cron `40`). YouTube kanály se zadávají v adminu u streamera.
- ⚠️ Zastaralé (Free): „Všech 5 Cronů je obsazeno“ – na Paid jde přidat další, úlohy se zatím přidávají do stávajících běhů.

## Herní pas a „Puls her“ (2026-11-27, schváleno podle návrhu ChatGPT, upravené na poctivou verzi)
- **Herní radar** `/radar` (+ 5 položek na Domů „Na radaru“): aktualizace, hry zdarma, nejnižší ceny od začátku měření,
  rekordy streamerů, trendy, vydání, výročí – jen ze sbíraných dat.
- **Herní pas** = stránka hry: pulsometr, cenový radar + graf ceny (až 400 dní), herní DNA, poslední aktualizace, série a DLC (IGDB),
  tlačítko „Porovnat s jinou hrou“.
- **Pulsometr** 0–100 (jak je hra živá, NE jak je dobrá): hráči Steam 30 %, česká scéna 25 %, trend 15 %, aktualizace 20 %, sleva 10 %.
- **Rostoucí a upadající hry** `/trendy` (česká scéna + Steam), **Srovnávač her** `/porovnat-hry`, **Co hrát s přáteli** (`/co-hrat?n=`),
  **cenový radar** na Hlídači. Crossplay se neuvádí (není spolehlivý zdroj).
- **Štítky původu dat** všude: Změřeno námi / Oficiální data / Databáze IGDB / AI souhrn (`/o-webu#stitky`).
- Nedělat (rozhodnuto): uživatelské účty, knihovna/profil/hlasování s účty, česká herní mapa, AI poradce (až na konec),
  „DNA“ vymyšlená AI.

## Databáze her (od 2026-11-27)
`/databaze` + `/databaze/<slug>`: každá hra z IGDB, popis česky (AI, označený), podobné hry. Karta je „bohatá“ (přání uživatele):
spojuje IGDB + Steam + GOG + Epic + naše měření (živí streameři, statistiky, pulsometr, ceny). Databáze je i v horní liště.
„Sledovat hru“ s upozorněním (vydání, aktualizace, sleva, novinka) – **hotovo 2026-11-27** spolu s blokem „Moje hry“ na Domů,
jedním ID hry (IGDB slug) přes celý web, chytrým hledáním s filtry, nákupním poradcem a analytikou žánrů a komunit (viz ARCHITEKTURA.md).

## Navigace (od 2026-11-27) – ⚠️ zastaralé, platí „Navigace od 4. 12. 2026“ níže
Lišta: Domů, Novinky, Radar, Slevy, Kalendář, Aktualizace, Hry, Streameři (uživatel chtěl vytáhnout části Hry nahoru).
Mobil: 5 ikon (Domů, Novinky, Radar, Hry, Streameři), třída `jen-pc` u ostatních. Vzhled „herní kanál“: banner `.kanal`
s ikonou a barvou sekce na každé stránce, žádné pásy s viditelným posuvníkem.

## Strategie odlišení (schváleno 2026-11-26)
Vlastní data o české scéně: „Co hraje Česko“ (`/hry`), týdenní report (`/report`), stránka hry se vším (obchody + čeština +
hodnocení + streamy + klipy), rychlost bez reklam, upřímnost u čísel (`/o-webu#data`). Data jen z oficiálních zdrojů / vlastního měření.
Nápad na později: IsThereAnyDeal API (zdarma s klíčem) pro ceny v dalších obchodech v €.

- Hlídač cen `/hlidac`, Má to češtinu? `/cestina` (src/hlidac.js), karty ke sdílení (public/og, tools/og-obrazky.py, canvas v app.js).

- Jazyky CZ/SK/EN: `public/js/jazyk.js` překládá rozhraní na stránce (obsah ne). Nové texty doplňovat do jeho slovníku.
  (Od 12/2026 je slovník v `public/js/jazyk-preklad.js` – SLOVNIK a FRAZE; `jazyk.js` ho načte jen pro SK/EN.)
- Stav systému a deník AI `/stav` (src/denik.js), PWA (manifest, sw.js offline), 404.
- Doménu uživatel řeší sám, až bude web hotový – nepřipomínat. (4.–5. 12. se na doménu ptal sám – doporučeno `hernipuls.cz` u VEDOSu.)

## Rozpracované / další možné kroky
- Vlastní doména → Cloudflare Access pro admin (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` ve `wrangler.jsonc`).
- Konzolista.cz a BonusWeb – RSS se nepodařilo ověřit (Konzolista vrací chybu, BonusWeb blokuje).
- ~~Vybrat AI pro psaní článků~~ – hotovo 4. 12.: Groq (GPT OSS 120B), záloha Workers AI.
- Nápady na odlišení webu – viz `docs/NAPADY.md`.

## Jak s uživatelem pracovat
- Krátké odpovědi, kroky s přesnými názvy tlačítek (je na mobilu, často posílá screenshoty).
- Když něco nastavuje v Cloudflare, ať pošle screenshot a ověř podle něj.
- Na web `workers.dev` se z prostředí AI nedá přistoupit (proxy blokuje) – stav ověřuj přes screenshot `/api/stav`.
  (5. 12.: nástroj WebFetch titulní stránku `web.hernipuls.workers.dev` načetl; `/api/…` blokuje robots.txt. Spolehlivější je D1 přes konektor.)
  Od 4. 12. lze místo toho číst D1 přes konektor Cloudflare (jen čtení) – např. `SELECT klic, hodnota FROM nastaveni WHERE klic LIKE 'd1_%'`.
- Michal chce nejdřív návrh, pak nasazení; u nápadů chce opravdu nové věci (neopakovat už nabídnuté – viz `docs/NAPADY.md`).


## Co se řešilo 3.–4. 12. 2026 (shrnutí; podrobně v CHANGELOG.md)
**Bezpečnost a právo (3. 12.)**
- Kontakt správce `moonarch@seznam.cz` na `/soukromi` a `/o-webu`; sekce správce, právní základ, příjemci (Cloudflare, Groq), práva (ÚOOÚ).
- Admin heslem (`ADMIN_HESLO`, Basic auth, porovnání v konstantním čase, limit špatných pokusů).
- AI psaní: podklady jako nedůvěryhodná data (obrana proti prompt injection), čištění menu/reklam ze stažených stránek, krátké úryvky perexů (§87b).
- Claude Doc „Herní puls – bezpečnost a právní přehled“ (mimo repo).

**Druhý audit od ChatGPT (3. 12.) – ověřeno a opraveno**
- Platilo a opraveno: ochrana D1 se při chybě otevírala (teď fail-closed), velké importy si nerezervovaly rozpočet atomicky
  (teď `rezervujVerejneZapisy` s podmíněným UPDATE nad `d1_rezervace_<den>`), migrace ignorovaly všechny chyby (`src/migrace.js`
  toleruje jen „duplicate column“), veřejný deník mohl ukázat tajné části chyb (`verejnyText`), zastaralé `docs/PROVOZ.md`, pevná verze Wrangleru.
- Neplatilo: `/o-webu` funguje (Cloudflare doplní `.html`), stránky her se mají zobrazit vždy (záměr), GitHub Actions projekt nechce,
  zámek mezipaměti 60 s je malé riziko, rozdělení `app.js` není teď nutné.

**Nové funkce**
- Pruh „Právě teď“ (živí streameři s profilovkou + dění z radaru), zastavitelný, bez zápisů do D1.
- Barvy stránky hry podle obrázku hry (`barvyHry`), pomalý pohyb pozadí, náhradní pozadí z obalu hry.
- 3D Město (3. 12.) – 4. 12. odebráno, archiv `tools/mesto/`.

**AI (4. 12.)**
- Groq hlavní: zkracování podkladů do 8 000 tokenů/min, čekání při 429 (retry-after ≤ 25 s), při 413 zkrácení; denní limit → záloha.
- Měření každého volání AI (`src/ai.js`, `nastaveni.ai_<den>`), účely: články, patche, překlady, ranní přehled.
- Kontrola čísel bere desetiletí („1930s and '40s“ → 1940); poznámka říká, ze kterého webu se nenačetl text.
- `/o-webu` a `/soukromi` uvádějí GPT OSS 120B přes Groq.

**Limity a náklady (4. 12.)**
- Rozpis zápisů D1 podle úloh (AsyncLocalStorage, `compatibility_flags: ["nodejs_als"]`) → nalezen sběr na vyžádání v `/api/zive`.
- Workers Paid, `D1_DENNI_LIMIT`, sběr každých 15 min, strop zálohy AI. Groq zdarma: 1 000 požadavků a 200 000 tokenů denně.
- Probrané alternativy (nezvoleno): Turso zdarma (10 mil. zápisů/měsíc, ale každý dotaz = podrequest), Oracle Always Free VPS
  (od 6/2026 jen 2 jádra/12 GB, vlastní správa serveru).

**Nápady probrané s Michalem (zatím nerealizované)** – viz `docs/NAPADY.md`, sekce 2026-12-03/04.

## Třetí audit od ChatGPT (4. 12. 2026) – vyhodnocení
- **Opraveno:** limit požadavků i pro hledání (`/api/clanky?q`, `/api/streameri?q`) a profily `/api/streamer/…` (jen po minutí mezipaměti);
  service worker už nepřednačítá 200 kB překladů a maže jen vlastní mezipaměti `hp-…`; index push fronty už chybu netiší; dokumentace (DATABAZE, API).
- **Na později (plán):** rozdělit `public/js/app.js` (346 kB, gzip ~105 kB) na části načítané podle stránky; audit přístupnosti WCAG 2.2 AA
  (kontrast, klávesnice, čtečky); jednotný verzovaný systém migrací D1 (teď si tabulky zakládají moduly samy).
- **Nepřijato a proč:** „nespolehlivé měření D1“ – zpoždění počítadla je max. desítky až stovky řádků při rozpočtu 1,5 mil. (zanedbatelné);
  GitHub Actions/CI/ochrana větve – Michal Actions nechce, roli plní `tools/kontrola.sh` + Cloudflare nenasadí vadné sestavení;
  zámek mezipaměti 60 s – nízké riziko (nejvýš dvojí výpočet); „veřejné provozní informace“ – deník už od 3. 12. skrývá detaily chyb.

## Akce a odpočty – pravidla (od 4. 12. 2026)
- Pevné akce jsou v `src/akce.js` (`AKCE`). Každá musí mít `zdroj` (oficiální stránka s termínem), `web` (stránka AKCE, ne titulka obchodu)
  a `overit` (text data, který na zdroji musí být). Zrušenou akci označ `zruseno: "vysvětlení"` – nemaž ji před původním termínem.
- `overAkce` (Cron psaní, 1× denně) hlídá zrušení/změnu termínu a nefunkční odkazy → upozornění na kartě a v deníku `/stav` (úloha „akce“).
- Únorový Steam Next Fest 2027 Valve zrušil 30. 11. 2026 – na webu označen jako zrušený.

## Herna – 3D vrstva (od 4. 12. 2026)
- `/herna` = herní studio ve 3D napojené na živá data (viz ARCHITEKTURA). Michal chtěl „web jako místnost“; styl schválil podle renderu (moderní herní studio, neony v barvách webu).
- Klasický web zůstává hlavní. Další nápady pro Hernu: animace (LED, ventilátory), den/noc z okna, zvuky, rádio s ranním přehledem (Groq TTS), krabice her s obaly.

- **4. 12. 12:01 Michal Hernu odmítl („je to k ničemu“) a nechal ji odebrat.** Archiv v `tools/herna/`. 3D vrstvy (Město, Herna) zatím NEnabízet znovu.

- **Google Search Console** (4. 12.): web ověřen souborem `/googled8b360c29b8c39fa.html` (vrací Worker, `src/index.js`) – NEMAZAT. Další kroky: sitemap.xml v GSC, Seznam Webmaster, Bing (import z GSC).

## Nová data (4. 12. 2026) – přání Michala
- Schváleno a hotovo: **historie počtu hráčů** (top 100 Steamu po hodinách, graf na stránce hry), **kolik lidí hru dohrálo**
  (achievementy Steamu; „dohrání“ jen podle výslovného popisu achievementu), **čeští speedrunneři** (`/speedrun`), **esport českých týmů** (`/esport`).
- ~~Čeká na Michala: Secret `PANDASCORE_TOKEN` a `STEAM_API_KEY`~~ – oba vloženy 4. 12. odpoledne, esport i názvy achievementů běží.
- Zamítnuté zdroje: ceny PlayStation Store / Nintendo eShop / Alza / Heureka (nemají oficiální API, scraping porušuje podmínky).
- Další nabídnuté, zatím nevybrané: české recenze na Steamu (language=czech), česká herní historie z Wikidat; nápady „Koupit teď, nebo počkat?“,
  Odkladoměr, Hlídač rozporů ve zprávách, Zdraví hry, Česká scéna 2026 v číslech.

## Navigace od 4. 12. 2026 (varianty A + C, schválil Michal)
- Lišta: Domů · Novinky · Hry · Slevy · Streameři · Soutěže. Každá karta má malé menu (`MENU_KARET` v `public/js/app.js`),
  zvýraznění karty podle stránky `KARTA_SEKCE`. Nová stránka = přidat ji do `MENU_KARET` i `KARTA_SEKCE` (+ případně `SKUPINY_HER` pro rozcestník).
- Domů má pod úvodem 8 dlaždic s živými čísly (`dlazdiceDomu`) – od 4. 12. odpoledne 12 (přibyla sekce „Vyzkoušej“). Návrhy ChatGPT (25 nápadů) Michal zatím nechce – vyhodnocení v chatu 4. 12.

## Herní puls TV a maskot Puls (4. 12. 2026)
- `/tv/` = overlay pro OBS (Michal chce automatický kanál s daty webu, bez streamerů, bez cizích videí). Maskot se jmenuje **Puls** (ne Pulsík),
  žlutý robot s obrazovkou a EKG pusou, BEZ sluchátek. Další kroky: hlas (Azure), případně Puls i na webu – vzhled maskota už schválený.
- Pravidla vysílání: v názvu „automatický přehled“, hudba jen bez autorských práv, žádné cizí trailery/videa, Rerun u předtočeného obsahu.

## Provozní log (7. 12. 2026)
- Admin → záložka **Provoz**: každý den 🟢/🟡/🔴 + důvody, úlohy na pozadí (běhy/chyby), chyby serveru 5xx a chyby z prohlížečů (sečtené), zápisy D1, AI, zprávy, články, špička scény.
- Kód `src/provoz.js`; zápis chyb ve vstupu Workeru (`src/index.js`, každá odpověď ≥ 500, i nezachycená výjimka → 500 místo stránky 1101), hlášení z prohlížeče v `app.js` a `tv/tv.js` (max 3 na načtení).
- Limity: pevné denní stropy v SQL (server 500, prohlížeče 50), při úsporném režimu D1 se nesbírá. Běžný den ~10–60 zápisů.
- Zátěžový test 7. 12.: 44 tis. požadavků za 2 min (365/s), 0 chyb, medián 50 ms; ve stresu (až 300 souběžně) 0 chyb – zpomalil zdroj testu, ne web.

## Herní puls TV – vzhled od 7. 12. 2026 (schválil Michal)
- Podle Michalova návrhu (obrázek z ChatGPT): neonový dashboard, hlavní karta s velkým obrázkem, vpravo střídající se panel + žebříček her, dole 3 dlaždice a pás zpráv.
- Puls = Michalův obrázek `public/tv/puls.webp` (robot bez obličeje) + obličej SVG v `tv/index.html` (11 výrazů, `vyberTvar` v `tv.js`). Ruce/nohy se neanimují (Michal: stačí pohupování a obličej).
- Kvůli plynulosti v OBS nepřidávat `backdrop-filter`/živý blur; pozadí se mění přegenerováním `pozadi.webp`.

