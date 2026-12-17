# Nápady, jak se odlišit od podobných webů

Seřazeno podle toho, jak moc web odliší a kolik práce to dá. ✅ = hotovo.

## Silné odlišení (doporučuji jako první)
1. ✅ **Hry v češtině** (`/cestina`) – databáze her s českou lokalizací (titulky/dabing) podle Steamu (`supported_languages`).
   Filtr „má češtinu“ u novinek i u her streamerů. V Česku nic takového aktuálního není.
2. ✅ **Deník AI** (`/stav`) – veřejná stránka „Co dnes AI na webu udělala“: kolik zpráv prošla, co napsala, co opravila,
   co jí neprošlo kontrolou. Navazuje na to, že jsme otevřeně AI web – transparentnost jako značka.
3. ✅ **Ranní puls** (`/ranni`) – každé ráno automatický souhrn: 5 nejdůležitějších zpráv + kdo včera vládl české scéně
   (rekordy, nejsledovanější stream). Jako stránka, na Discord a později e-mailem.
4. **Objev týdne** – každý týden jeden menší český streamer s největším růstem (data už máme).
   Pomáhá malým tvůrcům → sdílí to → přivádí návštěvníky.
5. ✅ **Česká herní scéna** (`/ceska-scena`, `/studia`) – samostatný pruh novinek o českých studiích a hrách (Warhorse, Bohemia, Amanita,
   SCS Software, Madfinger…) a českých hrách na Steamu.

## Dobré doplňky
6. **Karta streamera ke sdílení** – obrázek se statistikami (sledující, rekord, hry) pro Instagram/Discord.
7. ✅ **Slevy s historickým minimem** (cenový radar z vlastního měření; IsThereAnyDeal zatím ne) – u novinek o slevách porovnání ceny (např. přes IsThereAnyDeal API).
8. ✅ **Kalendář vydání her** (`/vydani`) – co vychází tento měsíc, se štítkem „v češtině“.
9. ✅ **Esport s českými týmy** (`/esport`, bez „kdo streamuje“) – kdy hrají české týmy a kdo z Česka zápas streamuje.
10. **„Kdo asi bude dnes živě“** – odhad z historie vysílání (u streamerů bez rozvrhu), jasně označený jako odhad.
11. ✅ **Týdenní anketa** (anketa týdne) – nejlepší stream týdne podle návštěvníků (s ochranou proti podvádění, Cloudflare Turnstile).

## Hotovo
- ✅ Oblíbení a upozornění „je živě“, ✅ milníky a rekordy, ✅ týdenní přehled, ✅ graf scény,
  ✅ porovnání, ✅ kategorie a malí streameři, ✅ kalendář z rozvrhů, ✅ události „Teď se děje“,
  ✅ odkazy na sítě (přes admin), ✅ otevřeně AI web.


## Probráno s Michalem 3.–4. 12. 2026 (nerealizováno – NEnabízet znovu stejně, Michal chce nové věci)
**Odlišení / návraty:** denní hádanka „Hádej hru“, odznak/widget „Herní puls“ pro streamery (do popisu kanálu, OBS), karta streamera ke sdílení,
„Kdo bude asi dnes živě“ (odhad), Můj puls (osobní titulka bez účtu), porovnej mě.
**Oživení webu:** ✅ pruh „Právě teď“, ✅ barvy podle hry; zbývá: živé bubliny streamerů, náhled streamu po najetí myší, herní adventní kalendář.
**Inovativní (10):** časostroj české scény (přehrávání večera ze snímků), „Slyš tep“ (scéna jako zvuk), česká scéna jako 3D město
(zkuseno 3.–4. 12., odloženo – `tools/mesto/`), herní počasí (předpověď), herní burza bez peněz, DNA otisk hry, ozvěna patche
(dopad aktualizace na sledovanost), herní seismograf, životopis hry, „Zeptej se dat“ (AI nad předdefinovanými dotazy).
**Velké nové sekce:** Česká herní historie (časová osa), Mapa českých studií, Poběží mi to? (požadavky Steamu vs. sestava),
Hry pro partu, Síň slávy české scény, Průvodce pro rodiče (PEGI). Doporučeno: historie + mapa studií jako sekce „Česká herní scéna“.
**Pro testery:** tlačítko „Nahlásit chybu / nápad“ (mailto, bez zápisů) – čeká na rozhodnutí.


## Probráno 4.–5. 12. 2026 (nerealizováno – NEnabízet znovu stejně)
- **Z dat webu:** „Koupit teď, nebo počkat?“ (verdikt z ceny, výprodejů, Game Passu, češtiny, ProtonDB, patchů), Odkladoměr (historie odkladů vydání),
  Hlídač rozporů ve zprávách (AI porovná, kde se weby liší), Zdraví hry (hráči + patche + scéna), Česká scéna 2026 v číslech (Wrapped).
- **Nová data:** české recenze na Steamu (`language=czech`), česká herní historie z Wikidat.
- **ChatGPT 25 nápadů (5. 12.):** dobré a zatím nevybrané – Databáze slibů/Odkladoměr, Detektor mrtvých her/Zdraví hry, „Co můžeme hrát spolu“
  (průnik Steam knihoven party – jde díky `STEAM_API_KEY`). Nesmysly pro náš web: AI chatbot analytik, globální mapa, herní detektiv (rady na pády her),
  encyklopedie postav, mapa herních světů, predikce budoucnosti, žebříček důvěryhodnosti studií, archiv delistovaných her.
- **Stream / Puls:** hlas Azure TTS, Puls jako maskot i na webu (uvítací karta, prázdné stavy), okno „Puls hraje“ (vlastní minihra v overlay),
  příkazy do chatu přes StreamElements `$(customapi)` (!zdarma, !slevy, !cestina), formát na výšku pro TikTok/Shorts, fotobankové záběry jako pozadí.
- **Limity:** ukládat snímek streamera jen při změně (úspora ~½ zápisů Twitch/Kick).
- ✅ Hotovo 4.–5. 12.: historie hráčů, achievementy, speedrun, esport, začínající streameři, Herní puls TV, navigace A + C.

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

Priorita před novými funkcemi: ověřit opravnou větev přes Wrangler dry-run a lokální E2E, pak teprve další rozdělování app.js po modulech. CSS rozděleno bez změny vzhledu, nejde o naměřené zrychlení. Dlouhodobě sledovat latenci, náklady a čerstvost dat; dokončit hlas Pulse po dodání Azure klíče a přístup adminu po nastavení Cloudflare Access. Viz [audit](AUDIT-2026-12-17.md).
