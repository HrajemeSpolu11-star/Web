// Kalendář herních akcí s odpočtem. Termíny jsou jen oficiálně potvrzené (zdroj u každé akce).
// Až pořadatel ohlásí další termíny, přidej je sem – staré akce se po skončení samy skryjí.
// Ohlášené přenosy (State of Play, Nintendo Direct…) a novinky předplatného se berou z oficiálních
// kanálů platforem (src/studia.js), hra zdarma na Epicu z katalogu.
import { zpravyPlatforem } from "./studia.js";
import { obnovNahledy, nactiNahledy } from "./nahled.js";
import { prenosyJakoAkce } from "./oficialni.js";
import { ODKAZY } from "./servery.js";

// Obrázky akcí: z náhledu oficiálního webu (og:image). Obnovuje Cron katalogu.
export const obnovObrazkyAkci = (db) => obnovNahledy(db, AKCE.map((a) => a.web), 4);

// Časy v UTC. Steam začíná a končí v 10:00 tichomořského času (PST = 18:00 UTC, PDT = 17:00 UTC).
// Kontrola 4. 12. 2026: odkazy „Oficiální web“ vedou na stránku akce (ne na titulku obchodu), u každé akce `overit` = text,
// který musí být na stránce zdroje (datum). Cron jednou denně ověří zdroje (overAkce) – zrušení nebo změnu termínu ukáže sám.
const STEAM_AKCE = "https://store.steampowered.com/specials", STEAM_NEXTFEST = "https://store.steampowered.com/sale/nextfest";
const STEAM_TERMINY = "https://partner.steamgames.com/doc/marketing/upcoming_events";
export const AKCE = [
  { id: "tga-2026", nazev: "The Game Awards 2026", typ: "prenos", od: "2026-12-11T00:30:00Z", do: "2026-12-11T04:00:00Z",
    misto: "Peacock Theater, Los Angeles, živě online", popis: "Ceny za hry roku a světové premiéry trailerů.", zdroj: "https://thegameawards.com/news/tga-returns-december-10-2026",
    web: "https://thegameawards.com/", overit: "December 10" },
  { id: "steam-winter-2026", nazev: "Steam zimní výprodej 2026", typ: "vyprodej", od: "2026-12-17T18:00:00Z", do: "2027-01-04T18:00:00Z",
    popis: "Největší výprodej roku na Steamu a hlasování Steam Awards.", zdroj: STEAM_TERMINY, web: STEAM_AKCE, overit: "December 17, 2026" },
  // Zrušeno Valvem 30. 11. 2026 (Steamworks: „Steam Next Fest: February 2027 - CANCELLED“). Ponecháno do původního termínu s označením.
  { id: "steam-nextfest-2027-02", nazev: "Steam Next Fest (únor 2027)", typ: "festival", od: "2027-02-22T18:00:00Z", do: "2027-03-01T18:00:00Z",
    popis: "Týden dem chystaných her zdarma.", zdroj: "https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/feb_2027", web: STEAM_NEXTFEST,
    zruseno: "Valve tenhle Next Fest 30. 11. 2026 zrušil (prý kvůli zahlcení kontroly her). Náhrada není, další bude v červnu 2027." },
  { id: "steam-spring-2027", nazev: "Steam jarní výprodej 2027", typ: "vyprodej", od: "2027-03-18T17:00:00Z", do: "2027-03-25T17:00:00Z",
    popis: "Sezónní výprodej na Steamu.", zdroj: STEAM_TERMINY, web: STEAM_AKCE, overit: "March 18, 2027" },
  { id: "steam-nextfest-2027-06", nazev: "Steam Next Fest (červen 2027)", typ: "festival", od: "2027-06-14T17:00:00Z", do: "2027-06-21T17:00:00Z",
    popis: "Týden dem chystaných her zdarma.", zdroj: STEAM_TERMINY, web: STEAM_NEXTFEST, overit: "June 14" },
  { id: "steam-summer-2027", nazev: "Steam letní výprodej 2027", typ: "vyprodej", od: "2027-06-24T17:00:00Z", do: "2027-07-08T17:00:00Z",
    popis: "Velký letní výprodej na Steamu.", zdroj: STEAM_TERMINY, web: STEAM_AKCE, overit: "June 24, 2027" },
  { id: "gamescom-onl-2027", nazev: "gamescom Opening Night Live 2027", typ: "prenos", od: "2027-08-24T00:00:00+02:00", celodenni: true,
    misto: "LANXESS arena, Kolín nad Rýnem, živě online", popis: "Úvodní přenos veletrhu plný oznámení a trailerů.",
    zdroj: "https://www.invenglobal.com/articles/29059/gamescom-onl-2027-to-take-place-at-lanxess-arena-on-august-24th-with-room-for-over-10000-fans", web: "https://www.gamescom.global/", overit: "August 24" },
  { id: "gamescom-2027", nazev: "gamescom 2027", typ: "vystava", od: "2027-08-25T00:00:00+02:00", do: "2027-08-30T00:00:00+02:00", celodenni: true,
    misto: "Kolín nad Rýnem", popis: "Největší herní veletrh na světě (celý program 23.–29. 8., výstaviště pro veřejnost od 25. 8.).",
    zdroj: "https://insider-gaming.com/gamescom-2027-dates-revealed-for-august-23-29/", web: "https://www.gamescom.global/", overit: "August 23" },
];

