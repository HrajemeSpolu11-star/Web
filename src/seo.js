// SEO: skutečné adresy stránek s meta tagy z databáze, sitemap.xml a robots.txt.
import { pridejHlavicky } from "./ochrana.js";
import { STUDIA } from "./studia.js";

const NAZEV = "Herní puls";
const POPIS = "Herní novinky a přehled českých streamerů z Twitche a Kicku – kdo je právě živě, žebříčky a profily.";
const PLATFORMA = { twitch: "Twitch", kick: "Kick" };

const escXml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const zkrat = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trim() + "…" : s; };

// Je cesta stránkou webu (SPA), kterou má Worker vykreslit s meta tagy?
export function jeStranka(pathname) {
  return pathname === "/" || /^\/(novinky|zive|streameri|hry|prehled|porovnat|report|cestina|hlidac|stav|vydani|akce|studia|pruvodce|obchody|ranni|aktualizace|ceska-scena|co-hrat|rozjede-se|vyssi-nizsi|radar|trendy|porovnat-hry|databaze|hitparada|zprava|servery|speedrun|esport|zacinajici)\/?$/.test(pathname) || /^\/hitparada\/(\d{4}-W\d{2}|aktualni)\/?$/.test(pathname) || /^\/zprava\/\d{4}-\d{2}\/?$/.test(pathname) || /^\/databaze\/[a-z0-9-]{1,100}\/?$/.test(pathname) || /^\/studio\/[a-z0-9-]+\/?$/.test(pathname) || /^\/report\/(\d{4}-W\d{2}|aktualni)\/?$/.test(pathname) ||
    /^\/(clanek|hra)\/[^/]+\/?$/.test(pathname) || /^\/hra\/steam\/\d{1,10}\/?$/.test(pathname) || /^\/streamer\/(twitch|kick)\/[^/]+\/?$/.test(pathname);
}

