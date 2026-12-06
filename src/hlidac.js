// Databáze her ze Steamu (čeština + ceny), historie cen a hlídač cen s push upozorněním.
//  • steam_hry: hry z katalogu, z vyhledávání a hlídané hry. Čeština z appdetails (pole supported_languages),
//    ceny v Kč z price_overview (až 100 her jedním požadavkem).
//  • ceny_historie: nejnižší cena za každý den → „nejnižší cena za 90 dní“.
//  • hlidani: kdo (push odběr) hlídá kterou hru a za jakou cenu.
// Běží v Cronu "40 * * * *" (spolu s videi a klipy): max 3 požadavky na ceny + 12 na jazyky.
import { normNazev } from "./hra-data.js";
import { denPraha } from "./psani.js";
import { zajistiSchemaPush } from "./push.js";

const UA = "HerniPulsBot/0.1 (+https://github.com/HrajemeSpolu11-star/Web)";
const JAZYKU_NA_BEH = 12;
const CEN_POZADAVKU = 3; // × 100 her
export const MAX_HLIDANYCH = 200; // hlídaných her na jedno zařízení (seznam přání může být delší)

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS steam_hry (id TEXT PRIMARY KEY, nazev TEXT NOT NULL, norm TEXT NOT NULL, obrazek TEXT,
     cestina INTEGER, cena REAL, puvodni REAL, sleva INTEGER DEFAULT 0, mena TEXT, zdarma INTEGER DEFAULT 0, vychazi INTEGER DEFAULT 0,
     kladne INTEGER, recenzi INTEGER, jazyky_cas INTEGER, cena_cas INTEGER, pridano INTEGER)`,
  `CREATE INDEX IF NOT EXISTS idx_steam_hry_norm ON steam_hry(norm)`,
  `CREATE INDEX IF NOT EXISTS idx_steam_hry_cestina ON steam_hry(cestina, sleva)`,
  // Lokalizační radar (2026-11-28): změny češtiny zjištěné při pravidelné kontrole jazyků (nová tabulka, malá).
  `CREATE TABLE IF NOT EXISTS cestina_zmeny (id TEXT NOT NULL, nazev TEXT, den TEXT NOT NULL, z INTEGER, na INTEGER, cas INTEGER, PRIMARY KEY (id, den))`,
  `CREATE TABLE IF NOT EXISTS ceny_historie (id TEXT NOT NULL, den TEXT NOT NULL, cena REAL NOT NULL, sleva INTEGER, PRIMARY KEY (id, den))`,
  `CREATE TABLE IF NOT EXISTS hlidani (odber_id TEXT NOT NULL, steam_id TEXT NOT NULL, nazev TEXT, cil REAL,
     upozorneno REAL, cas INTEGER, PRIMARY KEY (odber_id, steam_id))`,
  `CREATE INDEX IF NOT EXISTS idx_hlidani_hra ON hlidani(steam_id)`,
];
let schemaHotova = false;
// Doplněné sloupce (Co dnes hrát): žánry Steamu (čísla), režim hraní (bity), počet doporučení, Metacritic.
const NOVE_SLOUPCE = ["zanry TEXT", "rezim INTEGER", "doporuceni INTEGER", "metacritic INTEGER"];
export async function zajistiSchemaHlidac(db) {
  if (schemaHotova) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  const { results } = await db.prepare("PRAGMA table_info(steam_hry)").all();
  const ma = new Set(results.map((r) => r.name));
  for (const sl of NOVE_SLOUPCE) if (!ma.has(sl.split(" ")[0])) await db.prepare(`ALTER TABLE steam_hry ADD COLUMN ${sl}`).run().catch((e) => { if (!/duplicate column/i.test(String(e?.message || e))) throw e; }); // jen souběh je v pořádku
  schemaHotova = true;
}

// Režim hraní z kategorií Steamu: 1 = pro jednoho, 2 = kooperace, 4 = hraní proti ostatním online.
export function rezimHry(kategorie) {
  const k = new Set((kategorie || []).map((x) => Number(x.id)));
  return (k.has(2) ? 1 : 0) | ([9, 38, 39, 48].some((i) => k.has(i)) ? 2 : 0) | ([1, 20, 27, 36, 47, 49].some((i) => k.has(i)) ? 4 : 0);
}

const https = (u) => /^https:\/\//.test(String(u || "")) ? String(u) : "";
const steamId = (s) => /^\d{1,10}$/.test(String(s || "")) ? String(s) : "";

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${new URL(url).hostname}`);
  return r.json();
}

