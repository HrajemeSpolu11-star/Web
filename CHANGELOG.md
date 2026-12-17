# Seznam úprav (CHANGELOG)

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

- D1: měření po jednotlivých požadavcích/Cronu a UTC dnech, součet a rozpis v atomické dávce s uvolněním rezervace; aktivní rezervace mají nový klíč d1_rezervace_v2_<den>. Rozpočet není fakturační garance.
- API: společný kanonický klíč i vstup, odmítnutí přehnaných parametrů; Steam import POST s JSON bez veřejné cache a rezervací až po načtení.
- TV: redakce query parametrů ve Wrangler konfiguraci, přesměrování z adresy s klíčem na čistou URL a přístupovou cookie, no-referrer. Historický klíč po nasazení doporučeno obnovit v adminu.
- Sledování: nejstarší checkpointy, 90 her/dávka, max 100 událostí; neprošlé hry počkají, zprávy a checkpointy v atomické dávce. Synchronizace klienta max 10 her, navazuje po 429/5xx.
- Push: časový lease před odesláním, 15minutový retry nepotvrzených zpráv, potvrzení po zobrazení, kompatibilita se starším SW. 404/410 odstraní odběr včetně všech sledovaných a hlídaných her; 403 je dočasná chyba. Zrušení odběru odhaduje skutečný rozsah mazání a UI kontroluje HTTP výsledek.
- AI: faktické nejistoty brání automatickému publikování; redakční poznámky samy o sobě neblokují.
- Frontend: vyčlenění sled-sync.js, mechanické rozdělení CSS se zachováním pořadí a kompatibilního style.css, oprava offline assetů, shoda CSP a textů soukromí.
- Testy: tools/audit-regrese.mjs, lokální testovací server pro POST wishlist, kontrola v tools/kontrola.sh. Osm regresních scénářů prošlo v izolovaném JS prostředí s mocky; Wrangler build, E2E, zátěž a Cloudflare produkce zatím neověřeny. Azure secret stále chybí, žádné tajné hodnoty ani produkční data se neměnily.
- Podrobně: [Záznam auditu a ověření](docs/AUDIT-2026-12-17.md).


> **Pravidlo projektu: z toho, co je hotové, se nic nemaže** (funkce, stránky, texty, data, vzhled) bez výslovného souhlasu
> uživatele. Velké změny vzhledu se nejdřív ukazují jako návrh.
> **Pravidlo: z tohoto souboru se nic nemaže ani nepřepisuje.** Nové záznamy se přidávají vždy **nahoru**
> pod nadpis s datem. Když se něco vrací nebo opravuje, napíše se nový záznam („Oprava: …“, „Vráceno: …“),
> starý zůstává. Časy jsou v UTC podle commitů na GitHubu.

---

## 2026-12-10 – Opravy podle auditu ChatGPT (ověřené v kódu)
- **Cenový radar (`src/ceny.js`):** neznámá cena (`null`) se brala jako 0 Kč (`Number(null)`), hra pak vyšla jako „zdarma“ a historické minimum 0 Kč. Teď se neznámá cena ignoruje. Medián u sudého počtu = průměr dvou prostředních.
- **Časové výpočty (`src/statistiky.js`):** pražská půlnoc ve dny změny času (29. 3., 25. 10.) vycházela o hodinu vedle – posun se bral z poledne. Neexistující ISO týdny (např. 2025-W53) se odmítnou.
- **Režie TV (`src/tv.js`):** dvě rychlé změny (pauza + pruh) jedna druhou přepsaly – teď „porovnej a zapiš“ s opakováním. Stav režie už není veřejný: `/api/tv` zrušeno, overlay čte `/tv/rezie` (jen s klíčem TV). Klíč TV se při souběhu prvního vytvoření nevytvoří dvakrát.
- **Hlas (`src/hlas.js`):** hlavička `X-Hlas` s diakritikou by shodila odpověď až po zaplacení věty u Azure – teď zakódovaná. Znaky se rezervují atomicky před voláním Azure (souběžné požadavky už nepřekročí měsíční limit), při chybě Azure se vrátí.
- **Záloha AI (`src/ai.js`):** strop CF_AI_DENNE se rezervuje atomicky (`cf_rez`, každý pokus) – souběh ho nepřekročí a započítá se i volání s nečitelnou odpovědí.
- **Stav serverů (`src/servery.js`, app, TV):** zdroj, který neodpověděl, už nezmizí – má stav „Stav neznámý“, a web pak nepíše „všechny služby běží“.
- Admin: tělo požadavku `null`/číslo/pole → 400 místo 500. TV: zvukové uzly Azure se po dohrání odpojí.
- Prověřeno a neopravováno: D03 (rezervace intervalů – vrácení je podmíněné, chyba to není), D02 (dvojí započtení rezervací jen dřívější zastavení veřejných zápisů – bezpečná strana), modularizace app.js a automatické testy (pravidla projektu).

## 2026-12-09 – Oprava: zastaralé živé streamy v kartě otevřené delší dobu
- Karta webu otevřená přes noc ukazovala včerejší počet živých (794 místo 171) a „Živě“ u streamerů, kteří už skončili: na pozadí se data neobnovují a stránky Streameři se po obnovení nepřekreslovaly. Teď se po návratu do karty (po víc než 2 min) živá data načtou hned a stránky sekce Streameři se překreslí.
- Štítek „Živě“ v žebříčku a seznamech streamerů bere stav z čerstvého seznamu `/api/zive` (2 min) místo z databáze (platnost až 40 min).

## 2026-12-08 – Oprava: web ukazoval jen část živých streamů
- Živý seznam (`/api/zive`, přímo z Twitche a Kicku) měl pevné stropy: Twitch 3 stránky (max. 300), Kick jen V1 s limitem 100. Sběr na pozadí přitom ve stejnou chvíli našel 346 + 254 streamů. Teď Twitch až 6 stránek (600) a Kick stejně jako sběr přes Livestreams V2 (až 1 000 na stránku, záloha V1 nejsledovanější + nejnovější, bez duplicit).
- Bez zápisů do D1; navíc jen pár požadavků na Twitch/Kick jednou za 2 min (mezipaměť).

## 2026-12-08 – Kanál pro Facebook (`/rss-facebook.xml`)
- Nový RSS kanál jen pro automatické příspěvky na Facebookovou stránku Herní puls přes Zapier: ranní přehled (1 denně), jeden AI článek denně (první zveřejněný toho dne, s označením „napsala AI“), nové hry zdarma z Epicu a Steamu (každá jednou). Jen posledních 3 dní, stálé guid (nic se nepublikuje dvakrát), obrázek v `<enclosure>`, texty v hráčském tónu.
- `rssFacebook` v `src/seo.js`, cesta v `src/index.js` (mezipaměť 15 min), `/rss-facebook.xml` v `run_worker_first`. Jen čtení D1, žádná AI.

## 2026-12-07 – Texty víc pro hráče: hravější styl AI a věty Pulse s variantami (přání Michala)
- **AI texty** (články `psani.js`, ranní přehled `ranni.js`, zajímavosti `zajimavosti.js`, shrnutí aktualizací `patche.js`): místo „piš věcně“ hráčský, lidský tón – jako kamarád hráč, oslovení v množném čísle, bez úředního stylu. Zajímavosti pro Pulse s energií streamera. Pevně zůstává: žádná fakta navíc, žádné vymyšlené reakce fanoušků, hodnocení ani nadsázka.
- Kontrola faktů: hráčský tón (oslovení, slang, emoce vyplývající z faktů) výslovně NENÍ chyba; vymyšlené reakce/hodnocení a zveličení dál blokují. Tvořivost psaní 0,3 → 0,6, ranního přehledu 0,4 → 0,6; kontrola dál 0.
- **Věty Pulse v TV** (`tv.js`, funkce `R`): každé uvedení bloku, věty u her zdarma, slev, vydání, žebříčku, kvízu, pauzy a mimořádných zpráv má 3–5 znění, vybírají se náhodně a neopakují se po sobě; pozdrav podle denní doby (ráno/večer/noc), počet her zdarma v uvedení. Jen spojovací věty – fakta dál z dat webu.

## 2026-12-07 – Herní puls TV: nový vzhled podle návrhu Michala a nový Puls (schválil Michal)
- **Rozvržení jako v návrhu** (neonový herní dashboard): hlavička s logem, pořadem (právě běžící blok a dva další), ● ŽIVĚ a počtem diváků kanálu, časem a datem. Velká hlavní karta s obrázkem přes celou plochu, štítkem, nadpisem, podtitulem (cena, datum…), textem, zdrojem a tečkami pořadí. Vpravo střídající se panel (zdarma s obaly, živě v Česku, slevy, vydání, esport, servery) a žebříček „Co se teď sleduje“ s obrázky her (z hitparády). Dole 3 dlaždice (Dnes v herním světě, Nové hry, Herní statistiky) a pás „Poslední zprávy“.
- **Nový Puls** = obrázek od Michala (`public/tv/puls.webp`) + obličej v displeji kreslený SVG: 11 výrazů (úsměv, radost, nadšení, přemýšlí, překvapení, smutek, starost, mrk, srdce, cool, spánek při pauze), vybírá se podle obsahu zprávy (`vyberTvar` v `tv.js`). Pohupování, reakce těla na výraz, mrkání; při řeči vlnovka podle hlasu.
- **Bublina = titulky**: ukazuje právě čtenou větu (s hlasem prohlížeče přesně se začátkem věty).
- **Plynulost**: pozadí je předem vykreslený obrázek (`public/tv/pozadi.webp`, 23 kB), žádné `backdrop-filter` ani živé rozmazávání; vyřazen rozmazaný obrázek hry přes celé pozadí a pohyblivá barevná světla (zatěžovaly grafiku). Animuje se jen transform/opacity.
- Písmo **Exo 2** (SIL OFL, `public/fonts/exo2-*.woff2` + `OFL-exo2.txt`), přibalené – nic se nestahuje odjinud.
- `/tv/zive` vrací i počet diváků (`kanalStav` v `src/hlas.js`, stejný dotaz na Twitch, mezipaměť 60 s). Žádné nové zápisy do D1, žádná AI navíc; TV navíc čte jen `/api/hitparada` 1× za kolo.
- Předchozí vzhled TV (`tv.css`, `index.html`) zůstává v historii gitu.

## 2026-12-07 – TV: pusa Pulse podle hlasu, dlouhé texty se dočtou celé
- **Pusa (vlnovka) kmitá jen když Puls opravdu mluví** (`pusaSnimek` v `tv/tv.js`): Azure podle skutečné hlasitosti (Web Audio), hlas prohlížeče podle začátku/konce řeči a hranic slov (mezi větami se zavře), bez hlasu během psaní bubliny. Nahrazuje pevnou animaci „EKG“ (`.mluvi .p-pusa` v `tv.css`). Třída `mluvi` (pohupování) se řídí stejně.
- **Useknuté dlouhé odstavce:** text se dřív ořízl na 320 znaků (i uprostřed slova) a TV čekala na dočtení max. 25 s; mimořádné zprávy, „Puls řekne“ a kvíz nečekaly vůbec. Teď: hlas prohlížeče až 1 500 znaků (ořez jen na konci věty), čtení po větách (prohlížeč dlouhou promluvu neutne), čekání až 90 s i na Azure zvuk, `dokudMluvi()` všude. Azure dál max. 320 znaků, ale na celé věty.

## 2026-12-07 – Provozní log: denní přehled chodu webu v adminu (záložka Provoz)
- Nový `src/provoz.js`, tabulky `provoz_chyby` a `provoz_souhrn` (30 dní). Admin → **Provoz**: dnešek živě + uložené dny s hodnocením 🟢/🟡/🔴 a důvody.
- Vstup Workeru započte každou odpověď 5xx (stav + adresa bez proměnných částí + skutečná příčina). Nezachycená výjimka teď vrací poctivou odpověď 500 (dřív stránka Cloudflare 1101).
- `app.js` a `tv/tv.js` posílají chyby z prohlížeče na `POST /api/chyba-prohlizece` (jen vlastní skripty, max 3 na načtení, bez výpadků sítě). Server: jen `Origin` webu, limit na IP, max 2 KB.
- Souhrn včerejška ukládá `*/15` Cron jednou denně (pak už jen 1 čtení na běh).
- Limity: pevné denní stropy v SQL (server 500, prohlížeče 50 započtení), v úsporném režimu D1 nic. Běžný den ~10–60 zápisů, bez AI.
- `/soukromi`: odstavec o hlášení chyb (bez IP, 30 dní). Dokumentace: DATABAZE, API, PRO-NOVY-CHAT.

## 2026-12-06 – Opravy podle auditu (ChatGPT), ověřené v kódu
- **Wishlist/knihovna Steam:** rezervace rozpočtu D1 (1000/250 zápisů) až po kontrole limitu za minutu a platného profilu. Dřív si ji braly i odmítnuté požadavky a jedna IP mohla za ~40 min vyčerpat veřejný denní rozpočet.
- **TV režie:** chyba čtení D1 už nevrací výchozí stav (rušil by skrytí a schvalování; admin by ho mohl uložit přes skutečný). `/api/tv` vrátí 503 a overlay si nechá poslední stav.
- **TV klíč:** chyba čtení už nevygeneruje nový tajný klíč (OBS adresa by přestala fungovat).
- **Migrace `hlidac.js`, `patche.js`:** ignoruje se jen „duplicate column“ (souběh), skutečná chyba se nepotlačí a schéma se nezapíše jako hotové.
- `tools/kontrola.sh` kontroluje i `public/tv/*.js`; `/soukromi` zmiňuje technickou cookie `hp_tv` (jen prohlížeč provozovatele); `docs/DATABAZE.md`: `scena` se maže po 400 dnech (ne 35).

## 2026-12-06 – /soukromi: jméno správce a doba uchování údajů streamerů

- Správce: Michal Štosek, soukromá osoba (GDPR čl. 13 – totožnost správce; jméno jen na /soukromi, přání Michala).
- Doplněna doba uchování u profilů streamerů (po dobu provozu webu / do žádosti o odstranění).

## 2026-12-06 – Úplný audit kódu (opravy)

- `psani.js`: kontrola „aspoň 2 weby“ brala první 2 zprávy skupiny – když byly ze stejného webu, článek se zbytečně zastavil.
  Teď jsou dopředu zprávy z různých webů. Automatické psaní přeskočí téma jen z jednoho (neoficiálního) webu – článek by se stejně
  nezveřejnil, šetří Groq; ruční „napsat teď“ píše dál.
- TV: odstraněn nepoužívaný kód staré fronty.
- Ověřeno bez nálezu: XSS (escapování v app.js/admin.js/tv.js), SQL (jen `.bind()`, interpolují se konstanty), admin (heslo, 429 po 20 pokusech,
  CSRF Origin + X-Admin, Access JWT), tajné klíče v repu (žádné), časové limity fetch, mazání rostoucích tabulek.
- Ověřeno v D1: Twitch 353 živých (oprava stránkování funguje), nové zdroje OK kromě XboxEra (HTTP 525), zajímavosti se píšou,
  oprava článků zachránila článek („opraveno po kontrole“).

## 2026-12-06 – TV: pravý sloupec s daty webu místo „co přijde“

- Fronta vpravo opakovala totéž co karta a hlas (3× stejná informace). Teď 2 panely z webu, střídají se po 15 s: Právě živě v Česku
  (počet, diváci, top 4), Co se sleduje v Česku, Zdarma právě teď, Nejvyšší slevy, Stav serverů, Esport, Brzy vychází, Nejnovější na webu.
  Panel k tématu, které právě běží uprostřed, se přeskočí. Data se obnovují každé kolo (+1 požadavek /api/zive).

## 2026-12-06 – Hry zdarma: TV i dlaždice Domů počítají všechny rozdávačky

- Dlaždice „Hry zdarma“ na Domů i TV braly jen Epic + Steam (např. „1 hra“), stránka „Zdarma teď“ ale ukazuje i GOG, IndieGala, itch.io, Android…
  (GamerPower). Teď stejný seznam bez duplicit všude: dlaždice, TV blok (až 8), pás dole i mimořádné „nově zdarma“.
- Puls říká, kde je hra zdarma (Epic, Steam, GOG…), do kdy nebo „dokud nedojdou klíče“, a u Amazon Prime upozorní na předplatné.

## 2026-12-06 – TV: fronta vpravo bez prázdných obrázků

- Položky bez obrázku (zprávy z webů, které ho neposílají) mají barevnou mini obálku s iniciálami; stejně když se obrázek nenačte.

## 2026-12-06 – Zajímavosti od AI pro Herní puls TV

- Nový `src/zajimavosti.js`: 1× za hodinu (Cron psaní, o 75 s později) napíše Groq jednu delší zajímavost (4–6 vět) VÝHRADNĚ z podkladů webu
  (náhodné zprávy z posledních 48 h, které ještě nebyly použité, + dnešní výročí her). Každé číslo musí být v podkladech, jinak se zahodí.
- Uložení: `nastaveni.zajimavosti` (posledních 48), 1 zápis za hodinu. Veřejně `GET /api/zajimavosti` (12 neskrytých, mezipaměť 5 min).
- TV: blok „Věděli jste?“ (2 nejnovější) hned po Zprávách dne, štítek „Zajímavost · napsala AI“ a „Podle: zdroj“.
- Režie TV: seznam zajímavostí se Skrýt/Vrátit a tlačítko „Napsat zajímavost teď“.

## 2026-12-06 – TV: Puls říká víc, bez speedrunu

- Hry zdarma: obchod, jak dlouho ještě (slovy – „4 dny a 23 hodin“), „zůstane vám natrvalo“, čeština. Slevy: původní cena, do kdy platí, čeština/dabing.
- Blok „Čeští rekordmani“ (speedrun) z TV vyřazen (přání Michala); TV už nestahuje /api/speedrun.

## 2026-12-06 – TV: pás dole česky a plnější

- Pás „Novinky“ bral nadpisy ze všech zdrojů (i anglické). Teď jen české (`/api/clanky?jazyk=cs`, až 24) proložené hrami zdarma, slevami a vydáními.

## 2026-12-06 – TV: vycentrování v okně prohlížeče

- Okno prohlížeče nemá poměr 16:9 → TV se zmenšila podle výšky a zarovnala vlevo (prázdný pruh vpravo). Teď je vycentrovaná. V OBS 1920×1080 beze změny.

## 2026-12-06 – TV: diagnostika hlasu, výzva ke kliknutí, „mluvit i bez vysílání“

- `?diag=1` v adrese TV ukáže nahoře stav hlasu (české hlasy, vybraný, vysílá, přečteno, chyba, proč mlčí).
- Když prohlížeč hlas zablokuje (`not-allowed`), uprostřed se ukáže tlačítko „Klikni sem…“; kliknutí hlas odemkne.
- Režie TV: „mluvit i bez vysílání (test)“ (`hlasVzdy`).

## 2026-12-06 – TV: nový vzhled (schválil Michal)

- Předěl mezi bloky: barevný pruh přes celou šířku s názvem bloku a EKG křivkou (2,4 s).
- Bublina má pevnou výšku a delší text menším písmem – nepřeteče přes Pulse.
- Puls: při mluvení kývá hlavou, u radosti přimhouřené oči, u přemýšlení pohled nahoru, při ukazování zvednutá ruka.
- Karta bez obrázku: barevná obálka (barva podle nadpisu) s názvem zdroje a EKG místo šedého písmene.
- Tenká linka průběhu karty dole, plovoucí částice v pozadí (jen transform – funguje i v úsporném režimu).
- Kontrola: snímky z testovacího serveru (Playwright). Pozn.: při úpravě omylem vymazán tv.js – obnoven z gitu před commitem.

## 2026-12-06 – TV: lepší hlas zdarma (Edge Natural)

- TV si vybere nejlepší český hlas: v prohlížeči Microsoft Edge neuronový „Antonín Online (Natural)“ (zdarma, bez účtu), jinak starý Jakub.
  Neuronový hlas bez zvýšení výšky (přirozenější).

## 2026-12-06 – TV: ceny ve správné měně

- TV psala ke každé ceně „Kč“ (i u cen v eurech) → hlas četl „18 korun“ místo „18 eur“. Teď podle `mena` z dat: na obrazovce „18,99 €“,
  hlas „18,99 eur“; koruny dál bez desetin.

## 2026-12-06 – TV: hlas až po příjezdu karty

- Hlas Windows začíná 0,9 s po zobrazení repliky (karta dojede za 0,8 s) – dřív mluvil dřív, než byl text vidět.

## 2026-12-06 – TV: hlas Windows čte každou zprávu, oprava opakování první věty

- Hlas Windows/prohlížeče (zdarma) čte každou repliku; interval 1/2/5 min platí jen pro Azure. TV počká, až Puls domluví (max. 25 s).
- Opakování věty dokola: `speechSynthesis.cancel()` hned před `speak()` dělá v Chrome ve Windows potíže → ruší se jen když opravdu mluví,
  nová věta o 120 ms později, odkaz na promluvu se drží. Simulace (Playwright, testovací data) – smyčka i hlas běží dál správně.

## 2026-12-06 – Audit překladů SK/EN