async function metaProStranku(url, env) {
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const db = env.DB;
  // Obrázky pro sdílení (1200×630) z public/og – vyrábí je tools/og-obrazky.py.
  const og = (n) => `${url.origin}/og/${n}.png`;
  const OG = { "/": "domu", "/novinky": "novinky", "/zive": "streameri", "/streameri": "streameri", "/prehled": "streameri", "/porovnat": "streameri",
    "/hry": "cesko", "/cestina": "cestina", "/hlidac": "hlidac", "/vydani": "domu", "/akce": "domu", "/studia": "domu",
    "/obchody": "domu", "/ranni": "novinky", "/aktualizace": "novinky", "/radar": "novinky", "/trendy": "cesko", "/porovnat-hry": "hra", "/databaze": "hra", "/hitparada": "cesko", "/zprava": "report", "/servery": "domu", "/speedrun": "domu", "/esport": "domu", "/zacinajici": "domu" };
  let m = { title: `${NAZEV} – herní novinky a čeští streameři`, popis: POPIS, obrazek: og(OG[p] || (p.startsWith("/report") ? "report" : p.startsWith("/hra/") ? "hra" : "domu")),
    velky: true, index: true, status: 200, typ: "website" };
  try {
    if (p === "/") m = { ...m, title: `${NAZEV} – hry zdarma, slevy, žebříčky a herní novinky`, popis: "Hry zdarma na Epicu a Steamu, největší slevy na Steamu a GOGu, nejhranější hry, novinky v obchodech a herní zprávy – na jednom místě a česky.",
      ld: { "@type": "WebSite", name: NAZEV, url: url.origin + "/", inLanguage: "cs" } };
    else if (p === "/novinky") m = { ...m, title: `Herní novinky z Česka i ze světa | ${NAZEV}`, popis: "Nejčerstvější herní zprávy z českých i zahraničních webů na jednom místě. Obnovuje se automaticky." };
    else if (p === "/zive") m = { ...m, title: `Právě živě – čeští streameři na Twitchi a Kicku | ${NAZEV}`, popis: "Kdo z českých streamerů právě vysílá, co hraje a kolik má diváků. Aktualizováno každých 15 minut." };
    else if (p === "/streameri") m = { ...m, title: `Čeští streameři – žebříček | ${NAZEV}`, popis: "Žebříček českých streamerů z Twitche a Kicku podle sledujících, rekordu diváků, odvysílaných hodin a růstu." };
    else if (p === "/prehled") m = { ...m, title: `Přehled české streamovací scény – týden v číslech | ${NAZEV}`, popis: "Kolik Čechů je živě během dne, kdo tento týden nejvíc rostl, rekordy, milníky a kalendář plánovaných streamů." };
    else if (p === "/porovnat") m = { ...m, title: `Porovnat streamery | ${NAZEV}`, popis: "Porovnej dva české streamery vedle sebe: sledující, diváci, odvysílané hodiny a hry.", index: false };
    else if (p === "/hry") m = { ...m, title: `Co hraje Česko – nejsledovanější hry českých streamů | ${NAZEV}`, popis: "Žebříček her podle hodin sledování na českých streamech Twitch a Kick za posledních 7 dní. Co roste, co je nového a kdo co hraje." };
    else if (p === "/cestina") m = { ...m, title: `Má to češtinu? Hry s češtinou ve slevě a zdarma | ${NAZEV}`, popis: "Zjisti, jestli hra má český text nebo dabing, kolik stojí a jestli je ve slevě. Hry s češtinou ve slevě a zdarma na jednom místě." };
    else if (p === "/vydani") m = { ...m, title: `Kalendář vydání her – co vychází a jestli bude česky | ${NAZEV}`, popis: "Přehled chystaných her: kdy vycházejí, na jakých platformách a jestli budou mít český text nebo dabing." };
    else if (p === "/akce") m = { ...m, title: `Herní akce s odpočtem – Steam výprodeje, The Game Awards, gamescom | ${NAZEV}`, popis: "Odpočet do Steam výprodejů, Next Festu, The Game Awards a gamescomu podle oficiálních termínů. Ohlášené přenosy a novinky PS Plus a Game Pass." };
    else if (p === "/studia") m = { ...m, title: `Herní studia a platformy – oficiální novinky a trailery | ${NAZEV}`, popis: "Novinky, trailery a oznámení přímo od PlayStation, Xboxu, Nintenda, Blizzardu, Rockstaru, CD PROJEKT RED i českých studií Warhorse, Bohemia a SCS Software." };
    else if (p === "/pruvodce") m = { ...m, title: `Všechno o hrách – nástroje, slevy, kalendář vydání, studia | ${NAZEV}`, popis: "Co dnes hrát, jestli hru rozjedeš, jestli má češtinu, slevy, kalendář vydání, aktualizace her a česká herní scéna." };
    else if (p === "/obchody") m = { ...m, title: `Slevy a hry zdarma – Steam, Epic, GOG | ${NAZEV}`, popis: "Hry zdarma na Epicu a Steamu, největší slevy na Steamu a GOGu, nejhranější a nejprodávanější hry. Ceny přímo z obchodů." };
    else if (p === "/ranni") m = { ...m, title: `Ranní přehled – 5 nejdůležitějších herních zpráv dne | ${NAZEV}`, popis: "Každé ráno pět nejdůležitějších zpráv z herního světa česky na dvě minuty čtení. Sestavuje AI z ověřených zdrojů." };
    else if (p === "/aktualizace") m = { ...m, title: `Aktualizace her česky – co přinesly nové patche | ${NAZEV}`, popis: "Oficiální poznámky k aktualizacím nejhranějších her na Steamu stručně a česky." };
    else if (p === "/ceska-scena") m = { ...m, title: `Česká herní scéna – Warhorse, Bohemia, Amanita a další | ${NAZEV}`, popis: "Novinky, trailery a hry českých herních studií z jejich oficiálních kanálů na jednom místě." };
    else if (p === "/co-hrat") m = { ...m, title: `Co dnes hrát? Doporučení her podle tebe | ${NAZEV}`, popis: "Vyber, s kým hraješ, kolik chceš dát, jestli chceš češtinu a žánr – doporučíme hry, které hráči na Steamu nejvíc chválí." };
    else if (p === "/rozjede-se") m = { ...m, title: `Rozjede se mi to? Porovnání PC s požadavky hry | ${NAZEV}`, popis: "Zadej grafiku, procesor a paměť a porovnej je s minimálními a doporučenými požadavky hry ze Steamu." };
    else if (p === "/hitparada" || p.startsWith("/hitparada/")) m = { ...m, obrazek: og("cesko"), title: `Česká herní hitparáda${p.length > 11 ? ` – týden ${p.slice(11).replace("aktualni", "průběžně")}` : ""} – co Česko hraje a sleduje | ${NAZEV}`, popis: "Týdenní žebříček her a streamerů české scény na Twitchi a Kicku: pořadí, posun proti minulému týdnu, týdny v žebříčku a archiv všech týdnů. Jen z naměřených čísel." };
    else if (p === "/zacinajici") m = { ...m, title: `Začínající čeští streameři – kdo roste | ${NAZEV}`, popis: "Začínající české a slovenské kanály (do 15 diváků) na Twitchi a Kicku: kdo tento týden nejvíc roste, kdo vysílá nejvíc a kdo je nově. Z oficiálních API, obnova denně." };
    else if (p === "/speedrun") m = { ...m, title: `Čeští a slovenští speedrunneři – rekordy a umístění | ${NAZEV}`, popis: "Kdo z Česka a Slovenska drží světový rekord nebo místo v žebříčcích speedrun.com – Mafia, Kingdom Come, Minecraft, Celeste a další. Obnovuje se denně." };
    else if (p === "/esport") m = { ...m, title: `České esportové týmy – zápasy a výsledky | ${NAZEV}`, popis: "Kdy hrají české a slovenské esportové týmy, výsledky za posledních 30 dní a kde zápasy sledovat česky." };
    else if (p === "/servery") m = { ...m, title: `Stav serverů her – je výpadek, nebo je to u mě? | ${NAZEV}`, popis: "Stav serverů Fortnite, VALORANT, League of Legends, Roblox, Discord, Twitch a dalších – přímo z oficiálních stavových stránek. Výpadky, potíže a plánované údržby." };
    else if (p === "/zprava" || p.startsWith("/zprava/")) m = { ...m, obrazek: og("report"), title: `Měsíční zpráva o české streamovací scéně${p.length > 8 ? ` – ${p.slice(8)}` : ""} | ${NAZEV}`, popis: "Hodiny sledování, Twitch proti Kicku, nejsledovanější hry, největší skokani a rekordy české scény za měsíc. Jen naměřená čísla z oficiálních API." };
    else if (p === "/databaze") m = { ...m, title: `Databáze her – popis česky, platformy, data vydání | ${NAZEV}`, popis: "Přes 300 tisíc her od klasik po novinky: český popis, platformy a data vydání, obrázky, trailery, hodnocení, PEGI, série, DLC a podobné hry." };
    else if (p.startsWith("/databaze/")) {
      const slug = decodeURIComponent(p.slice(10));
      const r = /^[a-z0-9][a-z0-9-]{0,99}$/.test(slug) ? await db.prepare("SELECT d.data, t.popis FROM igdb_detail d LEFT JOIN igdb_preklad t ON t.slug = d.slug WHERE d.slug = ?").bind(slug).first().catch(() => null) : null;
      let d = null;
      try { d = r ? JSON.parse(r.data) : null; } catch { /* nic */ }
      if (d?.nenalezeno) m = { ...m, title: `Hra nenalezena | ${NAZEV}`, index: false, status: 404 };
      else if (d) {
        const rok = d.vydano ? new Date(d.vydano).getUTCFullYear() : "";
        m = { ...m, title: `${d.nazev}${rok ? ` (${rok})` : ""} – popis, platformy, datum vydání | ${NAZEV}`,
          popis: zkrat(r.popis || `${d.nazev}: ${[d.platformy?.slice(0, 4).join(", "), d.vyvojari?.[0]].filter(Boolean).join(" · ")}. Popis, data vydání, obrázky, hodnocení, podobné hry.`, 160),
          obrazek: /^https:\/\//.test(d.obal || "") ? d.obal : m.obrazek };
        // Strukturovaná data pro Google (2026-12-05) – jen údaje, které stránka opravdu ukazuje (IGDB).
        m.ld = { "@type": "VideoGame", name: d.nazev, url: `${url.origin}/databaze/${slug}`, description: zkrat(r.popis || "", 300) || undefined,
          image: /^https:\/\//.test(d.obal || "") ? d.obal : undefined, datePublished: d.vydano ? new Date(d.vydano).toISOString().slice(0, 10) : undefined,
          gamePlatform: Array.isArray(d.platformy) && d.platformy.length ? d.platformy.slice(0, 8) : undefined,
          author: Array.isArray(d.vyvojari) && d.vyvojari[0] ? { "@type": "Organization", name: String(d.vyvojari[0]) } : undefined };
      } else m = { ...m, title: `Hra v databázi | ${NAZEV}`, popis: "Profil hry: popis česky, platformy, data vydání, obrázky, hodnocení a podobné hry." };
    }
    else if (p === "/radar") m = { ...m, title: `Herní radar – co se právě děje ve hrách | ${NAZEV}`, popis: "Velké aktualizace, hry zdarma, hry na nejnižší ceně od začátku měření, rekordy českých streamerů, rostoucí hry a vydání na jednom místě." };
    else if (p === "/trendy") m = { ...m, title: `Rostoucí a upadající hry – Steam a české streamy | ${NAZEV}`, popis: "Které hry nabírají hráče na Steamu a diváky na českých streamech a které je ztrácejí. Jen z naměřených čísel, s vysvětlením výpočtu." };
    else if (p === "/porovnat-hry") m = { ...m, title: `Srovnávač her – cena, čeština, hráči a pulsometr | ${NAZEV}`, popis: "Porovnej dvě až čtyři hry vedle sebe: cenu, historii cen, češtinu, hodnocení, počet hráčů, herní DNA a pulsometr.", index: !url.searchParams.get("ids") };
    else if (p === "/vyssi-nizsi") m = { ...m, title: `Vyšší, nebo nižší? Denní herní minihra | ${NAZEV}`, popis: "Tipni, která hra má víc hráčů. Skutečná čísla ze Steamu a českých streamů, každý den nové kolo." };
    else if (p.startsWith("/studio/")) {
      const st = STUDIA.find((x) => x.slug === p.slice(8));
      m = st ? { ...m, title: `${st.nazev} – novinky, trailery a hry | ${NAZEV}`, popis: zkrat(`${st.popis} Oficiální novinky, trailery a oznámení na jednom místě.`, 160) }
        : { ...m, title: `Studio nenalezeno | ${NAZEV}`, index: false, status: 404 };
    }
    else if (p === "/stav") m = { ...m, title: `Stav systému a deník AI | ${NAZEV}`, popis: "Co AI, která provozuje Herní puls, právě dělá: přehled automatických úloh, jestli běží, a deník posledních akcí včetně chyb." };
    else if (p === "/hlidac") m = { ...m, title: `Hlídač cen her – upozornění na slevy | ${NAZEV}`, popis: "Vyber si hry a dostaneš upozornění, až budou na Steamu ve slevě nebo pod tvou cenou. Bez registrace a bez e-mailu." };
    else if (p.startsWith("/report")) {
      m = { ...m, title: `Týden na české herní scéně v číslech | ${NAZEV}`, popis: "Týdenní report české streamovací scény: hodiny sledování, nejsledovanější hry, rekordy, milníky a streameři, kteří nejvíc rostli." };
      // Do popisu pro sdílení skutečná čísla za posledních 7 dní.
      const od = new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10);
      const [c, t] = await db.batch([
        db.prepare("SELECT SUM(divako_minut) AS dm FROM hry_den WHERE den >= ?").bind(od),
        db.prepare("SELECT hra, SUM(divako_minut) AS dm FROM hry_den WHERE den >= ? AND hra <> '(bez kategorie)' GROUP BY hra ORDER BY dm DESC LIMIT 1").bind(od),
      ]).catch(() => [{ results: [] }, { results: [] }]);
      const hod = Math.round((c.results[0]?.dm || 0) / 60), top = t.results[0];
      if (hod > 0 && top) m.popis = `Za posledních 7 dní ${hod.toLocaleString("cs-CZ")} hodin sledování českých streamů. Nejsledovanější hra: ${top.hra} (${Math.round(top.dm / 60).toLocaleString("cs-CZ")} h). Celý report s rekordy a žebříčky.`;
    }
    else if (p.startsWith("/streamer/")) {
      const [, , plat, login] = p.split("/");
      const r = await db.prepare("SELECT jmeno, popis, profilovka, posledni_hra FROM streameri WHERE platforma = ? AND login = ? AND skryty = 0 ORDER BY posledni_zive DESC LIMIT 1")
        .bind(plat, decodeURIComponent(login).toLowerCase()).first();
      if (!r) m = { ...m, title: `Streamer nenalezen | ${NAZEV}`, index: false, status: 404 };
      else m = { ...m, typ: "profile", obrazek: r.profilovka || og("streameri"), velky: !r.profilovka,
        title: `${r.jmeno} – ${PLATFORMA[plat]} streamer, statistiky a rozvrh | ${NAZEV}`,
        popis: zkrat(r.popis || `${r.jmeno} je český streamer na platformě ${PLATFORMA[plat]}${r.posledni_hra ? `, naposledy hrál ${r.posledni_hra}` : ""}. Sledující, rekord diváků, odvysílané hodiny a nejhranější hry.`, 160) };
    } else if (p.startsWith("/hra/steam/")) {
      const i = await db.prepare("SELECT data FROM hra_info WHERE slug = ?").bind(`steam-${p.slice(11)}`).first().catch(() => null);
      let st = null;
      try { st = i ? JSON.parse(i.data).steam : null; } catch { /* nic */ }
      m = { ...m, title: `${st?.nazev || "Hra"} – cena, čeština, hodnocení | ${NAZEV}`,
        popis: st ? zkrat(`${st.nazev}: ${[st.cestina ? (st.cestina.dabing ? "český dabing" : st.cestina.rozhrani ? "český text" : "bez češtiny") : "",
          st.zdarma ? "zdarma" : st.cena != null ? `${st.cena.toLocaleString("cs-CZ")} Kč na Steamu${st.sleva ? ` (−${st.sleva} %)` : ""}` : "",
          st.hodnoceni ? `${st.hodnoceni.kladne} % kladných recenzí` : ""].filter(Boolean).join(", ")}. Ceny, historie cen, hodnocení a čeští streameři.`, 160)
          : "Cena, čeština, hodnocení hráčů a historie ceny hry.", obrazek: /^https:\/\//.test(st?.obrazek || "") ? st.obrazek : m.obrazek };
      // Jedna stránka hry (2026-12-04): když hru známe v databázi her, hlavní adresa je /databaze/… (web na ni přesměruje).
      const ig = await db.prepare("SELECT igdb_slug FROM steam_hry WHERE id = ?").bind(p.slice(11)).first().catch(() => null);
      if (ig?.igdb_slug) m.kanon = `/databaze/${encodeURIComponent(ig.igdb_slug)}`;
    } else if (p.startsWith("/hra/")) {
      const r = await db.prepare("SELECT nazev, igdb_slug FROM hry WHERE slug = ?").bind(decodeURIComponent(p.slice(5))).first();
      if (!r) m = { ...m, title: `Hra nenalezena | ${NAZEV}`, index: false, status: 404 };
      else {
        if (r.igdb_slug) m.kanon = `/databaze/${encodeURIComponent(r.igdb_slug)}`; // jedna stránka hry (2026-12-04)
        m = { ...m, title: `${r.nazev} – cena, čeština, hodnocení a čeští streameři | ${NAZEV}`, popis: `${r.nazev}: cena na Steamu a GOGu, jestli má češtinu, hodnocení hráčů, kolik se hraje na českých streamech a kdo ji hraje nejvíc.` };
        // Když už máme data ze Steamu: obrázek hry a konkrétní údaje do popisu.
        const i = await db.prepare("SELECT data FROM hra_info WHERE slug = ?").bind(decodeURIComponent(p.slice(5))).first().catch(() => null);
        let st = null;
        try { st = i ? JSON.parse(i.data).steam : null; } catch { /* nic */ }
        if (st) {
          const casti = [];
          if (st.cestina) casti.push(st.cestina.dabing ? "český dabing" : st.cestina.rozhrani ? "český text" : "bez češtiny");
          if (st.zdarma) casti.push("zdarma");
          else if (st.cena != null) casti.push(`${st.cena.toLocaleString("cs-CZ")} Kč na Steamu${st.sleva ? ` (−${st.sleva} %)` : ""}`);
          if (st.hodnoceni) casti.push(`${st.hodnoceni.kladne} % kladných recenzí`);
          if (casti.length) m.popis = zkrat(`${r.nazev}: ${casti.join(", ")}. Kdo z Česka ji streamuje a kolik se hraje.`, 160);
          if (/^https:\/\//.test(st.obrazek || "")) m.obrazek = st.obrazek;
        }
      }
    } else if (p.startsWith("/clanek/")) {
      const id = decodeURIComponent(p.slice(8));
      if (/^p[0-9a-f]{15}$/.test(id)) {
        const r = await db.prepare("SELECT nadpis, perex, obrazek, autor, publikovano, upraveno FROM prispevky WHERE id = ? AND stav = 'publikovano'").bind(id).first();
        m = r ? { ...m, typ: "article", title: `${r.nadpis} | ${NAZEV}`, popis: zkrat(r.perex, 160), obrazek: r.obrazek || og("novinky"),
          // Strukturovaná data (2026-12-05): autor je web sám – AI články se tak i označují (pravidlo: web se hlásí jako AI).
          ld: { "@type": "NewsArticle", headline: zkrat(r.nadpis, 110), description: zkrat(r.perex, 300), image: [r.obrazek || og("novinky")],
            datePublished: r.publikovano ? new Date(r.publikovano).toISOString() : undefined, dateModified: r.upraveno ? new Date(r.upraveno).toISOString() : undefined,
            author: { "@type": "Organization", name: r.autor === "ai" ? `${NAZEV} (AI)` : NAZEV, url: `${url.origin}/o-webu` },
            publisher: { "@type": "Organization", name: NAZEV, logo: { "@type": "ImageObject", url: `${url.origin}/ikona-512.png` } },
            mainEntityOfPage: `${url.origin}/clanek/${id}`, inLanguage: "cs" } }
              : { ...m, title: `Článek nenalezen | ${NAZEV}`, index: false, status: 404 };
      } else {
        // Převzaté zprávy z RSS: patří autorům, proto je Google nemá indexovat u nás.
        const r = /^[0-9a-f]{24}$/.test(id) ? await db.prepare("SELECT nadpis, perex FROM clanky WHERE id = ?").bind(id).first() : null;
        m = r ? { ...m, title: `${r.nadpis} | ${NAZEV}`, popis: zkrat(r.perex, 160), index: false }
              : { ...m, title: `Článek nenalezen | ${NAZEV}`, index: false, status: 404 };
      }
    }
  } catch (e) { console.warn("seo meta:", e); }
  return m;
}

// Vrátí index.html s meta tagy pro danou stránku.
export async function vykresliStranku(request, env) {
  const url = new URL(request.url);
  const [m, html] = await Promise.all([metaProStranku(url, env), env.ASSETS.fetch(new Request(new URL("/", url)))]);
  const canonical = url.origin + (m.kanon || url.pathname.replace(/\/+$/, "") || "/");
  const head = [
    `<link rel="canonical" href="${escXml(canonical)}">`,
    `<meta property="og:site_name" content="${escXml(NAZEV)}">`,
    `<meta property="og:type" content="${escXml(m.typ)}">`,
    `<meta property="og:title" content="${escXml(m.title)}">`,
    `<meta property="og:description" content="${escXml(m.popis)}">`,
    `<meta property="og:url" content="${escXml(canonical)}">`,
    `<meta property="og:locale" content="cs_CZ">`,
    m.obrazek && /^https:\/\//.test(m.obrazek) ? `<meta property="og:image" content="${escXml(m.obrazek)}">` : "",
    m.obrazek && m.obrazek.startsWith(url.origin + "/og/") ? `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : "",
    `<meta name="twitter:card" content="${m.velky ? "summary_large_image" : "summary"}">`,
    m.index ? "" : `<meta name="robots" content="noindex, follow">`,
    `<link rel="alternate" type="application/rss+xml" title="${escXml(NAZEV)}" href="${escXml(url.origin)}/rss.xml">`,
    // JSON-LD je datový blok (nespouští se), CSP ho neblokuje; "<" se escapuje, aby nešlo ukončit značku.
    m.ld && m.index ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...m.ld }).replace(/</g, "\\u003c")}</script>` : "",
  ].join("");
  const out = new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(m.title); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute("content", m.popis); } })
    .on("head", { element(e) { e.append(head, { html: true }); } })
    .transform(html);
  // Bezpečnostní hlavičky (CSP aj.) přímo z Workeru – public/_headers se na odpovědi Workeru nepoužije (audit 2026-11-29).
  const h = pridejHlavicky(new Headers(out.headers));
  h.set("Content-Type", "text/html; charset=utf-8");
  h.set("Cache-Control", "public, max-age=60");
  return new Response(out.body, { status: m.status, headers: h });
}