// 0 = bez češtiny, 1 = titulky/rozhraní, 2 = i dabing (Steam značí plný zvuk <strong>*</strong>).
export function urovenCestiny(jazyky) {
  const m = /(čeština|czech)(\s*<strong>\*<\/strong>)?/i.exec(String(jazyky || ""));
  return m ? (m[2] ? 2 : 1) : 0;
}

// Uloží hry (z katalogu nebo hledání). Zapisuje jen, když se něco změnilo.
// Jen přidá hru (ID + název), pokud ji ještě neznáme – existující hry (ceny, slevy) NEMĚNÍ.
// Pro místa, kde máme jen název (kalendář vydání, aktualizace, seznam přání). Obrázek, cenu a češtinu doplní sběr.
export function prikazyPridejHry(db, hry, ted) {
  const st = db.prepare("INSERT OR IGNORE INTO steam_hry (id, nazev, norm, mena, pridano) VALUES (?, ?, ?, 'CZK', ?)");
  return hry.filter((h) => steamId(h.id) && h.nazev).map((h) => st.bind(String(h.id), String(h.nazev).slice(0, 160), normNazev(h.nazev), ted));
}

export function prikazyUlozHry(db, hry, ted) {
  const st = db.prepare(`INSERT INTO steam_hry (id, nazev, norm, obrazek, cena, puvodni, sleva, mena, kladne, recenzi, cena_cas, pridano)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET cena = COALESCE(excluded.cena, steam_hry.cena), puvodni = COALESCE(excluded.puvodni, steam_hry.puvodni),
      sleva = excluded.sleva, obrazek = COALESCE(excluded.obrazek, steam_hry.obrazek),
      kladne = COALESCE(excluded.kladne, steam_hry.kladne), recenzi = COALESCE(excluded.recenzi, steam_hry.recenzi)
    WHERE steam_hry.cena IS NOT excluded.cena OR steam_hry.sleva IS NOT excluded.sleva
      OR (excluded.kladne IS NOT NULL AND steam_hry.kladne IS NOT excluded.kladne)`);
  return hry.filter((h) => steamId(h.id) && h.nazev).map((h) => st.bind(String(h.id), h.nazev.slice(0, 160), normNazev(h.nazev),
    https(h.obrazek) || null, h.cena ?? null, h.puvodni ?? null, h.sleva || 0, h.mena || "CZK",
    h.hodnoceni?.kladne ?? null, h.hodnoceni?.recenzi ?? null, h.cena != null ? ted : null, ted));
}

