// Herní puls TV – overlay pro OBS (2026-12-04). Jen čte veřejná data webu (/api/...), nic nezapisuje.
// Bloky se střídají: zprávy dne → zdarma → slevy → vychází → aktualizace → esport. Puls u každé karty „mluví“ (bublina).
// Režie (2026-12-05): každých 15 s si čte /api/tv (pauza, skryté položky, vypnuté bloky, schvalování, „Puls řekne“, pruh,
// připnutí, další blok) a každé 2 min hlídá mimořádné věci (nová hra zdarma, výpadek serveru, nový článek webu) – ty pustí hned.
// Stav fronty vystavuje jako window.HP_TV pro náhled v adminu (stejný web, jen čtení).
// Text z API se vkládá jen přes textContent (žádné innerHTML), obrázky jen https.
(() => {
  "use strict";
  // Provozní log (2026-12-07): chyby v prohlížeči se pošlou na server (max 3 za načtení stránky, bez opakování stejné).
  // Jen chyby z vlastních skriptů webu – rozšíření prohlížeče a cizí skripty („Script error.“) se ignorují.
  {
    const poslane = new Set();
    const nahlas = (zprava, soubor, radek) => {
      zprava = String(zprava || "").slice(0, 200);
      if (!zprava || poslane.has(zprava) || poslane.size >= 3 || /^Script error|ResizeObserver loop/i.test(zprava)) return;
      if (soubor && !String(soubor).startsWith(location.origin)) return;
      poslane.add(zprava);
      try {
        fetch("/api/chyba-prohlizece", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ zprava, soubor: soubor || "", radek: radek || 0, stranka: location.pathname }) }).catch(() => {});
      } catch { /* hlášení nesmí nic rozbít */ }
    };
    window.addEventListener("error", (ev) => { if (ev.error || ev.message) nahlas(ev.message, ev.filename, ev.lineno); });
    window.addEventListener("unhandledrejection", (ev) => {
      const d = ev.reason;
      if (d instanceof Error && /^(AbortError|TypeError: (Failed to fetch|NetworkError|Load failed))/.test(`${d.name}: ${d.message}`)) return; // výpadek sítě není chyba webu
      nahlas(d instanceof Error ? `${d.name}: ${d.message}` : `Nezachycená chyba: ${String(d).slice(0, 120)}`, "", 0);
    });
  }
  const $ = (id) => document.getElementById(id);
  const https = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");
  const params = new URLSearchParams(location.search);
  if (params.get("pruhledne") === "1") document.body.classList.add("pruhledne");
  if (params.get("lehke") === "1") document.body.classList.add("lehke"); // úsporný režim pro stream (tv.css)
  const KARTA_MS = Math.max(6, Math.min(30, Number(params.get("karta")) || 12)) * 1000;

  // Plátno 1920×1080 se zmenší/zvětší na velikost okna (OBS i prohlížeč).
  const platno = $("platno");
  const meritko = () => { const s = Math.min(innerWidth / 1920, innerHeight / 1080); platno.style.transform = `translate(${(innerWidth - 1920 * s) / 2}px, ${(innerHeight - 1080 * s) / 2}px) scale(${s})`; }; // vycentrovat (okno prohlížeče nemá 16:9)
  addEventListener("resize", meritko); meritko();

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  // Obrázek s náhradami: zkouší adresy postupně (např. velký obrázek ze Steamu → obrázek z dat webu), když nic, zmizí.
  const obr = (urls, cls, nahrada) => {
    const seznam = (Array.isArray(urls) ? urls : [urls]).map(https).filter(Boolean);
    if (!seznam.length) return nahrada ? nahrada() : el("div", cls ? `${cls} fk-bez` : "bez", "");
    const i = el("img", cls); i.alt = ""; i.referrerPolicy = "no-referrer"; let n = 0;
    const dalsi = () => { if (n < seznam.length) i.src = seznam[n++]; else if (nahrada) i.replaceWith(nahrada()); else i.remove(); };
    i.addEventListener("error", dalsi); dalsi(); return i;
  };
  // Obrázky her ze Steamu podle čísla hry: velký širokoúhlý (pozadí karty) a svislý obal (fronta).
  const steamId = (x) => (/^\d{1,10}$/.test(String(x || "")) ? String(x) : (/\/hra\/steam\/(\d{1,10})/.exec(String(x || ""))?.[1] || ""));
  const steamVelky = (id) => (id ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_hero.jpg` : "");
  const steamObal = (id) => (id ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg` : "");
  // Cena podle měny z dat (oprava 2026-12-06: dřív vždy „Kč“, i u cen v eurech → hlas četl „18 korun“ místo „18 eur“).
  const ZNAK = { CZK: "Kč", EUR: "€", USD: "$", GBP: "£", PLN: "zł" };
  const kc = (n, mena = "CZK") => { const m = String(mena || "CZK").toUpperCase(), x = Number(n) || 0;
    return `${x.toLocaleString("cs-CZ", { maximumFractionDigits: m === "CZK" ? 0 : 2 })} ${ZNAK[m] || m}`; };
  // Pro hlas: měna slovem („18,99 eura“), ať ji hlas Windows přečte správně.
  const SLOVEM = { CZK: "korun", EUR: "eur", USD: "dolarů", GBP: "liber", PLN: "zlotých" };
  const kcRec = (n, mena = "CZK") => { const m = String(mena || "CZK").toUpperCase(), x = Number(n) || 0;
    return `${x.toLocaleString("cs-CZ", { maximumFractionDigits: m === "CZK" ? 0 : 2 })} ${SLOVEM[m] || m}`; };
  const pl = (n, a, b, c) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;
  // Všechny hry zdarma jako na stránce „Zdarma teď“: Epic + Steam z obchodů + další rozdávačky (GOG, IndieGala, itch.io…) bez duplicit (2026-12-06).
  const normN = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const vsechnyZdarma = (k) => { const o = [...(k?.epic_zdarma || []), ...(k?.steam_zdarma || [])]; const u = new Set(o.map((h) => normN(h.nazev)));
    return [...o, ...(k?.darky_hry || []).filter((h) => !u.has(normN(h.nazev)) && u.add(normN(h.nazev)))]; };
  const kdeZdarma = (h) => h.obchod === "steam" ? "Steamu" : h.obchod === "epic" || !h.platformy ? "Epicu" : String(h.platformy).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 2).join(" a ");
  // Zbývající čas slovy pro hlas („ještě 4 dny a 23 hodin“) – zkratky „d/h“ hlas čte špatně (2026-12-06).
  const zbyvaRec = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ""; const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24;
    const sk = (n, a, b, c) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;
    return d ? `ještě ${sk(d, "den", "dny", "dní")}${h ? ` a ${sk(h, "hodinu", "hodiny", "hodin")}` : ""}` : `ještě ${sk(Math.max(1, h), "hodinu", "hodiny", "hodin")}`; };
  const zbyva = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ""; const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24; return d ? `ještě ${d} d ${h} h` : `ještě ${h} h`; };
  const dny = (iso) => { const d = Math.round((Date.parse(iso) - Date.now()) / 864e5); return d <= 0 ? "dnes" : d === 1 ? "zítra" : `za ${pl(d, "den", "dny", "dní")}`; };
  const casCz = (iso) => new Date(iso).toLocaleString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const api = async (cesta) => { try { const r = await fetch(`/api/${cesta}`); return r.ok ? r.json() : null; } catch { return null; } };

  // ---------- Režie ----------
  let rezie = { pauza: false, vypnute: [], skryte: [], schvalovani: false, schvalene: [], pruh: "", pripnout: null };
  let videnoDalsi = null, videnoRekni = null, preskocit = false, rekniCeka = "", obnovit = false;
  const klicKarty = (b, k) => `${b.nazev}|${String(k.nadpis || k.fronta?.nazev || k.otazka || "").toLowerCase().slice(0, 100)}`;
  const kartaSmi = (b, k) => !rezie.skryte.includes(klicKarty(b, k)) && (!rezie.schvalovani || rezie.schvalene.includes(klicKarty(b, k)));
  const blokSmi = (b) => !rezie.vypnute.includes(b.nazev);
  let probudit = null;
  const probud = () => { if (probudit) probudit(); };
  // Čekání, které jde přerušit z režie (další blok, „Puls řekne“, pauza).
  const cekej = (ms) => new Promise((res) => { const t = setTimeout(hotovo, ms); function hotovo() { clearTimeout(t); if (probudit === hotovo) probudit = null; res(); } probudit = hotovo; });
  async function nactiRezii() {
    const r = await api("tv");
    if (!r || typeof r !== "object") return;
    const bylaPauza = rezie.pauza;
    rezie = { ...rezie, ...r, vypnute: r.vypnute || [], skryte: r.skryte || [], schvalene: r.schvalene || [] };
    $("pauza").hidden = !rezie.pauza;
    const pr = rezie.pripnout;
    $("pripnuto").hidden = !pr?.nadpis;
    if (pr?.nadpis) { $("pripnuto-nadpis").textContent = pr.nadpis; $("pripnuto-text").textContent = pr.text || ""; }
    vykresliListu();
    if (videnoDalsi === null) videnoDalsi = r.dalsi; else if (r.dalsi !== videnoDalsi) { videnoDalsi = r.dalsi; preskocit = true; probud(); }
    const rid = r.rekni?.id || 0;
    if (videnoRekni === null) videnoRekni = rid; else if (rid && rid !== videnoRekni) { videnoRekni = rid; rekniCeka = r.rekni.text; probud(); }
    // Konec přestávky (2026-12-05): nové kolo s čerstvými daty, ne pokračování starého.
    if (bylaPauza && !rezie.pauza) { obnovit = true; mimoradne.length = 0; }
    if (bylaPauza !== rezie.pauza) probud();
  }

  // ---------- Mimořádné vstupy ----------
  const mimoradne = [], videno = { zdarma: null, servery: null, clanky: null };
  async function hlidej() {
    if (rezie.pauza) return; // přestávka = TV nic nestahuje (jen se jednou za 15 s zeptá režie, jestli už pokračovat)
    const [kat, srv, cl] = await Promise.all([api("katalog"), api("servery"), api("clanky?limit=10")]);
    if (kat) {
      const zd = vsechnyZdarma(kat);
      if (videno.zdarma) for (const h of zd) if (h.nazev && !videno.zdarma.has(h.nazev)) mimoradne.push({ stitek: "Mimořádně · nově zdarma", druh: "mimoradne", nadpis: h.nazev,
        obrazek: h.obrazek, velke: "Zdarma", meta: [h.obchod === "steam" ? "Steam" : "Epic Games Store", h.do && zbyva(h.do)], nalada: "radost",
        steam: h.obchod === "steam" ? steamId(h.id) : "", rec: `Mimořádná zpráva! ${h.nazev} je právě teď zdarma${h.do ? `, ${zbyva(h.do)}` : ""}.` });
      videno.zdarma = new Set(zd.map((h) => h.nazev));
    }
    if (srv?.sluzby) {
      const pr = srv.sluzby.filter((x) => x.stav === "vypadek" || x.stav === "potize");
      if (videno.servery) for (const x of pr) if (!videno.servery.has(x.nazev)) { const n = x.nazev.replace(/\s*\(.*\)$/, "");
        mimoradne.push({ stitek: x.stav === "vypadek" ? "Mimořádně · výpadek" : "Mimořádně · potíže", druh: "mimoradne", nadpis: n, text: x.incidenty?.[0]?.nazev || "",
          meta: ["podle oficiální stavové stránky"], rec: `Pozor, ${n} právě hlásí ${x.stav === "vypadek" ? "výpadek" : "potíže"}.` }); }
      videno.servery = new Set(pr.map((x) => x.nazev));
    }
    const sez = Array.isArray(cl) ? cl : cl?.clanky;
    if (Array.isArray(sez)) {
      const nase = sez.filter((c) => /^p[0-9a-f]{15}$/.test(String(c.id)));
      if (videno.clanky) for (const c of nase) if (!videno.clanky.has(c.id)) mimoradne.push({ stitek: "Právě na webu · nový článek", druh: "mimoradne", nadpis: c.nadpis,
        text: c.perex || "", obrazek: c.obrazek, meta: ["napsala AI z ověřených zdrojů"], rec: `Na webu je nový článek: ${c.nadpis}.` });
      videno.clanky = new Set(nase.map((c) => c.id));
    }
    if (mimoradne.length > 6) mimoradne.splice(0, mimoradne.length - 6);
  }

  // Pauza, „Puls řekne“ a mimořádné vstupy – kontrola před každou kartou.
  async function obsluhaRezie(b) {
    if (rezie.pauza) { rekni("Dáváme si krátkou pauzu. Hned jsme zpátky!"); while (rezie.pauza) await cekej(60000); }
    if (obnovit) return;
    if (rekniCeka) { const t = rekniCeka; rekniCeka = ""; rekni(t, "ukazuje", true, true); await cekej(Math.max(7000, t.length * 70)); await dokudMluvi(); }
    while (mimoradne.length && !rezie.schvalovani) {
      const k = mimoradne.shift();
      if (b && !kartaSmi({ nazev: "Mimořádně" }, k)) continue;
      ukazKartu(k); rekni(k.rec, k.nalada || "ukazuje", true); await cekej(KARTA_MS); await dokudMluvi();
    }
  }

  // ---------- Data → bloky karet ----------
  async function sestavBloky() {
    const [ranni, katalog, vydani, akt, esport, clanky, radar, vn, vyroci, akce, servery, speedrun, ceske] = await Promise.all([api("ranni"), api("katalog"), api("vydani?limit=12"),
      api("aktualizace"), api("esport"), api("clanky"), api("radar"), api("vyssi-nizsi"), api("vyroci"), api("akce"), api("servery"), null,
      api("clanky?jazyk=cs&limit=30")]); // pás dole: jen české nadpisy (2026-12-06)
    const zive = await api("zive"); // pravý sloupec: živé české streamy (2026-12-06)
    const zaj = await api("zajimavosti");
    const bloky = [];
    const seznamClanku = Array.isArray(clanky) ? clanky : clanky?.clanky || [];
    const obrClanku = new Map(seznamClanku.map((c) => [String(c.id), https(c.obrazek)]));
    const zpravy = (ranni?.body || []).slice(0, 5).map((b, i, a) => ({ stitek: `Zpráva ${i + 1} z ${a.length} · sestavila AI`, druh: "ai", nadpis: b.nadpis, text: b.text, obrazek: obrClanku.get(String(b.clanek)) || "",
      meta: [b.zdroj && `Zdroj: ${b.zdroj}`], rec: `${b.nadpis}. ${b.text}`, fronta: { nazev: b.nadpis, info: b.zdroj || "", obrazek: obrClanku.get(String(b.clanek)) || "" } }));
    // Zajímavosti od AI (z podkladů webu, 1× za hodinu) – 2 nejnovější (2026-12-06).
    const zajK = (zaj?.zajimavosti || []).slice(0, 2).map((z) => ({ stitek: "Zajímavost · napsala AI", druh: "ai", nadpis: z.nadpis, text: z.text,
      meta: [z.zdroj && `Podle: ${z.zdroj}`], rec: `${z.nadpis}. ${z.text}`, nalada: "premysli", fronta: { nazev: z.nadpis, info: "zajímavost" } }));
    const pridatZaj = () => { if (zajK.length) bloky.push({ nazev: "Věděli jste?", uvod: "A teď jedna zajímavost ze světa her.", karty: zajK }); };
    if (zpravy.length) bloky.push({ nazev: "Zprávy dne", uvod: "Dobrý den, tady Puls. Tohle jsou herní zprávy dne.", karty: zpravy });
    const zdarma = vsechnyZdarma(katalog).slice(0, 8).map((h) => ({ stitek: "Zdarma teď", druh: "zdarma", nadpis: h.nazev,
      obrazek: h.obrazek, velke: "Zdarma", meta: [h.obchod === "steam" ? "Steam" : h.obchod === "epic" || !h.platformy ? "Epic Games Store" : h.platformy, h.do ? zbyva(h.do) : (h.platformy ? "do vyčerpání" : "")],
      rec: `${h.nazev} je teď zdarma na ${kdeZdarma(h)}${h.do ? `, platí to ${zbyvaRec(h.do)}` : h.platformy ? ", dokud nedojdou klíče" : ""}. ` +
        (h.predplatne ? `Pozor, potřebujete k tomu ${h.predplatne}.` : "Stačí si hru vyzvednout a zůstane vám natrvalo.") + (h.cestina?.rozhrani ? " A má i češtinu!" : ""),
      nalada: "radost", steam: h.obchod === "steam" ? steamId(h.id) : "", fronta: { nazev: h.nazev, info: "zdarma", obrazek: h.obrazek, druh: "zdarma", steam: h.obchod === "steam" ? steamId(h.id) : "" } }));
    pridatZaj();
    if (zdarma.length) bloky.push({ nazev: "Hry zdarma", uvod: "A teď to nejlepší: hry, které si můžete vzít úplně zadarmo.", karty: zdarma });
    const slevy = (katalog?.steam_slevy || []).filter((h) => h.sleva >= 50).slice(0, 5).map((h) => ({ stitek: `Sleva −${h.sleva} %`, druh: "sleva", nadpis: h.nazev, obrazek: h.obrazek,
      velke: kc(h.cena, h.mena), puvodni: h.puvodni ? kc(h.puvodni, h.mena) : "", meta: ["Steam", h.cestina?.rozhrani && "CZ texty"], rec: `${h.nazev} je ve slevě ${h.sleva} procent${h.puvodni ? `, z původních ${kcRec(h.puvodni, h.mena)}` : ""} teď za ${kcRec(h.cena, h.mena)}.` +
        `${h.konecSlevy && zbyvaRec(h.konecSlevy) ? ` Sleva platí ${zbyvaRec(h.konecSlevy)}.` : ""}${h.cestina?.dabing ? " Hra má i český dabing." : h.cestina?.rozhrani ? " Hra má české texty." : ""}`,
      nalada: "radost", steam: steamId(h.id), fronta: { nazev: h.nazev, info: `−${h.sleva} % · ${kc(h.cena, h.mena)}`, obrazek: h.obrazek, druh: "sleva", steam: steamId(h.id) } }));
    if (slevy.length) bloky.push({ nazev: "Největší slevy", uvod: "Mrkneme na největší slevy na Steamu.", karty: slevy });
    const brzy = (vydani?.hry || []).filter((h) => h.presne && Date.parse(h.datum) > Date.now() - 864e5).slice(0, 5).map((h) => ({ stitek: "Brzy vyjde", druh: "ai", nadpis: h.nazev,
      obrazek: h.obrazek, velke: dny(h.datum), meta: [new Date(h.datum).toLocaleDateString("cs-CZ"), ...(h.platformy || []).slice(0, 3), h.cestina > 0 && (h.cestina === 2 ? "CZ dabing" : "CZ texty")],
      rec: `${h.nazev} vychází ${dny(h.datum)}.`, fronta: { nazev: h.nazev, info: dny(h.datum), obrazek: h.obrazek } }));
    if (brzy.length) bloky.push({ nazev: "Brzy vyjde", uvod: "Na co se můžete brzy těšit?", karty: brzy });
    const patche = (akt?.polozky || []).filter((p) => p.stav === "hotovo" && p.shrnuti).slice(0, 4).map((p) => ({ stitek: "Aktualizace · shrnula AI", druh: "ai", nadpis: `${p.hra}: ${p.nadpis}`,
      obrazek: p.obrazek, steam: steamId(p.steam_id || p.appid), text: p.shrnuti, meta: ["Podle oficiálního oznámení na Steamu"], rec: `${p.hra}. ${p.shrnuti}`,
      fronta: { nazev: p.hra, info: "nová aktualizace", obrazek: p.obrazek, steam: steamId(p.steam_id || p.appid) } }));
    if (patche.length) bloky.push({ nazev: "Co přinesly aktualizace", uvod: "Co nového přinesly aktualizace her?", karty: patche });
    const zapasy = [...(esport?.zive || []), ...(esport?.pristi || []), ...(esport?.vysledky || []).slice(0, 3)].slice(0, 4).map((z) => {
      const t = z.tymy || [], jm = `${t[0]?.nazev || "?"} vs. ${t[1]?.nazev || "?"}`;
      const skore = z.stav === "not_started" ? "" : `${t[0]?.skore ?? "–"} : ${t[1]?.skore ?? "–"}`;
      return { stitek: z.stav === "running" ? "Esport · právě se hraje" : z.stav === "finished" ? "Esport · výsledek" : "Esport · příští zápas", druh: "ai", nadpis: jm,
        obrazek: t.find((x) => x.nas)?.logo, velke: skore || (z.zacatek ? casCz(z.zacatek) : ""), meta: [z.hra, z.liga], rec: `${z.hra}: ${jm}${skore ? `, skóre ${skore}` : ""}.`,
        fronta: { nazev: jm, info: skore || (z.zacatek ? casCz(z.zacatek) : z.hra), obrazek: t.find((x) => x.nas)?.logo } };
    });
    if (zapasy.length) bloky.push({ nazev: "České týmy v esportu", uvod: "Jak si vedou české a slovenské týmy?", karty: zapasy });
    // Na radaru: rekordně nízké ceny a hry, které rostou (bez streamerů).
    const radarK = (radar?.udalosti || []).filter((u) => u.typ === "cena" || (u.typ === "trend" && u.oblast !== "cesko")).slice(0, 4).map((u) => u.typ === "cena"
      ? { stitek: "Na radaru · nejnižší cena", druh: "sleva", nadpis: u.hra, obrazek: u.obrazek, velke: kc(u.cena, u.mena), puvodni: u.puvodni ? kc(u.puvodni, u.mena) : "",
          steam: steamId(u.odkaz), meta: [`nejlevněji od ${new Date(u.od).toLocaleDateString("cs-CZ")}`, u.zdroj], rec: `${u.hra} je teď nejlevnější od začátku našeho měření, za ${kcRec(u.cena, u.mena)}.`, nalada: "radost",
          fronta: { nazev: u.hra, info: `rekordní cena ${kc(u.cena, u.mena)}`, obrazek: u.obrazek, druh: "sleva", steam: steamId(u.odkaz) } }
      : { stitek: "Na radaru · roste", druh: "ai", nadpis: u.hra, obrazek: u.obrazek, steam: steamId(u.odkaz), velke: u.zmena != null ? `+${u.zmena} %` : "roste", meta: [u.zdroj],
          rec: `${u.hra} teď výrazně roste.`, fronta: { nazev: u.hra, info: "roste", obrazek: u.obrazek } });
    if (radarK.length) bloky.push({ nazev: "Na radaru", uvod: "Co se ve hrách právě děje? Podíváme se na radar.", karty: radarK });
    // Nejhranější na Steamu (24h špička).
    const hrane = (katalog?.steam_hrane || []).slice(0, 5).map((h, i) => ({ stitek: `Nejhranější na Steamu · ${i + 1}. místo`, druh: "ai", nadpis: h.nazev, obrazek: h.obrazek, steam: steamId(h.id),
      velke: Number(h.hracu) ? Number(h.hracu).toLocaleString("cs-CZ") : "", text: "hráčů najednou ve špičce za posledních 24 hodin", meta: ["Steam"],
      rec: `Na ${i + 1}. místě je ${h.nazev}${Number(h.hracu) ? `, ve špičce ${Number(h.hracu).toLocaleString("cs-CZ")} hráčů najednou` : ""}.`,
      fronta: { nazev: h.nazev, info: Number(h.hracu) ? `${Number(h.hracu).toLocaleString("cs-CZ")} hráčů` : "", obrazek: h.obrazek, steam: steamId(h.id) } }));
    if (hrane.length) bloky.push({ nazev: "Co se hraje na Steamu", uvod: "Které hry teď hraje nejvíc lidí na světě?", karty: hrane });
    // Kvíz: vyšší, nebo nižší? (dvojice z denní minihry)
    const sada = Object.values(vn?.sady || {})[0];
    if (sada?.hry?.length >= 4) {
      const hry = [...sada.hry].sort(() => Math.random() - .5);
      const kvizy = [0, 2].map((i) => ({ kviz: true, otazka: sada.otazka, jednotka: sada.jednotka, a: hry[i], b: hry[i + 1], zdroj: sada.zdroj,
        fronta: { nazev: "Kvíz", info: `${hry[i].nazev} vs. ${hry[i + 1].nazev}` } }));
      bloky.push({ nazev: "Kvíz: vyšší, nebo nižší?", uvod: "Teď kvíz! Tipněte si v chatu, která hra vyhraje.", karty: kvizy });
    }
    // Odpočet nejbližší akce
    const ak = (akce?.akce || []).filter((a) => !a.zruseno).slice(0, 2).map((a) => ({ stitek: a.bezi ? "Akce · právě probíhá" : "Akce · odpočet", druh: "ai", nadpis: a.nazev,
      obrazek: a.obrazek, velke: a.bezi ? `končí ${dny(a.do)}` : zbyva(a.od).replace("ještě ", "za "), text: a.popis, meta: [new Date(a.od).toLocaleDateString("cs-CZ"), a.misto],
      rec: `${a.nazev}${a.bezi ? " právě probíhá" : ` začíná ${zbyva(a.od).replace("ještě ", "za ")}`}.`, fronta: { nazev: a.nazev, info: a.bezi ? "probíhá" : zbyva(a.od).replace("ještě ", "za "), obrazek: a.obrazek } }));
    if (ak.length) bloky.push({ nazev: "Akce a odpočty", uvod: "Na jaké herní akce se chystáme?", karty: ak });
    // Před lety vyšlo
    const vyr = (vyroci?.hry || []).slice(0, 3).map((h) => ({ stitek: "Dnes před lety vyšlo", druh: "ai", nadpis: h.nazev, obrazek: h.obrazek, steam: steamId(h.steam),
      velke: `před ${pl(Number(h.pred) || 0, "rokem", "lety", "lety")}`, meta: [String(h.rok || "")], rec: `Dnes je to přesně ${pl(Number(h.pred) || 0, "rok", "roky", "let")}, co vyšla hra ${h.nazev}.`,
      fronta: { nazev: h.nazev, info: `${h.rok || ""}`, obrazek: h.obrazek, steam: steamId(h.steam) } }));
    if (vyr.length) bloky.push({ nazev: "Dnes v historii her", uvod: "A malé ohlédnutí do historie.", karty: vyr });
    // Blok „Čeští rekordmani“ (speedrun) vyřazen z TV – přání Michala 6. 12. 2026.
    // Stav serverů – jen když něco nejde, jinak krátké „vše běží“
    const problem = (servery?.sluzby || []).filter((x) => x.stav !== "ok");
    if (servery?.sluzby?.length) bloky.push({ nazev: "Stav serverů", uvod: problem.length ? "Pozor, některé služby hlásí potíže." : "A na závěr: jak jsou na tom servery her?",
      karty: problem.length ? problem.slice(0, 3).map((x) => ({ stitek: x.stav === "vypadek" ? "Výpadek" : x.stav === "udrzba" ? "Údržba" : "Potíže", druh: "sleva", nadpis: x.nazev,
        text: x.incidenty?.[0]?.nazev || "", meta: ["podle oficiální stavové stránky"], rec: `${x.nazev.replace(/\s*\(.*\)$/, "")} hlásí ${x.stav === "vypadek" ? "výpadek" : "potíže"}.`,
        fronta: { nazev: x.nazev.replace(/\s*\(.*\)$/, ""), info: "potíže" } }))
        : [{ stitek: "Stav serverů", druh: "zdarma", nadpis: "Všechny sledované služby běží", velke: `${servery.sluzby.length} služeb v pořádku`, meta: ["podle oficiálních stavových stránek"],
          rec: "Dobrá zpráva: všechny sledované herní služby běží bez potíží.", nalada: "radost", fronta: { nazev: "Servery", info: "vše běží" } }] });
    // Pás dole (2026-12-06): české nadpisy (naše články + české weby) proložené hrami zdarma, slevami a vydáními.
    const cz = (Array.isArray(ceske) ? ceske : ceske?.clanky || []).map((c) => c.nadpis).filter(Boolean).slice(0, 24);
    const info = [
      ...vsechnyZdarma(katalog).slice(0, 5).map((h) => `🎁 Zdarma: ${h.nazev}${h.do ? ` (${zbyva(h.do)})` : ""}`),
      ...(katalog?.steam_slevy || []).slice(0, 4).map((h) => `💸 ${h.nazev} −${h.sleva} % za ${kc(h.cena, h.mena)}`),
      ...((Array.isArray(vydani) ? vydani : vydani?.hry) || []).slice(0, 3).map((h) => `📅 Vychází: ${h.nazev}${h.datum ? ` (${new Date(h.datum).toLocaleDateString("cs-CZ")})` : ""}`),
    ];
    const titulky = [];
    for (let i = 0, j = 0; i < cz.length || j < info.length; i++) { if (cz[i]) titulky.push(cz[i]); if (i % 3 === 2 && info[j]) titulky.push(info[j++]); if (i >= cz.length && info[j]) titulky.push(info[j++]); }
    // Pravý sloupec (2026-12-06, přání Michala): místo „co přijde“ (opakovalo kartu i hlas) střídající se panely s daty webu.
    const num = (n) => Math.round(Number(n) || 0).toLocaleString("cs-CZ");
    const st = (Array.isArray(zive?.streamy) ? zive.streamy : []).filter((x) => x.zive);
    const P = [];
    if (st.length) P.push({ klic: "zive", ikona: "🔴", nadpis: "Právě živě v Česku", velke: `${num(st.length)} streamerů`, male: `${num(st.reduce((a, x) => a + (x.divaci || 0), 0))} diváků`,
      radky: st.slice(0, 4).map((x) => [x.jmeno || x.login, `${num(x.divaci)} · ${x.hra || ""}`]) });
    if ((zive?.hry || []).length) P.push({ klic: "hry", ikona: "🎮", nadpis: "Co se teď sleduje v Česku", radky: zive.hry.slice(0, 5).map((h, i) => [`${i + 1}. ${h.hra}`, `${num(h.divaci)} diváků`]) });
    const zd = vsechnyZdarma(katalog);
    if (zd.length) P.push({ klic: "zdarma", ikona: "🎁", nadpis: "Zdarma právě teď", velke: `${zd.length} ${zd.length === 1 ? "hra" : zd.length < 5 ? "hry" : "her"}`, radky: zd.slice(0, 4).map((h) => [h.nazev, h.obchod === "steam" ? "Steam" : h.obchod === "epic" || !h.platformy ? "Epic Games" : h.platformy]) });
    const sl = [...(katalog?.steam_slevy || [])].sort((a, b) => (b.sleva || 0) - (a.sleva || 0));
    if (sl.length) P.push({ klic: "slevy", ikona: "💸", nadpis: "Nejvyšší slevy na Steamu", radky: sl.slice(0, 4).map((h) => [h.nazev, `−${h.sleva} % · ${kc(h.cena, h.mena)}`]) });
    const sv = servery?.sluzby || [], prob = sv.filter((x) => x.stav !== "ok");
    if (sv.length) P.push({ klic: "servery", ikona: "🖥️", nadpis: "Stav herních serverů", velke: prob.length ? `${prob.length} s potížemi` : "Vše běží", male: `sledujeme ${sv.length} služeb`,
      radky: prob.slice(0, 4).map((x) => [x.nazev.replace(/\s*\(.*\)$/, ""), x.stav === "vypadek" ? "výpadek" : "potíže"]) });
    const zap = [...(esport?.zive || []), ...(esport?.pristi || [])].slice(0, 3);
    if (zap.length) P.push({ klic: "esport", ikona: "🏆", nadpis: "České týmy v esportu", radky: zap.map((z) => { const t = z.tymy || [];
      return [`${t[0]?.nazev || "?"} vs. ${t[1]?.nazev || "?"}`, z.stav === "running" ? "právě se hraje" : z.zacatek ? new Date(z.zacatek).toLocaleString("cs-CZ", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : ""]; }) });
    const vy = (vydani?.hry || []).filter((h) => Date.parse(h.datum) > Date.now() - 864e5).slice(0, 4);
    if (vy.length) P.push({ klic: "vydani", ikona: "📅", nadpis: "Brzy vychází", radky: vy.map((h) => [h.nazev, new Date(h.datum).toLocaleDateString("cs-CZ")]) });
    if (cz.length) P.push({ klic: "zpravy", ikona: "📰", nadpis: "Nejnovější na webu", radky: cz.slice(0, 4).map((t) => [t, ""]) });
    panely = P;
    return { bloky, titulky };
  }

  // ---------- Hlas (2026-12-05) ----------
  // Nahlas jen 1 věta za rezie.hlasMin minut (+ přednostně „Puls řekne“ a mimořádné). Web sám mlčí, když kanál nevysílá
  // nebo chybí klíč (odpověď 204). Náhled v adminu (rámeček) nemluví nikdy – nespotřebovává znaky.
  const vRamecku = window.top !== window;
  let posledniHlas = 0, zvuk = null, zivePrave = false;
  // Hlas z prohlížeče/Windows (2026-12-05, výchozí): zdarma, bez účtu a bez limitu – český hlas systému (Windows: „Jakub“).
  // Nejlepší dostupný český hlas (2026-12-06): Edge nabízí zdarma neuronové „Antonín/Vlasta Online (Natural)“ – zní
  // mnohem líp než starý „Jakub“ z Windows. Pořadí: Antonín Natural → jakýkoli Natural/Online → jakýkoli český.
  const hlasCz = () => { const cz = (window.speechSynthesis?.getVoices() || []).filter((v) => /^cs/i.test(v.lang));
    return cz.find((v) => /Anton/i.test(v.name) && /Natural|Online/i.test(v.name)) || cz.find((v) => /Natural|Online/i.test(v.name)) || cz[0]; };
  window.speechSynthesis?.addEventListener?.("voiceschanged", () => {});
  async function nactiZive() { if (rezie.pauza || vRamecku) return; try { const r = await fetch("/tv/zive"); zivePrave = (await r.json()).zive === true; } catch { /* nevíme = ticho */ } }
  // Oprava 2026-12-06: cancel() hned před speak() Chrome ve Windows občas „zasekne“ a opakuje předchozí větu dokola.
  // Teď: rušit jen když opravdu mluví, novou větu pustit o chvilku později a držet odkaz na promluvu (jinak ji Chrome zahodí).
  let promluva = null, poradiHlasu = 0;
  const hlasStav = { ok: 0, chyba: "", posledni: "", duvod: "" };
  // Dlouhý text se čte po větách (2026-12-07): prohlížeče jednu dlouhou promluvu občas samy utnou. Mezi větami se
  // pusa na okamžik zavře – vypadá to přirozeně.
  const naVety = (t) => (String(t).match(/[^.!?…]+[.!?…]*["“”»)]*\s*/g) || [String(t)]).reduce((a, v) => {
    if (a.length && (a[a.length - 1] + v).length <= 220) a[a.length - 1] += v; else a.push(v);
    return a;
  }, []).map((v) => v.trim()).filter(Boolean);
  // Oříznutí na celé věty (nikdy uprostřed slova).
  const doDelky = (t, max) => { if (t.length <= max) return t; const c = t.slice(0, max); const k = Math.max(c.lastIndexOf(". "), c.lastIndexOf("! "), c.lastIndexOf("? "));
    return k > max * 0.4 ? c.slice(0, k + 1) : c.replace(/\s+\S*$/, "") + "…"; };
  function mluvProhlizec(t) {
    const v = hlasCz(); if (!v) { hlasStav.duvod = "žádný český hlas"; return; }
    const s = window.speechSynthesis;
    const pust = () => {
      const vety = naVety(t), prirozeny = /Natural|Online/i.test(v.name), davka = [];
      vety.forEach((veta, i) => {
        const u = new SpeechSynthesisUtterance(veta); u.voice = v; u.lang = v.lang;
        // Neuronový hlas zní nejlíp přirozeně; starý Jakub trochu výš a rychleji (jako robot).
        u.pitch = prirozeny ? 1.05 : 1.3; u.rate = prirozeny ? 1.08 : 1.05;
        const posledni = i === vety.length - 1;
        u.onstart = () => { if (promluva === davka) { pusa.mluvi = true; pusa.hranice = 0; } };
        u.onboundary = (e) => { if (promluva === davka && (e.name === "word" || e.name === undefined)) { pusa.hranice = performance.now(); pusa.maHranice = true; pusa.cil = 0.75 + Math.random() * 0.25; } };
        u.onend = () => { if (promluva !== davka) return; pusa.mluvi = false; if (posledni) { promluva = null; hlasStav.ok++; } };
        u.onerror = (e) => { if (promluva === davka) { promluva = null; pusa.mluvi = false; } hlasStav.chyba = e.error || "neznámá";
          if (e.error === "not-allowed") $("hlas-klik").hidden = false; }; // prohlížeč chce nejdřív kliknutí do stránky
        davka.push(u);
      });
      promluva = davka; hlasStav.posledni = t.slice(0, 60);
      for (const u of davka) s.speak(u); // držíme odkazy v `promluva`, jinak je Chrome zahodí
    };
    if (s.speaking || s.pending) { promluva = null; s.cancel(); setTimeout(pust, 120); } else pust();
  }
  // Počkat, až Puls domluví (max. 25 s), než TV přepne kartu – hlas Windows čte každou zprávu celou.
  async function dokudMluvi() {
    const s = window.speechSynthesis, od = Date.now();
    await new Promise((r) => setTimeout(r, 1000)); // hlas startuje se zpožděním 0,9 s
    // Max. 90 s (dřív 25 s – dlouhé odstavce se utínaly). Azure: čeká na konec přehrávání zvuku.
    const mluviTed = () => (s && (s.speaking || s.pending)) || (zvuk && !zvuk.paused && !zvuk.ended);
    while (mluviTed() && Date.now() - od < 90000 && !preskocit && !obnovit && !rezie.pauza) await new Promise((r) => setTimeout(r, 300));
  }
  // rucne = „Puls řekne“ z Režie: zazní vždy (i bez vysílání a v náhledu) – aby šel hlas vyzkoušet.
  function mluv(text, prednost = false, rucne = false) {
    if (rezie.hlas === false || rezie.pauza) return false;
    if (!rucne && vRamecku) return false;
    // automaticky jen když kanál vysílá – pokud v Režii není „mluvit i bez vysílání“ (test)
    if (!rucne && rezie.hlasZdroj !== "azure" && !zivePrave && !rezie.hlasVzdy) { hlasStav.duvod = "kanál nevysílá"; return false; }
    hlasStav.duvod = "";
    const t = String(text || "").replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s+/g, " ").trim();
    // Interval (1/2/5 min) jen pro Azure (placené znaky). Hlas Windows je zdarma → čte každou repliku (přání Michala 6. 12.).
    if (!t || (rezie.hlasZdroj === "azure" && !prednost && Date.now() - posledniHlas < (Number(rezie.hlasMin) || 1) * 60000)) return false;
    posledniHlas = Date.now();
    // Zpoždění 0,9 s (2026-12-06): hlas začne, až karta dojede na obrazovku (animace příjezdu 0,8 s), ne dřív než text.
    if (rezie.hlasZdroj !== "azure") { const cislo = ++poradiHlasu; setTimeout(() => { if (cislo === poradiHlasu) mluvProhlizec(doDelky(t, 1500)); }, 900); return true; }
    try {
      zvuk?.pause(); zvuk = new Audio(`/tv/hlas?t=${encodeURIComponent(doDelky(t, 320))}${rucne ? "&test=1" : ""}`);
      const z = zvuk;
      z.addEventListener("playing", () => { if (zvuk === z) pusa.mluvi = true; });
      for (const ev of ["ended", "pause", "error"]) z.addEventListener(ev, () => { if (zvuk === z) pusa.mluvi = false; });
      napojAnalyzator(z);
      z.play().catch(() => {});
    } catch { /* bez zvuku */ }
    return true;
  }

  // ---------- Pusa podle hlasu (2026-12-07, přání Michala) ----------
  // Vlnovka pusy kmitá, jen když Puls opravdu mluví. Azure: skutečná hlasitost zvuku (Web Audio). Hlas prohlížeče
  // nedává přístup ke zvuku → začátek/konec řeči + hranice slov (onboundary), mezi nimi rytmus slabik. Bez hlasu
  // (kanál nevysílá) se pusa hýbe během psaní textu do bubliny. Jen atribut points (žádné styly – CSP).
  const pusaEl = document.querySelector(".p-pusa");
  const pusa = { mluvi: false, psani: false, cil: 0, a: 0, slabika: 0, hranice: 0, maHranice: false, analyzator: null, data: null, aktivni: false };
  const PUSA_X = [66, 82, 88, 96, 104, 110, 134], PUSA_DY = [0, -3, -10, 11, -8, -3, 0];
  let audioKontext = null;
  function napojAnalyzator(z) {
    pusa.analyzator = null;
    try {
      audioKontext = audioKontext || new (window.AudioContext || window.webkitAudioContext)();
      // Uspaný kontext by zvuk ztlumil (šel by jen přes něj) – pak raději bez analyzátoru, pusa pojede podle událostí.
      if (audioKontext.state !== "running") { audioKontext.resume().catch(() => {}); return; }
      const zdroj = audioKontext.createMediaElementSource(z), an = audioKontext.createAnalyser();
      an.fftSize = 512; zdroj.connect(an); an.connect(audioKontext.destination);
      pusa.analyzator = an; pusa.data = new Uint8Array(an.fftSize);
    } catch { pusa.analyzator = null; }
  }
  function pusaSnimek(t) {
    requestAnimationFrame(pusaSnimek);
    let cil = 0;
    if (pusa.mluvi && pusa.analyzator && zvuk && !zvuk.paused) {
      pusa.analyzator.getByteTimeDomainData(pusa.data);
      let sum = 0; for (const v of pusa.data) sum += (v - 128) * (v - 128);
      cil = Math.min(1, Math.sqrt(sum / pusa.data.length) / 22);
    } else if (pusa.mluvi || pusa.psani) {
      // Hlas se slovy: dlouhé ticho mezi slovy (čárka, tečka) = zavřená pusa. Jinak rytmus slabik.
      const ticho = pusa.mluvi && pusa.maHranice && pusa.hranice && t - pusa.hranice > 900;
      if (!ticho && t > pusa.slabika) { pusa.cil = Math.max(pusa.cil, 0.45 + Math.random() * 0.55); pusa.slabika = t + 110 + Math.random() * 120; }
      pusa.cil *= 0.86;
      cil = ticho ? 0 : pusa.cil;
    } else pusa.cil = 0;
    pusa.a += (cil - pusa.a) * (cil > pusa.a ? 0.6 : 0.3);
    if (pusa.a < 0.01) pusa.a = 0;
    const aktivni = pusa.mluvi || pusa.psani;
    if (aktivni !== pusa.aktivni) { pusa.aktivni = aktivni; robot.classList.toggle("mluvi", aktivni); }
    if (!pusaEl) return;
    const k = Math.round(pusa.a * 100) / 100;
    if (k === pusa.posledni) return;
    pusa.posledni = k;
    pusaEl.setAttribute("points", PUSA_X.map((x, i) => `${x},${(116 + PUSA_DY[i] * k * (0.75 + 0.25 * Math.sin(t / 70 + i * 1.7))).toFixed(1)}`).join(" "));
  }
  requestAnimationFrame(pusaSnimek);

  // ---------- Puls ----------
  const robot = $("robot"), bublina = $("bublina-text");
  let psani = null;
  function rekni(text, nalada = "", prednost = false, rucne = false) {
    const nahlas = mluv(text, prednost, rucne);
    robot.classList.remove("radost", "premysli", "ukazuje");
    if (nalada) robot.classList.add(nalada);
    pusa.psani = !nahlas; // s hlasem se pusa řídí hlasem, bez něj psaním textu
    clearInterval(psani);
    const cele = String(text || ""); let i = 0;
    // Bublina má pevnou výšku – delší text menším písmem, aby nikdy nepřetekla (2026-12-06).
    const bub = $("bublina"); bub.classList.remove("delsi", "dlouha", "nejdelsi");
    if (cele.length > 210) bub.classList.add("nejdelsi"); else if (cele.length > 150) bub.classList.add("dlouha"); else if (cele.length > 95) bub.classList.add("delsi");
    bublina.textContent = "";
    psani = setInterval(() => {
      i = Math.min(cele.length, i + 2); bublina.textContent = cele.slice(0, i);
      if (i >= cele.length) { clearInterval(psani); setTimeout(() => { pusa.psani = false; }, 300); }
    }, 38);
  }

  // ---------- Vykreslení ----------
  const hlavni = $("hlavni"), fronta = $("fronta");
  function kartaEl(k) {
    if (k.kviz) {
      const q = el("article", "karta sklo kviz");
      q.append(el("span", "karta-stitek ai kviz-stitek", "Kvíz · tipni v chatu"), el("h2", "kviz-otazka", k.otazka));
      const duel = el("div", "kviz-duel");
      for (const [i, h] of [[1, k.a], [2, k.b]]) {
        const st = el("div", "kviz-hra"); st.dataset.i = String(i);
        st.append(obr([steamVelky(steamId(h.id)), h.obrazek], "kviz-obr"), el("span", "kviz-cislo", String(i)), el("b", "", h.nazev), el("span", "kviz-hodnota", `${Number(h.hodnota).toLocaleString("cs-CZ")} ${k.jednotka || ""}`));
        duel.append(st);
      }
      duel.insertBefore(el("span", "kviz-vs", "vs"), duel.children[1]);
      q.append(duel, el("p", "kviz-zdroj", `Data: ${k.zdroj || "Steam"}`));
      return q;
    }
    if (k.uvodni) {
      const u = el("article", "karta sklo uvodni");
      u.append(el("span", "uvodni-cislo", k.cislo), el("h2", "", k.nadpis), el("p", "", k.text));
      return u;
    }
    const c = el("article", "karta sklo");
    const o = el("div", "karta-obr");
    const zdroje = [steamVelky(k.steam), k.obrazek].map(https).filter(Boolean);
    // Bez obrázku: barevná obálka s názvem a EKG křivkou (2026-12-06, dřív jen šedé velké písmeno).
    const bez = el("div", "bez obalka"); let h = 0; for (const ch of String(k.nadpis || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    bez.style.setProperty("--odstin", String(h % 360));
    // Na obálce zdroj (IGN, Zing.cz…) nebo typ karty – ne nadpis, ten je hned pod ní.
    const zdroj = String((k.meta || []).find((x) => /^Zdroj: /.test(x || "")) || "").replace(/^Zdroj: /, "") || k.stitek || "Herní puls";
    bez.append(el("span", "obalka-nazev", zdroj.slice(0, 40)), el("span", "obalka-ekg", ""));
    o.append(bez);
    if (zdroje.length) o.append(obr(zdroje));
    o.append(el("span", `karta-stitek ${k.druh || ""}`, k.stitek));
    const t = el("div", "karta-t");
    t.append(el("h2", "", k.nadpis));
    if (k.velke) { const v = el("div", "velke"); if (k.puvodni) v.append(el("s", "", k.puvodni)); v.append(document.createTextNode(k.velke)); t.append(v); }
    if (k.text) t.append(el("p", "", k.text));
    const m = el("div", "karta-meta");
    for (const x of (k.meta || []).filter(Boolean)) m.append(el("span", /^CZ /.test(x) ? "cip cz" : "cip", x));
    t.append(m); c.append(o, t);
    return c;
  }
  // ---------- Pravý sloupec: panely z webu (2026-12-06) ----------
  let panely = [], panelI = 0, aktualniBlok = "";
  // Panel k tématu, které právě běží uprostřed, se přeskočí (ať se informace neopakuje).
  const TEMA = { "Hry zdarma": "zdarma", "Největší slevy": "slevy", "Brzy vyjde": "vydani", "České týmy v esportu": "esport", "Stav herních serverů": "servery", "Zprávy dne": "zpravy" };
  function vykresliPanely() {
    const vhodne = panely.filter((p) => p.klic !== TEMA[aktualniBlok]);
    if (!vhodne.length) { fronta.replaceChildren(); return; }
    const vyber = [vhodne[panelI % vhodne.length], vhodne[(panelI + 1) % vhodne.length]].filter((p, i, a) => a.indexOf(p) === i);
    panelI += 2;
    fronta.replaceChildren(...vyber.map((p) => {
      const d = el("section", "pw sklo");
      d.append(el("h4", "", `${p.ikona} ${p.nadpis}`));
      if (p.velke) { const v = el("div", "pw-velke", p.velke); if (p.male) v.append(el("small", "", p.male)); d.append(v); }
      const ul = el("ul", "");
      for (const [a, b] of p.radky || []) { const li = el("li", ""); li.append(el("b", "", a)); if (b) li.append(el("span", "", b)); ul.append(li); }
      d.append(ul); return d;
    }));
  }
  setInterval(vykresliPanely, 15000);
  function vykresliFrontu() { /* nahrazeno panely z webu (vykresliPanely) */ }

  // Pozadí celé obrazovky = rozmazaný obrázek aktuální hry (prolnutí).
  const pozadiHry = document.querySelector(".pozadi-hra");
  function nastavPozadi(k) {
    const u = [steamVelky(k.steam), k.obrazek].map(https).filter(Boolean);
    const nove = u.length ? obr(u) : null;
    const stare = [...pozadiHry.children];
    if (nove) { nove.classList.add("ph"); pozadiHry.append(nove); }
    stare.forEach((x) => { x.classList.add("pryc"); setTimeout(() => x.remove(), 1500); });
  }
  // Předěl mezi bloky: 2,4 s pruh s názvem bloku (jen transform/opacity – levné i pro OBS).
  function predel(nazev, cislo) {
    $("predel-nazev").textContent = nazev; $("predel-cislo").textContent = cislo;
    const p = $("predel"); p.classList.remove("on"); void p.offsetWidth; p.classList.add("on");
    return cekej(2400);
  }
  { const c = $("castice"); for (let i = 0; i < 16; i++) { const t = el("i", "", ""); t.style.setProperty("--x", `${(i * 61) % 100}%`);
      t.style.setProperty("--d", `${14 + (i * 7) % 12}s`); t.style.setProperty("--z", `${-(i * 3.1) % 14}s`); t.style.setProperty("--s", `${4 + (i % 4) * 2}px`); c.append(t); } }
  function ukazKartu(k) {
    if (!k.uvodni) nastavPozadi(k);
    const stara = hlavni.firstElementChild;
    if (stara) { stara.classList.add("odjezd"); setTimeout(() => stara.remove(), 600); }
    const ke = kartaEl(k); ke.style.setProperty("--karta-ms", `${k.uvodni ? 4000 : KARTA_MS}ms`); hlavni.append(ke);
  }
  function bodyBloku(n, ted) {
    $("body").replaceChildren(...Array.from({ length: n }, (_, i) => { const b = el("i", i < ted ? "hotovo" : i === ted ? "ted" : ""); return b; }));
  }

  // ---------- Smyčka ----------
  const START = Date.now();
  let titulkyWebu = [];
  function vykresliListu() {
    const t = [rezie.pruh, ...titulkyWebu].filter(Boolean);
    if (!t.length) return;
    const pas = $("lista"); pas.replaceChildren(...[...t, ...t].map((x, i) => el("span", i % t.length === 0 && rezie.pruh ? "vlastni" : "", x)));
    pas.style.setProperty("--pas", `${Math.max(40, t.length * 9)}s`);
  }
  // Fronta pro náhled v adminu (/admin#tv) – jen čtení ze stejného webu.
  function vystav(bloky, bi, ki) {
    window.HP_TV = { cas: Date.now(), ted: { blok: bloky[bi]?.nazev || "", karta: ki },
      bloky: bloky.map((b) => ({ nazev: b.nazev, vypnuty: !blokSmi(b), karty: b.karty.map((k) => ({ klic: klicKarty(b, k), nadpis: k.nadpis || k.fronta?.nazev || k.otazka || "",
        info: k.stitek || k.fronta?.info || "", skryta: rezie.skryte.includes(klicKarty(b, k)), schvalena: rezie.schvalene.includes(klicKarty(b, k)) })) })),
      rezie };
  }
  async function smycka() {
    for (;;) {
      // Data se načítají znovu na začátku KAŽDÉHO kola (≈ 8–15 min), takže obrazovka ukazuje stejný stav jako web.
      if (Date.now() - START > 6 * 3600e3) { location.reload(); return; } // jednou za 6 h celé znovu (nová verze stránky)
      if (rezie.pauza) { await obsluhaRezie(); }
      obnovit = false;
      const { bloky, titulky } = await sestavBloky();
      $("stav-dat").textContent = `data z webu ${new Date().toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })}`;
      if (titulky.length) { titulkyWebu = titulky; vykresliListu(); }
      vystav(bloky, 0, -1);
      if (!bloky.length) { $("blok-nazev").textContent = "Data se načítají…"; rekni("Chvilku strpení, sbírám data z webu…", "premysli"); await cekej(30000); continue; }
      for (const [bi, b] of bloky.entries()) {
        await obsluhaRezie();
        if (obnovit) break;
        const karty = b.karty.filter((k) => kartaSmi(b, k));
        if (!blokSmi(b) || !karty.length) continue;
        preskocit = false;
        $("blok-nazev").textContent = b.nazev; aktualniBlok = b.nazev; vykresliPanely();
        bodyBloku(bloky.length, bi);
        document.querySelector(".body i.ted")?.style.setProperty("--delka", `${(karty.length * KARTA_MS + 3500) / 1000}s`);
        vystav(bloky, bi, -1);
        await predel(b.nazev, `${bi + 1} / ${bloky.length}`);
        if (preskocit || obnovit) continue;
        ukazKartu({ uvodni: true, cislo: `${bi + 1} / ${bloky.length}`, nadpis: b.nazev, text: pl(karty.length, "položka", "položky", "položek") });
        vykresliFrontu(karty, -1);
        rekni(b.uvod, "premysli");
        await cekej(4000);
        await dokudMluvi();
        for (const [ki, k] of b.karty.entries()) {
          if (preskocit || obnovit) break;
          await obsluhaRezie(b);
          if (preskocit || obnovit) break;
          if (!kartaSmi(b, k) || !blokSmi(b)) continue; // mezitím skryto v režii
          vystav(bloky, bi, ki);
          const dalsiBlok = bloky.slice(bi + 1).concat(bloky.slice(0, bi + 1)).find((x) => blokSmi(x) && x !== b);
          ukazKartu(k); vykresliFrontu(karty.concat((dalsiBlok?.karty || []).filter((x) => kartaSmi(dalsiBlok, x))), karty.indexOf(k));
          if (k.kviz) {
            rekni(`${k.otazka} Jednička: ${k.a.nazev}, nebo dvojka: ${k.b.nazev}? Pište do chatu!`, "premysli");
            await cekej(Math.max(9000, KARTA_MS));
            await dokudMluvi();
            if (preskocit) break;
            const vyhra = Number(k.a.hodnota) >= Number(k.b.hodnota) ? 1 : 2;
            const karta = hlavni.lastElementChild; karta?.classList.add("odhaleno"); karta?.querySelector(`.kviz-hra[data-i="${vyhra}"]`)?.classList.add("vitez");
            rekni(`Správně je ${vyhra === 1 ? "jednička" : "dvojka"}: ${(vyhra === 1 ? k.a : k.b).nazev}!`, "radost");
            await cekej(6000);
            await dokudMluvi();
            continue;
          }
          rekni(k.rec, k.nalada || "ukazuje");
          await cekej(KARTA_MS);
          await dokudMluvi();
        }
      }
    }
  }

  // Hodiny a adresa webu
  const hodiny = () => { $("cas").textContent = new Date().toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }); };
  hodiny(); setInterval(hodiny, 10000);
  document.querySelector(".adresa").textContent = location.host.replace(/^www\./, "");
  nactiRezii().finally(() => smycka());
  setInterval(nactiRezii, 15000);
  hlidej(); setInterval(hlidej, 120000);
  nactiZive(); setInterval(nactiZive, 60000);
  // Kliknutí odemkne hlas (prohlížeč bez něj stránce mluvit nedovolí).
  addEventListener("click", () => { $("hlas-klik").hidden = true; try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch {} });
  if (params.get("diag") === "1") {
    const d = el("div", "diag", ""); document.body.append(d);
    setInterval(() => { const cz = (window.speechSynthesis?.getVoices() || []).filter((v) => /^cs/i.test(v.lang));
      d.textContent = `HLAS · české hlasy: ${cz.length}${cz.length ? ` (${cz.map((v) => v.name).join(", ")})` : ""} · vybraný: ${hlasCz()?.name || "–"} · ` +
        `zapnuto: ${rezie.hlas === false ? "NE" : "ano"} · zdroj: ${rezie.hlasZdroj || "prohlizec"} · kanál vysílá: ${zivePrave ? "ano" : "NE"}${rezie.hlasVzdy ? " (mluví i tak)" : ""} · ` +
        `přečteno: ${hlasStav.ok} · chyba: ${hlasStav.chyba || "–"} · ${hlasStav.duvod ? `mlčí: ${hlasStav.duvod}` : `poslední: ${hlasStav.posledni || "–"}`}`; }, 1500);
  }
})();