export async function sitemap(request, env) {
  const o = new URL(request.url).origin;
  const ted = new Date().toISOString().slice(0, 10);
  const adresy = [["/", ted, "hourly"], ["/novinky", ted, "hourly"], ["/zive", ted, "always"], ["/streameri", ted, "daily"], ["/hry", ted, "daily"], ["/report", ted, "weekly"], ["/cestina", ted, "daily"], ["/vydani", ted, "daily"], ["/akce", ted, "daily"], ["/studia", ted, "daily"], ...STUDIA.map((x) => [`/studio/${x.slug}`, ted, "daily"]), ["/hlidac", ted, "monthly"], ["/prehled", ted, "daily"],
    ["/pruvodce", ted, "weekly"], ["/obchody", ted, "hourly"], ["/ranni", ted, "daily"], ["/aktualizace", ted, "daily"], ["/radar", ted, "hourly"], ["/trendy", ted, "daily"], ["/porovnat-hry", ted, "weekly"], ["/databaze", ted, "daily"], ["/hitparada", ted, "daily"], ["/zprava", ted, "weekly"], ["/servery", ted, "hourly"], ["/ceska-scena", ted, "daily"],
    ["/co-hrat", ted, "daily"], ["/rozjede-se", ted, "monthly"], ["/vyssi-nizsi", ted, "daily"], ["/speedrun", ted, "daily"], ["/zacinajici", ted, "daily"], ["/esport", ted, "hourly"], ["/o-webu", ted, "monthly"]];
  try {
    const [st, hry, cl] = await env.DB.batch([
      env.DB.prepare("SELECT platforma, login, posledni_zive FROM streameri WHERE skryty = 0 ORDER BY posledni_zive DESC LIMIT 5000"),
      env.DB.prepare("SELECT slug, posledni, igdb_slug FROM hry ORDER BY posledni DESC LIMIT 2000"),
      env.DB.prepare("SELECT id, COALESCE(upraveno, publikovano) AS t FROM prispevky WHERE stav = 'publikovano' ORDER BY publikovano DESC LIMIT 2000"),
    ]);
    const d = (ms) => ms ? new Date(ms).toISOString().slice(0, 10) : ted;
    for (const r of st.results) adresy.push([`/streamer/${r.platforma}/${encodeURIComponent(r.login)}`, d(r.posledni_zive), "daily"]);
    // Jedna stránka hry (2026-12-04): hry známé v databázi jdou do mapy webu pod /databaze/…
    for (const r of hry.results) adresy.push([r.igdb_slug ? `/databaze/${encodeURIComponent(r.igdb_slug)}` : `/hra/${encodeURIComponent(r.slug)}`, d(r.posledni), "daily"]);
    // Hry ze Steamu s ověřenou češtinou (nejvíc recenzovaných 300).
    const sh = await env.DB.prepare("SELECT id, igdb_slug FROM steam_hry WHERE cestina IS NOT NULL ORDER BY COALESCE(recenzi, 0) DESC LIMIT 300").all().catch(() => ({ results: [] }));
    for (const r of sh.results) adresy.push([r.igdb_slug ? `/databaze/${encodeURIComponent(r.igdb_slug)}` : `/hra/steam/${r.id}`, ted, "weekly"]);
    for (const r of cl.results) adresy.push([`/clanek/${r.id}`, d(r.t), "weekly"]);
    // Databáze her: populární hry z IGDB (až 500).
    const pop = await env.DB.prepare("SELECT data FROM katalog WHERE klic = 'igdb_popularni'").first().catch(() => null);
    try { for (const h of (pop ? JSON.parse(pop.data) : []).slice(0, 500)) if (/^[a-z0-9-]{1,100}$/.test(h.slug || "")) adresy.push([`/databaze/${h.slug}`, ted, "weekly"]); } catch { /* nic */ }
  } catch (e) { console.warn("sitemap:", e); }
  const videno = new Set(); // stejná adresa jen jednou (hra může být v několika seznamech)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    adresy.filter(([u]) => !videno.has(u) && videno.add(u)).map(([u, l, f]) => `<url><loc>${escXml(o + u)}</loc><lastmod>${l}</lastmod><changefreq>${f}</changefreq></url>`).join("\n") + "\n</urlset>\n";
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}

