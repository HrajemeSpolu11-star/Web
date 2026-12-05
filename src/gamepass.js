// Xbox Game Pass – katalog her pro Česko (2026-12-04). Oficiální veřejné seznamy Microsoftu bez klíče:
//  • catalog.gamepass.com/sigls/v2 – ID produktů v Game Passu (PC ~430, konzole ~1 000),
//  • displaycatalog.mp.microsoft.com – názvy produktů (po 20, šablona „browse“ ≈ 13 kB na hru).
// Jednou denně (Cron psaní, jen na Workers Paid – ~60 podrequestů) se uloží 1 řádek nastaveni.gamepass s normalizovanými názvy.
// Stránka hry pak ukáže „V Game Passu“ podle PŘESNÉ shody názvu (stejné párování jako GOG/Epic) – nic se nedomýšlí.
import { normNazev } from "./hra-data.js";

const SIGLS = { pc: "fdd9e2a7-0fee-49f6-ad69-4354098401ff", konzole: "f6f1f99f-9b49-4ccd-b3bf-4d9767a77f5e" };
const UA = { "User-Agent": "HerniPuls/1.0 (+https://web.hernipuls.workers.dev)" };

// Odstraní přívěsky, které Microsoft přidává k názvům (™, „for Windows“, „Standard Edition“…), aby šly spárovat se Steamem.
export function cistyNazevMs(t) {
  return String(t || "").replace(/[®™©]/g, "")
    .replace(/\s*[-–—:]\s*(windows( 10| 11)?( edition)?|pc|xbox series x\|s|xbox one|game preview)\s*$/i, "")
    .replace(/\s*\((windows( 10| 11)?|pc|game preview)\)\s*$/i, "")
    .replace(/\s+for windows( 10| 11)?\s*$/i, "")
    .replace(/\s*[-–—:]?\s*standard edition\s*$/i, "")
    .trim();
}

async function idsSeznamu(id) {
  const r = await fetch(`https://catalog.gamepass.com/sigls/v2?id=${id}&language=cs-cz&market=CZ`, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Game Pass seznam HTTP ${r.status}`);
  const d = await r.json();
  return (Array.isArray(d) ? d : []).map((x) => x?.id).filter((x) => /^[A-Z0-9]{12}$/.test(x || ""));
}

export async function sestavGamePass(env) {
  const [pc, konzole] = await Promise.all([idsSeznamu(SIGLS.pc), idsSeznamu(SIGLS.konzole)]);
  const vse = [...new Set([...pc, ...konzole])].slice(0, 2000);
  const nazvy = new Map(), tituly = new Map(); // tituly = název pro zobrazení (2026-12-05, změny katalogu)
  for (let i = 0; i < vse.length; i += 20) {
    const davka = vse.slice(i, i + 20);
    try {
      const r = await fetch(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${davka.join(",")}&market=CZ&languages=cs-cz&fieldsTemplate=browse`,
        { headers: UA, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const d = await r.json();
      for (const p of d?.Products || []) {
        const t = p?.LocalizedProperties?.[0]?.ProductTitle;
        if (p?.ProductId && t) { nazvy.set(p.ProductId, normNazev(cistyNazevMs(t))); tituly.set(p.ProductId, cistyNazevMs(t).slice(0, 120)); }
      }
    } catch { /* jedna dávka nevadí – zkusí se zítra */ }
  }
  const prevod = (ids) => [...new Set(ids.map((x) => nazvy.get(x)).filter(Boolean))].sort();
  const data = { cas: Date.now(), pc: prevod(pc), konzole: prevod(konzole), t: Object.fromEntries(tituly) };
  if (data.pc.length + data.konzole.length < 50) throw new Error(`Game Pass: málo názvů (${nazvy.size}) – neukládám`);
  // Změny katalogu (2026-12-05): porovnání ID produktů se včerejškem → „Nově v Game Passu“ / „Zmizelo z Game Passu“ v Herním radaru.
  // Stejný jediný řádek navíc (gamepass_zmeny, 1 zápis denně). Při prvním běhu (bez starých ID) se nic nehlásí.
  const zmeny = [];
  try {
    const st = await env.DB.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'gamepass'").first();
    const old = st ? JSON.parse(st.hodnota) : null;
    if (old?.t && Object.keys(old.t).length > 50) {
      const pcSet = new Set(pc), stare = new Set(Object.keys(old.t));
      const pribylo = [...tituly.keys()].filter((id) => !stare.has(id));
      const zmizelo = [...stare].filter((id) => !vse.includes(id));
      // Pojistka: výpadek části katalogu by vypadal jako stovky změn – takový den se nehlásí.
      if (pribylo.length <= 60 && zmizelo.length <= 60) {
        for (const id of pribylo) zmeny.push({ cas: data.cas, typ: "pribylo", hra: tituly.get(id), pc: pcSet.has(id) });
        for (const id of zmizelo) zmeny.push({ cas: data.cas, typ: "zmizelo", hra: old.t[id] });
      }
    }
  } catch { /* bez změn */ }
  const dotazy = [env.DB.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('gamepass', ?, NULL)
    ON CONFLICT(klic) DO UPDATE SET hodnota = excluded.hodnota`).bind(JSON.stringify(data))];
  if (zmeny.length) {
    let dosud = [];
    try { const r = await env.DB.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'gamepass_zmeny'").first(); dosud = r ? JSON.parse(r.hodnota) : []; } catch { /* nic */ }
    const seznam = [...zmeny, ...dosud].filter((z) => z.cas > data.cas - 30 * 86400e3).slice(0, 200);
    dotazy.push(env.DB.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('gamepass_zmeny', ?, NULL)
      ON CONFLICT(klic) DO UPDATE SET hodnota = excluded.hodnota`).bind(JSON.stringify(seznam)));
  }
  await env.DB.batch(dotazy);
  return { pc: data.pc.length, konzole: data.konzole.length, zmeny: zmeny.length };
}

// Čtení pro stránky her (mezipaměť v instanci 1 h).
let mez = { cas: 0, pc: new Set(), konzole: new Set() };
export async function vGamePassu(db, nazev) {
  if (Date.now() - mez.cas > 3600e3) {
    try {
      const r = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'gamepass'").first();
      const d = r ? JSON.parse(r.hodnota) : {};
      mez = { cas: Date.now(), pc: new Set(d.pc || []), konzole: new Set(d.konzole || []) };
    } catch { mez.cas = Date.now(); }
  }
  const n = normNazev(cistyNazevMs(nazev));
  const pc = mez.pc.has(n), konzole = mez.konzole.has(n);
  return pc || konzole ? { pc, konzole } : null;
}