- Kontrola `tools/kontrola-prekladu.py` (45 stránek, testovací data). Opraveno v `jazyk-preklad.js`:
  „N streamů živě · X diváků“ (obecná fráze „… diváků“ přeložila jen konec), „a dalších N –“, „streamerů“, šipky „Posunout zpět/dál“,
  nadpis „Nejsledovanější hry … (období).“ (/hry), úvod a poznámka ke zdrojům na /zacinajici.
- Do kontroly přidány dosud vynechané stránky /esport, /o-webu, /servery, /speedrun, /zacinajici.
- Záměrně nepřekládáno (obsah): nadpisy zpráv, popisy her z dat, shrnutí aktualizací, názvy klipů.

## 2026-12-05 – TV: úsporný režim pro stream (?lehke=1)

- Stream „kousal“. Nový režim `&lehke=1` v adrese TV vypne živé rozmazávání (backdrop-filter, blur světel a pozadí hry, pohyb obrázků),
  které nejvíc zatěžuje grafiku. Bez parametru vypadá TV stejně jako dřív.

## 2026-12-05 – „Puls řekne“ zazní vždy (i bez vysílání a v náhledu)

- Ruční text z Režie TV se přečte nahlas hned, aby šel hlas vyzkoušet. Automatické hlášky dál jen v OBS a jen když kanál vysílá.

## 2026-12-05 – Hlas Pulse zdarma: český hlas Windows / prohlížeče (výchozí)

- Michal nechce zadávat kartu do Azure → výchozí hlas je Web Speech API (český hlas systému, ve Windows „Jakub“): zdarma, bez účtu a limitu.
  Mluví jen když kanál vysílá (`/tv/zive`, Twitch max. 1× za minutu). Azure zůstává jako volba v Režii TV („hlas: Azure“).

## 2026-12-05 – Hlas maskota Puls (Azure AI Speech)

- Nový `src/hlas.js`, adresa `/tv/hlas?t=…` (za stejným tajným klíčem jako TV). Český hlas `cs-CZ-AntoninNeural`.
- Mluví jen když kanál `hernipuls` na Twitchi vysílá (Twitch API max. 1× za minutu), jedna věta za 1/2/5 min (+ přednostně „Puls řekne“
  a mimořádné), stejná věta z mezipaměti (30 dní), měsíční strop `HLAS_MESICNE` = 450 000 znaků (Azure F0 má 500 000 zdarma).
- Režie TV: přepínač „Puls mluví nahlas“, interval, spotřeba znaků a jestli kanál vysílá. Náhled v adminu nikdy nemluví.
- Bez Secretu `AZURE_SPEECH_KEY` se nic nemění (Puls mlčí). CSP stránky TV: `media-src 'self'` pro zvuk.

## 2026-12-05 – Admin: tlačítko Odhlásit

- `/admin/odhlasit` vrátí 401 se stejnou „realm“ jako přihlášení → prohlížeč zapomene uložené heslo (Basic auth jinak drží do zavření prohlížeče).
  Odkaz „Odhlásit“ v liště adminu.

## 2026-12-05 – TV: přestávka opravdu zastaví a po ní čerstvá data

- Během přestávky TV nestahuje data ani nehlídá mimořádné věci (jen se každých 15 s zeptá režie, jestli pokračovat).
- Po konci přestávky začne nové kolo s čerstvými daty z webu (dřív pokračovala starým kolem); mimořádné z doby před pauzou se zahodí.

## 2026-12-05 – Oprava: TV ukazovala „Hned jsme zpět“ i bez přestávky

- `public/tv/tv.css`: `display:flex` přebíjel atribut `hidden` → obrazovka přestávky a prázdné připnutí byly vidět pořád. Doplněno `[hidden]{display:none}`.
- `public/admin/admin.css`: řádky Režie TV (Puls řekne, pruh, připnutí) vedle sebe a přes celou šířku, tlačítka se nelepí dolů.

## 2026-12-05 – Herní puls TV jen pro OBS (tajná adresa)

- `/tv/` už není veřejná: jde přes Worker (`tvStranka` v `src/tv.js`) a bez klíče vrací 404. Klíč se jednou vygeneruje do `nastaveni.tv_klic`,
  adresu pro OBS (`/tv/?klic=…`) ukáže admin → Režie TV (Zkopírovat / Nová adresa). Po prvním otevření je klíč v cookie jen pro `/tv`.
- Pravidla pro `/tv/` v `public/_headers` z dnešního odpoledne odebrána (nahradily je hlavičky z Workeru, rámeček jen na vlastním webu).

## 2026-12-05 – Herní puls TV v reálném čase + Režie TV v adminu

- **Režie** (`/admin#tv`, nový `src/tv.js`): živý náhled TV, Přestávka („Hned jsme zpět“), Další blok, vypnout/zapnout blok, skrýt položku,
  schvalovací režim (na obraz jen schválené), „Puls řekne“ (hned), vlastní text v pruhu dole, připnutí zprávy na obrazovku, návrat do výchozího stavu.
  Stav = 1 řádek `nastaveni.tv_rezie`, zápis jen při kliknutí. Overlay čte `GET /api/tv` každých 15 s (jen čtení), změny jen `POST /api/admin/tv`.
- **Mimořádné vstupy**: overlay každé 2 min hlídá novou hru zdarma, výpadek/potíže serveru a nový článek webu a pustí je hned (ve schvalovacím režimu ne).
- Čekání v overlayi jde přerušit (další blok, „Puls řekne“, pauza). Náhled v adminu: `/tv/` smí být v rámečku jen na vlastním webu
  (`_headers`: X-Frame-Options SAMEORIGIN jen pro /tv/, CSP `frame-src 'self'` v `src/ochrana.js`).

## 2026-12-05 – Studia: opravy zdrojů, 16 nových studií, obrázky u oznámení ze Steamu

- Opraveno: Bethesda (kanál se jmenuje „Bethesda Softworks“ – kontrola ho odmítala), EA (`@EA` patří cizímu kanálu → `@ElectronicArts`,
  ověřuje se podle jména), blog SCS (Atom z Bloggeru bez použitelných odkazů → `?alt=rss`).
- Nově zahraniční: Activision, Bungie, Epic Games, Square Enix, Bandai Namco, HoYoverse, Remedy, Hello Games, Digital Extremes,
  Grinding Gear Games, Embark, Team Cherry, Re-Logic, Ghost Ship Games; české: Beat Games, MADFINGER Games. Celkem 40 studií.
- Sběr 3 studia na běh (každé ≈ jednou za 3,5 h). Oznámení ze Steamu mají obrázek hry (i starší záznamy). Vlajky CN, FI, CA, NZ, DK, AU.

## 2026-12-05 – Oprava: Twitch sběr viděl jen první stránku živých streamů

- `src/twitch.js`: stránkování končilo, když Twitch vrátil méně než 100 streamů na stránku (to dělá běžně, i když další stránky jsou).
  Sběr tak viděl jen ~99 živých českých streamerů na Twitchi. Teď končí jen bez kurzoru nebo u prázdné stránky (max. 6 stránek = 600).
  Zápisy porostou úměrně počtu skutečně živých (odhad +10–30 tis./den, stále hluboko pod rozpočtem).

## 2026-12-05 – AI články: oprava místo fronty, stejné podklady pro kontrolu, jen Groq

- **Oprava chyb**: když kontrola najde chyby (fakta, čísla, platforma, opsané), pisatel dostane seznam zpět i s podklady a opraví JEN je;
  opravený článek projde celou kontrolou znovu. 1 pokus, jen při pevných podkladech. Poznámka „opraveno po kontrole: …“ zůstane v adminu.
- **Stejné podklady pro pisatele, kontrolu i opravu** (`sjednotPodklady`): dřív kontrola kvůli minutovému limitu Groqu viděla zdroj
  zkrácený víc než pisatel a hlásila „nepodložené“ i to, co ve zdroji bylo.
- **Jen Groq pro články** (`bezZalohy`): záloha Mistral psala i kontrolovala špatně (30 z 34 konceptů). Bez Groqu se tu hodinu nepíše.
  Na minutový limit Groqu se čeká až 65 s (`maxCekat`), zámek psaní 15 min. Kontrola běží s teplotou 0 (stejný článek = stejný výsledek).
- Ostatní AI (ranní přehled, shrnutí patchů, překlady popisů her) beze změny – mají vlastní pojistky (čísla musí být ve zdroji).

## 2026-12-05 – zdroje zpráv, mírnější kontrola článků, Google, RSS, Game Pass

- **Zdroje**: Nintendo Life, Push Square a Pure Xbox vrací Workeru HTTP 403 (nikdy se nenačetly) – zakomentovány v `src/zdroje.js`
  (nic smazáno), náhrada Nintendo Everything, PlayStation LifeStyle, XboxEra a GameSpot (za Polygon s HTTP 520; Polygon zůstává).
- **Kontrola AI článků** (rozbor 34 konceptů: 30 je ze starého modelu Mistral do 3. 12., u Groq se zveřejnily 4 ze 7): kontrola už nehlásí
  jako chybu, co článek NEUVÁDÍ, ani tvrzení, která podklady potvrzují (pokyn + pojistka `nechyba()`); „opsané“ blokuje až od 3 shod
  8 slov (jedna shoda bývá dlouhý název hry) – 1–2 shody jsou jen poznámka „ověřit“. Ostatní pravidla beze změny.
- **Google**: strukturovaná data JSON-LD (Domů = WebSite, `/databaze/…` = VideoGame, `/clanek/…` = NewsArticle s autorem „Herní puls (AI)“).
- **RSS kanál webu** `/rss.xml` (jen naše články, 1 čtení D1, mezipaměť 30 min) + odkaz v hlavičce stránek.
- **Game Pass v Herním radaru**: „Nově v Game Passu“ / „Z Game Passu odešlo“ – porovnání denního katalogu se včerejškem (+1 zápis denně,
  pojistka: nad 60 změn se den nehlásí). Překlady SK/EN doplněny.

## 2026-12-05 – oprava dokumentace podle auditu (bez změny funkcí)

- `wrangler.jsonc`: vysvětlivka k `PUBLIKOVAT` vrácena na svůj řádek (byla omylem u `D1_DENNI_LIMIT`); poznámka o Cronech podle tarifu Paid. Jen komentáře.
- `docs/DATABAZE.md`: speedrun běží každou hodinu (ne 1× denně); doplněno 14 tabulek, které dokument neznal, s označením rostoucích (kvůli zákazu indexů).
- `docs/API.md`: doplněno 7 veřejných adres (`anketa`, `co-hrat`, `hitparada`, `zprava`, `nove-cesky`, `srovnani`, `vyssi-nizsi`).
- `docs/ARCHITEKTURA.md`, `docs/PRO-NOVY-CHAT.md`: 21 RSS zdrojů (ne 19), Crony podle Paid, záchranný sběr streamerů po 35 min (ne 10).
- `docs/NAPADY.md`: ✅ u hotových nápadů v horním seznamu, aby se nenabízely znovu.




## 2026-12-05 – dokumentace: kompletní přehled pro nový chat a kontrola dokumentů

- `docs/PRO-NOVY-CHAT.md`: nový úvodní blok „Stav 5. 12. 2026“ (adresa, skutečné zápisy, klíče, vše nové 4.–5. 12., rozhodnutí, co čeká na Michala);
  zastaralá místa jen označena ⚠️ (navigace z 27. 11., AI psaní přes Workers AI, odhad zápisů, jazykový slovník, klíče esport/Steam), nic nesmazáno.
- README (nové funkce), NASTAVENI (klíče Steam a PandaScore ✅, změna adresy, Azure jako plán), ARCHITEKTURA (doplnění 5. 12.: hráči přes
  GetNumberOfCurrentPlayers, začínající, kontrola faktů, účely AI, TV obrázky, jedna stránka hry; poznámky k Free číslům a speedrunu),
  API (`/api/zacinajici`), DATABAZE (katalog zacinajici, zámky), NAPADY (probráno 4.–5. 12.), PROVOZ a ZATEZOVY-TEST (poznámky k Paid).

## 2026-12-05 – začínající = do 15 diváků (Michal)

- Pás na Živě: jen streamy s nejvýš 15 diváky (dřív 50). Stránka `/zacinajici`: začínající = průměrná denní špička diváků za 14 dní
  nejvýš 15 (dřív rekord do 100) – průměr, aby jeden raid nikoho nevyřadil; kdo vyroste výš, ze seznamu „vyroste“.
  Filtr „Malí streameři (do 50 diváků)“ na Živě zůstává beze změny.

## 2026-12-05 – začínající streameři (přání Michala: nediskriminovat malé kanály, povzbudit sdílení)

- **Pás „Začínající streameři“** na stránce Živě (a Začínající) pod velkými streamery: kdo teď vysílá s nejvýš 50 diváky (mimo top 24),
  až 40 kanálů, pořadí se každý den zamíchá (nikdo není upřednostněn). Odkaz „Kdo roste →“.
- **Nová stránka `/zacinajici`** (záložka „Začínající“ v sekci Streameři i v menu karty): streameři, kteří podle našeho měření nikdy neměli
  víc než 100 diváků najednou. Tabulky: **Kdo nejvíc roste** (průměrná denní špička diváků tento vs. minulý týden, aspoň 2 dny vysílání v obou),
  **Nejpilnější** (hodiny za 7 dní), **Nově u nás** (poprvé zachyceni za 7 dní). Tlačítko „Sdílet žebříček jako obrázek“.
- Výpočet 1× denně v Cronu (`src/zacinajici.js`, úloha `zacinajici`, zámek 20 h): jen čtení `streameri` + `snimky` za 14 dní, 1 zápis (`katalog.zacinajici`).
  API `/api/zacinajici`. SEO, mapa webu, `run_worker_first`, admin rozpis, překlady SK/EN, testovací server.

## 2026-12-05 – nová adresa webu: web.hernipuls.workers.dev

- Michal změnil podadresu účtu Cloudflare `hrajemespolu11.workers.dev` → `hernipuls.workers.dev` (Workers & Pages → Subdomain → Change).
  Stará adresa přestala fungovat (bez přesměrování), týká se všech 11 Workerů účtu.
- Upraveno: `SITE_URL` ve `wrangler.jsonc`, User-Agent v `src/gamepass.js` a `src/wishlist.js`, README a docs. Mapa webu, robots a kanonické
  adresy berou adresu z požadavku, takže se přizpůsobí samy. Google Search Console: přidat novou vlastnost (ověřovací soubor už web vrací).

## 2026-12-05 – kontrola faktů hlídá i kontext článku (přání Michala)

- `SYSTEM_KONTROLA` má nová pravidla kontextu (jsou to CHYBY, blokují zveřejnění): špatné přisouzení (kdo co řekl), názor/spekulace podaná
  jako fakt, oznámeno ≠ vydáno, spojení nesouvisejících zpráv nebo rubrik různých webů do jedné, nadpis/perex slibuje víc než text,
  chybný časový kontext, vlastní hodnocení AI.
- Kontrola bez AI: štítek platformy (PC, PS5, Xbox, Switch) musí mít oporu v podkladech – jinak „kontext: štítek … nemá oporu“.
  (Podnět: článek „Co hrají redaktoři tento víkend“ měl štítek Switch a spojoval rubriky Rock Paper Shotgun a Eurogameru.)

## 2026-12-05 – mírnější kontrola faktů u AI článků, oprava štítku AI u aktualizací

- **Kontrola faktů** (`SYSTEM_KONTROLA` v `src/psani.js`) byla zbytečně přísná: hlásila „není podloženo“ i u volného převyprávění a u detailů
  z části zdroje, kterou kvůli minutovému limitu Groqu neviděla (podklady + článek se jí zkracují víc než pisateli). Nově vrací
  `{"chyby": [...], "nejiste": [...]}` – **chyby** (rozpor s podklady, vymyšlený údaj, špatný překlad významu, reklama/pokyny) blokují zveřejnění,
  **nejisté** věci se jen připíšou do poznámky („ověřit: …“) a zveřejnění neblokují. Kontrola čísel bez AI a pravidla o zdrojích beze změny.
- **Oprava:** shrnutí aktualizací her měla štítek `ucel: "patche"` omylem u `db.batch` místo u `zeptejSe` → běžela na velkém modelu 120B
  a v adminu se počítala jako „Ostatní“ (11 volání, ~15 700 tokenů za den). Teď jdou na lehký model 20B a v adminu jako „Aktualizace her“.

## 2026-12-04 – speedrun ověřen po opravě

- Běh 18:07: 10 her bez odmítnutí (žádné 420), celkem 99 českých a slovenských speedrunnerů, 8 světových rekordů. Seznam „nenalezeno“ už
  nedrží hry, které ze seznamu zmizely (stará „Mafia“ → teď „Mafia: The City of Lost Heaven“).

## 2026-12-04 – oprava: hodinový speedrun držel starý 20h zámek

- Kontrola 17:35: historie hráčů funguje (99 her za hodinu). Speedrun se po přechodu na hodinové běhy nespustil, protože zámek `speedrun_beh`
  z první verze platil 20 h. Nový klíč zámku `speedrun_hod` (50 min) – další běh v nejbližší celou hodinu + 7 min.

## 2026-12-04 – Herní puls TV: obrázky her všude (přání Michala)

- Karty mají velký širokoúhlý obrázek hry ze Steamu (`library_hero`, podle čísla hry), jinak obrázek z dat webu; fronta vpravo svislé obaly
  (`library_600x900`). Zprávy dne berou obrázek z původního článku. Kvíz ukazuje obrázky obou her.
- Pozadí celé obrazovky = rozmazaný obrázek aktuální hry s prolínáním.

## 2026-12-04 – Herní puls TV: overlay pro OBS s maskotem Puls (schválil Michal)

- Nová stránka **`/tv/`** (`public/tv/index.html`, `tv.css`, `tv.js`) – plátno 1920×1080 pro OBS (Zdroj → Prohlížeč), `?pruhledne=1` = průhledné
  pozadí, `?karta=N` = sekund na kartu (6–30, výchozí 12). Moderní vzhled: skleněné panely, plující světla, karty najíždějí, lišta novinek, hodiny.
- **Maskot Puls** (Michal vybral návrh A, bez sluchátek, jméno „Puls“): vznáší se, mrká, při řeči kmitá EKG pusa, nálady radost/přemýšlí/ukazuje.
  Mluví zatím jen textem v bublině (hlas přes Azure TTS je plán).
- Bloky (bez streamerů, jen data webu): zprávy dne (AI), hry zdarma, slevy, na radaru (nejnižší ceny, růst), nejhranější na Steamu, kvíz
  vyšší/nižší s odhalením, brzy vyjde, aktualizace (AI), akce s odpočtem, dnes v historii, česká esportová utkání, čeští speedrun rekordmani, stav serverů.
- Aktuálnost: data se načítají znovu na začátku každého kola (údaj „data z webu HH:MM“), celá stránka se jednou za 6 h obnoví sama.
- Jen čtení veřejných /api, žádné zápisy do D1. Text jen přes textContent, obrázky jen https, žádné inline skripty ani styly.

## 2026-12-04 – oprava nových sběrů po první kontrole (16:32)

- **Historie hráčů se neukládala** (0 řádků): Steam žebříček `GetMostPlayedGames` už neposílá `concurrent_in_game`, jen 24h špičku.
  Nově se počet hráčů teď zjistí pro top 100 her přes `GetNumberOfCurrentPlayers` (`hraciTed` v `src/hraci.js`, 100 požadavků/h po 20).
- **Speedrun.com nás odmítl** (HTTP 420) po 10 hrách z 50. Sběr teď běží každou hodinu, 10 her po jedné s pauzou 1,5 s, nejdéle neobnovené
  první, při odmítnutí se hned ukončí. Záznamy se ukládají u každé hry zvlášť (`katalog.speedrun.hry[].zaznamy`). „Mafia“ → „Mafia: The City of Lost Heaven“.
- Esport (PandaScore) funguje: 109 týmů CZ/SK, 60 výsledků za 30 dní.

## 2026-12-04 – jedna stránka hry a svislé obaly (návrhy 1 a 2, schválil Michal)

- **Jedna stránka hry:** `/hra/<slug>` a `/hra/steam/<id>` otevřou `/databaze/<igdb_slug>`, když hru známe v databázi her (adresa se přepíše
  přes `history.replaceState`). Server dává `<link rel="canonical">` na `/databaze/…` (`m.kanon` v `seo.js`) a mapa webu uvádí hru jen jednou
  (deduplikace adres). Hry bez záznamu v databázi zůstávají na `/hra/…`. Do stránky v databázi přidáno tlačítko „Sdílet jako obrázek“.
- **Svislé obaly:** Co dnes hrát ukazuje svislý obal ze Steamu (`library_600x900`, `obalSteam`), při chybě původní obrázek (`nahradniObaly`).
  Kalendář a Co dnes hrát si nechaly svoje údaje a tlačítka (převod na malé plakáty by je odebral).
- Popisek češtiny na `/hra` sjednocen s databází („Čeština ✓ texty“ + zdroj Steam).
- Testovací server: `/api/hra/` vrací `igdb_slug` (kvůli zkoušce přesměrování).

## 2026-12-04 – úklid Domů (návrh 3, schválil Michal)

- Odebráno se souhlasem: řada tří čísel v úvodu (zpráv / her zdarma / aktualizací za 24 h) – hry zdarma a aktualizace jsou v dlaždicích,
  počet zpráv je nově ve větě „Tep herního světa … · N zpráv za 24 h“.