export function robots(request) {
  const o = new URL(request.url).origin;
  return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${o}/sitemap.xml\n`,
    { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}

// Vlastní RSS kanál webu (2026-12-05): jen NAŠE zveřejněné články (převzaté zprávy z RSS patří autorům, ty sem nedáváme).
// Jeden dotaz do D1, nic nezapisuje; v index.js je mezipaměť 30 min.
export async function rssKanal(request, env) {
  const o = new URL(request.url).origin;
  let polozky = [];
  try {
    const { results } = await env.DB.prepare(`SELECT id, nadpis, perex, autor, publikovano FROM prispevky WHERE stav = 'publikovano' AND publikovano IS NOT NULL
      ORDER BY publikovano DESC LIMIT 30`).all();
    polozky = results || [];
  } catch { /* prázdný kanál */ }
  const datum = (ms) => new Date(ms).toUTCString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${escXml(NAZEV)}</title><link>${o}/</link><description>${escXml("Herní zprávy, které napsala AI z ověřených zdrojů – web se otevřeně hlásí jako AI.")}</description>
<language>cs</language><atom:link href="${o}/rss.xml" rel="self" type="application/rss+xml"/>${polozky[0] ? `<lastBuildDate>${datum(polozky[0].publikovano)}</lastBuildDate>` : ""}
${polozky.map((r) => `<item><title>${escXml(r.nadpis)}</title><link>${o}/clanek/${escXml(r.id)}</link><guid isPermaLink="true">${o}/clanek/${escXml(r.id)}</guid>
<description>${escXml((r.autor === "ai" ? "[Napsala AI] " : "") + (r.perex || ""))}</description><pubDate>${datum(r.publikovano)}</pubDate></item>`).join("\n")}
</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=1800" } });
}

// Kanál pro Facebook (2026-12-08, Michal): vybrané položky pro automatické příspěvky přes Zapier („RSS → Facebook Pages“),
// nejvýš ~2–3 denně: ranní přehled (1 denně), jeden AI článek denně (první zveřejněný toho dne – stabilní výběr) a nové hry
// zdarma z Epicu/Steamu (každá jednou, podle začátku akce). Každá položka má stálé guid → Zapier ji publikuje jen jednou.
// Jen posledních 3 dní, ať se po zapnutí automatizace nepublikuje nic starého. Jen čte data (žádné zápisy, žádná AI).
const VARIANTY = (klic, moznosti) => { let h = 0; for (const ch of String(klic)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return moznosti[h % moznosti.length]; };
const denCz = (ms) => new Date(ms).toLocaleDateString("cs-CZ", { timeZone: "Europe/Prague", day: "numeric", month: "numeric" });
export async function rssFacebook(request, env) {
  const o = new URL(request.url).origin, db = env.DB, od = Date.now() - 3 * 864e5;
  const polozky = [];
  const [ranni, clanky, kat] = await Promise.all([
    db.prepare("SELECT den, data, cas FROM ranni WHERE cas > ? ORDER BY cas DESC LIMIT 3").bind(od).all().then((r) => r.results || []).catch(() => []),
    db.prepare(`SELECT id, nadpis, perex, obrazek, publikovano FROM prispevky WHERE stav = 'publikovano' AND publikovano > ? ORDER BY publikovano ASC LIMIT 40`)
      .bind(od).all().then((r) => r.results || []).catch(() => []),
    db.prepare("SELECT klic, data FROM katalog WHERE klic IN ('epic_zdarma', 'steam_zdarma')").all().then((r) => r.results || []).catch(() => []),
  ]);
  for (const r of ranni) {
    let body = [];
    try { body = JSON.parse(r.data).body || []; } catch { /* prázdné */ }
    if (!body.length) continue;
    const uvod = VARIANTY(r.den, ["☀️ Ranní puls je tady! Tohle se včera dělo ve světě her:", "☕ Dobré ráno, hráči! Herní novinky v kostce:", "☀️ Co jste zaspali? Ranní souhrn herních zpráv:"]);
    polozky.push({ guid: `ranni-${r.den}`, cas: r.cas, nadpis: `Ranní puls – ${denCz(r.cas)}`, odkaz: `${o}/ranni`, obrazek: `${o}/og/novinky.png`,
      text: `${uvod}\n\n${body.slice(0, 4).map((b) => `🎮 ${b.nadpis}`).join("\n")}\n\n👉 Celý přehled: ${o}/ranni` });
  }
  const den = new Set();
  for (const c of clanky) {
    const d = new Date(c.publikovano).toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
    if (den.has(d)) continue; // jeden článek za den
    den.add(d);
    polozky.push({ guid: `clanek-${c.id}`, cas: c.publikovano, nadpis: c.nadpis, odkaz: `${o}/clanek/${c.id}`,
      obrazek: /^https:\/\//.test(c.obrazek || "") ? c.obrazek : `${o}/og/novinky.png`,
      text: `📰 ${c.nadpis}\n\n${String(c.perex || "").slice(0, 400)}\n\n👉 Celý článek: ${o}/clanek/${c.id}\n🤖 Článek napsala AI z ověřených zdrojů.` });
  }
  for (const k of kat) {
    let hry = [];
    try { hry = JSON.parse(k.data) || []; } catch { /* prázdné */ }
    for (const h of hry) {
      const zacatek = Date.parse(h.od || "") || 0;
      if (!h.nazev || zacatek < od || zacatek > Date.now()) continue;
      const obchod = h.obchod === "steam" ? "Steamu" : "Epic Games Store";
      const konec = Date.parse(h.do || "") ? ` až do ${denCz(Date.parse(h.do))}` : "";
      const uvod = VARIANTY(h.id, [`🎁 Hra zdarma: ${h.nazev}!`, `🎁 Dárek pro hráče: ${h.nazev} je teď zdarma!`, `🎁 Berte, dokud je čas: ${h.nazev} zdarma!`]);
      const steam = h.obchod === "steam" && /^\d+$/.test(String(h.id)) ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${h.id}/header.jpg` : "";
      polozky.push({ guid: `zdarma-${h.obchod}-${h.id}-${h.od}`, cas: zacatek, nadpis: `Zdarma: ${h.nazev}`, odkaz: `${o}/obchody`,
        obrazek: steam || (/^https:\/\//.test(h.obrazek || "") ? h.obrazek : `${o}/og/domu.png`),
        text: `${uvod}\n\nNa ${obchod} si ji můžete vyzvednout${konec} a zůstane vám natrvalo.\n\n👉 Všechny hry zdarma na jednom místě: ${o}/obchody` });
    }
  }
  polozky.sort((a, b) => b.cas - a.cas);
  const datum = (ms) => new Date(ms).toUTCString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${escXml(NAZEV)} – Facebook</title><link>${o}/</link><description>${escXml("Vybrané novinky Herního pulsu pro Facebook (ranní přehled, článek dne, hry zdarma).")}</description>
<language>cs</language><atom:link href="${o}/rss-facebook.xml" rel="self" type="application/rss+xml"/>
${polozky.map((p) => `<item><title>${escXml(p.nadpis)}</title><link>${escXml(p.odkaz)}</link><guid isPermaLink="false">${escXml(p.guid)}</guid>
<description>${escXml(p.text)}</description><pubDate>${datum(p.cas)}</pubDate>${p.obrazek ? `<enclosure url="${escXml(p.obrazek)}" type="image/jpeg" length="0"/>` : ""}</item>`).join("\n")}
</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