// Jazyky (čeština) pro hry, které je ještě nemají nebo je mají starší než 30 dní. Hlídané hry první.
async function sberJazyku(db, ted, limit = JAZYKU_NA_BEH) {
  const { results } = await db.prepare(`SELECT g.id, g.nazev, g.cestina, g.jazyky_cas FROM steam_hry g LEFT JOIN (SELECT DISTINCT steam_id FROM hlidani) h ON h.steam_id = g.id
    WHERE g.jazyky_cas IS NULL OR g.jazyky_cas < ? OR g.zanry IS NULL
    ORDER BY (h.steam_id IS NULL), (g.jazyky_cas IS NOT NULL), (g.zanry IS NOT NULL), g.pridano DESC LIMIT ?`)
    .bind(ted - 30 * 86400e3, limit).all();
  const odp = await Promise.allSettled(results.map((r) => json(`https://store.steampowered.com/api/appdetails?appids=${r.id}&cc=cz&l=czech`)));
  const prikazy = [];
  results.forEach((r, i) => {
    const o = odp[i];
    if (o.status !== "fulfilled") return;
    const d = o.value?.[r.id]?.success ? o.value[r.id].data : null;
    if (!d) { prikazy.push(db.prepare("UPDATE steam_hry SET jazyky_cas = ?, zanry = COALESCE(zanry, ',') WHERE id = ?").bind(ted, r.id)); return; }
    const p = d.price_overview;
    const zanry = (d.genres || []).map((g) => parseInt(g.id, 10)).filter((x) => x > 0 && x < 1000).slice(0, 8).join(",");
    // Lokalizační radar: hra, která při minulé kontrole češtinu neměla (nebo jen titulky) a teď má víc → záznam změny.
    const nova = urovenCestiny(d.supported_languages);
    if (r.jazyky_cas && r.cestina != null && nova > r.cestina) prikazy.push(db.prepare(`INSERT OR IGNORE INTO cestina_zmeny (id, nazev, den, z, na, cas)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(r.id, String(d.name || r.nazev || "").slice(0, 160), new Date(ted).toISOString().slice(0, 10), r.cestina, nova, ted));
    prikazy.push(db.prepare(`UPDATE steam_hry SET cestina = ?, zdarma = ?, vychazi = ?, obrazek = COALESCE(?, obrazek),
        cena = COALESCE(?, cena), puvodni = COALESCE(?, puvodni), sleva = COALESCE(?, sleva), jazyky_cas = ?,
        zanry = ?, rezim = ?, doporuceni = ?, metacritic = ? WHERE id = ?`)
      .bind(urovenCestiny(d.supported_languages), d.is_free ? 1 : 0, d.release_date?.coming_soon ? 1 : 0, https(d.header_image) || null,
        p ? p.final / 100 : null, p ? p.initial / 100 : null, p ? p.discount_percent || 0 : null, ted,
        `,${zanry},`, rezimHry(d.categories), Number(d.recommendations?.total) || 0, Number(d.metacritic?.score) || null, r.id));
  });
  if (prikazy.length) await db.batch(prikazy);
  return prikazy.length;
}

// Aktuální ceny: hlídané hry vždy, ostatní nejdéle nekontrolované. 100 her = 1 požadavek (filters=price_overview).
async function sberCen(env, db, ted) {
  const { results } = await db.prepare(`SELECT g.id, g.nazev, g.cena, g.sleva FROM steam_hry g
    LEFT JOIN (SELECT DISTINCT steam_id FROM hlidani) h ON h.steam_id = g.id
    WHERE g.cena_cas IS NULL OR g.cena_cas < ? OR (h.steam_id IS NOT NULL AND g.cena_cas < ?)
    ORDER BY (h.steam_id IS NULL), COALESCE(g.cena_cas, 0) LIMIT ?`).bind(ted - 6 * 3600e3, ted - 50 * 60e3, CEN_POZADAVKU * 100).all();
  // Hlídané hry nejdřív, ale jen když je jejich cena starší než ~hodina – jinak by stovky hlídaných her každý běh
  // zabraly všechna místa a ostatní hry by se nikdy neobnovily.
  if (!results.length) return 0;
  const den = denPraha(ted);
  const prikazy = [];
  for (let i = 0; i < results.length; i += 100) {
    const davka = results.slice(i, i + 100);
    let d;
    try { d = await json(`https://store.steampowered.com/api/appdetails?appids=${davka.map((r) => r.id).join(",")}&cc=cz&filters=price_overview`); }
    catch (e) { console.warn("ceny:", e.message); continue; }
    for (const r of davka) {
      const x = d?.[r.id];
      // Steam hru nevrátil (stažená, region): posunout na konec fronty, cenu ponechat – jinak by blokovala ostatní.
      if (!x?.success) { prikazy.push(db.prepare("UPDATE steam_hry SET cena_cas = ? WHERE id = ?").bind(ted, r.id)); continue; }
      // Bez price_overview je hra buď zdarma (to víme z jazyků/appdetails), nebo se zatím neprodává → cena neznámá.
      const p = Array.isArray(x.data) ? null : x.data?.price_overview;
      if (p) prikazy.push(db.prepare("UPDATE steam_hry SET cena = ?, puvodni = ?, sleva = ?, cena_cas = ? WHERE id = ?")
        .bind(p.final / 100, p.initial / 100, p.discount_percent || 0, ted, r.id));
      else prikazy.push(db.prepare("UPDATE steam_hry SET cena = CASE WHEN zdarma = 1 THEN 0 ELSE NULL END, puvodni = NULL, sleva = 0, cena_cas = ? WHERE id = ?").bind(ted, r.id));
      const cena = p ? p.final / 100 : 0, sleva = p ? p.discount_percent || 0 : 0;
      if (p) prikazy.push(db.prepare(`INSERT INTO ceny_historie (id, den, cena, sleva) VALUES (?, ?, ?, ?)
          ON CONFLICT(id, den) DO UPDATE SET cena = MIN(ceny_historie.cena, excluded.cena), sleva = MAX(ceny_historie.sleva, excluded.sleva)
          WHERE excluded.cena < ceny_historie.cena`).bind(r.id, den, cena, sleva));
    }
  }
  prikazy.push(db.prepare("DELETE FROM ceny_historie WHERE den < ?").bind(new Date(ted - 400 * 86400e3).toISOString().slice(0, 10)));
  await db.batch(prikazy);
  return results.length;
}

// Porovná hlídané hry s aktuální cenou a zařadí push upozornění (odešle je odesliFrontu() v běhu Twitche).
async function upozorniNaCeny(db, ted) {
  const { results } = await db.prepare(`SELECT h.odber_id, h.steam_id, h.cil, h.upozorneno, g.nazev, g.cena, g.puvodni, g.sleva, g.zdarma
    FROM hlidani h JOIN steam_hry g ON g.id = h.steam_id WHERE g.cena IS NOT NULL`).all();
  const prikazy = [];
  for (const r of results) {
    const splneno = r.cil != null ? r.cena <= r.cil : r.sleva > 0 || (r.zdarma && r.cena === 0 && r.puvodni > 0);
    if (splneno && (r.upozorneno == null || r.cena < r.upozorneno)) {
      const cena = (c) => (c === 0 ? "zdarma" : `${Number(c).toLocaleString("cs-CZ")} Kč`);
      const titulek = r.cena === 0 ? `${r.nazev} je zdarma!` : r.sleva > 0 ? `${r.nazev} je ve slevě −${r.sleva} %` : `${r.nazev} je pod tvou cenou`;
      const text = `Teď ${cena(r.cena)}${r.puvodni > r.cena ? ` (běžně ${cena(r.puvodni)})` : ""} na Steamu.`;
      prikazy.push(db.prepare("INSERT INTO push_zpravy (odber_id, titulek, text, url, cas) VALUES (?, ?, ?, ?, ?)")
        .bind(r.odber_id, titulek.slice(0, 120), text, "/hlidac", ted));
      prikazy.push(db.prepare("UPDATE hlidani SET upozorneno = ? WHERE odber_id = ? AND steam_id = ?").bind(r.cena, r.odber_id, r.steam_id));
    } else if (!splneno && r.upozorneno != null) {
      // Sleva skončila → při další slevě znovu upozorníme.
      prikazy.push(db.prepare("UPDATE hlidani SET upozorneno = NULL WHERE odber_id = ? AND steam_id = ?").bind(r.odber_id, r.steam_id));
    }
  }
  if (prikazy.length) await db.batch(prikazy);
  return prikazy.length;
}

export async function sberHlidace(env) {
  const db = env.DB;
  await zajistiSchemaHlidac(db);
  await zajistiSchemaPush(db);
  const ted = Date.now();
  const ceny = await sberCen(env, db, ted).catch((e) => `chyba: ${e.message}`);
  const jazyky = await sberJazyku(db, ted).catch((e) => `chyba: ${e.message}`);
  const upozorneni = await upozorniNaCeny(db, ted).catch((e) => `chyba: ${e.message}`);
  return { ceny, jazyky, upozorneni };
}

// ---------- API ----------
const naHru = (r) => ({
  id: r.id, nazev: r.nazev, url: `https://store.steampowered.com/app/${r.id}/`, obrazek: https(r.obrazek), obchod: "steam",
  cestina: r.cestina, cena: r.cena, puvodni: r.puvodni, sleva: r.sleva || 0, mena: r.mena || "CZK", vychazi: !!r.vychazi,
  hodnoceni: r.kladne != null ? { kladne: r.kladne, recenzi: r.recenzi } : undefined,
  min90: r.min90 ?? null, cena_cas: r.cena_cas ? new Date(r.cena_cas).toISOString() : null,
});
const SLOUPCE = `g.*, (SELECT MIN(c.cena) FROM ceny_historie c WHERE c.id = g.id AND c.den >= ?) AS min90`;
const od90 = (ted) => new Date(ted - 90 * 86400e3).toISOString().slice(0, 10);

// Ochrana před zahlcením: nejvýš 20 nových hledání na Steamu za minutu pro celý web (atomický čítač v D1).
async function smimSeZeptatSteamu(db) {
  const minuta = Math.floor(Date.now() / 60e3);
  await db.prepare("CREATE TABLE IF NOT EXISTS nastaveni (klic TEXT PRIMARY KEY, hodnota TEXT, plati_do INTEGER)").run();
  const r = await db.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('steam_hledani', '1', ?)
    ON CONFLICT(klic) DO UPDATE SET hodnota = CASE WHEN nastaveni.plati_do = excluded.plati_do THEN CAST(nastaveni.hodnota AS INTEGER) + 1 ELSE 1 END,
      plati_do = excluded.plati_do RETURNING hodnota`).bind(minuta).first();
  return Number(r?.hodnota || 0) <= 20;
}

// /api/cestina?q=…&filtr=sleva|zdarma|dabing|vse
export async function apiCestina(env, q, filtr) {
  const db = env.DB;
  await zajistiSchemaHlidac(db);
  const ted = Date.now();
  q = String(q || "").trim().slice(0, 60);
  if (q.length >= 2) {
    const n = normNazev(q);
    let { results } = await db.prepare(`SELECT ${SLOUPCE} FROM steam_hry g WHERE g.norm LIKE ? ORDER BY (g.norm = ?) DESC, g.recenzi DESC LIMIT 20`)
      .bind(od90(ted), `%${n}%`, n).all();
    const overeno = results.filter((r) => r.cestina != null);
    // Málo výsledků → zeptáme se Steamu (1 požadavek) a u prvních 3 her rovnou zjistíme češtinu (3 požadavky).
    if (overeno.length < 3 && n.length >= 3 && await smimSeZeptatSteamu(db)) {
      try {
        const s = await json(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=czech&cc=CZ`);
        const nove = (s?.items || []).filter((i) => i.type === "app").slice(0, 8).map((i) => ({
          id: i.id, nazev: i.name, obrazek: `https://cdn.akamai.steamstatic.com/steam/apps/${i.id}/header.jpg`,
          cena: i.price ? i.price.final / 100 : null, puvodni: i.price ? i.price.initial / 100 : null,
          sleva: i.price && i.price.initial ? Math.round((1 - i.price.final / i.price.initial) * 100) : 0, mena: i.price?.currency || "CZK",
        }));
        if (nove.length) {
          await db.batch(prikazyUlozHry(db, nove, ted));
          const bez = nove.slice(0, 3).map((x) => String(x.id));
          await db.batch(bez.map((id) => db.prepare("UPDATE steam_hry SET jazyky_cas = NULL WHERE id = ? AND cestina IS NULL").bind(id)));
          await sberJazyku(db, ted, 3);
          const ids = nove.map((x) => String(x.id));
          const r2 = await db.prepare(`SELECT ${SLOUPCE} FROM steam_hry g WHERE g.id IN (${ids.map(() => "?").join(",")})`).bind(od90(ted), ...ids).all();
          const mam = new Set(results.map((r) => r.id));
          results = [...results, ...r2.results.filter((r) => !mam.has(r.id))];
        }
      } catch (e) { console.warn("hledání steam:", e.message); }
    }
    return { q, hry: results.slice(0, 20).map(naHru) };
  }
  const podminka = {
    sleva: "g.cestina > 0 AND g.sleva > 0",
    zdarma: "g.cestina > 0 AND (g.zdarma = 1 OR g.cena = 0) AND g.vychazi = 0",
    dabing: "g.cestina = 2",
    vse: "g.cestina > 0",
  }[filtr] || "g.cestina > 0 AND g.sleva > 0";
  const poradi = filtr === "sleva" || !filtr ? "g.sleva DESC, g.recenzi DESC" : "g.recenzi DESC";
  const [h, poc] = await db.batch([
    db.prepare(`SELECT ${SLOUPCE} FROM steam_hry g WHERE ${podminka} ORDER BY ${poradi} LIMIT 40`).bind(od90(ted)),
    db.prepare("SELECT COUNT(*) AS vse, SUM(cestina > 0) AS cz, SUM(cestina = 2) AS dabing FROM steam_hry WHERE cestina IS NOT NULL"),
  ]);
  return { filtr: filtr || "sleva", hry: h.results.map(naHru), pocty: poc.results[0] || {} };
}

