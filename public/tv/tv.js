// Herní puls TV – overlay pro OBS (2026-12-04). Jen čte veřejná data webu (/api/...), nic nezapisuje.
// Bloky se střídají: zprávy dne → zdarma → slevy → vychází → aktualizace → esport. Puls u každé karty „mluví“ (bublina).
// Režie (2026-12-05): každých 15 s si čte /tv/rezie (dřív /api/tv) (pauza, skryté položky, vypnuté bloky, schvalování, „Puls řekne“, pruh,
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
  // Věty Pulse (2026-12-07, přání Michala: „víc pro hráče, víc lidsky“). Každá má víc znění, vybírá se náhodně a stejná
  // nepadne dvakrát po sobě. Jsou to jen spojovací věty a vtípky – fakta (hry, ceny, data) jsou vždy z dat webu.
  const naposled = {};
  const R = (klic, moznosti) => { const a = moznosti.filter(Boolean); if (a.length < 2) return a[0] || "";
    let x; do x = a[Math.floor(Math.random() * a.length)]; while (x === naposled[klic]); naposled[klic] = x; return x; };
  const pozdrav = () => { const h = new Date().getHours();
    return h < 5 ? "Ahoj, noční hráči!" : h < 10 ? "Dobré ráno, hráči!" : h < 12 ? "Ahoj, hráči!" : h < 18 ? "Zdravím všechny u obrazovek!" : h < 23 ? "Dobrý večer, hráči!" : "Ahoj, noční hráči!"; };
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
    // Režie z /tv/rezie – jen s klíčem TV (cookie hp_tv), ne veřejně (2026-12-10).
    let r = null; try { const o = await fetch("/tv/rezie", { cache: "no-store" }); r = o.ok ? await o.json() : null; } catch { /* nechá poslední stav */ }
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
        steam: h.obchod === "steam" ? steamId(h.id) : "", rec: `${R("mim", ["Mimořádná zpráva!", "Stop, tohle musíte vědět!", "Čerstvě z obchodů!"])} ${h.nazev} je právě teď zdarma${h.do ? `, platí to ${zbyvaRec(h.do)}` : ""}.` });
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
    if (rezie.pauza) { rekni(R("pauza", ["Dáváme si krátkou pauzu. Hned jsme zpátky!", "Jdu si dobít baterky. Za chvilku jsem tu!", "Krátká pauza – nikam neodcházejte!"]), "spanek"); while (rezie.pauza) await cekej(60000); }
    if (obnovit) return;
    if (rekniCeka) { const t = rekniCeka; rekniCeka = ""; rekni(t, "ukazuje", true, true); await cekej(Math.max(7000, t.length * 70)); await dokudMluvi(); }
    while (mimoradne.length && !rezie.schvalovani) {
      const k = mimoradne.shift();
      if (b && !kartaSmi({ nazev: "Mimořádně" }, k)) continue;
      kartaPoradi = [0, 0]; ukazKartu(k); rekni(k.rec, k.nalada || "ukazuje", true, false, k.druh); await cekej(KARTA_MS); await dokudMluvi();
    }
  }

  // ---------- Data → bloky karet ----------
  async function sestavBloky() {
    const [ranni, katalog, vydani, akt, esport, clanky, radar, vn, vyroci, akce, servery, speedrun, ceske] = await Promise.all([api("ranni"), api("katalog"), api("vydani?limit=12"),
      api("aktualizace"), api("esport"), api("clanky"), api("radar"), api("vyssi-nizsi"), api("vyroci"), api("akce"), api("servery"), null,
      api("clanky?jazyk=cs&limit=30")]); // pás dole: jen české nadpisy (2026-12-06)
    const zive = await api("zive"); // pravý sloupec: živé české streamy (2026-12-06)
    const zaj = await api("zajimavosti");
    const hitparada = await api("hitparada"); // obrázky her pro žebříček (2026-12-07)
    const bloky = [];
    const seznamClanku = Array.isArray(clanky) ? clanky : clanky?.clanky || [];
    const obrClanku = new Map(seznamClanku.map((c) => [String(c.id), https(c.obrazek)]));
    const zpravy = (ranni?.body || []).slice(0, 5).map((b, i, a) => ({ stitek: `Zpráva ${i + 1} z ${a.length} · sestavila AI`, druh: "ai", nadpis: b.nadpis, text: b.text, obrazek: obrClanku.get(String(b.clanek)) || "",
      meta: [b.zdroj && `Zdroj: ${b.zdroj}`], rec: `${b.nadpis}. ${b.text}`, fronta: { nazev: b.nadpis, info: b.zdroj || "", obrazek: obrClanku.get(String(b.clanek)) || "" } }));
    // Zajímavosti od AI (z podkladů webu, 1× za hodinu) – 2 nejnovější (2026-12-06).
    const zajK = (zaj?.zajimavosti || []).slice(0, 2).map((z) => ({ stitek: "Zajímavost · napsala AI", druh: "ai", nadpis: z.nadpis, text: z.text,
      meta: [z.zdroj && `Podle: ${z.zdroj}`], rec: `${z.nadpis}. ${z.text}`, nalada: "premysli", fronta: { nazev: z.nadpis, info: "zajímavost" } }));
    const pridatZaj = () => { if (zajK.length) bloky.push({ nazev: "Věděli jste?", uvod: R("u-zaj", ["Čas na zajímavost! Tohle jsem na webu vyšťoural.", "Malá pauza na kuriozitu ze světa her. Věděli jste tohle?", "A teď něco, čím můžete ohromit kámoše u hraní.", "Zajímavost na zub! Poslouchejte."]), karty: zajK }); };
    if (zpravy.length) bloky.push({ nazev: "Zprávy dne", uvod: R("u-zpr", [`${pozdrav()} Tady Puls a mám pro vás čerstvou várku herních novinek.`, `${pozdrav()} Kafe mám, data mám, můžeme začít. Tady jsou dnešní novinky!`, "Herní svět nespí a já taky ne. Pojďme se mrknout, co se děje.", `${pozdrav()} Jedeme! Tohle se dneska děje ve světě her.`, "Novinky jsou čerstvě z trouby. Tak pojďme na to!"]), karty: zpravy });
    const zdarma = vsechnyZdarma(katalog).slice(0, 8).map((h) => ({ stitek: "Zdarma teď", druh: "zdarma", nadpis: h.nazev,
      obrazek: h.obrazek, velke: "Zdarma", meta: [h.obchod === "steam" ? "Steam" : h.obchod === "epic" || !h.platformy ? "Epic Games Store" : h.platformy, h.do ? zbyva(h.do) : (h.platformy ? "do vyčerpání" : "")],
      rec: R("k-zd", [`${h.nazev} je teď zdarma na ${kdeZdarma(h)}`, `Berte, dokud je čas: ${h.nazev}, zdarma na ${kdeZdarma(h)}`, `Dárek pro vás: ${h.nazev}, zdarma na ${kdeZdarma(h)}`]) +
        `${h.do ? `, platí to ${zbyvaRec(h.do)}` : h.platformy ? ", dokud nedojdou klíče" : ""}. ` +
        (h.predplatne ? `Pozor, potřebujete k tomu ${h.predplatne}.` : R("k-zd2", ["Stačí si hru vyzvednout a zůstane vám natrvalo.", "Vyzvednout, a máte ji navždy.", "Jedno kliknutí a je vaše natrvalo."])) + (h.cestina?.rozhrani ? " A má i češtinu!" : ""),
      nalada: "radost", steam: h.obchod === "steam" ? steamId(h.id) : "", fronta: { nazev: h.nazev, info: "zdarma", obrazek: h.obrazek, druh: "zdarma", steam: h.obchod === "steam" ? steamId(h.id) : "" } }));
    pridatZaj();
    if (zdarma.length) bloky.push({ nazev: "Hry zdarma", uvod: R("u-zd", [`A teď to nejlepší: hry úplně zadarmo! Mám jich tu ${zdarma.length}.`, `Kdo má rád dárky? ${pl(zdarma.length, "hru", "hry", "her")} si teď můžete vzít zadarmo.`, "Peněženka si oddychne – tyhle hry jsou teď zdarma.", "Bez placení a bez háčku. Tohle si můžete vzít zadarmo!"]), karty: zdarma });
    const slevy = (katalog?.steam_slevy || []).filter((h) => h.sleva >= 50).slice(0, 5).map((h) => ({ stitek: `Sleva −${h.sleva} %`, druh: "sleva", nadpis: h.nazev, obrazek: h.obrazek,
      velke: kc(h.cena, h.mena), puvodni: h.puvodni ? kc(h.puvodni, h.mena) : "", meta: ["Steam", h.cestina?.rozhrani && "CZ texty"], rec: R("k-sl", [`${h.nazev} je ve slevě ${h.sleva} procent${h.puvodni ? `, z původních ${kcRec(h.puvodni, h.mena)}` : ""} teď za ${kcRec(h.cena, h.mena)}.`,
        `${h.nazev} teď koupíte za ${kcRec(h.cena, h.mena)}. To je sleva ${h.sleva} procent!`, `Mínus ${h.sleva} procent! ${h.nazev} teď stojí jen ${kcRec(h.cena, h.mena)}.`]) +
        `${h.konecSlevy && zbyvaRec(h.konecSlevy) ? ` Sleva platí ${zbyvaRec(h.konecSlevy)}.` : ""}${h.cestina?.dabing ? " Hra má i český dabing." : h.cestina?.rozhrani ? " Hra má české texty." : ""}`,
      nalada: "radost", steam: steamId(h.id), fronta: { nazev: h.nazev, info: `−${h.sleva} % · ${kc(h.cena, h.mena)}`, obrazek: h.obrazek, druh: "sleva", steam: steamId(h.id) } }));
    if (slevy.length) bloky.push({ nazev: "Největší slevy", uvod: R("u-sl", ["Čas na lov slev! Tohle teď na Steamu stojí zlomek ceny.", "Prázdná peněženka? Tyhle slevy ji moc nezatíží.", "Slevy, slevy, slevy! Mrkněte, co se teď vyplatí.", "Kdo čekal na slevu, možná se dočkal. Jdeme na to."]), karty: slevy });
    const brzy = (vydani?.hry || []).filter((h) => h.presne && Date.parse(h.datum) > Date.now() - 864e5).slice(0, 5).map((h) => ({ stitek: "Brzy vyjde", druh: "ai", nadpis: h.nazev,
      obrazek: h.obrazek, velke: dny(h.datum), meta: [new Date(h.datum).toLocaleDateString("cs-CZ"), ...(h.platformy || []).slice(0, 3), h.cestina > 0 && (h.cestina === 2 ? "CZ dabing" : "CZ texty")],
      rec: R("k-brzy", [`${h.nazev} vychází ${dny(h.datum)}.`, `Zapište si do kalendáře: ${h.nazev} vychází ${dny(h.datum)}.`, `Odpočet pro ${h.nazev}: hra vychází ${dny(h.datum)}.`]), fronta: { nazev: h.nazev, info: dny(h.datum), obrazek: h.obrazek } }));
    if (brzy.length) bloky.push({ nazev: "Brzy vyjde", uvod: R("u-brzy", ["Na co se těšit? Tohle brzy vychází.", "Kalendář hráče: tyhle hry jsou za dveřmi.", "Připravte si místo na disku – tohle brzy dorazí.", "Odpočet běží! Tyhle hry vycházejí už brzy."]), karty: brzy });
    const patche = (akt?.polozky || []).filter((p) => p.stav === "hotovo" && p.shrnuti).slice(0, 4).map((p) => ({ stitek: "Aktualizace · shrnula AI", druh: "ai", nadpis: `${p.hra}: ${p.nadpis}`,
      obrazek: p.obrazek, steam: steamId(p.steam_id || p.appid), text: p.shrnuti, meta: ["Podle oficiálního oznámení na Steamu"], rec: `${p.hra}. ${p.shrnuti}`,
      fronta: { nazev: p.hra, info: "nová aktualizace", obrazek: p.obrazek, steam: steamId(p.steam_id || p.appid) } }));
    if (patche.length) bloky.push({ nazev: "Co přinesly aktualizace", uvod: R("u-pat", ["Co přinesly nové patche? Prošel jsem to za vás.", "Updaty, opravy, novinky – tady je přehled aktualizací.", "Vývojáři nezaháleli. Tohle přinesly nové aktualizace.", "Patch notes v kostce, ať nemusíte číst stránky textu."]), karty: patche });
    const zapasy = [...(esport?.zive || []), ...(esport?.pristi || []), ...(esport?.vysledky || []).slice(0, 3)].slice(0, 4).map((z) => {
      const t = z.tymy || [], jm = `${t[0]?.nazev || "?"} vs. ${t[1]?.nazev || "?"}`;
      const skore = z.stav === "not_started" ? "" : `${t[0]?.skore ?? "–"} : ${t[1]?.skore ?? "–"}`;
      return { stitek: z.stav === "running" ? "Esport · právě se hraje" : z.stav === "finished" ? "Esport · výsledek" : "Esport · příští zápas", druh: "ai", nadpis: jm,
        obrazek: t.find((x) => x.nas)?.logo, velke: skore || (z.zacatek ? casCz(z.zacatek) : ""), meta: [z.hra, z.liga], rec: `${z.hra}: ${jm}${skore ? `, skóre ${skore}` : ""}.`,
        fronta: { nazev: jm, info: skore || (z.zacatek ? casCz(z.zacatek) : z.hra), obrazek: t.find((x) => x.nas)?.logo } };
    });
    if (zapasy.length) bloky.push({ nazev: "České týmy v esportu", uvod: R("u-esp", ["Esportová chvilka! Jak si vedou naši?", "Fandíme! Tady jsou české a slovenské týmy v akci.", "Čas na esport – držíme palce našim!"]), karty: zapasy });
    // Na radaru: rekordně nízké ceny a hry, které rostou (bez streamerů).
    const radarK = (radar?.udalosti || []).filter((u) => u.typ === "cena" || (u.typ === "trend" && u.oblast !== "cesko")).slice(0, 4).map((u) => u.typ === "cena"
      ? { stitek: "Na radaru · nejnižší cena", druh: "sleva", nadpis: u.hra, obrazek: u.obrazek, velke: kc(u.cena, u.mena), puvodni: u.puvodni ? kc(u.puvodni, u.mena) : "",
          steam: steamId(u.odkaz), meta: [`nejlevněji od ${new Date(u.od).toLocaleDateString("cs-CZ")}`, u.zdroj], rec: `${u.hra} je teď nejlevnější od začátku našeho měření, za ${kcRec(u.cena, u.mena)}.`, nalada: "radost",
          fronta: { nazev: u.hra, info: `rekordní cena ${kc(u.cena, u.mena)}`, obrazek: u.obrazek, druh: "sleva", steam: steamId(u.odkaz) } }
      : { stitek: "Na radaru · roste", druh: "ai", nadpis: u.hra, obrazek: u.obrazek, steam: steamId(u.odkaz), velke: u.zmena != null ? `+${u.zmena} %` : "roste", meta: [u.zdroj],
          rec: `${u.hra} teď výrazně roste.`, fronta: { nazev: u.hra, info: "roste", obrazek: u.obrazek } });
    if (radarK.length) bloky.push({ nazev: "Na radaru", uvod: R("u-rad", ["Radar pípá! Tohle se teď ve hrách hýbe.", "Co se ve hrách právě děje? Mrkneme na radar.", "Rekordní ceny a hry, které letí nahoru – tady je radar."]), karty: radarK });
    // Nejhranější na Steamu (24h špička).
    const hrane = (katalog?.steam_hrane || []).slice(0, 5).map((h, i) => ({ stitek: `Nejhranější na Steamu · ${i + 1}. místo`, druh: "ai", nadpis: h.nazev, obrazek: h.obrazek, steam: steamId(h.id),
      velke: Number(h.hracu) ? Number(h.hracu).toLocaleString("cs-CZ") : "", text: "hráčů najednou ve špičce za posledních 24 hodin", meta: ["Steam"],
      rec: R("k-hr", [`Na ${i + 1}. místě je ${h.nazev}`, `${i + 1}. příčka patří hře ${h.nazev}`, `Místo číslo ${i + 1}: ${h.nazev}`]) + `${Number(h.hracu) ? `, ve špičce ${Number(h.hracu).toLocaleString("cs-CZ")} hráčů najednou` : ""}.`,
      fronta: { nazev: h.nazev, info: Number(h.hracu) ? `${Number(h.hracu).toLocaleString("cs-CZ")} hráčů` : "", obrazek: h.obrazek, steam: steamId(h.id) } }));
    if (hrane.length) bloky.push({ nazev: "Co se hraje na Steamu", uvod: R("u-hr", ["Co hraje celý svět? Tady je žebříček Steamu.", "Kolik lidí právě hraje? Tohle jsou nejhranější hry na Steamu.", "Miliony hráčů nemůžou mít pravdu… nebo můžou? Nejhranější hry na Steamu."]), karty: hrane });
    // Kvíz: vyšší, nebo nižší? (dvojice z denní minihry)
    const sada = Object.values(vn?.sady || {})[0];
    if (sada?.hry?.length >= 4) {
      const hry = [...sada.hry].sort(() => Math.random() - .5);
      const kvizy = [0, 2].map((i) => ({ kviz: true, otazka: sada.otazka, jednotka: sada.jednotka, a: hry[i], b: hry[i + 1], zdroj: sada.zdroj,
        fronta: { nazev: "Kvíz", info: `${hry[i].nazev} vs. ${hry[i + 1].nazev}` } }));
      bloky.push({ nazev: "Kvíz: vyšší, nebo nižší?", uvod: R("u-kv", ["Kvízová chvilka! Tipněte si v chatu, která hra vyhraje.", "Hádanka pro chat: vyšší, nebo nižší? Pište jedničku, nebo dvojku!", "Teď vy! Kvíz – kdo trefí víc správných odpovědí?"]), karty: kvizy });
    }
    // Odpočet nejbližší akce
    const ak = (akce?.akce || []).filter((a) => !a.zruseno).slice(0, 2).map((a) => ({ stitek: a.bezi ? "Akce · právě probíhá" : "Akce · odpočet", druh: "ai", nadpis: a.nazev,
      obrazek: a.obrazek, velke: a.bezi ? `končí ${dny(a.do)}` : zbyva(a.od).replace("ještě ", "za "), text: a.popis, meta: [new Date(a.od).toLocaleDateString("cs-CZ"), a.misto],
      rec: `${a.nazev}${a.bezi ? " právě probíhá" : ` začíná ${zbyva(a.od).replace("ještě ", "za ")}`}.`, fronta: { nazev: a.nazev, info: a.bezi ? "probíhá" : zbyva(a.od).replace("ještě ", "za "), obrazek: a.obrazek } }));
    if (ak.length) bloky.push({ nazev: "Akce a odpočty", uvod: R("u-ak", ["Zapište si do kalendáře – herní akce se blíží!", "Na jaké herní akce se chystáme? Tady je odpočet.", "Velké herní události na obzoru. Pojďme se podívat."]), karty: ak });
    // Před lety vyšlo
    const vyr = (vyroci?.hry || []).slice(0, 3).map((h) => ({ stitek: "Dnes před lety vyšlo", druh: "ai", nadpis: h.nazev, obrazek: h.obrazek, steam: steamId(h.steam),
      velke: `před ${pl(Number(h.pred) || 0, "rokem", "lety", "lety")}`, meta: [String(h.rok || "")], rec: `Dnes je to přesně ${pl(Number(h.pred) || 0, "rok", "roky", "let")}, co vyšla hra ${h.nazev}.`,
      fronta: { nazev: h.nazev, info: `${h.rok || ""}`, obrazek: h.obrazek, steam: steamId(h.steam) } }));
    if (vyr.length) bloky.push({ nazev: "Dnes v historii her", uvod: R("u-his", ["Malý výlet do historie her!", "Pamatujete si to? Dnes je herní výročí.", "Trochu nostalgie nikdy neuškodí. Dnes před lety vyšlo…"]), karty: vyr });
    // Blok „Čeští rekordmani“ (speedrun) vyřazen z TV – přání Michala 6. 12. 2026.
    // Stav serverů – jen když něco nejde, jinak krátké „vše běží“
    const problem = (servery?.sluzby || []).filter((x) => x.stav !== "ok" && x.stav !== "nezname");
    if (servery?.sluzby?.length) bloky.push({ nazev: "Stav serverů", uvod: problem.length ? R("u-srvp", ["Pozor, některé služby hlásí potíže.", "Hlášení z frontové linie: pár serverů zlobí."]) : R("u-srv", ["A na závěr: jak jsou na tom servery her?", "Rychlá kontrola serverů, ať víte, jestli můžete hrát."]),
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
    // Pravý sloupec a dlaždice (vzhled 2026-12-07): panely s obrázky, žebříček her, 3 dlaždice dole. Jen data, která web má.
    const num = (n) => Math.round(Number(n) || 0).toLocaleString("cs-CZ");
    const st = (Array.isArray(zive?.streamy) ? zive.streamy : []).filter((x) => x.zive).sort((a, b) => (b.divaci || 0) - (a.divaci || 0));
    const divakuCelkem = st.reduce((a, x) => a + (x.divaci || 0), 0);
    const obalHry = new Map((hitparada?.hry || []).map((h) => [normN(h.hra), https(h.obrazek)]));
    const obalSteam = (h) => [h.obchod === "steam" || /^\d+$/.test(String(h.id || "")) ? steamObal(steamId(h.id)) : "", h.obrazek].map(https).filter(Boolean);
    const P = [];
    const zd = vsechnyZdarma(katalog);
    if (zd.length) P.push({ klic: "zdarma", ikona: "🎁", nadpis: "Zdarma právě teď", velke: `${zd.length} ${zd.length === 1 ? "hra" : zd.length < 5 ? "hry" : "her"}`,
      male: zd.slice(0, 2).map((h) => h.nazev).join(", ").slice(0, 60), obaly: zd.slice(0, 3).map(obalSteam), max: 0 });
    if (st.length) P.push({ klic: "zive", ikona: "🔴", nadpis: "Živě v Česku", velke: `${num(st.length)} streamů`, male: `${num(divakuCelkem)} diváků`,
      radky: st.slice(0, 4).map((x) => ({ obr: https(x.profilovka), kulata: true, jm: x.jmeno || x.login, male: x.hra || "", hod: num(x.divaci), oko: true })), max: 3 });
    const sl = [...(katalog?.steam_slevy || [])].sort((a, b) => (b.sleva || 0) - (a.sleva || 0));
    if (sl.length) P.push({ klic: "slevy", ikona: "%", nadpis: "Slevy na Steamu",
      radky: sl.slice(0, 4).map((h) => ({ obr: steamObal(steamId(h.id)) || https(h.obrazek), jm: h.nazev, male: kc(h.cena, h.mena), hod: `−${h.sleva} %` })), max: 3 });
    const vy = (vydani?.hry || []).filter((h) => Date.parse(h.datum) > Date.now() - 864e5).slice(0, 4);
    if (vy.length) P.push({ klic: "vydani", ikona: "📅", nadpis: "Brzy vychází", radky: vy.map((h) => ({ obr: https(h.obrazek), jm: h.nazev, male: new Date(h.datum).toLocaleDateString("cs-CZ"), hod: dny(h.datum) })), max: 3 });
    const zap = [...(esport?.zive || []), ...(esport?.pristi || [])].slice(0, 4);
    if (zap.length) P.push({ klic: "esport", ikona: "🏆", nadpis: "Čeští v esportu", radky: zap.map((z) => { const t = z.tymy || [];
      return { obr: https(t.find((x) => x.nas)?.logo), jm: `${t[0]?.nazev || "?"} vs. ${t[1]?.nazev || "?"}`, male: z.hra || "",
        hod: z.stav === "running" ? "živě" : z.zacatek ? new Date(z.zacatek).toLocaleString("cs-CZ", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "" }; }), max: 3 });
    const sv = servery?.sluzby || [], prob = sv.filter((x) => x.stav !== "ok" && x.stav !== "nezname");
    if (sv.length) P.push({ klic: "servery", ikona: "🖥️", nadpis: "Herní servery", velke: prob.length ? `${prob.length} s potížemi` : "Vše běží", male: `sledujeme ${sv.length} služeb`,
      radky: prob.slice(0, 3).map((x) => ({ jm: x.nazev.replace(/\s*\(.*\)$/, ""), hod: x.stav === "vypadek" ? "výpadek" : "potíže" })), max: 3 });
    panely = P;
    // Žebříček: co se v Česku právě sleduje (živě); když nikdo nevysílá, týdenní hitparáda.
    const zh = (zive?.hry || []).slice(0, 4);
    zebricek = zh.length
      ? { ikona: "🎮", nadpis: "Co se teď sleduje", radky: zh.map((h, i) => ({ por: i + 1, obr: obalHry.get(normN(h.hra)) || "", jm: h.hra, male: pl(h.streamu || 0, "stream", "streamy", "streamů"), hod: num(h.divaci), oko: true })) }
      : (hitparada?.hry || []).length ? { ikona: "🎮", nadpis: "Hitparáda týdne", radky: hitparada.hry.slice(0, 4).map((h) => ({ por: h.poradi, obr: https(h.obrazek), jm: h.hra, hod: `${num(h.hodin)} h` })) } : null;
    // Dlaždice dole.
    const dnes = new Date().toDateString();
    const d1 = [
      ...(esport?.zive || []).map((z) => `Právě se hraje: ${z.tymy?.[0]?.nazev || "?"} vs. ${z.tymy?.[1]?.nazev || "?"} (${z.hra || "esport"})`),
      ...(esport?.pristi || []).filter((z) => new Date(z.zacatek).toDateString() === dnes).map((z) => `${z.hra || "Esport"}: ${z.tymy?.[0]?.nazev || "?"} vs. ${z.tymy?.[1]?.nazev || "?"} od ${new Date(z.zacatek).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })}`),
      ...(akce?.akce || []).filter((a) => !a.zruseno).slice(0, 2).map((a) => `${a.nazev} ${a.bezi ? "právě probíhá" : zbyva(a.od).replace("ještě ", "začíná za ")}`),
      ...(vyroci?.hry || []).slice(0, 2).map((h) => `Před ${pl(Number(h.pred) || 0, "rokem", "lety", "lety")} vyšla hra ${h.nazev}`),
    ];
    if (!d1.length && sv.length) d1.push(prob.length ? `${prob.length} herních služeb hlásí potíže` : "Všechny sledované herní servery běží");
    const d2 = [...vy.map((h) => `${h.nazev} – vychází ${dny(h.datum)}`), ...(katalog?.steam_nove || []).slice(0, 3).map((h) => `Nově na Steamu: ${h.nazev}`)];
    const d3 = [
      st.length && `Česká scéna: ${num(st.length)} živých streamů a ${num(divakuCelkem)} diváků`,
      (katalog?.steam_hrane || [])[0] && `Steam: ${katalog.steam_hrane[0].nazev} – ${num(katalog.steam_hrane[0].hracu)} hráčů najednou ve špičce`,
      (hitparada?.hry || [])[0] && `Hitparáda týdne: 1. ${hitparada.hry[0].hra} (${num(hitparada.hry[0].hodin)} hodin sledování)`,
      zd.length && `Zdarma si teď můžeš vzít ${zd.length} ${zd.length === 1 ? "hru" : zd.length < 5 ? "hry" : "her"}`,
    ].filter(Boolean);
    dlazdice = [d1, d2, d3];
    vykresliPanely();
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
  async function nactiZive() { if (rezie.pauza || vRamecku) return; try { const r = await fetch("/tv/zive"); const d = await r.json(); zivePrave = d.zive === true;
    // Hlavička (2026-12-07): ● ŽIVĚ a počet diváků kanálu – ze stejného dotazu, nic navíc.
    $("hlava-zive").hidden = !zivePrave; const n = Number(d.divaci) || 0; $("divaci-kanalu").hidden = !(zivePrave && n > 0);
    $("divaci-pocet").textContent = n >= 1000 ? `${(n / 1000).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })}K` : String(n); } catch { /* nevíme = ticho */ } }
  // Oprava 2026-12-06: cancel() hned před speak() Chrome ve Windows občas „zasekne“ a opakuje předchozí větu dokola.
  // Teď: rušit jen když opravdu mluví, novou větu pustit o chvilku později a držet odkaz na promluvu (jinak ji Chrome zahodí).
  let promluva = null, poradiHlasu = 0;
  const hlasStav = { ok: 0, chyba: "", posledni: "", duvod: "" };
  // Dlouhý text se čte po větách (2026-12-07): prohlížeče jednu dlouhou promluvu občas samy utnou. Mezi větami se
  // pusa na okamžik zavře – vypadá to přirozeně.
  const naVety = (t) => (String(t).match(/[^.!?…]+[.!?…]*["“”»)]*\s*/g) || [String(t)]).reduce((a, v) => {
    if (a.length && (a[a.length - 1] + v).length <= 150) a[a.length - 1] += v; else a.push(v);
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
        u.onstart = () => { if (promluva === davka) { pusa.mluvi = true; pusa.hranice = 0; titulekHlas(veta); } };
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
  const PUSA_X = [450, 500, 532, 566, 600, 634, 668, 702, 738, 770], PUSA_DY = [0, -10, -32, 40, -46, 38, -30, 20, -10, 0], PUSA_Y = 670; // souřadnice displeje Pulse (puls.webp)
  let audioKontext = null;
  function napojAnalyzator(z) {
    pusa.analyzator = null;
    try {
      audioKontext = audioKontext || new (window.AudioContext || window.webkitAudioContext)();
      // Uspaný kontext by zvuk ztlumil (šel by jen přes něj) – pak raději bez analyzátoru, pusa pojede podle událostí.
      if (audioKontext.state !== "running") { audioKontext.resume().catch(() => {}); return; }
      const zdroj = audioKontext.createMediaElementSource(z), an = audioKontext.createAnalyser();
      an.fftSize = 512; zdroj.connect(an); an.connect(audioKontext.destination);
      // Po dohrání odpojit (2026-12-10, audit): jinak by se při dlouhém vysílání hromadily nepoužité zvukové uzly.
      const uvolni = () => { try { zdroj.disconnect(); an.disconnect(); } catch { /* už odpojeno */ } if (pusa.analyzator === an) pusa.analyzator = null; };
      for (const ev of ["ended", "error", "pause"]) z.addEventListener(ev, uvolni, { once: true });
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
    if (aktivni !== pusa.aktivni) { pusa.aktivni = aktivni; robot.classList.toggle("mluvi", aktivni); robot.parentElement?.classList.toggle("mluvi", aktivni); }
    if (!pusaEl) return;
    const k = Math.round(pusa.a * 100) / 100;
    if (k === pusa.posledni) return;
    pusa.posledni = k;
    pusaEl.setAttribute("points", PUSA_X.map((x, i) => `${x},${(PUSA_Y + PUSA_DY[i] * k * (0.75 + 0.25 * Math.sin(t / 70 + i * 1.7))).toFixed(1)}`).join(" "));
  }
  requestAnimationFrame(pusaSnimek);

  // ---------- Puls ----------
  const robot = $("robot"), bublina = $("bublina-text");
  // 11 výrazů obličeje (2026-12-07, přání Michala): vybírá se podle obsahu zprávy. Kreslí je SVG v index.html (.pf-*).
  function vyberTvar(text, nalada = "", druh = "") {
    const t = String(text || "").toLowerCase();
    if (nalada === "spanek") return "spanek";
    if (/výpad|potíž|nefunguj|problém|hacker|únik dat|žalob|varov|pozor,/.test(t)) return "starost";
    if (/odklád|odlož|zruš|propouš|propust|uzavír|zavír|ukonč|zemřel|úmrt|smutn|skonč|konec vývoje/.test(t)) return "smutek";
    if (/mimořádn|nečekan|překvap|šok|rekord|poprvé v historii/.test(t)) return "prekvapeni";
    if (druh === "zdarma" || /zdarma|zadarmo|rozdáv/.test(t)) return "nadseni";
    if (/esport|turnaj|zápas|finále|liga|major|skóre| vs\. /.test(t)) return "cool";
    if (/skvělé recenze|nejlépe hodnocen|chválí|10\/10|9\/10|oblíben|nejlepší hr|miluj/.test(t)) return "srdce";
    if (druh === "sleva" || /slev|levněj|výprodej|nejlevněj|procent/.test(t)) return "mrk";
    if (nalada === "premysli" || /\?\s*$|věděli jste|zajímavost|kvíz|tipněte/.test(t)) return "premysli";
    if (nalada === "radost" || /vychází|vyšl[ao]|vydání|aktualizac|oznámen|odhal|trailer|nová hra|nový díl|dorazil|spušt/.test(t)) return "radost";
    return "usmev";
  }
  // Bublina = titulky: ukazuje právě čtený kousek (věty do 150 znaků). S hlasem prohlížeče se přepíná přesně se začátkem
  // věty (onstart), jinak podle délky textu.
  let titulkyCas = null;
  function ukazTitulek(t) {
    bublina.textContent = t;
    const bub = $("bublina"); bub.classList.remove("delsi", "dlouha");
    if (t.length > 120) bub.classList.add("dlouha"); else if (t.length > 85) bub.classList.add("delsi");
  }
  function titulekHlas(veta) { clearTimeout(titulkyCas); ukazTitulek(veta); }
  function rekni(text, nalada = "", prednost = false, rucne = false, druh = "") {
    const cele = String(text || "").replace(/\s+/g, " ").trim();
    robot.dataset.tvar = vyberTvar(cele, nalada, druh);
    const nahlas = mluv(cele, prednost, rucne);
    pusa.psani = !nahlas; // s hlasem se pusa řídí hlasem, bez něj během titulků
    clearTimeout(titulkyCas);
    const kusy = naVety(cele); let i = 0;
    const dalsi = () => {
      if (i >= kusy.length) { pusa.psani = false; return; }
      ukazTitulek(kusy[i]); const d = Math.max(2600, kusy[i].length * 62); i++;
      titulkyCas = setTimeout(dalsi, nahlas ? d + 1500 : d);
    };
    dalsi();
  }

  // ---------- Vykreslení ----------
  const hlavni = $("hlavni"), fronta = $("fronta");
  function kartaEl(k) {
    if (k.kviz) {
      const q = el("article", "karta kviz");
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
      const u = el("article", "karta uvodni");
      u.append(el("span", "uvodni-cislo", k.cislo), el("h2", "", k.nadpis), el("p", "", k.text));
      return u;
    }
    const c = el("article", "karta");
    const o = el("div", "karta-obr");
    const zdroje = [steamVelky(k.steam), k.obrazek].map(https).filter(Boolean);
    // Bez obrázku: barevná obálka se zdrojem a EKG křivkou.
    const bez = el("div", "obalka"); let h = 0; for (const ch of String(k.nadpis || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    bez.style.setProperty("--odstin", String(h % 360));
    const zdroj = String((k.meta || []).find((x) => /^Zdroj: /.test(x || "")) || "").replace(/^Zdroj: /, "") || k.stitek || "Herní puls";
    bez.append(el("span", "obalka-nazev", zdroj.slice(0, 40)), el("span", "obalka-ekg", ""));
    o.append(bez);
    if (zdroje.length) o.append(obr(zdroje));
    c.append(o, el("span", `karta-stitek ${k.druh || ""}`, k.stitek));
    const t = el("div", "karta-t");
    const h2 = el("h2", "", k.nadpis); if (String(k.nadpis || "").length > 58) h2.classList.add("delsi"); t.append(h2);
    if (k.velke) { const v = el("div", "podtitul"); if (k.puvodni) v.append(el("s", "", k.puvodni)); v.append(document.createTextNode(k.velke)); t.append(v); }
    if (k.text) t.append(el("p", "", k.text));
    const meta = (k.meta || []).filter(Boolean);
    if (meta.length) { const m = el("div", "karta-meta"); meta.forEach((x, i) => m.append(el("span", i === 0 ? "cip hlavni-cip" : /^CZ /.test(x) ? "cip cz" : "cip", x))); t.append(m); }
    c.append(t);
    // Tečky = pořadí karty v bloku (jako v návrhu).
    if (kartaPoradi[1] > 1) { const d = el("div", "karta-tecky"); for (let i = 0; i < Math.min(8, kartaPoradi[1]); i++) d.append(el("i", i === kartaPoradi[0] ? "on" : "")); c.append(d); }
    return c;
  }
  // ---------- Pravý sloupec a dlaždice (vzhled 2026-12-07) ----------
  // Horní panel: střídá se po 15 s (zdarma, slevy, živě, vydání, esport, servery…), panel k tématu právě běžícího bloku
  // se přeskočí. Dolní panel: žebříček nejsledovanějších her v Česku (živě). Dlaždice dole: 3 témata, texty se střídají.
  let panely = [], panelI = 0, aktualniBlok = "", zebricek = null, dlazdice = [[], [], []], kartaPoradi = [0, 0];
  const TEMA = { "Hry zdarma": "zdarma", "Největší slevy": "slevy", "Brzy vyjde": "vydani", "České týmy v esportu": "esport", "Stav serverů": "servery", "Zprávy dne": "zpravy" };
  const OKO = () => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", "M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"); p.setAttribute("fill", "currentColor"); s.append(p); return s; };
  const mini = (r) => { const z = el("span", "mini", String(r.jm || "?").trim().charAt(0).toUpperCase()); let h = 0; for (const ch of String(r.jm || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; z.style.setProperty("--odstin", String(h % 360)); return z; };
  function radekEl(r) {
    const d = el("div", "radek");
    if (r.por != null) d.append(el("span", "por", String(r.por)));
    if (r.obr !== undefined) d.append(obr(r.obr ? [r.obr] : [], r.kulata ? "kulata" : "", () => mini(r)));
    const j = el("span", "jm", r.jm); if (r.male) j.append(el("small", "", r.male)); d.append(j);
    if (r.hod) { const x = el("span", "hod"); if (r.oko) x.append(OKO()); x.append(document.createTextNode(r.hod)); d.append(x); }
    return d;
  }
  function panelEl(cil, p) {
    const h = el("h4", ""); h.append(el("span", "ik", p.ikona), document.createTextNode(p.nadpis));
    const o = el("div", "obsah");
    if (p.velke) { const v = el("div", "velke-cislo", p.velke); if (p.male) v.append(el("small", "", p.male)); o.append(v); }
    if (p.obaly?.length) { const b = el("div", "obaly"); for (const u of p.obaly.slice(0, 3)) b.append(obr(u, "", () => el("span", "bez-obal", ""))); o.append(b); }
    for (const r of (p.radky || []).slice(0, p.max || 5)) o.append(radekEl(r));
    cil.replaceChildren(h, o);
  }
  function vykresliPanely() {
    const vhodne = panely.filter((p) => p.klic !== TEMA[aktualniBlok]);
    if (vhodne.length) panelEl($("panel-horni"), vhodne[panelI % vhodne.length]);
    if (zebricek) panelEl($("panel-zebricek"), zebricek);
    dlazdice.forEach((seznam, i) => { if (!seznam.length) return; const t = $(`dlazdice-${i + 1}`);
      t.querySelector("span").replaceWith(el("span", "", seznam[panelI % seznam.length]));
      t.classList.remove("dl-t"); void t.offsetWidth; t.classList.add("dl-t"); }); // znovu animace příjezdu
    panelI++;
  }
  setInterval(vykresliPanely, 15000);
  function vykresliFrontu() { /* nahrazeno panely z webu (vykresliPanely) */ }

  // Předěl mezi bloky: 2,4 s pruh s názvem bloku (jen transform/opacity – levné i pro OBS).
  function predel(nazev, cislo) {
    $("predel-nazev").textContent = nazev; $("predel-cislo").textContent = cislo;
    const p = $("predel"); p.classList.remove("on"); void p.offsetWidth; p.classList.add("on");
    return cekej(2400);
  }
  { const c = $("castice"); for (let i = 0; i < 16; i++) { const t = el("i", "", ""); t.style.setProperty("--x", `${(i * 61) % 100}%`);
      t.style.setProperty("--d", `${14 + (i * 7) % 12}s`); t.style.setProperty("--z", `${-(i * 3.1) % 14}s`); t.style.setProperty("--s", `${4 + (i % 4) * 2}px`); c.append(t); } }
  // Rozmazaný obrázek hry přes celé pozadí vyřazen (2026-12-07, nový vzhled): velký obrázek je teď přímo v kartě a živé
  // rozmazávání přes celou obrazovku zatěžovalo grafiku (sekání v OBS).
  function ukazKartu(k) {
    const stara = hlavni.firstElementChild;
    if (stara) { stara.classList.add("odjezd"); setTimeout(() => stara.remove(), 600); }
    const ke = kartaEl(k); ke.style.setProperty("--karta-ms", `${k.uvodni ? 4000 : KARTA_MS}ms`); hlavni.append(ke);
  }
  // Hlavička: právě běžící blok a dva další (jako „Zprávy · Novinky · Herní svět“ v návrhu).
  function navBloku(bloky, ted) {
    const dalsi = [];
    for (let i = 0, j = ted; i < bloky.length && dalsi.length < 3; i++, j = (j + 1) % bloky.length) if (blokSmi(bloky[j]) || j === ted) dalsi.push(bloky[j].nazev);
    const nav = $("hlava-bloky"); nav.replaceChildren();
    dalsi.forEach((n, i) => { if (i) nav.append(el("i", "tecka-sep")); nav.append(el("span", i === 0 ? "ted" : "", n)); });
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
      if (!bloky.length) { $("hlava-bloky").replaceChildren(el("b", "", "Data se načítají…")); rekni(R("nacitam", ["Chvilku strpení, sbírám data z webu…", "Moment, načítám čerstvé novinky…"]), "premysli"); await cekej(30000); continue; }
      for (const [bi, b] of bloky.entries()) {
        await obsluhaRezie();
        if (obnovit) break;
        const karty = b.karty.filter((k) => kartaSmi(b, k));
        if (!blokSmi(b) || !karty.length) continue;
        preskocit = false;
        aktualniBlok = b.nazev; vykresliPanely();
        navBloku(bloky, bi);
        vystav(bloky, bi, -1);
        await predel(b.nazev, `${bi + 1} / ${bloky.length}`);
        if (preskocit || obnovit) continue;
        kartaPoradi = [0, 0];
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
          kartaPoradi = [karty.indexOf(k), karty.length];
          ukazKartu(k); vykresliFrontu(karty.concat((dalsiBlok?.karty || []).filter((x) => kartaSmi(dalsiBlok, x))), karty.indexOf(k));
          if (k.kviz) {
            rekni(`${k.otazka} Jednička: ${k.a.nazev}, nebo dvojka: ${k.b.nazev}? Pište do chatu!`, "premysli");
            await cekej(Math.max(9000, KARTA_MS));
            await dokudMluvi();
            if (preskocit) break;
            const vyhra = Number(k.a.hodnota) >= Number(k.b.hodnota) ? 1 : 2;
            const karta = hlavni.lastElementChild; karta?.classList.add("odhaleno"); karta?.querySelector(`.kviz-hra[data-i="${vyhra}"]`)?.classList.add("vitez");
            rekni(R("kv-ok", [`Správně je ${vyhra === 1 ? "jednička" : "dvojka"}: ${(vyhra === 1 ? k.a : k.b).nazev}!`, `A vítězem je… ${(vyhra === 1 ? k.a : k.b).nazev}! Kdo tipnul ${vyhra === 1 ? "jedničku" : "dvojku"}, má bod.`, `Je to ${vyhra === 1 ? "jednička" : "dvojka"} – ${(vyhra === 1 ? k.a : k.b).nazev}! Trefili jste to?`]), "radost");
            await cekej(6000);
            await dokudMluvi();
            continue;
          }
          rekni(k.rec, k.nalada || "ukazuje", false, false, k.druh);
          await cekej(KARTA_MS);
          await dokudMluvi();
        }
      }
    }
  }

  // Hodiny a adresa webu
  const hodiny = () => { const d = new Date(); $("cas").textContent = d.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
    const dt = d.toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", year: "numeric" }); $("datum").textContent = dt.charAt(0).toUpperCase() + dt.slice(1); };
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