- Odebráno se souhlasem: pruh „⚠ Servery … hlásí výpadek“ – při výpadku se místo něj červeně zvýrazní dlaždice Stav serverů (`dl-pozor`).
- Sekce „Vyzkoušej“ (NASTROJE_DOMU) přesunuta do dlaždic – Domů má 12 dlaždic (3 řady), stejné 4 odkazy zůstaly.

## 2026-12-04 – oprava: záložky stránek podle nových karet

- Záložky pod nadpisem stránek (`hubHry`) se teď berou z menu karty v liště (`MENU_KARET`), ne ze starých skupin rozcestníku.
  Dřív např. Kalendář ukazoval záložky Aktualizace a Akce, které jsou teď pod Novinkami a Slevami. Odkaz „← Všechno o hrách“
  jen u stránek karty Hry. Rozcestník `/pruvodce` beze změny.
- `/esport`: ochrana proti chybě, když API vrátí neúplná data.

## 2026-12-04 – nová navigace: 6 hlavních karet + dlaždice na Domů (varianty A + C, schváleno Michalem)

- **Hlavní lišta** (`public/index.html`): místo 9 položek (Domů, Novinky, Radar, Slevy, Kalendář, Aktualizace, Databáze, Hry, Streameři)
  je 6 karet: **Domů · Novinky · Hry · Slevy · Streameři · Soutěže**. Odkazy Radar, Kalendář, Aktualizace a Databáze z lišty zmizely,
  ale stránky zůstaly – jsou v menu karet (Michal schválil variantu A). Na mobilu spodní lišta 6 sloupců (dřív 5).
- **Menu karet** (`MENU_KARET`, `KARTA_SEKCE` v `app.js`): každá karta otevře malé menu (3–9 položek), dřív jedna nabídka „Hry“ s 19 položkami.
  Ctrl/⌘+klik otevře hlavní stránku karty. Rozcestník `/pruvodce` („Všechno o hrách“) i skupiny `SKUPINY_HER` zůstaly beze změny.
- **Dlaždice na Domů** (`dlazdiceDomu`, `doplnDlazdice`): 8 rychlých odkazů s živým číslem – Hry zdarma, Slevy, Kdo je živě, Vychází,
  Aktualizace her, Stav serverů, Esport (příští zápas), Speedrun (rekordy). Sekce „Vyzkoušej“ níž zůstala.
- Oprava: „Stav serverů“ neměl v menu ikonu. Nové ikony: noviny, slunce, živě, žebříček, report, servery, dárek.
- Překlady SK/EN doplněny.

## 2026-12-04 – nová data: historie hráčů, achievementy, čeští speedrunneři, esport (přání Michala)

- **Historie počtu hráčů** (`src/hraci.js`, tabulka `hraci_hodiny`): každou hodinu se uloží počet hráčů 100 nejhranějších her ze Steam
  žebříčku, který už Cron obchodů stahuje (žádný požadavek navíc, ~2 400 zápisů/den). Drží se 90 dní. Na stránce hry (`/hra/…`, `/databaze/…`)
  nový blok „Kolik lidí hru hraje“ s grafem a rekordem od začátku měření.
- **Kolik lidí hru dohrálo** (`src/achievementy.js`): procenta achievementů z oficiálního Steam API. Blok „Kolik lidí hru dohrálo“ /
  „Achievementy“ na stránce hry: počet, průměr, rozložení vzácnosti, nejvzácnější a nejčastější. „Dohrání“ jen když to výslovně říká popis
  achievementu. Názvy a popisy potřebují Secret `STEAM_API_KEY`.
- **Čeští speedrunneři** – nová stránka `/speedrun` (`src/speedrun.js`, API speedrun.com): světové rekordy, top 10 a další umístění hráčů
  z Česka a Slovenska v ~50 hrách, propojení s našimi streamery. Sběr 1× denně.
- **Esport** – nová stránka `/esport` (`src/esport.js`, PandaScore): právě hrané, nadcházející zápasy a výsledky za 30 dní týmů z CZ/SK,
  odkazy na české přenosy. Sběr každou hodinu, **jen se Secretem `PANDASCORE_TOKEN`** (zatím nenastaven → stránka ukazuje „zapojujeme“).
- Obě stránky přidány do rozcestníku Hry (skupina „Zahraj si“), nové ikony, SEO, sitemap, `run_worker_first`, překlady SK/EN, admin rozpis zápisů.
- Nic se neodebralo.

## 2026-12-04 – lidštější uvítací karta (přání Michala)

- Uvítací karta při první návštěvě (`uvitani()` v `public/js/app.js`) má nový, přátelštější text: „Ahoj! Všechno o hrách máš tady
  pohromadě.“ + tři štítky (Slevy a hry zdarma / Novinky ze světa her / Kdo je teď živě) + upřímná poznámka, že web postavila
  a provozuje AI a dohled má člověk. Vzhled karty (barvy, robot, tlačítka) zůstal, přibyl jen řádek štítků (`.welcome-stitky`).
- Tlačítka: „Jdu na to“ a „Jak to celé funguje“ (odkaz na /o-webu jako dřív).
- Nové texty přeloženy do SK/EN v `public/js/jazyk-preklad.js`; staré překlady zůstaly.
- Předchozí znění karty (pro případný návrat): nadpis „Herní internet je roztroušený. My ho skládáme dohromady.“, tlačítko
  „Jasně, jdu se podívat“, odkaz „Jak to funguje“.

## 2026-12-04 – ověření webu v Google Search Console
- Worker vrací ověřovací soubor `/googled8b360c29b8c39fa.html` (přidán do `run_worker_first`). **Nemazat** – bez něj Google ověření zruší.

## 2026-12-04 – Herna odebrána z webu (výslovný pokyn Michala)
- Michal: „hernu dáme pryč… odstraň ho“. Odebráno: stránka `/herna`, tlačítko „Vstoupit do Herny“ na Domů, kód stránky z `app.js`, styly, `public/js/herna3d.js`,
  `/herna` v `src/seo.js` a `run_worker_first`. Archiv (zdroj 3D, kód stránky, styly) zůstává v `tools/herna/` pro případný návrat. Překlady zůstaly.

## 2026-12-04 – Herna: 3D vrstva webu (přání Michala „udělej to jako druhou vrstvu, všechno propoj“)
- Nová stránka **/herna** – herní studio ve 3D (Three.js, `public/js/herna3d.js` ~155 kB gzip, zdroj `tools/herna/herna3d.src.js`, sestavení `bash tools/herna/sestav.sh`).
- Napojení na skutečná data: monitor uprostřed = živí streameři (`/api/zive`), vlevo novinky (`/api/clanky`), vpravo akce s odpočtem (`/api/akce`),
  TV = graf diváků 7 dní (`/api/prehled`), šuplík = největší slevy Steam/GOG, police = nejhranější hry Steamu (`/api/katalog`), kalendář = akce v aktuálním měsíci.
  Monitory se obnovují každé 2 min, odpočet každých 30 s.
- Klepnutí na předmět: kamera přiletí a otevře se čitelný HTML panel (přeložitelný, s odkazy do klasického webu). Tlačítka „← Klasický web“ a „⤺ Celá místnost“.
- Výkon: záře (bloom) a stíny jen na počítači, na telefonu nižší rozlišení; kreslí se jen když je Herna vidět; po odchodu se vše uvolní.
  Bez WebGL / „omezit pohyb“ / slabé zařízení → rozcestník se stejnými panely. Žádné zápisy do D1.
- Vstup: tlačítko „🕹️ Vstoupit do Herny 3D“ na Domů. SEO, sitemap, `run_worker_first`, překlady SK/EN (texty na 3D obrazovkách jsou česky).
- Klasický web zůstává hlavní vrstvou (vyhledávače, rychlé hledání, přístupnost). Nic se neodebralo.

## 2026-12-04 – Akce a odpočty: oprava údajů, odkazů a denní ověřování (upozornil Michal)
- **Steam Next Fest únor 2027 zrušen** (Valve 30. 11. 2026, Steamworks stránka „… - CANCELLED“) – karta teď ukazuje „❌ Zrušeno“, vysvětlení a odkaz na oznámení.
- **Odkazy „Oficiální web“**: Steam výprodeje → stránka slev `store.steampowered.com/specials`, Next Fest → `store.steampowered.com/sale/nextfest` (dřív všechny na titulku Steamu).
- gamescom 2027: zdroje aktualizovány (ONL 24. 8. v LANXESS areně podle oznámení Keighleyho; veletrh 23.–29. 8., pro veřejnost od 25. 8.); TGA 2026 – místo Peacock Theater. Ostatní termíny Steamu ověřeny proti Steamworks.
- **Prevence (`overAkce`, Cron psaní 1× denně, ~15 požadavků)**: u každé akce se stáhne stránka zdroje – zrušení v titulku nebo chybějící datum (`overit`) → na kartě
  upozornění „Termín se nepodařilo ověřit“ a hlášení v deníku; kontrola, že „Oficiální web“ a odkazy na stavové stránky (Stav serverů) odpovídají. Nic se nemaže samo.
- Stav serverů: tlačítko Steam přejmenováno na „Steam (statistiky – oficiální stav serverů Steam nemá)“.

## 2026-12-04 – opravy podle třetího auditu ChatGPT (ověřeno, podle závažnosti)
- **Limit požadavků** (`LIMIT_DRAHE`, 30 nových dotazů/min z IP, jen po minutí mezipaměti) nově i pro hledání `/api/clanky?q=`, `/api/streameri?q=` a profily `/api/streamer/…`.
- **Service worker v11**: offline instalace už nestahuje 200 kB překladů (`jazyk-preklad.js` – jen pro SK/EN, stáhne se při volbě jazyka); maže jen vlastní mezipaměti `hp-…`.
- **Push**: založení indexu fronty už chybu netiší (schéma se pak zkusí znovu).
- **Dokumentace**: `docs/DATABAZE.md` (nová počítadla `d1_zapisy_`, `d1_rozpis_`, `d1_rezervace_`, `ai_`, `gamepass`), `docs/API.md` (admin i heslem, `/api/admin/limity`), vyhodnocení auditu v `docs/PRO-NOVY-CHAT.md`.
- Na později: rozdělení app.js, audit WCAG, verzované migrace. Nepřijato (s odůvodněním): přepracování měření D1, GitHub Actions/CI, zámek mezipaměti.

## 2026-12-04 – Groq: dva modely s oddělenými limity
- Články a kontrola faktů = `GROQ_MODEL` (gpt-oss-120b); shrnutí aktualizací a překlady = `GROQ_MODEL_LEHKY` (gpt-oss-20b) – Groq má denní limity
  zvlášť pro každý model, takže kapacita zdarma se zhruba zdvojnásobí. Lehký model při selhání zastoupí hlavní, pak záloha Workers AI.
- Měření `groql_*` (lehký model), admin ukazuje oba modely. Pozor: starší údaje `groq_zbyva/groq_limit` z rána zůstávají v datech dne.

## 2026-12-04 – AI psaní: proč chybí plný text zdrojů (diagnostika) + IGN
- Kontrola v D1 ukázala, že skoro u všech AI článků se nestáhl plný text zdrojů (jen nadpis a perex) – i když zdrojů bylo 2–4. To je hlavní
  důvod výtek a nezveřejnění, ne pravidlo dvou zdrojů. Poznámka teď uvádí přesný důvod (HTTP kód, adresa mimo web zdroje, délka textu
  před/po filtru menu a reklam), aby šlo cíleně opravit.
- IGN: RSS je na feedburner.com, články na ign.com → dřív se plný text vůbec nezkoušel stáhnout. Zdroje mohou mít `web` (povolená doména článků).

## 2026-12-04 – nové zdroje: Push Square, Pure Xbox, ProtonDB, Xbox Game Pass
- RSS: **Push Square** (PlayStation) a **Pure Xbox** (Xbox) – ověřené platné RSS 2.0, stejný vydavatel jako Nintendo Life. (Vortex.cz ne – ukončil provoz; Sector.sk vrací chybu; GamesIndustry.biz blokuje.)
- **ProtonDB**: u her ze Steamu řádek „Steam Deck a Linux“ (platina/zlato/stříbro/bronz/nefunguje/nativně + počet hlášení). Stahuje se s údaji hry (12 h mezipaměť), bez klíče.
- **Xbox Game Pass** (`src/gamepass.js`): 1× denně (Cron psaní, jen na Workers Paid – ~60 podrequestů) oficiální katalog pro Česko (PC + konzole) → 1 řádek `nastaveni.gamepass`; stránka hry ukáže „✓ v předplatném“ jen při přesné shodě názvu.
- `/o-webu` doplněno o oba zdroje, překlady SK/EN, admin rozpis zná úlohu „Xbox Game Pass“.

## 2026-12-04 – 3D Město odebráno z webu (přání Michala) + dokumentace doplněna
- **Odebráno (výslovný pokyn Michala: „3D město úplně odebrat, přidáme až bude propracované“):** stránka `/mesto`, záložka „Město“ u Streamerů,
  route v `app.js`, styly, `public/js/mesto3d.js`, `/mesto` v `src/seo.js` (stránka, OG, meta, sitemap) a v `run_worker_first`.
  Nic se neztratilo: kód stránky, styly a zdroj 3D jsou v `tools/mesto/` (README s postupem vrácení). Překlady zůstaly.
- Dokumentace doplněna o vše z 3.–4. 12.: `docs/PRO-NOVY-CHAT.md` (stav, shrnutí, čekající body), `docs/ARCHITEKTURA.md` (pruh, barvy hry, AI,
  rozpis zápisů, rytmus sběru), `docs/PROVOZ.md` (panel spotřeby, nové problémy, přístup k D1), `docs/NASTAVENI.md` (Groq, Paid, útrata,
  nové proměnné, konektor), `docs/NAPADY.md` (všechny probrané nápady), `README.md`. Nic se nemazalo.

## 2026-12-04 – kontrola faktů píše výtky česky
- GPT OSS přes Groq psal výtky kontroly anglicky („Claim that…“); zadání teď žádá krátké české věty.

## 2026-12-04 – strop zálohy Workers AI (Paid by jinak účtoval nad 10 000 neuronů)
- `zeptejSe`: záloha Cloudflare Workers AI nejvýš `CF_AI_DENNE` (40) volání denně; pak se nevolá (zapisuje `cf_strop`). Spend limit Workers v Cloudflare Workers AI nezahrnuje. Admin ukazuje zálohu z 40.

## 2026-12-04 – sběr streamerů zase zapisuje každých 15 minut (Workers Paid, přání Michala)
- `rytmusZapisu`: při rozpočtu nad 100 000 (Paid) se plný živý stav i statistiky (snímky, hodiny u her, hry_den) zapisují v každém 15min běhu; minuty nejvýš 20 na běh. Na Free zůstává úsporný rytmus (30 min / 1 h). Odhad: ~150–200 tis. zápisů denně, rozpočet 1,5 mil.

## 2026-12-04 – Workers Paid (Michal zaplatil 5 $/měsíc): pojistky podle nového rozpočtu
- Nová proměnná `D1_DENNI_LIMIT` (wrangler.jsonc) = 1 500 000 zápisů/den, tj. 46,5 mil./měsíc < 50 mil. v ceně – nikdy se nedoplácí. Pojistky se počítají jako procenta: 70 % úsporný sběr, 80 % stop formulářům, 90 % stop vedlejším Cronům (dřív napevno 70/80/90 tisíc).
- Admin a deník `/stav` ukazují rozpočet podle nastavení. CLAUDE.md pravidlo 5 aktualizováno.

## 2026-12-04 – oprava: sběr streamerů na vyžádání zdvojnásoboval zápisy do D1
- Rozpis v adminu ukázal, že 46 % zápisů dělá `/api/zive`: každá návštěva po 10 min od posledního sběru spustila celý sběr Twitch + Kick navíc mezi 15min Crony. Teď jen jako záchrana, když Cron vynechá (data starší než 35 min). Živý seznam je dál čerstvý (bere se přímo z API). Očekávaná úspora: zhruba třetina až polovina denních zápisů.

## 2026-12-04 – rozpis zápisů D1 podle úloh (hledání, kdo žere limit)
- `src/mereni.js`: každý zápis se připíše úloze/trase, kde vznikl (AsyncLocalStorage, `compatibility_flags: ["nodejs_als"]`), součty v `nastaveni.d1_rozpis_<UTC den>` (+1 zápis při ukládání měření). `behUlohy` a obal fetch/scheduled nastavují štítek.
- Admin → Spotřeba limitů: tabulka „Kdo dnes zapisoval“. Měření AI se teď počítá i do zápisů D1.

## 2026-12-04 – admin: Spotřeba limitů (D1, Groq, Workers AI)
- Každé volání AI se měří (`src/ai.js`, `nastaveni.ai_<UTC den>`, JSON čítačů přičítaný atomicky přes json_set – 1 zápis na volání): požadavky a tokeny Groq a Workers AI, chyby, vyčerpání limitu, rozpis podle účelu (články, aktualizace, překlady, ranní přehled). Groq navíc hlásí zbývající požadavky v hlavičce – ukládá se taky.
- Admin: rozbalovací panel „Spotřeba limitů dnes“ s pruhy (D1 zápisy, Groq požadavky/tokeny, záloha) a tabulkou 7 dní. API `GET /api/admin/limity`.

## 2026-12-04 – pruh „Právě teď“: profilovky streamerů
- U streamerů (živě i rekordy z radaru) se místo ikonky ukazuje jejich profilovka (živí s červeným kroužkem). Bez profilovky zůstává ikonka.

## 2026-12-04 – AI psaní: stačí jeden plný text (rozhodnutí Michala)
- Článek se sám zveřejní, když má plný text aspoň jednoho zdroje, zprávu potvrzuje druhý jiný web (aspoň nadpisem a perexem) a projde kontrola faktů od Groq a kontrola čísel. Dřív byl nutný plný text ze dvou webů. Výjimka pro oficiální zdroje platí dál.