// /api/steam-hry?ids=1,2,3 – pro seznam hlídaných her.
// Hry z databáze podle Steam ID – po dávkách (D1 dovolí nejvýš 100 parametrů v jednom dotazu).
export async function hryPodleId(db, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 90) {
    const d = ids.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT ${SLOUPCE} FROM steam_hry g WHERE g.id IN (${d.map(() => "?").join(",")})`).bind(od90(Date.now()), ...d).all();
    out.push(...results);
  }
  return out;
}
export { naHru };

export async function apiSteamHry(env, idsText) {
  const db = env.DB;
  await zajistiSchemaHlidac(db);
  const ids = [...new Set(String(idsText || "").split(",").map(steamId).filter(Boolean))].slice(0, 300);
  if (!ids.length) return { hry: [] };
  return { hry: (await hryPodleId(db, ids)).map(naHru) };
}

// Čeština a nejnižší cena pro katalog a stránku hry.
export async function doplnSteamUdaje(db, ids) {
  await zajistiSchemaHlidac(db);
  const u = [...new Set(ids.map(steamId).filter(Boolean))].slice(0, 90);
  if (!u.length) return new Map();
  const { results } = await db.prepare(`SELECT g.id, g.cestina, (SELECT MIN(c.cena) FROM ceny_historie c WHERE c.id = g.id AND c.den >= ?) AS min90
    FROM steam_hry g WHERE g.id IN (${u.map(() => "?").join(",")})`).bind(od90(Date.now()), ...u).all();
  return new Map(results.map((r) => [r.id, r]));
}

// Přidání / odebrání hlídané hry (volá pushApi po ověření odběru).
export async function hlidat(db, odberId, b) {
  await zajistiSchemaHlidac(db);
  const id = steamId(b.steam_id);
  if (!id) return { chyba: "Neplatná hra", status: 400 };
  const cil = b.cil == null || b.cil === "" ? null : Math.max(0, Math.min(100000, Math.round(Number(b.cil) * 100) / 100));
  if (cil != null && !Number.isFinite(cil)) return { chyba: "Neplatná cena", status: 400 };
  const nazev = String(b.nazev || "").slice(0, 160);
  // Limit je atomický (audit 2026-11-28): nová hra se vloží jen v jednom SQL příkazu s podmínkou na počet,
  // takže souběžné požadavky ho nepřekročí. Už hlídaná hra se jen aktualizuje (cílová cena).
  const [vlozeno, upraveno] = await db.batch([
    db.prepare(`INSERT INTO hlidani (odber_id, steam_id, nazev, cil, cas)
      SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM hlidani WHERE odber_id = ?) < ?
      AND NOT EXISTS (SELECT 1 FROM hlidani WHERE odber_id = ? AND steam_id = ?)`).bind(odberId, id, nazev, cil, Date.now(), odberId, MAX_HLIDANYCH, odberId, id),
    db.prepare("UPDATE hlidani SET cil = ?, upozorneno = NULL WHERE odber_id = ? AND steam_id = ?").bind(cil, odberId, id),
  ]);
  if (!vlozeno.meta?.changes && !upraveno.meta?.changes) return { chyba: `Hlídat můžeš nejvýš ${MAX_HLIDANYCH} her.`, status: 400 };
  await db.batch([
    // Hra se hned zařadí do databáze, ať se cena zkontroluje v nejbližším běhu.
    db.prepare(`INSERT OR IGNORE INTO steam_hry (id, nazev, norm, pridano) VALUES (?, ?, ?, ?)`).bind(id, nazev || `Hra ${id}`, normNazev(nazev), Date.now()),
  ]);
  return { ok: true };
}
export async function nehlidat(db, odberId, b) {
  await zajistiSchemaHlidac(db);
  await db.prepare("DELETE FROM hlidani WHERE odber_id = ? AND steam_id = ?").bind(odberId, steamId(b.steam_id)).run();
  return { ok: true };
}

// /api/nove-cesky – lokalizační radar: hry, kterým nově přibyla čeština (z kontroly jazyků na Steamu) a aktualizace her,
// jejichž oficiální nadpis zmiňuje češtinu/Czech. Jen fakta ze Steamu, nic se nedomýšlí.
export async function apiNoveCesky(env) {
  const db = env.DB;
  await zajistiSchemaHlidac(db);
  const od = new Date(Date.now() - 120 * 86400e3).toISOString().slice(0, 10);
  const prazdne = { results: [] };
  const [z, p] = await Promise.all([
    db.prepare(`SELECT c.id, c.nazev, c.den, c.z, c.na, g.obrazek, g.cena, g.puvodni, g.sleva, g.mena, g.kladne, g.recenzi FROM cestina_zmeny c
      LEFT JOIN steam_hry g ON g.id = c.id WHERE c.den >= ? ORDER BY c.den DESC LIMIT 60`).bind(od).all().catch(() => prazdne),
    db.prepare(`SELECT appid, hra, nadpis, url, datum FROM patche WHERE datum > ? AND (nadpis LIKE '%Czech%' OR nadpis LIKE '%češtin%'
      OR nadpis LIKE '%česk%') ORDER BY datum DESC LIMIT 30`).bind(Date.now() - 365 * 86400e3).all().catch(() => prazdne),
  ]);
  return {
    nove: z.results.map((r) => ({ id: r.id, nazev: r.nazev, den: r.den, z: r.z, na: r.na, obrazek: r.obrazek || `https://cdn.akamai.steamstatic.com/steam/apps/${r.id}/header.jpg`,
      cena: r.cena, puvodni: r.puvodni, sleva: r.sleva || 0, mena: r.mena || "CZK", kladne: r.kladne, recenzi: r.recenzi })),
    aktualizace: p.results.map((r) => ({ appid: r.appid, hra: r.hra, nadpis: r.nadpis, url: r.url, datum: new Date(r.datum).toISOString() })),
  };
}