// ---------- Denní ověření pevných akcí (2026-12-04) ----------
// Pro každou budoucí akci: 1) stránka zdroje musí odpovědět a obsahovat `overit` (datum), 2) když zdroj (nebo jeho titulek) hlásí
// zrušení/odložení, akce dostane varování, 3) odkaz „Oficiální web“ musí odpovědět (HTTP < 400). Výsledek = 1 řádek
// nastaveni.akce_overeni. Nic se nemaže ani nepřepisuje samo – web jen ukáže upozornění a deník ho nahlásí správci.
const UA = "HerniPulsBot/0.1 (+https://github.com/HrajemeSpolu11-star/Web)";
const ZRUSENI = /\b(cancel+ed|postponed|called off|zrušen[oa]?|odložen[oa]?)\b/i;
export async function overAkce(env) {
  const ted = Date.now(), stranky = new Map(), vysledek = {}, problemy = [];
  const stahni = async (url) => {
    if (!stranky.has(url)) stranky.set(url, (async () => {
      try {
        const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(12000) });
        const t = r.ok ? (await r.text()).slice(0, 600000) : "";
        return { kod: r.status, text: t, titulek: (/<title[^>]*>([^<]*)/i.exec(t) || [])[1] || "" };
      } catch (e) { return { kod: 0, text: "", titulek: "", chyba: String(e?.message || e).slice(0, 60) }; }
    })());
    return stranky.get(url);
  };
  for (const a of AKCE.filter((x) => Date.parse(x.do || x.od) > ted && !x.zruseno)) {
    const z = await stahni(a.zdroj), w = await stahni(a.web), v = { cas: ted };
    if (!z.kod || z.kod >= 400) v.zdroj = `zdroj nedostupný (${z.kod || z.chyba})`;
    else {
      if (ZRUSENI.test(z.titulek)) v.zruseni = `zdroj hlásí zrušení: „${z.titulek.slice(0, 120)}“`;
      if (a.overit && !z.text.includes(a.overit)) v.termin = `na stránce zdroje už není „${a.overit}“ – termín se mohl změnit`;
    }
    if (!w.kod || w.kod >= 400) v.web = `oficiální web nedostupný (${w.kod || w.chyba})`;
    vysledek[a.id] = v;
    for (const k of ["zruseni", "termin", "zdroj", "web"]) if (v[k]) problemy.push(`${a.nazev}: ${v[k]}`);
  }
  // Odkazy na stavové stránky (Stav serverů → „Bez automatické kontroly“): jen do deníku pro správce, návštěvníkům se nic nemění
  // (některé weby roboty blokují – 403 nemusí znamenat nefunkční odkaz).
  for (const [nazev, url] of ODKAZY) {
    const o = await stahni(url);
    if (!o.kod || o.kod >= 400) problemy.push(`odkaz „${nazev}“ (Stav serverů): HTTP ${o.kod || o.chyba}`);
  }
  await env.DB.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('akce_overeni', ?, NULL)
    ON CONFLICT(klic) DO UPDATE SET hodnota = excluded.hodnota`).bind(JSON.stringify(vysledek)).run();
  return { akci: Object.keys(vysledek).length, problemy };
}


export async function apiAkce(env) {
  const db = env.DB;
  const ted = Date.now();
  const nahledy = await nactiNahledy(db, AKCE.map((a) => a.web)).catch(() => new Map());
  // Pevné akce + jednorázové přenosy z oficiálních rozvrhů na Twitchi (PlayStation, Xbox, Nintendo…). Přenos, který už v pevném
  // seznamu je (začíná do 3 h od něj), se nepřidává podruhé.
  let overeni = {};
  try { overeni = JSON.parse((await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'akce_overeni'").first())?.hodnota || "{}"); } catch { /* ještě neověřeno */ }
  const pevne = AKCE.filter((a) => Date.parse(a.do || a.od) + (a.do ? 0 : 86400e3) > ted).map((a) => {
    const v = overeni[a.id] || {};
    const varovani = v.zruseni || v.termin || v.zdroj ? "Termín se nám teď nepodařilo ověřit u zdroje – mohl se změnit. Ověř si ho na oficiálním webu." : "";
    return { ...a, overit: undefined, varovani };
  });
  const tw = (await prenosyJakoAkce(env).catch(() => [])).filter((p) => Date.parse(p.do || p.od) + (p.do ? 0 : 3 * 3600e3) > ted
    && !pevne.some((a) => a.typ === "prenos" && Math.abs(Date.parse(a.od) - Date.parse(p.od)) < 3 * 3600e3));
  const akce = [...pevne, ...tw]
    .map((a) => ({ ...a, bezi: Date.parse(a.od) <= ted, obrazek: nahledy.get(a.web)?.obrazek || "" }))
    .sort((a, b) => Date.parse(a.od) - Date.parse(b.od));
  const [prenosy, predplatne] = await Promise.all([
    zpravyPlatforem(db, /state of play|nintendo direct|games showcase|xbox showcase|partner preview|developer direct/i, 6).catch(() => []),
    zpravyPlatforem(db, /playstation plus|ps plus|game pass/i, 8).catch(() => []),
  ]);
  let epic = null;
  try {
    const r = await db.prepare("SELECT data FROM katalog WHERE klic = 'epic_brzy'").first();
    const h = r ? JSON.parse(r.data)[0] : null;
    if (h?.od && Date.parse(h.od) > ted) epic = { nazev: h.nazev, od: h.od, url: h.url, obrazek: h.obrazek };
  } catch { /* katalog ještě není */ }
  return { akce, prenosy, predplatne, epic, cas: new Date(ted).toISOString() };
}