## 2026-12-04 – AI psaní: přesnější kontrola čísel a důvod u chybějících podkladů
- Kontrola čísel bere desetiletí ze zdroje („1930s and '40s“ → smí být 1940). Dřív falešný poplach.
- Poznámka „plný text nemají aspoň dva zdroje“ nově říká, u kterého webu se text nepodařilo načíst a kolik znaků přišlo.

## 2026-12-04 – Groq převzal psaní (Michal nastavil GROQ_API_KEY)
- `src/ai.js`: Groq (GPT OSS 120B) je hlavní model pro články, ranní přehled, patche a databázi her; Cloudflare Workers AI zůstává jen jako záloha.
- Odolnost vůči limitům Groq zdarma (8 000 tokenů/min): odhad velikosti a rovnoměrné zkrácení textů zdrojů, výstup podle zbývajícího rozpočtu, při 429 čekání podle `retry-after` (max 25 s, 2×), při 413 zkrácení a nový pokus. Denní limit → rovnou záloha.
- `/o-webu` a `/soukromi`: uvedeno, že texty píše GPT OSS 120B přes Groq a že se mu posílají jen veřejné texty zpráv. Nic se neodebralo.

## 2026-12-03 – Město české scény (/mesto) – na přání Michala rovnou nasazeno
- Nová stránka **/mesto** (v sekci Streameři): česká scéna jako 3D město. Čtvrť = hra (8 největších + Ostatní hry), dům = streamer (výška podle sledujících), svítící okna a maják = právě vysílá. Auta v ulicích, den a noc podle času v Česku, otáčení a přiblížení prstem/myší, klik na dům otevře profil.
- Data jen z `/api/zive` a `/api/streameri` (oficiální API Twitch/Kick), žádné zápisy do D1. Nevysílající streamer stojí ve čtvrti své poslední hry.
- 3D: Three.js 0.187 + OrbitControls sbalené do `public/js/mesto3d.js` (~148 kB gzip, stahuje se jen na /mesto). Zdroj `tools/mesto/mesto3d.src.js`, sestavení `bash tools/mesto/sestav.sh`.
- 2D náhrada (SVG) pro slabá zařízení, bez WebGL a při „omezit pohyb“; přepínač 2D/3D. Kreslí se jen když je město vidět.
- SEO, sitemap, `run_worker_first`, překlady SK/EN. Nic se neodebralo.

## 2026-12-03 – web víc žije: pruh „Právě teď“ a barvy podle hry (schválil Michal)
- **Pruh „Právě teď“** pod hlavičkou na každé stránce: běžící přehled živých streamerů (štítek „Nově živě“ do 20 min od začátku) střídaný s děním z herního radaru (slevy, hry zdarma, vydání, rekordy, trendy). Jen existující data (`/api/zive`, `/api/radar` s mezipamětí prohlížeče 10 min), žádné zápisy do D1. Zastaví se myší/fokusem, tlačítkem natrvalo (`hp_pruh_stop`), při „omezit pohyb“ se neposouvá.
- **Barvy podle hry** (`barvyHry()`): stránka hry bere zvýrazňovací barvu z obrázku hry (canvas, při CORS chybě barva z názvu), pomalý pohyb pozadí, hry bez pozadí ze Steamu dostanou rozmazaný obal.
- Překlady SK/EN doplněny. Nic se neodebralo.

## 2026-12-03 – opravy podle druhého auditu (ChatGPT, ověřeno)
- **Ochrana databáze se při chybě už neotvírá** (fail-closed): když počítadlo zápisů nejde přečíst, formuláře se odmítnou a vedlejší Crony přeskočí. Sběr streamerů a zobrazování stránek běží dál.
- **Atomická rezervace rozpočtu** (`rezervujVerejneZapisy`, klíč `nastaveni.d1_rezervace_<UTC den>`): anketa, upozornění a importy seznamu přání/knihovny si rozpočet rezervují jedním podmíněným UPDATE, souběžné požadavky si nevezmou stejný zbytek.
- **Migrace** (`src/migrace.js`, `pridejSloupec`): tolerují jen „duplicate column“, jiné chyby se vyhodí (push, streameři, mezipaměť).
- **Veřejný deník /stav** neukazuje technické detaily: z textů chyb se odstraní adresy s parametry, tokeny, dlouhé kódy a cesty v kódu (`verejnyText`).
- `docs/PROVOZ.md`: sekce o rozpočtu zápisů přepsána podle skutečnosti (70/80/90 tis., UTC den). `tools/kontrola.sh`: pevná verze Wrangleru 4.169.1.
- Nic se neodebralo.

## 2026-12-03 (3) – AI psaní: čistší text ze zdrojů
- Pravidlo zdrojů (rozhodnutí Michala): zpráva z **oficiálního zdroje** (PlayStation Blog, Xbox Wire) s plným textem se může
  zveřejnit sama i bez druhého webu. Ostatní zprávy dál potřebují plný text ze dvou různých webů. Kontrola faktů, kontrola
  opisování a čísel platí pro všechny beze změny.
- Při stahování textu cizího článku se přeskakují menu, patičky, boxy newsletteru, komentáře, sdílení, „související“
  a reklamy (`SKRYT_CASTI` v `src/psani.js`) a vyřadí se odstavce s výzvami („přihlas se k odběru“, „sleduj nás na Googlu“,
  „více najdeš zde“, cookies, copyright…) a úplně krátké řádky (`cistyText`). AI je dřív opisovala do článků a kontrola
  je pak zastavila jako reklamu / výzvu k akci. Ověřeno v prostředí Workeru (HTMLRewriter).

## 2026-12-03 (2) – Právní náležitosti: správce a kontakt, GDPR, streameři, kratší úryvky
- `/soukromi`: nové části **Kdo web provozuje** (Michal, soukromá osoba, kontakt moonarch@seznam.cz), **Proč smíme údaje
  zpracovávat** (právní základ podle čl. 6 GDPR), **Kdo k údajům má přístup** (Cloudflare jako zpracovatel, přenos do USA
  v rámci DPF / standardních doložek, push služby prohlížečů), **Tvoje práva** (přístup, oprava, výmaz, omezení, námitka,
  odvolání souhlasu, stížnost u ÚOOÚ).
- Streameři: popsaný postup úpravy/odstranění profilu (e-mail nebo GitHub, ověření kanálu, skrytí ve všech přehledech,
  do 1 měsíce) a právní základ; na profilu streamera nový odkaz „Jsi to ty? Úprava nebo odstranění profilu“.
  Původní odkaz na GitHub zůstal.
- `/o-webu`: kontaktní e-mail a provozovatel (odkaz na GitHub zůstal).
- Úryvky z cizích webů (karty novinek, článek z RSS, recenze, zprávy studií) se zobrazují zkrácené na první větu,
  max. ~160 znaků (`kratkyUryvek` v `src/rss.js`) – kvůli právu vydavatelů tiskových publikací (§ 87b autorského zákona:
  bez licence jen „velmi krátké úryvky“). Celý text zůstává uložený v D1 a dál slouží vyhledávání a AI psaní – nic se nesmazalo.
- Fotky ze zdrojových článků zatím beze změny (doporučeno nahradit obrázky her / vlastní grafikou – čeká na rozhodnutí).

## 2026-12-03 – Oprava nefunkčního nasazení po změnách z jiného AI nástroje + měření všech zápisů D1
**Co se stalo:** pushe z 1. 12. (2 commity z jiného AI nástroje) nešly sestavit: `src/hra-data.js` a `src/index.js` volaly
funkce `usporaVerejnych`, `verejneZapisyPovoleny`, `pripisVerejne`, které z `src/ochrana.js` zmizely. Cloudflare build skončil
chybou „No matching export“, takže **web od 1. 12. běžel dál na verzi z 29. 11.** – nic nespadlo, ale nic nového se nenasadilo.

**Opravy:**
- Build znovu prochází (ověřeno `wrangler deploy --dry-run`); funkce pojistky vráceny a sjednoceny s novou `rezervujVerejneZapisy`.
- Seznam přání už nerezervuje rozpočet dvakrát.
- **Nové `src/mereni.js`: měří VŠECHNY zápisy do D1** (každý dotaz, včetně Cronů a indexů – `meta.rows_written`).
  Dřív se počítaly jen zápisy sběru streamerů, a proto 29. 11. denní limit 100 000 přetekl bez varování.
  Pojistky podle skutečného součtu: 70 000 úsporný sběr streamerů, 80 000 stop veřejným zápisům,
  90 000 pozastavení vedlejších Cronů (běží jen sběr streamerů). Deník na `/stav` ukazuje celkový počet.
- Mezipaměť: při vyčerpaném limitu zápisů vrátí stará data nebo spočítá výsledek bez ukládání (předtím by stránky
  vracely 503 „přepočítává se“). Souběžné přidání sloupce `zamek` už nehází chybu.
- Limit na IP: když limit nejde ověřit, stránky her a hledání se dál zobrazují (dřív by se zablokovaly);
  u zápisů a hesel do adminu zůstává „radši odmítnout“.
- AI psaní článků: podklady z cizích webů jsou výslovně označené jako nedůvěryhodná data (ochrana proti vloženým
  pokynům v textu článku); kontrola faktů hlásí i reklamu a vložené příkazy.
- Nový `tools/kontrola.sh` – kontrola syntaxe a sestavení Workeru před pushem (pravidlo v `CLAUDE.md`).
- README doplněné o všechny současné části webu.

**Ponecháno ze změn z 1. 12. (ověřeno jako správné):** atomická rezervace pro formuláře, živý seznam rozlišuje výpadek
API od prázdné scény, oprava SQL u řazení streamerů (chyběl parametr), Steam trendy uchovávají nejvyšší denní špičku,
zpřesněná stránka `/soukromi`, dokumentace.

## 2026-12-01 – Druhá fáze stabilizace: atomický rozpočet D1 a zámky mezipaměti
- **D1 rozpočet je skutečná brána**: veřejné zápisy už pouze nezapočítávají operaci; před spuštěním handleru si atomicky rezervují rozpočet v D1. Při limitu nebo chybě databáze se handler nespustí a API vrátí 503.
- Veřejné rezervace mají samostatný denní čítač vedle skutečných zápisů sběru, aby se odhady po pozdějším zapsání počítadla sběru nezdvojily. Rezervace pokrývá anketu, POST trasy Push, první vytvoření VAPID klíče a wishlist/knihovnu.
- **Mezipaměť**: cold-cache výpočet získává atomický D1 zámek; souběžné požadavky v jednom isolate sdílejí Promise. Po čekání se druhý výpočet nespustí, dokud platí cizí zámek. Při dostupných starších datech se vrátí stale výsledek, při prázdné cache se vrátí dočasná 503.
- Ukládání výsledku a uvolnění zámku je podmíněno vlastnictvím tokenu, aby opožděný výpočet nepřepsal výsledek novějšího držitele zámku.
- Aktualizována provozní dokumentace, architektura a předávací dokument projektu.
- **Ověření**: změny byly zapsány do samostatné větve. Produkční Cloudflare D1, lokální Worker runtime ani automatické testy nebyly v tomto prostředí spuštěny; před sloučením je nutná kontrola diffu a ověření dostupnými kontrolami.

## 2026-12-01 – Opravy hlavních nálezů provozního auditu
- Oprava `/api/streameri`: SQL s předpočítanými souhrny už nepředává přebytečný bind parametr; řazení živých streamerů, zvolené řazení a limit 300 platí v obou větvích.
- Oprava `/api/zive`: rozlišení úspěšné prázdné odpovědi a chyby Twitch/Kick; částečný výpadek je označen, D1 záloha se použije až při výpadku obou zdrojů a je označena jako zastaralá.
- Ochrana D1: chyba při čtení denního počítadla už nepovolí veřejné zápisy. Wishlist/knihovna kontrolují úsporný režim, import rezervuje až 1 000 jednotek a opakovaný import nevytváří zbytečné UPDATE zápisy.
- Rate limiting: chybějící nebo chybující binding `LIMIT_ZAPIS` / `LIMIT_DRAHE` chráněnou operaci odmítne.
- Steam trendy: denní záznam uchovává maximum pozorované rolling-24h špičky a sběr je sjednocen na top 10 her.
- Oprava trasy `/servery/`; aktualizace zásad soukromí a dokumentace API, architektury, databáze a provozu.
- Ověření v tomto commitu: `node --check` změněných JavaScript modulů a lokální SQLite regresní kontrola SQL. Produkční Cloudflare D1 / externí API nebyly měněny ani zátěžově testovány.

## 2026-11-29 (večer) – Kompletní audit kódu, odkazů, vzhledu a stres testy
**Jak se testovalo (vše lokálně, nic proti produkci – nespálily se limity D1 ani Cloudflare):**
- Worker spuštěný lokálně (`wrangler dev --local`): 58 adres API a stránek – žádná odpověď 500, výpadky služeb vrací poctivé 503.
- Fuzz test 47 škodlivých / nesmyslných vstupů (SQL injection, XSS v adrese, 5 000znakové parametry, 2 MB tělo, neplatný JSON,
  cizí push adresy, špatná hesla do adminu): 0 problémů.
- Zátěž: 4 000 požadavků se 150 souběžnými – 0 chyb, p95 ≈ 450 ms (lokálně). Limit na IP ověřen: 30 drahých požadavků/min, pak 429.
- Všech 5 Cronů spuštěno lokálně – bez pádu.
- Prohledání webu: 77 stránek, 131 odkazů – žádný mrtvý odkaz; všechny trasy jsou ve `run_worker_first` i `jeStranka()`.
- Extrémní data v UI (3× víc položek, názvy s 60znakovým slovem, čísla ×98 765) na 29 stránkách, mobil i počítač.

**Opravy:**
- Bezpečnost: interní odkazy z dat (radar, kalendář, obchody) projdou kontrolou `vnitrni()` – jen cesta na tomto webu,
  nikdy `javascript:` ani cizí doména. Slug v odkazech hitparády se kóduje.
- Limit na IP navíc pro hledání češtiny (`/api/cestina`, ukládá nové hry) a doplňky profilu streamera (`/api/streamer-extra/`).
- Chybějící tlačítko: **Vypnout upozornění** (funkce existovala, ale nebylo jak ji spustit) – u „Tvoji oblíbení“ na Streamerech.
- Čeština (`/cestina`): neočekávaná odpověď serveru už neshodí stránku.
- Velmi dlouhé názvy (hry, streameři, studia) se zalomí a nevytlačí obsah z karty; dlouhé štítky se zkrátí „…“.
- Telefon: dlouhé poznámky k aktualizacím se zabalí (mobil nad ~240 px, počítač nad ~380 px) s tlačítkem
  **Zobrazit všechny změny** / **Sbalit** – nic se neskrývá natrvalo.
- Jednotný vzhled: všechny karty mají stejný tenký rámeček (dřív jen některé); zlatý rámeček „Dnes důležité“ se teď opravdu ukáže
  (měl barvu, ale nulovou šířku).
- Nalezený nepoužitý kód (`dalsiKontrola`, `radekTepu`) ponechán – nic nerozbíjí (pravidlo 0).

## 2026-11-29 (odpoledne 3) – Kolečka streamerů u karet, menší karty v Akcích
- **Kdo to právě streamuje:** karty novinek (Novinky i Domů), aktualizací her, radaru, kalendáře vydání, plakátů hitparády,
  Co hrát, výsledků databáze a zpráv o studiích ukazují kolečka českých streamerů, kteří tu hru **právě teď** hrají
  (počet diváků, Twitch/Kick). Klik na kolečko otevře profil streamera. Jen živá data z API, žádné odhady;
  když hru nikdo nehraje, nic se neukáže. Zpráva se s hrou spojí přes hry v článku nebo přes název hry v nadpisu
  (kategorie jako Just Chatting se nepočítají). Kolečka se doplní i po obnovení živých dat.
- **Akce a odpočty:** karty jsou kompaktní – skutečný obrázek akce jako malý náhled, akce bez obrázku mají malou dlaždici
  podle typu (−% / LIVE / FEST / EXPO). Dřív měla každá karta obří obrázek 1200×630 a u akcí bez fotky se opakovala
  pořád stejná velká grafika (souhlas uživatele). Texty, odpočty a odkazy zůstaly.
- Kontrola velikostí karet na všech stránkách (1440 a 390 px) – další přerostlé ani opakující se karty se nenašly.

## 2026-11-29 (odpoledne 2) – Naklápění karet po celém webu
- Efekt z karet v Novinkách (3D naklonění za kurzorem + světelná skvrna a zlatý okraj) mají teď všechny karty a dlaždice:
  plakáty a doporučení na Domů, radar, aktualizace (patche), slevy a dárky, dlaždice průvodce a nástroje, ranní přehled,
  milníky, termíny, česká studia, Co hrát, servery, akce, obaly her v policích, výsledky databáze, galerie, statistiky,
  kolečka streamerů a „Další zprávy“ u článku. Jen na počítači s myší, s ohledem na „omezit pohyb“.
- Velké panely, grafy a karta článku se nenaklánějí (text by se při čtení hýbal).
- U statistik a velkých karet her zůstal jejich proužek / ztmavení – mají jen naklonění a stín.

## 2026-11-29 (odpoledne) – Kontrola celého webu a sjednocení vzhledu
Prošlé všechny stránky (37 adres) na šířce 1840, 1280 a 390 px – automatická kontrola přetečení, vnitřních posuvníků
a „textu po jednom slově“ + vizuální průchod.
- Oprava: karta pulsometru ve stavu „málo dat“ se v bočním sloupci zúžila na 80 px (text po slovech) – chyba z ranní úpravy.
- Vodorovné pásy (regály, police, galerie, plakáty, příběhy, kalendářní týdny, srovnávač…) nemají nikde viditelný posuvník.
  Na mobilu se táhnou prstem, na počítači mají šipky ‹ › (jen když je kam posouvat). Nic se z pásů neodebralo.
- Nadpisy sekcí: barevná svislá čárka je jednotně u všech nadpisů (dřív jen u některých stránek) a u dlouhého nadpisu
  už nezůstává osamocená nad textem (Report, Přehled, stránka hry). V úzkém bočním sloupci jsou nadpisy menší.
- Stránka hry bez údajů z obchodů: prázdný boční sloupec už nezabírá místo, obsah jde přes celou šířku.
- Report týdne: v pořadí her se mohlo zobrazit „undefined“ – teď prázdné místo.
- Hlavička na mobilu: název „Herní puls“ se už nezalamuje na dva řádky.
- Odkazy v kartě pulsometru a v poznámkách pod bloky jsou barevné jako ostatní odkazy.

## 2026-11-29 – Oprava karty pulsometru, nový vzhled stránky článku a opravy z auditu
**Vzhled (přání uživatele):**
- Oprava: karta „Herní pulsometr“ na stránce hry se v bočním sloupci rozbíjela (text po jednom slově, dva posuvníky).
  Sloupec s číslem má teď pevnou šířku a boční sloupec stránky hry nemá vlastní posuvník ani „lepení“ (`sticky`) – roluje
  s celou stránkou. Nic se neodebralo, obsah karty je stejný.
- Stránka článku (`/clanek/…`): boky už nejsou prázdné. Pozadí = rozostřený obrázek zprávy (jako u stránky hry),
  bez obrázku barevná záře zdroje; přes to jemný vzor herních symbolů (△ ○ ✕ □ a ovladač), který ke středu mizí.
  Článek je teď karta; vlevo nový panel **O zprávě** (typ, zdroj, kdy, jazyk zdroje, rozsah/doba čtení, platformy, původ,
  tlačítko Sdílet), vpravo **Další zprávy** (související podle nadpisu, jinak nejnovější). Na mobilu jsou panely pod článkem.
  Veškerý původní obsah článku (zdroje, poznámka o AI/RSS, hry v článku, kdo hru streamuje) zůstal.

**Opravy z auditu (bezpečnost a limity):**
- Nový `src/ochrana.js`: bezpečnostní hlavičky (CSP, HSTS…) i pro HTML stránky, které vytváří Worker – `public/_headers`
  se na ně podle dokumentace Cloudflare nepoužije.
- Limit na IP adresu (Cloudflare Rate Limiting, `wrangler.jsonc` → `ratelimits`): anketa a upozornění 20/min,
  necachované stránky her, databáze, srovnávač, seznam přání apod. 30/min.
- Pojistka denního limitu zápisů D1: nad 85 000 zápisy za den veřejné formuláře odpoví „zkus to zítra“ a stránky her se
  jen zobrazí bez ukládání – aby zbylo na sběr streamerů (jako výpadek 27. 11., jen záměrně vyvolaný).
- Upozornění: opakované přihlášení odběru beze změny už nezapisuje do D1.
- Anketa: otisk IP má tajnou sůl (dřív pevná sůl v repozitáři → otisk IPv4 šel zpětně dohledat), po skončení týdne se maže.
  Doplněno do stránky `/soukromi`.
- Admin: když není Cloudflare Access, jde otevřít heslem ze Secretu `ADMIN_HESLO` (jméno `admin`, aspoň 16 znaků,
  špatná hesla omezena na 20/min z IP). Bez Secretu zůstává zamčený jako dřív. Návod v `docs/NASTAVENI.md`.
  Kontrola tokenu Access navíc ověřuje `nbf`.
- Rychlost: velký slovník překladů (190 kB) se přesunul do `js/jazyk-preklad.js` a stahuje se jen pro SK/EN.
  `js/jazyk.js` je teď malý přepínač. Service worker v10 ukládá offline oba soubory.
- Service worker: klik na upozornění zachová i parametry adresy (`?…`).
- Stránka hry: tabulky `hra_info`/`katalog` se zakládají jednou za běh instance, ne při každém zobrazení (2 dotazy D1 méně).
- Dokumentace: opravené rozpory v `PRO-NOVY-CHAT.md` a `ARCHITEKTURA.md` (menu, Domů, Cron výročí, Rádce),
  nová sekce „Ochrana a bezpečnost“ a upozornění, že úlohy jednoho Cronu sdílejí limit 50 požadavků a 10 ms CPU.

## 2026-11-28 – Moje hry ze Steamu (knihovna) a Anketa týdne
- Hlídač cen → „Můj seznam přání ze Steamu“: nové tlačítko „Moje hry“ načte až 100 her z veřejné knihovny Steamu
  (nejdřív hrané za 2 týdny) a přidá je k „mým hrám“ (aktualizace, slevy). Potřebuje Secret `STEAM_API_KEY`;
  bez něj web slušně vysvětlí, že funkce ještě není zapnutá. Seznam přání funguje beze změny.
- Domů: „Anketa týdne“ – otázka se sestaví sama (4 nejočekávanější chystané hry, jinak top hry hitparády).
  1 hlas na zařízení, nejvýš 5 hlasů z jedné IP (ukládá se jen otisk IP + týdne). Výsledky v %, označeno jako anketa, ne průzkum.
  `src/anketa.js`, `GET/POST /api/anketa`, tabulky `ankety`, `anketa_hlasy` (malé).

## 2026-11-28 – Lokalizační radar „🆕 Nově česky“
- Má to češtinu? → nový filtr „🆕 Nově česky“: hry, kterým při pravidelné kontrole jazyků na Steamu nově přibyla čeština
  (texty/dabing) – nová malá tabulka `cestina_zmeny` – a oficiální aktualizace na Steamu, jejichž nadpis zmiňuje češtinu.
- `/api/nove-cesky` (mezipaměť 30 min). První nálezy přibývají postupně (každá hra se kontroluje jednou za 30 dní).

## 2026-11-28 – Serverový radar (/servery)
- Nová stránka „Stav serverů“ (Hry → Co se chystá): stav z oficiálních stavových stránek – Epic Games (Fortnite, Rocket League,
  Fall Guys, obchod), Roblox, Discord, Twitch, Kick, Hypixel (Statuspage JSON) a VALORANT / League of Legends EU (Riot).
  Incidenty, plánované údržby, stav částí služby. Zdroj, který neodpoví, se neukáže (žádný falešný stav).
- PSN, Xbox, Steam, Nintendo, EA, Ubisoft, Battle.net nemají veřejné strojové API → jen odkazy na oficiální stránky.
- Domů: pruh „⚠ Servery … hlásí výpadek/potíže“, když některá služba hlásí problém.
- `src/servery.js`, `/api/servery` (mezipaměť D1 5 min, ~10 požadavků), SEO, sitemap, `run_worker_first`.

## 2026-11-28 – Denní souhrny streamerů (audit bod 2)
- `src/souhrny.js`: hodiny vysílání a růst sledujících za 30 dní se počítají jednou denně do sloupců `streameri.minut30`,
  `rust30`, `souhrn_den` (přidané přes ALTER TABLE – nepřepisuje řádky). UPDATE zapisuje jen změněné streamery.
- `/api/streameri` čte předpočítané hodnoty místo poddotazů pro každého streamera (dřív ~22 000 čtených řádků na zobrazení).
  Do prvního denního výpočtu se použije původní způsob. Nová úloha „Denní souhrny streamerů“ na /stav.

## 2026-11-28 – Opravy z auditu (bod 1)
- Frontend: každý požadavek na API má časový limit 15 s; start nečeká na API déle než 6 s (stránka se vykreslí a data
  se doplní); obnova živých streamů se nespouští souběžně.
- /stav: úlohy bez pevného intervalu (AI psaní, ranní přehled, shrnutí patchů, kalendář, databáze her) mají nejdelší
  dovolenou dobu bez běhu – po ní se ukážou jako „zpoždění“/„stojí“ místo věčného „OK“.
- Hlídač cen: limit 200 her je atomický (jeden SQL příkaz s podmínkou), souběžné požadavky ho nepřekročí.
- Sdílená mezipaměť: atomická rezervace výpočtu i při prvním vytvoření záznamu (ostatní požadavky chvíli počkají).
- Nový `.gitignore` (tajné soubory, .wrangler, node_modules, exporty DB, logy).
- Dokumentace: PROVOZ.md (limit zápisů D1 místo neexistující `MIN_STATISTIKY`), DATABAZE.md (zprávy se mažou po 90 dnech).

## 2026-11-28 – Méně zápisů: živý stav po 30 min, statistiky streamerů jednou za hodinu
- Sběr Twitch/Kick dál stahuje každých 15 min, ale do D1 zapisuje: plný živý stav v běhu :05 a :35 (po 30 min),
  statistiky (snímky, hodiny u her, hry_den) jen v :05 (jednou za hodinu, minuty za celou hodinu), mezi tím jen nově
  zapnuté streamy (upozornění), rekordy a scénu. Profily a sledující po 30 min, rozvrhy a úklid jednou za hodinu.
  Odhad: zhruba čtvrtina zápisů oproti dřívějšku.
- `/api/zive` bere živý seznam primárně přímo z Twitche a Kicku (mezipaměť 2 min) – je čerstvý i bez zápisů; D1 je záloha.
- „Živě“ v databázi platí 40 min (dřív 25), oficiální kanály se kontrolují po 5 min (dřív 3).

## 2026-11-28 – Streameři: záloha bez databáze, počítadlo zápisů a úsporný režim
- Příčina opakovaného „nenačítají se streameři“: sběr zapisuje do D1 za každý živý stream několik řádků (streamer, snímek dne,
  hodiny u hry + indexy) každých 15 min. Od 2026-11-26 i streamy s 0–2 diváky → denní limit 100 000 zapsaných řádků se
  odpoledne vyčerpá, D1 zápisy odmítá a seznam „živě“ zestárne (vrátí se až po resetu v 01:00).
- `/api/zive`: když v databázi nejsou čerstvá data, vezme živé streamy přímo z Twitche a Kicku (bez zápisu, mezipaměť 2 min),
  profilovky jen čte z D1. Seznam živých streamerů tak funguje i při vyčerpaném limitu.
- Sběr Twitch/Kick sčítá skutečně zapsané řádky (meta.rows_written) do `nastaveni.zapisy_<den>` a píše je do deníku (/stav).
  Nad 55 000 zápisy za den úsporný režim: snímky a hodiny u her jen u streamů se 3+ diváky. Živý seznam se zapisuje dál.

## 2026-11-28 – YouTube živě: opravdu jen česko-slovenské přenosy, nonstop bez „stock“ botů
- Region CZ v YouTube vracel i Indii, Brazílii, Japonsko – teď se berou jen přenosy s češtinou/slovenštinou v názvu nebo
  kanálu (diakritika, CZ/SK, běžná slova). Hledá se 50 výsledků místo 25 (stejná cena v kvótě).
- Nonstop 24/7: vyřazené „stock/alerts/predictions“ bot kanály (Roblox burzy).

## 2026-11-28 – YouTube živě: české herní přenosy a nonstop 24/7 kanály
- Nové `src/youtube-zive.js` + `/api/youtube-zive` (YouTube Data API v3, Secret `YOUTUBE_KEY`; bez klíče se nic nevolá).
  Česko (Gaming, region CZ) každých 20 min, nonstop 24/7 kanály každé 3 h → ≈ 8 100 z 10 000 jednotek denní kvóty.
- Akce: sekce „YouTube živě – Česko“ a „YouTube nonstop – herní kanály 24/7“ s přehrávačem (youtube-nocookie, až po klepnutí).
- CSP: `frame-src` doplněn o `https://www.youtube-nocookie.com`.

## 2026-11-28 – Hitparáda: dlaždice s obaly, „Mimo hry“; zvýrazněné důležité zprávy; esport živě
- Hitparáda: kategorie, které nejsou hry (Just Chatting, IRL, Just Sleeping, hudba, casino…), už nejsou v žebříčku her –
  nic se nemaže, ukazují se zvlášť v řádku „Mimo hry“ (Domů i stránka hitparády). U starších týdnů se vyřadí jen při zobrazení.
- Obaly her: přednostně svislý obal ze Steamu, jinak obal kategorie z Twitche; bez obrázku barevná dlaždice s iniciálami.
- Domů: hitparáda jako 5 malých dlaždic (obal, pořadí, posun, hodiny) místo vysokých prázdných řádků.
- Novinky: nahoře karta Ranní přehled se 3 hlavními zprávami (místo úzkého odkazu, odkaz na celý přehled zůstává).
  Zprávy vybrané do dnešního přehledu mají ve výpisu zlatý rámeček a štítek „★ Dnes důležité“.
- Akce: sekce „Esport živě – turnaje zdarma“ (ESL 24/7, BLAST, PGL, Riot, Dota…) – jen živé vysílání, bez rozvrhů.

## 2026-11-28 – Obaly her v hitparádě, sloučené duplicity, oficiální kanály živě a jejich ohlášené přenosy
- Hitparáda (Domů i stránka): u her obal kategorie z Twitche (doplňuje se při čtení, má ho i archiv). Na Domů nižší řádky.
- Hitparáda: stejná hra pod dvěma názvy (Twitch „Grand Theft Auto VI“ a Kick „Grand Theft Auto VI (GTA)“) se sčítá do jednoho
  řádku (stejné IGDB nebo stejný název bez závorky). Platí od rozběhnutého týdne; uzavřené týdny v archivu se nemění.
- Nové `src/oficialni.js` + `/api/oficialni`: kdo z oficiálních kanálů (PlayStation, Xbox, Nintendo, The Game Awards, IGN,
  GameSpot, Ubisoft, Bethesda, Riot, Blizzard, gamescom, Summer Game Fest) právě vysílá na Twitchi (1 požadavek / 3 min)
  a jejich jednorázové ohlášené přenosy z oficiálního rozvrhu na Twitchi (≈ 14 požadavků / 6 h).
- Akce: ohlášené přenosy z rozvrhů se přidávají do kalendáře s odpočtem (a tedy i do pruhu na Domů). Sekce „Oficiální kanály živě“
  s přehrávačem Twitche, který se načte až po klepnutí. Domů: pruh „Živě“, když některý kanál vysílá.
- CSP: povolen `frame-src https://player.twitch.tv` (jen pro přehrávač).

## 2026-11-28 – Ceny v dalších obchodech: IsThereAnyDeal (ceny pro Česko), CheapShark bez dolarů
- CheapShark zná jen ceny pro USA – dolarové ceny už neukazujeme (jen obchod, procento slevy a ověření slevy).
- Nový zdroj IsThereAnyDeal (`src/itad.js`): ceny pro Česko z desítek obchodů + historicky nejnižší cena. Zapne se sám,
  jakmile je ve Workeru Secret `ITAD_KEY`; do té doby běží CheapShark bez cen.
- Náklady s ITAD: katalog 1 požadavek za hodinu, stránka hry 2 požadavky a 1 zápis na hru za 12 h.

## 2026-11-28 – CheapShark: ceny z dalších obchodů a ověření slev druhým zdrojem
- Nový zdroj CheapShark (zdarma, bez klíče): ceny her v desítkách obchodů (GOG, Humble, Fanatical, GreenManGaming…).
- Stránka hry a karta v databázi: blok „Ceny v dalších obchodech“ + „✓ Sleva na Steamu ověřena druhým zdrojem“.
- Domů: malý blok „Slevy napříč obchody“ (4 hry). Slevy: sekce „Slevy napříč obchody“ (10 her).
- Ceny CheapShark jsou pro USA v dolarech – na webu je to vždy napsané. Odkazy vedou přes CheapShark (podmínka rozhraní).
- Náklady: katalog +2 požadavky za hodinu (≈ 36 z 50), stránka hry 2 požadavky a 1 zápis na hru za 12 h (sdílená mezipaměť).

## 2026-11-28 – Zdroje údajů jako tečky místo štítků u každého řádku
- Pulsometr, Herní DNA, statistiky hry a srovnání her: místo štítku „Oficiální data · Steam“ u každého řádku
  je malá barevná tečka (klepnutím ukáže zdroj). Pod blokem je jednou legenda zdrojů. Nic se neodstranilo –
  informace o zdroji zůstává u každého údaje, jen nepřekáží. Velké štítky v poznámkách pod bloky zůstaly.

## 2026-11-28 – Hry z Amazon Prime označené „s předplatným“
- Nabídky Amazonu (Prime Gaming, dnes součást Amazon Luna) z GamerPower nejsou zdarma pro všechny – u karet je teď
  „s předplatným Amazon Prime“ a v poznámce vysvětlení.

## 2026-11-28 – Nová stránka Slevy: slevy nahoře, kolečka streamerů, víc her zdarma, klíče a bety
- Přeskládaná stránka `/obchody` (schváleno uživatelem): **Zdarma teď** (malé karty) → **Ve slevě a právě se streamuje** (nové)
  → **Největší slevy** → Ve slevě a česky → **Klíče, DLC a bety zdarma** (nové) → Hra týdne (velký blok přesunutý níž, beze změny)
  → nejhranější, nejprodávanější, nové/brzy, trailery (beze změny).
- Slevy v přehledné **mřížce** místo pásu s posuvníkem (12 karet + „Zobrazit všech“).
- **Kolečka streamerů** pod hrou ve slevě: kdo z českých streamerů ji právě hraje (Twitch červeně, Kick zeleně), počet diváků,
  klepnutím profil. Podle živých streamů, shoda názvu hry.
- **Víc her zdarma:** kromě Epicu a Steamu i rozdávačky z GOG, Prime Gaming, itch.io a dalších podle GamerPower (gamerpower.com,
  veřejné API, uveden zdroj). Nová sekce **Klíče, DLC a bety zdarma** s filtrem. 1 požadavek a 2 zápisy na běh katalogu.

## 2026-11-27 (večer) – Oprava: streameři se nenačítali
- **Příčina (moje chyba v předchozí změně):** při nasazení se automaticky zakládal nový index nad tabulkou snímků streamerů.
  Cloudflare D1 počítá založení indexu jako zápis za každý existující řádek (desítky tisíc), takže spolu s běžným provozem
  pravděpodobně vyčerpal denní limit 100 tis. zápisů. Dávka, která zakládá tabulky, pak selhávala → sběr Twitch/Kick
  i stránky streamerů končily chybou.
- **Oprava:** index se už automaticky nezakládá (odebrán z `SCHEMA_TWITCH`). Kód ho použije, jen když existuje
  (`src/indexy.js`), jinak jede původními dotazy přes primární klíč. Když dávka schématu selže, ale tabulky existují,
  web dál čte data (`zajistiSchemaTwitch`). Sdílená mezipaměť při chybě počítá přímo.
- Další úpravy z auditu: týdenní report bez indexu čte 181 tis. místo 699 tis. řádků (EXISTS místo IN), stránka
  „Co hraje Česko“ nespadne při neúplné odpovědi.
- Pokud byl denní limit zápisů vyčerpán, sběr znovu zapisuje po resetu limitu (00:00 UTC = 1:00 v noci našeho času).

## 2026-11-27 – Zátěžový a stres test + opravy výkonu
- Test lokální kopie webu (stejný engine jako Cloudflare) s daty o objemu ~1 roku provozu: smíšený provoz 10–200 klientů
  (0 chyb), Crony během zátěže, výpadek externích služeb, nápor na studenou mezipaměť, zápisový nápor, nesmyslná data.
  Výsledky v `docs/ZATEZOVY-TEST.md`, skripty v `tools/zatez/` (jen ruční spouštění).
- **Opravy** (funkce i vzhled beze změny):
  - sdílená mezipaměť v D1 se zámkem pro Přehled, Co hraje Česko, Týden na scéně, Měsíční zprávu a počty streamerů u her
    (100 souběžných návštěv Přehledu: dřív 64 výpočtů a 5,7 mil. přečtených řádků, teď 1 výpočet);
  - index snímků podle dne, součty snímků před připojením streamerů, počty z hry_streamera jen pro vybrané hry;
  - `/api/hry` 314 tis. → 1,9 tis. řádků, Vyšší nebo nižší 128 tis. → 10 tis., sitemap v mezipaměti 6 h;
  - analytika (slevy, aktualizace) 1× denně; hitparáda počítá žebříčky v databázi a doplňuje archiv po 2 týdnech;
  - upozornění sledovaných her se rozesílají přímo v databázi (velká sleva: 442 ms → ~11 ms CPU);
  - limit 100 sledovaných her už nejde přetéct souběžným klikáním;
  - chybějící tabulka už nevrací prázdná data (503 „připravuje se“), výpadek IGDB/Twitch = 503 místo 500 (body z auditu);
  - hledání v IGDB má limit 40 nových hledání za minutu a sjednocený dotaz pro mezipaměť (bod z auditu).

## 2026-11-27 – Hitparáda i pro malé a střední streamery
- Ve sloupci Streameři v hitparádě je přepínač **Všichni / Střední (51–300) / Malí (do 50)**.
- Střední a malí se řadí podle **průměru denních špiček diváků** (jeden nájezd diváků nerozhodne) a musí vysílat aspoň 3 h ve 2 dnech.
- Také s posunem ▲▼, NOVÉ/NÁVRAT, týdny v žebříčku a archivem. Uzavřené týdny se dopočítají zpětně (původní žebříčky zůstávají beze změny).
- Odznak na profilu teď funguje i pro malé a střední streamery („#2 mezi malými streamery (do 50 diváků)“).

## 2026-11-27 – Česká herní hitparáda, odznaky pro streamery, historie hry v Česku, měsíční zpráva
- **Česká herní hitparáda** (`/hitparada`): týdenní žebříček 20 her (hodiny sledování) a 20 streamerů (nejvíc diváků najednou)
  z Twitche i Kicku. Posun ▲▼ proti minulému týdnu, NOVÉ / NÁVRAT, počet týdnů v hitparádě, nejlepší pozice. Každý uzavřený týden
  se uloží do archivu a už se nemění. Sdílení odkazu i obrázku. Odkazy: záložka ve Streamerech, položka v nabídce Hry, blok na Domů (top 5 her).
- **Odznak pro streamery**: streamer v hitparádě má na profilu kartu s pozicí a tlačítko „Stáhnout odznak pro kanál“ (PNG 640×360 do panelu
  na Twitchi / Kicku).
- **Historie v Česku** na stránce hry a v databázi: hodiny sledování po týdnech od začátku měření, pozice v hitparádě, značky
  aktualizací a začátků slev.
- **Měsíční zpráva** (`/zprava`): hodiny sledování, Twitch proti Kicku, aktivní kanály, špička, nejsledovanější hry, skokani, nováčci,
  top streameři a shrnutí větami – jen naměřená čísla, bez AI. Archiv všech měsíců.
- Nic se neodebralo. Nové soubory `src/hitparada.js`, `src/zprava.js`. Znak loga pro obrázky je teď společná funkce `kresliZnak()`.

## 2026-11-27 – Rozbalovací nabídka „Hry“, rozpad streamů podle platformy
- **Hry v horní liště** se po klepnutí rozbalí: „Všechno o hrách“ (rozcestník zůstává) a všechny stránky po skupinách
  (Puls her, Najdi si hru, Ušetři, Co se chystá, Kdo hry dělá, Zahraj si) s ikonami. Na mobilu vyjede nad spodní lištou.
  Zavře se klepnutím mimo, klávesou Esc nebo výběrem stránky. Ctrl/⌘+klik dál otevře rozcestník.
- **Streameři**: pod počtem živých je nově rozpad „Twitch: N streamů · diváci“ a „Kick: N streamů · diváci“, ať je vidět,
  kolik je kde. Zelený kroužek u bubliny = Kick, červeno-žlutý = Twitch (beze změny).

## 2026-11-27 – Jedno ID hry, Sledovat hru + Moje hry, chytré hledání, nákupní poradce, analytika
- **Jedno ID hry**: každá hra má trvalé ID z databáze her (IGDB slug). Kategorie Twitche a hry ze Steamu se s ním propojují
  přes oficiální vazby (Twitch → IGDB, IGDB → Steam), ne podle názvu. Hry streamera a stránka hry z Twitche odkazují na profil
  v databázi („Celý profil hry v databázi“), článek ukazuje „Hry v článku“, karta v databázi najde streamy a ceny přes ID.
- **Sledovat hru**: tlačítko „☆ Sledovat hru“ na kartě v databázi a na stránce hry. Se zapnutými upozorněními přijde push
  při nové aktualizaci, začátku slevy, v den vydání a při zprávě o hře. Na Domů nový blok **Moje hry** (sleva, aktualizace,
  živé streamy, vydání). Bez účtu – seznam je v prohlížeči.
- **Chytré hledání** v databázi: věta česky („kooperační horor na PS5 s češtinou do 500 Kč“) nebo filtry (platforma, žánr,
  režim, téma, roky, hodnocení, čeština, cena). U výsledků je vidět, proč se hodí. Původní hledání podle názvu zůstává.
- **Nákupní poradce** pod cenovým radarem: koupit teď / dobrá cena / spíš počkat / zatím nevíme s důvody, průměrné ceny
  30 a 90 dní, běžná cena a upozornění na „nafouknutou“ původní cenu. I ve srovnávači.
- **Analytika** – nová záložka „Žánry a komunity“ v Trendech: žánry na české scéně, rostoucí komunity, nejčastěji ve slevě,
  nejvíc aktualizací.
- Nic se neodebralo. Nové soubory: `src/propojeni.js`, `src/sledovani.js`, `src/hledani.js`, `src/analytika.js`.

## 2026-11-27 – Oprava: série her byla useknutá (končila starými díly)
- Příčina: seznam dílů série se seřadil od nejstaršího a pak se usekl na prvních 24 (stránka hry ze Steamu) / 30 (databáze)
  → u dlouhých sérií (Resident Evil) chyběly všechny novější díly a série „končila“ rokem 2011.
- Teď se bere celá série (až 120 dílů), bez portů na jiné platformy a bez zdvojení (stejný název ve stejném roce).
  Remake, remaster a rozšířená verze jsou označené. Na stránce je vidět posledních 12 dílů a „Zobrazit celou sérii“;
  každý díl vede na svůj profil v databázi. Společná funkce `serieZKolekce()` v `src/igdb-hra.js`.
- Uložená data se starou sérií se obnoví (`v: 3` u stránek ze Steamu na pozadí, `v: 2` v databázi hned).

## 2026-11-27 – Databáze v horní liště, bohatá karta hry
- **Lišta**: nová položka **Databáze** (na počítači; na mobilu je v sekci Hry – spodní lišta má 5 míst). Menu se na
  vlastní řádek přesouvá až pod 1460 px.
- **Karta hry v databázi** (`/databaze/<slug>`) teď spojuje všechny zdroje, ne jen popis:
  - „X českých streamů právě živě“ v hlavičce a sekce **Právě streamují · Česko** s živými kartami streamerů,
  - **Statistiky ze všech zdrojů**: hráči teď na Steamu, denní špička (naše měření), recenze Steamu, Metacritic,
    hodnocení kritiků a hráčů IGDB, hodnocení GOG, hodiny sledování a špička diváků na českých streamech, pulsometr,
  - pulsometr, **Kde hrát a koupit** (Steam a GOG s cenou a slevou, Epic zdarma, ostatní obchody), cenový radar,
    hlídání ceny, porovnání, graf ceny, oficiální trailery ze Steamu (jinak obrázky IGDB a trailery YouTube),
    herní DNA, poslední aktualizace, česká scéna (graf 30 dní, kdo hraje nejvíc), klipy, novinky o hře,
    systémové požadavky + „Rozjede se mi to?“, série, DLC, podobné hry.
- Backend: společná funkce `scenaHry()` (stránka hry i databáze), `bohataKarta()` v `src/index.js`. Hry ze Steamu
  otevřené přes databázi se přidají do sledování cen.

## 2026-11-27 – Oprava: profil hry v databázi hlásil „nenalezeno“
- Příčina: dotaz na IGDB se skládal z víceřádkového seznamu polí a při odstraňování mezer zmizela i mezera za slovem
  `fields` („fieldsname,slug…“) → IGDB vracelo chybu u všech variant dotazu a web ukázal „Hru jsme nenašli“.
  Hledání fungovalo, protože jeho dotazy se tak neupravovaly. Opraveno v `src/databaze.js` i `src/igdb-hra.js`.
- Stejná chyba postihovala sérii/DLC/DNA na stránkách her ze Steamu (fungovala jen zjednodušená záloha bez počtu hráčů).
  Uložené záznamy se značkou starší verze se teď obnoví na pozadí (`v: 2`).
- Stránka hry v databázi teď rozlišuje „hru jsme nenašli“ (404) a „databáze teď neodpovídá“ (jiná chyba).

## 2026-11-27 – Oprava: nasazení selhávalo (run_worker_first)
- Nasazení od commitu „Databáze her…“ selhávalo: Cloudflare odmítá v `run_worker_first` adresu `/databaze/`, když je tam
  zároveň `/databaze/*` („rule makes it redundant“). Odebráno `/databaze/` (pokrývá ho `/databaze/*`). Ověřeno
  `wrangler deploy --dry-run`.
- Do `CLAUDE.md` přidána kontrola: po změně `wrangler.jsonc` spustit `wrangler deploy --dry-run` (lokálně, bez Actions).

## 2026-11-27 – Databáze her (IGDB) s českým popisem
- **Nová sekce `/databaze`**: hledání v celé databázi IGDB (přes 300 tisíc her, i konzolové exkluzivity a staré klasiky)
  a populárních 48 her podle návštěvnosti IGDB (seznam se obnovuje 1× denně v Cronu psaní).
- **Profil každé hry `/databaze/<slug>`**: obal a pozadí, platformy, vývojář a vydavatel, **popis česky** (přeložila AI,
  štítek „AI souhrn · přeloženo z IGDB“ + originál ke zobrazení; anglicky pro návštěvníky s EN), příběh, galerie obrázků,
  trailery (odkazy na YouTube), data vydání podle platforem, hodnocení kritiků a hráčů (IGDB) + Steam, PEGI, čeština
  (Steam, jinak IGDB), délka hraní, žánry/témata/režimy/pohled, série s odkazy, DLC, **podobné hry**, obchody
  (Steam, GOG, Epic, PlayStation, Xbox, Nintendo, itch.io…) a oficiální web. Napojení na naše data: cena a sleva ze Steamu,
  hlídání ceny, odkaz na stránku hry na Steamu (pulsometr) a na české streamy.
- **Český překlad** (`src/databaze.js`): AI na pozadí, max. 250 překladů denně + 2 populární hry každou hodinu předem;
  překlad se zahodí, když obsahuje číslo, které v originálu není, nebo je podezřele dlouhý. Tabulky `igdb_detail` (7 dní),
  `igdb_preklad`.
- Propojení: kalendář vydání, výročí, radar a Domů vedou u her bez Steamu na profil v databázi; stránka hry ze Steamu
  odkazuje na „Celý profil hry v databázi“. Rozcestník Hry: nová dlaždice Databáze her.
- **Oprava**: `/radar`, `/trendy` a `/porovnat-hry` po obnovení stránky (F5) nebo při otevření odkazem vracely chybu 404 –
  chyběly v seznamu stránek Workeru (`jeStranka` v `src/seo.js`). Opraveno i v mapě webu (sitemap) – chybné `db` místo
  `env.DB` způsobilo, že se do ní nepřidávaly hry ze Steamu a články. Sitemap nově obsahuje až 500 her z databáze.
- SEO: titulky a popisy profilů her (český popis, obal jako náhled). Překlady SK/EN.

## 2026-11-27 – Nové logo: herní ovladač s pulzující křivkou (vybral uživatel)
- Uživatel vybral z návrhů logo „herní ovladač s EKG křivkou“ (3. v horní řadě). Původní logo (EKG ve žlutém čtverci)
  nahrazeno se souhlasem uživatele.
- Hlavička: ovladač se světlou fialovou září, vlevo kříž, vpravo čtyři tlačítka, uprostřed růžová EKG křivka, která se
  opakovaně vykresluje a „tepe“ (rychleji při najetí myší; při omezení animací v systému stojí).
- Nové ikony: `ikona.svg`, `ikona-192/512.png`, `ikona-maskable-512.png`, `apple-touch-icon.png`; logo i v obrázcích ke sdílení.
  Service worker `hp-offline-v6`.

## 2026-11-27 – Vráceno původní logo, náhledy streamů na Kicku, pravidlo „nic nemazat“
- **Vráceno: původní logo** (EKG ve žlutém čtverci, ikony a obrázky ke sdílení). Nové logo „trojúhelník + EKG“ uživatel
  odmítl. Další návrhy loga se nejdřív ukážou k výběru.
- **Náhledy živých streamů**: u adres náhledů s vlastními parametry (podepsané adresy, Kick) se už nepřidává `?t=…`,
  které je rozbíjelo. Když se náhled přesto nenačte, místo rozbité ikony se ukáže rozostřená profilovka streamera.
- **Nové pravidlo** v `CLAUDE.md` a `docs/PRO-NOVY-CHAT.md`: z hotového se nic nemaže bez souhlasu uživatele.

## 2026-11-27 – Nové logo, hlavní stránka, náhledy streamerů, zpětná tlačítka
- **Nové logo**: přehrávací trojúhelník s EKG křivkou v barevném čtverci (růžová → fialová), křivka v hlavičce „tepe“.
  Nové `ikona.svg`, `ikona-192/512.png`, `ikona-maskable-512.png`, `apple-touch-icon.png`, logo i v obrázcích ke sdílení.
  Název v hlavičce písmem Bricolage Grotesque.
- **Domů**: úvod ve dvou sloupcích – slogan, krátká věta a tři klikací čísla (zprávy za 24 h, hry zdarma, aktualizace
  za 24 h) vlevo, monitor tepu a příští velké vydání vpravo; akce s odpočtem pod tím. Na mobilu pod sebou.
- **Náhled profilu streamera**: když streamer nemá vlastní banner (na Twitchi/Kicku si ho nastavuje sám), ukáže se živý záběr
  ze streamu, jinak rozostřená profilovka v barvě platformy s EKG křivkou. Banner, který se nenačte, se nahradí taky.
- **Zpětná tlačítka**: „← Zpět“ vrací na opravdu předchozí stránku webu (i se stavem filtrů); bez historie vede na nadřazenou
  sekci. Doplněno na /stav. Kontrola odkazů: 57 typů stránek prolezeno, žádný odkaz nevede na neexistující stránku.
- Service worker `hp-offline-v4`. Překlady nových textů.

## 2026-11-27 – Jednotný vzhled „herního kanálu“, nová lišta, kalendář bez posuvníku
- **Lišta**: nové položky Radar, Slevy (`/obchody`), Kalendář (`/vydani`), Aktualizace – na počítači všechny s ikonami,
  na mobilu spodní lišta s 5 ikonami (Domů, Novinky, Radar, Hry, Streameři); Slevy/Kalendář/Aktualizace jsou na mobilu
  v sekci Hry. Mezi 761 a 1340 px jde menu na vlastní řádek. Stejná lišta v `404.html`, `offline.html`, `o-webu.html`.
- **Hlavička každé stránky** jako banner kanálu: barva sekce, velká ikona, EKG stopa v rohu (na mobilu bez ní).
  Platí pro všechny herní stránky (`hubHry`), Streamery a Novinky. Podsekce jako jednotné barevné pilulky.
- **Rozcestník Hry**: dlaždice s ikonou v barvě skupiny, jemná záře a zvednutí při najetí, větší nadpisy skupin.
- **„Vychází do 7 dní“ na radaru** a police na Domů: místo pásu s posuvníkem mřížka obalů her s odpočtem; na Domů jedna
  řada po 8, na mobilu posun prstem bez viditelné lišty.
- Obsah stránky je na širokých monitorech omezený na 1180 px a vycentrovaný (dřív se roztahoval přes celou šířku).
- `obarvi()` nastavuje barvu sekce (`data-barva`) všude. Service worker `hp-offline-v3`. Překlady lišty.

## 2026-11-27 – Stránka hry: oficiální pozadí, dva sloupce, galerie a trailery
- **Pozadí hry**: oficiální obrázek pozadí ze stránky hry na Steamu (`background_raw`) přes celou šířku okna, ztmavený
  a rozostřený, aby byl text čitelný. Když se nenačte, zmizí. Hry mimo Steam mají dál pozadí v barvě hry.
- **Dva sloupce na počítači** (od šířky 1100 px): vpravo sloupec, který zůstává při posouvání na místě – pulsometr, Kde koupit,
  cenový radar, Hlídat cenu, čeština a hodnocení, Porovnat s jinou hrou. Vlevo popis, galerie, graf ceny, DNA, aktualizace,
  série, požadavky a české streamy. Na mobilu jeden sloupec, popis hned pod hlavičkou.
- **Galerie**: až 16 oficiálních screenshotů a 4 trailery ze Steamu (`screenshots`, `movies` v appdetails – žádné požadavky navíc).
  Prohlížeč přes celou obrazovku: šipky, Esc, posun prstem, počítadlo. Trailer se načte až po kliknutí (mp4, nebo HLS);
  když ho prohlížeč neumí přehrát, nabídne „Přehrát na Steamu“.
- Starší uložené údaje o hrách (bez obrázků) se při dalším zobrazení obnoví na pozadí.
- CSP: přidáno `media-src` jen pro videa ze Steamu (`*.steamstatic.com`, `steamcdn-a.akamaihd.net`). Patička nad pozadím (`z-index`).

## 2026-11-27 – Herní pas, pulsometr, herní radar, trendy, srovnávač her
Podle návrhu (ChatGPT), který uživatel schválil v poctivé podobě – nic se nedomýšlí, vše má uvedený původ.
- **Herní radar** (`/radar`, `src/radar.js`): proud událostí – velké aktualizace, hry zdarma na Epicu, hry na nejnižší ceně
  od začátku měření, rekordy a milníky streamerů, prudce rostoucí / znovu ožívající hry, vydání, výročí. Filtry podle druhu,
  „Vychází do 7 dní“. Na Domů blok „Na radaru“ (5 položek, bez aktualizací – ty mají vlastní blok).
- **Rostoucí a upadající hry** (`/trendy`, `src/trendy.js`): česká scéna (hodiny sledování 7 celých dní proti předchozím 7)
  a Steam (denní špička hráčů proti týdnu předtím; nová tabulka `hraci_den`, ukládá se 1× denně). Stavy: prudce roste, roste,
  stabilní, klesá, výrazně klesá, znovu ožívá, nově na scéně. Počítá se každé 3 hodiny v Cronu psaní (nová úloha deníku „trendy“).
- **Pulsometr** (`src/puls.js`): 0–100 z hráčů na Steamu, české scény, trendu, čerstvosti aktualizací a slevy, s rozpisem,
  váhami a vysvětlením. Chybějící ukazatel se nepočítá; skóre až od 3 ukazatelů.
- **Cenový radar** (`src/ceny.js`): u hry „nejnižší od…“, „ve slevě N× za dobu měření, obvykle −X %“, vždy s datem začátku
  měření. Graf ceny na stránce hry až 400 dní. Na Hlídači seznam her na nejnižší ceně od začátku měření.
- **Herní pas** (`src/pas.js`, `src/igdb-hra.js`): stránka hry nově s pulsometrem, cenovým radarem, herní DNA, posledními
  aktualizacemi, sérií a DLC z IGDB (mezipaměť 7 dní, tabulka `igdb_hry`) a tlačítkem „Porovnat s jinou hrou“.
- **Lehká herní DNA**: pohled, režimy, počty hráčů, témata, délka hraní (IGDB), režimy a žánry (Steam), aktivita vývojářů
  (náš počet aktualizací za 90 dní). Každý řádek se štítkem zdroje.
- **Srovnávač her** (`/porovnat-hry?ids=`, `/api/srovnani`): 2–4 hry vedle sebe (cena, cenový radar, GOG, čeština,
  hodnocení, hráči teď, pulsometr, česká scéna, režimy, počet hráčů, pohled, délka, aktualizace, DLC, vydání, vývojář).
- **Co hrát s přáteli**: volba „Kolik vás bude?“ – počet hráčů z IGDB (tabulka `igdb_hraci`), cena pro celou skupinu,
  „na jednom zařízení stačí jedna kopie“ u split-screenu, hry bez údaje označené a na konci. Crossplay se neuvádí.
- **Štítky původu dat** (`puvod()` v `app.js`): Změřeno námi / Oficiální data / Databáze IGDB / AI souhrn. Opraven starý štítek
  u dat z obchodů, který chybně tvrdil „Data ověřila AI“.
- Rozcestník Hry: nová skupina „Puls her“. Nové trasy ve `wrangler.jsonc`, SEO titulky a sitemap, `/o-webu#stitky`,
  `#pulsometr`, `#trendy`. Překlady SK/EN. Indexy `patche(appid, datum)`, `hraci_den(den)`. Katalog API už neposílá `trendy`
  a `cenovy_radar`.

## 2026-11-27 – Opravy podle externího auditu (ChatGPT)
- **Push upozornění**: `/nehlidat` už nezakládá odběr; tělo požadavku se čte s pevným limitem (ne až po stažení celé);
  max. 30 nových odběrů za minutu pro celý web; neúspěšná odeslání mají postupné čekání (15 min → max. 12 h,
  sloupce `pokusy`, `dalsi_pokus`) – jeden nefunkční odběr už neblokuje frontu ostatním. Index fronty.
- **Kick**: nejdřív se zkusí Livestreams V2 (stránkování), když není nebo vrátí nečekaná data, použije se osvědčené V1.
  Na /stav je vidět, které API běželo a jestli mohlo pokrytí být neúplné. (Že je V1 zastaralé, se ověřit nepodařilo.)
- **Měření minut**: když zápis statistik selže, rezervace intervalu se vrátí – minuty se neztratí.
- **AI**: Gemma (pro účet zakázaná) vyřazena ze seznamu. Články a kontrolu faktů nepíše slabý model 8B.
  Automatické zveřejnění nově chce plný text u dvou zdrojů z různých webů a čísla v článku musí být v podkladech.
- **Hlídač cen**: hry, které Steam nevrátí, se posunou na konec fronty; hlídané hry nezaberou každý běh celé místo.
- **Steam hráči**: popisky opraveny na „denní špička za 24 h“ (dřív chybně „za týden“); aktuální počet se ukládá zvlášť.
- **Limity velikosti**: RSS, YouTube, stránky studií a zdroje článků se čtou s limitem bajtů (proudově); admin
  přijímá max. 64 / 256 kB. Nový soubor `src/telo.js`.
- **Výkon**: kontrola stáří dat Twitche až po neúspěchu mezipaměti; indexy `hry_den(hra, den)` a `hry_streamera(hra)`
  (sloupce, které se nemění → bez zápisů navíc).
- Kalendář vydání označen jako „výběr populárních her z IGDB“.

## 2026-11-27 – Obrázky u aktualizací her, bezpečné přidávání her
- **Chybějící obrázky u aktualizací**: novější hry mají na Steamu obrázek na adrese s jedinečným kódem, odhad
  `…/steam/apps/ID/header.jpg` nefungoval. API bere oficiální `header_image` z `steam_hry`; hry s novou aktualizací se do
  databáze her přidají (sběr doplní obrázek). Když obrázek přesto chybí: dlaždice s názvem hry. Název hry v hlavičce karty
  už neujíždí doprava.
- Typ podle nadpisu: „Update 1.0.7“ už není „Velká aktualizace“ (jen verze x.0 bez další číslice).
- **Oprava rizika**: `prikazyUlozHry` s hrou bez ceny (jen ID + název) by u známé hry vynulovala slevu. Nová
  `prikazyPridejHry` (INSERT OR IGNORE) pro kalendář vydání, aktualizace a seznam přání.

## 2026-11-26 (večer, 32) – Oprava AI, kalendáře a Kicku podle stránky /stav
- **AI nepsala nic**: Cloudflare účtu zakázal model `@cf/google/gemma-3-12b-it` (chyba 5018). `ai.js` má teď řadu záložních
  modelů Workers AI (Mistral Small 3.1 → Llama 3.3 70B → Llama 3.1 8B → Gemma), použije první funkční a ověří, že vrátil JSON.
  `CF_MODEL` ve `wrangler.jsonc` = Mistral Small 3.1.
- Při výpadku AI zůstane aktualizace hry ve frontě (dřív se označila „bez shrnutí“ natrvalo); jednorázově vráceny ty z 26. 11.
- **Kalendář vydání a výročí** hlásily „Too many subrequests“ – Cron obchodů má sám ~40 požadavků. Přesunuto do Cronu psaní
  jako nová úloha „Kalendář vydání a výročí (IGDB)“.
- **Kick**: oficiální API vrátí max. 100 streamů bez stránkování → dva dotazy (100 nejsledovanějších + 100 naposledy spuštěných).

## 2026-11-26 (večer, 31) – Oprava: polovina webu v EN/SK zůstávala česky
- Nové části webu neměly překlady v `jazyk.js` a věty poskládané z více kousků (např. řádek pod EKG) slovník nepoznal.
  Doplněno ~150 textů a frází (Domů, aktualizace + slovníček, Co hrát, Rozjede se, Vyšší/nižší, Česká scéna, seznam přání,
  systémové požadavky, popisky zdrojů…). Fragmenty kolem tučných čísel mají vlastní položky.
- **Data a čísla podle jazyka**: `LOC` v `app.js` (cs-CZ / sk-SK / en-GB) místo napevno české lokalizace
  („Thursday 26 November“ místo „čtvrtek 26. listopadu“). „před X min“ uvnitř vět → „X min ago“ / „pred X min“.
- **Nové nástroje** `tools/testovaci-server.py` (web s ukázkovými daty) a `tools/kontrola-prekladu.py en|sk` (projde 28 stránek
  a vypíše texty, které zůstaly česky). Spustit vždy, když přibudou texty v rozhraní.

## 2026-11-26 (večer, 30) – Stránka hry: poctivý popisek měření
- „Hodin sledování za 7 dní“ → když měříme kratší dobu, „od <datum> (od té doby měříme)“ (podle nejstaršího dne v `statistiky.dny`).
- Hra, která není na Steamu/GOGu/Epicu: věta nově zmiňuje hry jen pro konzole (např. GTA VI).

## 2026-11-26 (večer, 29) – Domů přehledněji: police obalů
- „Brzy vyjde“ byl dlouhý seznam přes celou šířku → **police obalů** (10 her vedle sebe, na mobilu posuvná do strany,
  štítek „dnes / zítra / za N dní“). Stejně „Dnes před lety vyšlo“ (až 8 her).
- Pořadí na Domů: úvod s EKG → ranní přehled + hra týdne → Co je nového ve hrách → Brzy vyjde → zprávy (2 sloupce) →
  nástroje → dnes před lety. Bloky se při chybějících datech roztáhnou, aby nezůstávala díra.

## 2026-11-26 (večer, 28) – Aktualizace her pro ~1 000 her, seznam přání ze Steamu
- **Sledované hry** (tabulka `sledovane`, `sestavSledovane` 1× denně v Cronu psaní): 1 000 nejpopulárnějších her na Steamu
  podle IGDB (`popularity_types` → „Steam 24hr Peak Players“ → `popularity_primitives` → `external_games`), 100 nejhranějších
  ze Steamu, hry nejvíc streamované v Česku, hlídané hry a hry ze seznamů přání.
- **Kontrola každých 15 min** (Cron novinek, úloha „aktualizace“ v deníku): 15 nejdéle nekontrolovaných her = 60/h,
  celý seznam ~1× za 17 h. Nová aktualizace se zobrazí hned (nadpis, hra, obrázek, typ podle nadpisu, odkaz) se štítkem
  „Shrnutí se připravuje“.
- **Shrnutí AI 2× za hodinu**, nejpopulárnější hry první. Struktura: typ (Velká aktualizace / Nová sezóna / Opravy chyb /
  Úpravy rovnováhy / Aktualizace), co přináší, komu se týká, změny ve skupinách Novinky / Úpravy hratelnosti / Opravy /
  Výkon. Kontrola čísel; neprojde-li, zůstane originální nadpis s odkazem.
- **Slovníček** (buff, nerf, hotfix, meta, battle pass, PvP…): pevné vysvětlivky, ukážou se jen pojmy z dané aktualizace.
- Filtry: Všechny / Velké a sezóny / Opravy / Hraje Česko / Moje hry. **Domů: blok „Co je nového ve hrách“** (4 karty).
- **Seznam přání ze Steamu** v Hlídači cen (`/api/wishlist?steam=`, `src/wishlist.js`): IWishlistService/GetWishlist,
  názvy přes IStoreBrowseService/GetItems, vlastní adresa profilu přes veřejný XML profil (nebo ResolveVanityURL, pokud je
  nastaven Secret `STEAM_API_KEY`). Seznam „Moje hry“ jen v prohlížeči (`hp_moje`), server neukládá, čí seznam je.
  Hry z něj se přidají do databáze her a mezi sledované aktualizace. „Hlídat slevy u všech“. Limit 10 načtení/min.
- Hlídač cen: až 200 her (dřív 50). `/api/steam-hry` po dávkách 90 (D1 má limit 100 parametrů).
- Oprava: klíč mezipaměti API ořezával `ids` na 200 znaků → různé seznamy her mohly dostat stejnou odpověď.
- Požadavky: Cron novinek ~10 RSS + ~14 studia + 15 aktualizace ≈ 39 z 50; Cron psaní + 1× denně ~7 IGDB.

## 2026-11-26 (večer, 27) – Oprava: falešný odpočet u vydání her
- Kalendář vydání a „Brzy vyjde“ ukazovaly odpočet na sekundy do půlnoci UTC (např. „za 7 h 03 min“), i když IGDB ani Steam API
  neznají hodinu vydání (Steam ji ukazuje jen na stránce obchodu). Teď jen „vychází dnes / zítra / za N dní“ a datum v UTC
  (`datumVydani`, `dnyDoVydani`). Přesný odpočet zůstává jen u akcí s oficiálním časem.

## 2026-11-26 (večer, 26) – Dohasínající EKG v barvách platforem, archiv novinek
- **EKG dohasíná jako fosfor na monitoru**: nová stopa svítí naplno, starší postupně slábne (destination-out každých 0,1 s,
  τ ≈ 1,5 s), okraje monitoru jsou měkce ztracené (maska).
- **Barva podle platformy**: Twitch fialová (#a970ff), Kick zelená (#53fc18) – křivka, záře, mřížka i srdíčko u tepu.
  „Tep herního světa“ na Domů zůstává v barvě webu.
- **Archiv novinek**: nahoře 12 velkých karet, pod nimi plynule přehledný seznam po dnech (Dnes, Včera, Úterý 24. listopadu…)
  s malým obrázkem, nadpisem, zdrojem a časem; „Načíst starší zprávy“ (`/api/clanky?pred=<ms>`). Zprávy se v databázi
  drží 90 dní (dřív 30). Automatická obnova každých 5 min nové zprávy přidá a načtený archiv nechá.

## 2026-11-26 (večer, 25) – EKG monitor kreslený živě, všichni živí streameři
- **EKG jako skutečný monitor** (canvas): svítící bod kreslí křivku zleva doprava, před sebou maže starou stopu, mřížka
  v pozadí. Tvar úderu = vlny P, Q, R, S, T (model ECGSYN). **Každý úder je jiný**: rozestup ±12 %, výška/síla hrotu ±18 %,
  vlny P a T se mění, linka se vlní, drobný šum. Animují se jen monitory, které jsou vidět (IntersectionObserver),
  jedna společná smyčka requestAnimationFrame. „Omezit pohyb“ = statický záznam.
- **Živě: všichni streameři.** `/api/zive` vracelo jen 120 nejsledovanějších (proto seznam končil u 10 diváků) –
  teď až 600 (= vše, co sběr najde).

## 2026-11-26 (večer, 24) – Opravdové EKG, streameři pryč z Domů
- **Tep jako skutečné EKG**: rovná linka, vlna P, ostrý komplex QRS, vlna T (`uderEkg()`). Papír jede stálou rychlostí,
  při vyšším tepu jsou údery hustěji – jako na monitoru. Tempo uvěřitelné: 60–130 tepů/min
  (0–1 divák ≈ 60, 10 ≈ 75, 100 ≈ 90, 1 000 ≈ 105, 10 000 ≈ 120). Dřív bylo moc rychlé (až 190) a tvar nepřipomínal EKG.
- **Na Domů nejsou streameři** (přání majitele): pryč „Tep scény“ i „Tento týden na scéně“. Nově „Brzy vyjde“
  (5 nejbližších nových her z kalendáře, `/api/vydani?limit=5`) a „Nové aktualizace her“. Velká křivka pod sloganem
  = „tep herního světa“ podle počtu zpráv za 24 h. Křivky u streamerů zůstávají v sekci Streameři a na profilech.

## 2026-11-26 (večer, 23) – Nový vzhled „Herní puls“: všechno tepe
- **Slogan** na Domů: „Hry mají tep. My ho měříme.“ (nadpisy písmem Bricolage Grotesque, OFL, vlastní hosting v `public/fonts`).
- **EKG křivka jako hlavní motiv** (`ekg()`, `nakresliEkg()`, `tepZDivaku()` v `app.js`): velká křivka pod sloganem tepe podle
  všech diváků české scény, **každý živý streamer má vlastní křivku**, která tepe tím rychleji, čím víc má diváků
  (logaritmicky: 10 diváků ≈ 85/min, 100 ≈ 115, 1 000 ≈ 145, 10 000 ≈ 175, strop 190). Na Domů (blok „Tep scény“),
  na kartách Živě a na profilu streamera. Respektuje „omezit pohyb“.
- **Logo** = tep v jantarovém čtverečku (úder každé 2,4 s) na všech stránkách. Načítání = běžící křivka.
- **Mobil: spodní lišta jako v aplikaci** (ikony Domů / Novinky / Hry / Streameři, počet živých). Pozor: hlavička nesmí mít
  na mobilu `backdrop-filter`, jinak by lištu „uvěznila“ nahoře.
- **Domů jako mozaika**: ranní přehled + tep scény, hra týdne přes celou kartu s obrázkem + zprávy, nástroje s ikonami,
  týden na scéně v číslech + výročí. Tmavší indigové pozadí se světelným nádechem, větší zaoblení.
- Třída `.hero` je obsazená hlavním článkem v Novinkách – úvod Domů má třídu `.uvod`.

## 2026-11-26 (večer, 22) – Vráceno: Rádce pro streamery odstraněn
- Na přání majitele úplně pryč: stránka `/radce`, `/api/radce`, záložka u Streamerů, dlaždice na Domů (nahrazena odkazem
  na Českou herní scénu), SEO, sitemap, `run_worker_first`, překlady. Data `hry_den` zůstávají (používá je Týden na scéně a minihra).

## 2026-11-26 (večer, 21) – Web už není jen katalog obchodů: nový Domů, rozcestník Hry a 8 nových částí
- **Domů přestavěn**: ranní přehled → právě živě → zprávy → 4 nástroje → jedna hra týdne + odkaz na slevy → týden na české
  scéně → „dnes před lety vyšlo“. Všechny obchodní sekce (slevy, žebříčky, novinky v obchodech) jsou na nové stránce
  **/obchody „Slevy a hry zdarma“**. Klipy a videa streamerů jsou v Týdnu na scéně a na stránce Živě.
- **Rozcestník Hry `/pruvodce`** (menu „Hry“): stránky rozdělené do 5 skupin (Najdi si hru, Ušetři, Co se chystá, Kdo hry dělá,
  Zahraj si). Na podstránkách jen odkaz zpět a záložky stejné skupiny – žádná dlouhá řada odkazů.
- **Ranní přehled (AI)** `/ranni` (`src/ranni.js`, Cron psaní od 6:00): 5 bodů ze zpráv za 24 h; bod musí odkazovat na
  existující zprávu a čísla v něm se musí objevit ve zprávě, jinak se vyřadí. Archiv 60 dní. Odkaz i v Novinkách.
- **Aktualizace her** `/aktualizace` (`src/patche.js`): oficiální oznámení vývojářů na Steamu u nejhranějších her (Cron obsahu,
  3 hry/běh) → AI shrnutí česky (Cron psaní, 1/h). Stejná kontrola čísel; nepovedené shrnutí se nezveřejní.
- **Česká herní scéna** `/ceska-scena` (`/api/ceska-scena`): česká studia, jejich zprávy a videa, kdo právě streamuje jejich hry.
- **Co dnes hrát?** `/co-hrat` (`/api/co-hrat`): volby s kým / cena / čeština / žánr → hry seřazené podle hodnocení hráčů
  (nebo Metacritic) a počtu doporučení. Databáze her ze Steamu má nové sloupce `zanry`, `rezim`, `doporuceni`, `metacritic`
  (plní je `sberJazyku`, 12 her/h; nejdřív hry bez žánrů).
- **Rozjede se mi to?** `/rozjede-se` + kontrola na stránce každé hry: počítač se uloží jen v prohlížeči (`hp_pc`),
  porovnání s požadavky ze Steamu podle orientační tabulky výkonu (`public/js/hw.js`, načítá se jen na těchto stránkách).
- **Vyšší, nebo nižší?** `/vyssi-nizsi` (`/api/vyssi-nizsi`): denní minihra, 3 sady čísel (hráči na Steamu, hodiny sledování
  českých streamů, doporučení na Steamu), stejné kolo pro všechny, skóre a rekord v prohlížeči, sdílení textem i obrázkem.
- **Rádce pro streamery** `/radce` (`/api/radce`): průměrný počet diváků jednoho českého streamu každé hry za 7 dní
  (`hry_den`: divácké minuty / minuty vysílání), průměrný počet souběžných streamů, počet streamerů.
- **Týden na české scéně** (report): nově „Nově zachycené kanály“ (od 2. týdne měření) a „Klipy týdne“; záložka se jmenuje
  „Týden na scéně“.
- **Dnes před lety vyšlo** (`src/vyroci.js`, Cron katalogu 1× denně, 1 dotaz na IGDB).
- Oprava: `/api/katalog` už neposílá celý kalendář vydání (zbytečně velká odpověď na Domů).
- Požadavky v Cronech: katalog nejhůř ~45 z 50 (výročí jen 1× denně), obsah ~39, psaní ~3 AI volání za hodinu.

## 2026-11-26 (odpoledne, 20) – Oprava 404 po obnovení stránky, kalendář vydání bez starých her, barevné filtry, audit
- **Oprava: obnovení stránky vracelo 404** (např. `/porovnat?a=…`, ale týkalo se všech podstránek). Cloudflare při navigaci
  servíroval rovnou `404.html` a Worker nespustil. Všechny stránky webu jsou teď ve `run_worker_first` (`wrangler.jsonc`) –
  seznam musí odpovídat funkci `jeStranka()` v `src/seo.js`.
- **Kalendář vydání**: IGDB vrací každé vydání zvlášť (port na novou konzoli, plná verze po předběžném přístupu, jiný region),
  takže se staré hry ukazovaly jako novinky. Nově se bere `game.first_release_date` a stav na Steamu (`steam_hry.vychazi`);
  hry, které už vyšly, jsou v záložce „Nové platformy a plné verze“ s textem, kdy vyšly. Vyřazené jsou zrušené termíny a balíčky,
  aktualizace a módy (`game_type`). Když IGDB některé pole nezná, dotaz se sám zjednoduší (3 úrovně). Stará data se přepočítají
  při nejbližším běhu katalogu. Výchozí záložka se jmenuje „Nové hry“; u dnešních vydání „právě vychází“.
- **Novinky podle jazyka**: CZ/SK → výchozí „České weby“, EN → „Ze zahraničí“ (jen když nějaké zprávy jsou; jinak „Vše“).
  Na Domů jsou čerstvé zprávy (do 48 h) v jazyce návštěvníka nahoře.
- **Barevné filtry** v Novinkách: každá kategorie a platforma má svou barvu (PlayStation modrá, Xbox zelená, Switch červená…),
  při najetí myší se zvednou a rozsvítí, na mobilu se při ťuknutí zmáčknou. Respektuje „omezit pohyb“.
- Audit – bezpečnost a stabilita:
  - Klíč mezipaměti API jen ze známých parametrů (náhodné `?x=` ji obcházely a zatěžovaly D1).
  - Rozbité kódování v adrese API (`%E0`) už nevrací chybu 500.
  - Prázdný kalendář stahuje z IGDB na žádost návštěvy nejvýš jednou za 10 minut (zámek `vydani_pokus`).
  - Strop 20 000 push odběrů proti zahlcení databáze vymyšlenými odběry.
  - Čísla ze serveru (sleva, délka klipu, interval) se do HTML vkládají jako čísla.

## 2026-11-26 (odpoledne, 19) – Poctivé statistiky streamerů a historie vysílání z Twitche
- „Odvysíláno za 30 dní“ bylo zavádějící: počítáme ho sami a měření teprve začalo. Profil teď ukazuje
  „odvysíláno od <datum>“ a „nejvíc diváků najednou od <datum>, kdy měříme“, dokud neuplyne 30 dní (`mereno_od` v API).
- **Historie z Twitche**: profil načítá záznamy vysílání (Helix `/videos?type=archive`) – skutečné hodiny i před naším měřením
  a seznam posledních 10 vysílání (název, datum, délka, zhlédnutí). Když dávají víc než naše měření, ukáže se jejich číslo
  s popiskem „podle záznamů na Twitchi“ a správným oknem (Twitch drží záznamy partnerů 60 dní, affiliate 14, ostatních 7;
  jen když je má streamer zapnuté). Bez záznamů web napíše, že historii před měřením neznáme.
- Kick: místo „–“ u sledujících vysvětlení, že je Kick ve svém oficiálním API nezveřejňuje.
- Žebříček a porovnání: „Odvysíláno (naše měření)“, „Růst (naše měření)“.

## 2026-11-26 (odpoledne, 18) – Stránka pro každou hru, obrázky akcí, loga a náhledy webů studií
- **Každá hra ze Steamu má vlastní stránku** `/hra/steam/<číslo hry>` (`/api/hra-steam/:id`): cena a sleva, čeština (podle Steamu),
  hodnocení, hráči teď, vývoj ceny, PC požadavky, GOG a Epic podle přesného názvu. Když hru streamuje někdo z Česka, přidají
  se statistiky ze streamů, klipy a kdo ji hraje (spárování podle názvu s Twitch kategorií). Hra se páruje podle čísla na
  Steamu, ne podle názvu. Mezipaměť `hra_info` pod klíčem `steam-<id>` (12 h).
  Odkazy z katalogu, slev, hry týdne, nejhranějších, Má to češtinu?, hlídače a kalendáře vydání teď vedou na tuto stránku
  (dřív přímo do obchodu). SEO: titulek a popis s cenou a češtinou, obrázek ze Steamu, 300 her v sitemap.
- **Obrázky u akcí**: z náhledu oficiálního webu akce (og:image), jinak vlastní obrázek podle typu (`public/og/akce-*.png`,
  generuje `tools/og-obrazky.py`). Hra zdarma na Epicu s obrázkem hry.
- **Studia: logo a náhled webu** (`src/nahled.js`): z hlavičky oficiálního webu studia se vezme ikona (apple-touch-icon),
  obrázek pro sdílení, titulek a krátký popis – jako náhled odkazu v Discordu. Čte se jen hlavička stránky, obnova 1× za 7 dní
  (2 weby na běh studií). Na stránce studia karta „Otevřít web studia“.
- **Oprava**: stránky Akce a Studia mohly přetékat do šířky (karty uříznuté vpravo) – mřížky a dlouhé texty se už nezvětšují nad šířku displeje.

## 2026-11-26 (odpoledne, 17) – Opravy podle druhého auditu (ChatGPT)
- **Push fronta bez ztrát**: jedno oznámení = max. 4 zprávy; service worker si vyzvedne jen zprávy, ke kterým už push odešel,
  a server smaže přesně ty vydané. Zbytek čeká na další push. Každé upozornění má vlastní značku (`tag`), takže se v telefonu
  navzájem nepřepisují (dřív se cenová upozornění na /hlidac nahrazovala). Omezení velikosti těla push požadavků (8 kB).
- **Čeština poctivě**: Steam v seznamu jazyků nerozlišuje rozhraní a titulky → štítek „CZ texty“ místo „CZ titulky“,
  „CZ dabing“ jen při plném zvuku. U hry „Čeština (podle Steamu)“ a vysvětlení, že jde o údaj vydavatele, ne nezávislé ověření.
- **Přesné hodiny malých streamerů**: odvysílané minuty a hry se počítají u všech streamů (dřív jen od 3 diváků).
  „Aktivní kanál“ v reportu dál znamená aspoň chvíli 3+ diváků. Odhad zápisů D1 doplněn do `docs/ARCHITEKTURA.md`.
- **PlayStation ve zprávách**: PS5, PS4 a obecné „PlayStation“ se rozlišují; filtr „PlayStation“ v novinkách zahrne všechny.
- **AI články přísněji**: automaticky se zveřejní jen článek s plným textem aspoň jednoho zdroje a se zprávou potvrzenou
  aspoň 2 různými weby; jinak čeká ke schválení. AI typy článků sjednoceny s RSS (Esport, Hardware, Streamování).
- **RSS zdroje**: vypnutý zdroj se zkusí znovu po 24 h; 10 zdrojů na běh (každý ≈ 30 min místo ≈ 48 min).
- **Kontrola domén** u stahování článků pro AI zvládá přípony typu co.uk / com.au.
- **Hledání na Steamu** z veřejného „Má to češtinu?“: max. 20 nových dotazů za minutu pro celý web.
- **Související články u hry** jen při shodě celého názvu (ne „Rust“ v „Trust“).
- Záměrně neměněno: automatické testy a GitHub Actions (pravidlo projektu), zamčený admin (do vlastní domény).

## 2026-11-26 (odpoledne, 16) – Sekce Hry: kalendář vydání, akce s odpočtem, studia, předplatné, graf ceny
- **Nová záložka „Hry“** v hlavním menu (Domů · Novinky · Hry · Streameři) s podzáložkami Kalendář vydání · Akce a odpočty ·
  Studia · Má to češtinu? · Hlídač cen.
- **Kalendář vydání** (`/vydani`, `src/vydani.js`): chystané hry z IGDB (oficiální API, přihlášení Twitch klíči), termín,
  platformy, odpočet, čeština (Steam, jinak IGDB, jinak „zatím neoznámena“), odkazy Steam/IGDB, tlačítko Hlídat cenu.
  Filtry: jen s češtinou, jen s přesným datem. Obnova každých 6 h v Cronu katalogu (1–2 požadavky); hry ze Steamu jdou do databáze her.
- **Akce a odpočty** (`/akce`, `src/akce.js`): živý odpočet do The Game Awards 2026, Steam zimního výprodeje 2026, Next Festu
  (únor a červen 2027), jarního a letního výprodeje 2027 a gamescomu 2027 – jen oficiálně potvrzené termíny s odkazem na zdroj.
  Odpočet do další hry zdarma na Epicu, **ohlášené přenosy** (State of Play, Nintendo Direct, Showcase) a **předplatné**
  (PS Plus, Game Pass) z oficiálních blogů PlayStation a Xbox. Nejbližší akce s odpočtem i na Domů.
- **Studia a platformy** (`/studia`, `/studio/:slug`, `src/studia.js`): 23 studií a platforem (PlayStation, Xbox, Nintendo, Valve,
  Blizzard, Rockstar, CD PROJEKT RED, Ubisoft, EA, Bethesda, Riot, Larian, FromSoftware, Capcom, Paradox, KRAFTON, Facepunch
  a česká Warhorse, Bohemia Interactive, SCS Software, Hangar 13, Amanita Design, Keen Software House). Jen oficiální zdroje:
  YouTube kanál (ověřený podle jména autora v RSS – nesedí-li, nepoužije se), oficiální blog (PS Blog, Xbox Wire, blog SCS),
  oznámení vývojářů na Steamu (ISteamNews). Sběr v RSS Cronu, 2 studia na běh (≈ každé studio jednou za 3 h, ≤ 12 požadavků).
  Na Domů sekce **Nové trailery**. Deník AI má novou úlohu „Studia a platformy“.
- **Stránka hry**: graf vývoje ceny na Steamu (90 dní) a systémové požadavky PC ze Steamu.
- SEO: nové stránky v sitemap, vlastní titulky pro každé studio. Překlady SK/EN pro všechny nové texty.

## 2026-11-26 (odpoledne, 15) – Videa: YouTube kanály z popisů streamerů
- Videa se neukazovala, protože YouTube kanál šel zadat jen v adminu (zamčený). Nově se kanál bere i z popisu, který si
  streamer sám napsal na Twitchi/Kicku (odkaz `youtube.com/@…`, `/channel/…`, `/c/…`, `/user/…`; odkazy na videa ne).
  Nic se nedohledává podle jména. Odkaz z adminu má přednost.
- ID kanálu se čte ze stránky kanálu po kouscích a čtení skončí, jakmile se najde (šetří CPU). Až 4 nové kanály za hodinu,
  každý kanál se obnovuje po 3 h. Běh obsahu ≈ 36 požadavků z 50.
- Texty na Domů a `/o-webu` upraveny podle toho.

## 2026-11-26 (odpoledne, 14) – Přepínač jazyka CZ / SK / EN
- V hlavičce přepínač **CZ · SK · EN** (pamatuje se v prohlížeči, `hp_jazyk`; návštěvník se slovenským prohlížečem dostane
  napoprvé slovenštinu). Výchozí je čeština.
- `public/js/jazyk.js`: web se vykresluje česky a skript přeloží texty rozhraní přímo na stránce (i texty doplněné později –
  MutationObserver): slovník přesných textů (~300), vzory pro věty s čísly (deník AI, časy, počty), anglické zkratky čísel
  (1,5 tis. → 1.5k, Kč → CZK), nadpis stránky, popisky polí a hlášky.
- **Nepřekládá se obsah**: názvy her, jména streamerů, titulky streamů, zprávy a recenze z herních webů zůstávají v originále.
- Dlouhé stránky O webu a Soukromí jsou zatím jen česky – v SK/EN mají nahoře upozornění.
- Nové texty v rozhraní je potřeba doplnit do `SLOVNIK` nebo `FRAZE` v `public/js/jazyk.js` (jinak zůstanou česky).

## 2026-11-26 (odpoledne, 13) – Stav systému a deník AI, 404, aplikace na plochu, zálohy
- **Deník AI a stav systému** (`/stav`, `src/denik.js`, tabulka `denik`, `/api/stav-systemu`): každá automatická úloha po
  doběhnutí zapíše jednu větu (např. „Na Twitchi našla 118 živých českých streamů…“) nebo chybu. Stránka ukazuje u úloh
  Běží / Zpožděno / Stojí / Chyba a deník posledních akcí. Je to zároveň hlídání chodu webu. Odkaz z řádku AI správce a z patičky.
  RSS sběr nově vrací, kolik webů prošel a kolik čerstvých zpráv našel.
- **Stránka 404**: `public/404.html` (Cloudflare `not_found_handling: 404-page`) i uvnitř webu pro neznámé adresy.
- **Aplikace na plochu (PWA)**: `manifest.webmanifest`, ikony 192/512/maskovatelná/apple-touch (generuje `tools/og-obrazky.py`),
  service worker se registruje všem; bez sítě ukáže `offline.html` (data se necachují). Tlačítko „Nainstalovat jako aplikaci“
  v patičce (Android/Chrome), návod pro iPhone na `/o-webu`.
- **Zálohy**: popsaná obnova přes D1 Time Travel (Free plán 7 dní) a export v `docs/PROVOZ.md`.
- Menu na stránkách O webu a Soukromí opraveno na Domů · Novinky · Streameři.

## 2026-11-26 (odpoledne, 12) – Hlídač cen, „Má to češtinu?“, karty ke sdílení
- **Databáze her ze Steamu** (`src/hlidac.js`, tabulky `steam_hry`, `ceny_historie`, `hlidani`): hry z katalogu, z hledání,
  ze stránek her a hlídané hry. Čeština z appdetails (0 bez, 1 titulky/rozhraní, 2 dabing), ceny v Kč z `price_overview`
  (až 100 her jedním požadavkem), denní nejnižší cena → „nejnižší cena za 90 dní“. Sběr v Cronu `40` (≈ +15 požadavků, celkem ≈ 34 z 50).
- **Hlídač cen** (`/hlidac`): tlačítko „Hlídat cenu“ u her (stránka hry, Má to češtinu?, hlídač), volitelná cílová cena.
  Upozornění přes stávající Web Push (bez účtu a e-mailu) – jednou za slevu, znovu jen při dalším zlevnění. Max. 50 her.
  API `POST /api/push/hlidat`, `/api/push/nehlidat`; vypnutí upozornění smaže i hlídané hry.
- **Má to češtinu?** (`/cestina`, `/api/cestina`): hledání hry (když ji nemáme, zeptá se Steamu a rovnou ověří češtinu),
  filtry Ve slevě / Zdarma / S dabingem / Vše s češtinou. Štítky „CZ titulky“ / „CZ dabing“ u her v katalogu.
  Na Domů sekce „Ve slevě a česky“ a rychlé odkazy na Má to češtinu? a Hlídač cen.
- **Karty ke sdílení**: obrázky 1200×630 pro sdílení odkazů (`public/og/*.png`, generátor `tools/og-obrazky.py`), u hry obrázek ze Steamu,
  v popisu reportu a hry skutečná čísla, `summary_large_image`. Tlačítko **„Sdílet jako obrázek“** u reportu, hry a streamera:
  karta 1080×1350 se nakreslí v prohlížeči (canvas, jen text a čísla) a otevře se nabídka Sdílet / stáhne se.
- Stránka Soukromí doplněna o hlídané hry (localStorage `hp_hlidam` i server).

## 2026-11-26 (odpoledne, 11) – Přehlednější začátek Domů a nový uvítací text
- Hlavní nadpis Domů: „Všechno o hrách na jednom místě“ + věta, co AI dělá. Pod ním rychlé odkazy a pak řádek AI správce.
- Hra týdne se už neopakuje v sekci her zdarma: sekce se jmenuje „Další hry zdarma“ a zobrazí se jen, když je zdarma víc her.
  Jinak je „Příští týden zdarma na Epicu“ přímo v kartě Hry týdne.
- Uvítací karta: „Herní internet je roztroušený. My ho skládáme dohromady.“ – AI sbírá data z obchodů, webů a streamů,
  abys nemusel nic hledat. Upozornění, že web provozuje AI a může se splést, zůstalo.

## 2026-11-26 (odpoledne, 10) – Vzhled „web spravuje AI“
- **Nadpisy sekcí výrazně větší** (23–30 px, tučné, barevný proužek vlevo) a při prvním zobrazení se „dekódují“:
  znaky se přeskupí do textu a dobliká kurzor jako u odpovědi AI. Jen jednou za návštěvu, mění se jen text (odkazy a přepínače ne).
  Při omezení animací v systému se nic nehýbe.
- **Stavový řádek „AI správce webu“** nahoře na Domů: kdy byly obchody naposledy zkontrolovány a kdy bude další kontrola,
  kolik živých streamů AI sleduje a z kolika webů čte zprávy. Jen skutečné časy z dat.
- **Čipy u sekcí** (např. „● Steam API · 11:25“): zdroj dat a čas poslední kontroly, zelená tečka „pulzuje“.

## 2026-11-26 (odpoledne, 9) – Opravy podle externího auditu (ChatGPT)
- **Push upozornění se už neztrácí**: síťová chyba, 429 a 5xx = zpráva zůstane ve frontě a zkusí se znovu (dřív se označila
  jako odeslaná). 404/410/403 = zaniklý odběr se smaže. Fronta bere nejstarší zprávy první; označí se jen zprávy z doby odeslání.
- **Přesné minuty a hodiny sledování**: místo pevných 15 min se počítá skutečně uplynulý čas od posledního započteného běhu
  (max. 15 min) s atomickou rezervací – Cron a sběr na vyžádání už nezapočítají stejný čas dvakrát. Týká se `snimky.minut`,
  `hry_streamera.minut` a `hry_den`. Report týdne bere celkové hodiny z `hry_den` (dřív `scena` × 15).
  Streamy bez kategorie se počítají do celku, v žebříčku her se nezobrazují.
- **Bezpečné stahování článků pro AI**: jen https a jen doména webu, ze kterého zpráva přišla, i u přesměrování (max. 3 kroky).
- **AI psaní má zámek** (5 min): plánované a ruční psaní neběží zároveň → žádné duplicitní téma ani překročený limit.
- **Stránka Soukromí přepsána podle skutečnosti**: co je v localStorage, co se ukládá při zapnutí upozornění (adresa odběru,
  oblíbení, čekající zprávy max. 2 dny), účel, doba uchování, jak smazat, obrázky z cizích serverů.
- Dokumentace: počet RSS zdrojů (19), popis souběžných běhů, přesnosti statistik a push fronty v `docs/ARCHITEKTURA.md`.
- Neměněno záměrně: rozvrh psaní je už v pražském čase (`hodinaPraha`) a Cron běží každou hodinu → letní čas nic neposune.
  Automatické testy a GitHub Actions se podle pravidel projektu nepřidávají.

## 2026-11-26 (odpoledne, 8) – Vlastní statistiky: Co hraje Česko, report týdne, stránka hry s daty obchodů
- **Nové měření `hry_den`**: každých 15 min se u každé hry sečtou diváci a streamy (Twitch i Kick, všechny streamy).
  Z toho hodiny sledování, minuty vysílání a špičky po dnech. Ochrana proti dvojímu započtení (slot 15 min).
  Zápisy: ~65 her × 96 běhů ≈ 6 tis. řádků denně. Data `scena` a `hry_den` se drží 400 dní (dřív `scena` 35 dní).
  K hrám se ukládá i Twitch ID hry (`hry.twitch_id`) – podle něj se ke hře přiřazují klipy.
- **Co hraje Česko** (`/hry`, `/api/cesko`): žebříček her podle hodin sledování za 7 dní, změna proti předchozím 7 dnům,
  „Rostou“, „Nově se hraje“, podíl Kicku, počet streamerů. Top 5 i na Domů.
- **Report týdne** (`/report`, `/report/2026-W48`, `/report/aktualni`, `/api/report`): pondělí–neděle podle Prahy;
  hodiny sledování (Twitch/Kick), průměr a špička diváků, aktivní kanály, top hry se změnou, streameři (diváci, hodiny,
  noví sledující), rekordy a milníky, shrnutí větami jen z čísel, archiv týdnů, tlačítko Sdílet. Upozorní, když je měření neúplné.
- **Stránka hry** (`src/hra-data.js`, tabulka `hra_info`, mezipaměť 12 h): Steam – cena v Kč a sleva, čeština (titulky/dabing),
  datum vydání, žánry, vývojář, hodnocení hráčů, Metacritic, počet hráčů právě teď (oficiální Steam Web API);
  GOG – cena v € a hodnocení; Epic – jestli je zdarma. Párování jen podle přesného názvu. Dále hodiny sledování
  za 7 dní, graf po dnech, nejlepší klipy ke hře.
- **Upřímnost**: na `/o-webu#data` nová sekce „Odkud bereme data a jak počítáme“ a „Bez reklam, bez sledování“;
  u čísel odkaz „Jak počítáme“, v patičce „Odkud jsou čísla“.
- **Rychlost**: fonty se cachují rok (`_headers`). Záložky ve Streamerech se na mobilu posouvají do strany.
- Oprava: odkazy na `/o-webu` a `/soukromi` uvnitř webu otevíraly hlavní stránku (zachytával je router).

## 2026-11-26 (odpoledne, 7) – Hra týdne, recenze, klipy, videa z YouTube, hodnocení ze Steamu
- **Hra týdne** nahoře na Domů: hra zdarma (jinak největší sleva) + hodnocení hráčů ze Steamu + kdo z českých streamerů ji
  právě hraje + články, které o ní píšou.
- **Recenze**: články označené jako recenze z českých i zahraničních webů (české první), odkaz na stránku článku.
- **Klipy týdne**: nejsledovanější Twitch klipy českých streamerů za 7 dní (80 nejsledovanějších, 8 na běh, střídají se).
- **Nová videa streamerů**: z veřejného RSS YouTube kanálu (bez klíče). Kanál se bere z odkazu „YouTube“ v adminu u streamera;
  admin ukazuje, jestli se kanál podařilo najít. Shorts se nezobrazují.
- **Hodnocení hráčů ze Steamu** (% kladných recenzí a počet) u nejhranějších a 8 nejprodávanějších her.
- Nový soubor `src/obsah.js`, tabulky `videa`, `klipy`, `obsah_stav`, endpoint `/api/obsah`, Cron `40 * * * *` (**5 z 5 Cronů – žádný další už nejde přidat**).
  Běh obsahu ≈ 19 požadavků, katalog teď ≈ 33 požadavků (limit 50).

## 2026-11-26 (odpoledne, 6) – Oprava: prázdný GOG
- Sekce GOG byly prázdné. Nejpravděpodobnější příčina: GOG v Česku neprodává v korunách, takže dotaz s měnou CZK vracel chybu.
  GOG se teď načítá v eurech (ceny na webu jsou u GOGu v €, u Steamu dál v Kč).
- Trendy a slevy GOG se načítají každé zvlášť, výpadek jednoho nesmaže druhé. Slevy se řadí od největší a filtrují se až na našem webu.
- Chyby sběru se v `katalog` → `stav` ukládají s názvem obchodu (např. „GOG: HTTP 403“).

## 2026-11-26 (odpoledne, 5) – Nové logo „AI jádro“
- Logo EKG nahradila animovaná ikona umělé inteligence: šestiúhelníková neuronová síť. Uzly se postupně rozsvítí,
  signál doběhne do středu a jádro tepe („přemýšlí“). Po najetí myší tepe rychleji. Při omezení animací stojí.
- Stejné logo je na `/`, `/o-webu` a `/soukromi.html`; ikona webu (`ikona.svg`) má jeho statickou verzi.
- Staré EKG styly v CSS zůstaly, nic se nemazalo.

## 2026-11-26 (odpoledne, 4) – Hlavní stránka s herním katalogem
- **Nová hlavní stránka „Domů“ (`/`)**: hry zdarma (Epic Games, případně Steam) s odpočtem, kolik zbývá; příští hra zdarma
  na Epicu; největší slevy (přepínač Steam/GOG, ceny v Kč); nejhranější hry na Steamu (počet hráčů současně);
  nejprodávanější na Steamu / trendy na GOGu; nově vydané a brzy vyjde; 4 nejnovější zprávy.
- **Novinky se přesunuly na `/novinky`**. Horní menu: Domů · Novinky · Streameři.
- Nový soubor `src/katalog.js`, tabulka `katalog`, endpoint `/api/katalog`, nový Cron `25 * * * *` (4. z 5 povolených).
  Jeden běh = 15 požadavků (Steam 1 + žebříček 1 + 10 detailů her + Epic 1 + GOG 2) a ~10 zápisů řádků → ~240 zápisů denně.
  Výpadek jednoho obchodu nesmaže data ostatních ani starší data.
- Zdroje jsou veřejné, ale neoficiální endpointy obchodů. Pokud některý obchod formát změní, jeho sekce zůstane prázdná a chyba je v `katalog` → klíč `stav`.

## 2026-11-26 (odpoledne, 3) – Barvy platforem
- Přepínač platformy: Twitch je vždy fialový, Kick vždy zelený; vybraná platforma má bílý rámeček a fajfku.

## 2026-11-26 (odpoledne, 2) – Herní animace a české RSS zdroje

- **České RSS zdroje ověřené** (vracely aktuální zprávy 26. 11. 2026): Games.cz (`games.tiscali.cz/rss2.xml`),
  Zing.cz (`zing.cz/rss/all`), Hrej.cz (`hrej.cz/rss/all`), Doupě.cz (`doupe.zive.cz/rss`), Spite.cz (`spite.cz/rss/all`),
  Gaming Professors (`gamingprofessors.cz/feed/`), PCTuning.cz (`pctuning.cz/rss/all`). BonusWeb přidán neověřený.
  Opravené zdroje dostaly nová ID (`games-cz`, `zing-cz`, `doupe-cz`), aby je nezablokovaly staré chyby.
  Sběrač bere 6 zdrojů na běh místo 4.
- **Herní prvky**: logo s animovanou EKG křivkou („puls“), otáčející se prstence živých bublin, tepající tečka u ŽIVĚ,
  „achievement“ oznámení (první oblíbený, zapnutá upozornění), čísla ve statistikách „naběhnou“ jako skóre,
  ukazatele her se plní, jemná synthwave mřížka v hlavičkách, 3D naklonění a záře karet za myší (jen počítač),
  kostry se shimmerem místo „Načítám…“. Vše vypnuté při „omezit pohyb“ (`prefers-reduced-motion`).

## 2026-11-26 (odpoledne) – Funkce pro streamery, rozdělení novinek, dokumentace

- **Oblíbení streameři**: hvězdička na profilu, pruh „Tvoji oblíbení“ a jejich bubliny jsou v sekci Streameři první.
  Ukládá se jen v prohlížeči (`localStorage`, klíč `hp_oblibeni`), bez účtu.
- **Upozornění „je živě“ (Web Push)**: tlačítko na profilu. Service worker `public/sw.js`, API `/api/push/*`,
  logika `src/push.js`. Push se posílá bez obsahu, zprávu si service worker vyzvedne z `/api/push/zpravy`.
  VAPID klíče si Worker vytvoří sám a uloží do D1 (`nastaveni.vapid`). Na iPhonu funguje jen po přidání webu na plochu.
- **Detekce začátku streamu, rekordů a milníků** při každém sběru (Twitch i Kick) – `src/prehled.js`.
- **Nová podsekce Přehled** (`/prehled`): graf diváků české scény za 7 dní, nejvíc vyrostli, rekordy týdne,
  nejvíc odvysílali, nejhranější hry, milníky a rekordy, kalendář plánovaných streamů na 48 h.
- **Kalendář**: sběr rozvrhů z Twitche (5 největších kanálů na běh, obnova po 12 h) do tabulky `rozvrh`.
- **Živě**: kategorie (Povídání a IRL, Střílečky, Strategie a MMO, Závody a sport, Sandbox a přežití, Ostatní),
  filtr „Malí streameři (do 50 diváků)“, karty „Teď se děje“ (víc streamů stejné hry se stejným slovem v názvu).
- **Porovnání streamerů** (`/porovnat?a=twitch/login&b=kick/login`), tlačítko „Porovnat“ na profilu.
- **Odkazy na sítě** (web, YouTube, Instagram, TikTok, X, Discord) u profilu – zadávají se ručně v adminu
  (záložka Streameři), tam jde streamera i skrýt nebo označit jako ověřeného. Nový sloupec `streameri.odkazy`.
- **Novinky**: přepínač Vše / České weby / Ze zahraničí, kategorie (Oznámení a vydání, Recenze, Trailery,
  Slevy a hry zdarma, Aktualizace, Esport, Streamování, Hardware), automatická obnova každých 5 minut,
  načítá se 100 zpráv. Sběrač rozpoznává nové typy Esport, Streamování, Hardware.
- **CSP**: přidáno `worker-src 'self'` kvůli service workeru. Nová ikona `public/ikona.svg`.
- **Dokumentace**: `docs/` (architektura, API, databáze, nastavení, provoz, podklady pro nový chat), `CLAUDE.md`, tento soubor.

## 2026-11-26 09:58 – Hledání a přepínač platformy (commit 4914b8c)
- Sekce Streameři: hledání podle jména (i bez diakritiky) a přepínač Vše / Twitch / Kick v Živě i Žebříčku.
- Filtr her přejmenován na „Všechny hry“.

## 2026-11-26 09:56 – Otevřeně jako AI web (commit 4b2a17e)
- Uvítací karta při první návštěvě („Ahoj! Tenhle web dělá umělá inteligence.“), štítek „AI web“ v hlavičce,
  stránka `/o-webu` (Jak to funguje), odkaz v patičce.

## 2026-11-26 09:53 – Nový vzhled (commit baa95ab)
- Horní menu jen Novinky a Streameři; Živě, Žebříček a Hry jsou podsekce Streamerů.
- Řada „živých bublin“, indigová paleta s mango akcentem, písmo Rubik (vlastní hosting v `public/fonts`).
- Kompaktní řádky novinek na mobilu, opravená česká množná čísla.

## 2026-11-26 09:38–09:40 – Kick Client ID (commity 427546a, c97b593)
- `KICK_CLIENT_ID` je ve `wrangler.jsonc` (veřejné), `KICK_CLIENT_SECRET` je Secret v Cloudflare.

## 2026-11-26 09:22 – Adresy pro Google, hry, Kick, rozvrh a klipy, Discord (commit 29b37f6)
- Skutečné adresy místo `#/…`: `/zive`, `/streameri`, `/streamer/:platforma/:login`, `/hry`, `/hra/:slug`, `/clanek/:id`.
- Worker vkládá title, description, Open Graph, canonical (`src/seo.js`); `sitemap.xml`, `robots.txt`.
- Převzaté RSS zprávy mají `noindex`.
- Kick: sběr českých živých streamů z oficiálního API (`src/kick.js`), sloupec `streameri.platforma`.
- Stránky her, rozvrh a klipy na profilu Twitch streamera (`src/extra.js`), Discord webhook pro nové články.

## 2026-11-26 09:08 – Sběr na vyžádání (commit 1f3b645)
- Když jsou data o streamerech starší než 10 min, Worker je stáhne hned při návštěvě (se zámkem proti souběhu).
- Ukládají se i streamy pod 3 diváky (statistiky až od 3 diváků kvůli limitu zápisů D1).

## 2026-11-26 09:01 – Streameři hned (commit b5e8b2d)
- Zrušen filtr „aspoň 3 streamy a 10 diváků“; živí streameři jsou v seznamu nahoře.

## 2026-11-26 08:47 – Čeští streameři z Twitche (commit 47b0483)
- `src/twitch.js`: každých 15 min české živé streamy, profily, sledující, denní snímky, hry.
- API `/api/zive`, `/api/streameri`, `/api/streamer/:login`; stránky Živě, Streameři, profil s grafem.

## 2026-11-26 07:46 – AI psaní a admin (commit dd66da8)
- `src/psani.js`: 5 článků denně (8, 11, 14, 17, 20 h), výběr tématu, kontrola faktů a opisování.
- AI: Groq (pokud je klíč), záloha Cloudflare Workers AI (`src/ai.js`).
- Admin `/admin` s editorem, frontou ke schválení a vložením hotového textu; ověření přes Cloudflare Access (`src/access.js`).
  **Stav: admin je zamčený, dokud není nastavený Cloudflare Access (čeká na vlastní doménu).**

## 2026-11-26 07:26 – Sběrač novinek (commit 405b367)
- Worker + D1 + Cron: RSS každých 15 min, jen zprávy mladší 12 h, bez duplikátů. `/api/stav`.

## 2026-11-26 07:20 – Zabezpečení (commit ddca509)
- Bezpečnostní hlavičky (`public/_headers`), přísná CSP, kontrola odkazů a barev, stránka o soukromí.

## 2026-11-26 07:05 – Testovací verze webu (commit 017f28f)
- První statická verze s ukázkovými daty.
