// Měření D1: skutečná metadata příkazů v rámci jednoho požadavku/Cronu.
// Každá operace má vlastní dávku, rozdělenou podle UTC dne. Závěrečný batch
// ukládá celkovou spotřebu, rozpis a vypořádává rezervace atomicky.
// Nejde o fakturační počítadlo: havárie před flushem a režie samotného měření
// mohou způsobit odchylku; autoritativní jsou Cloudflare Analytics.
import { AsyncLocalStorage } from "node:async_hooks";

const KLIC = den => `d1_zapisy_${den}`;
export const KLIC_ROZPIS = den => `d1_rozpis_${den}`;
export const KLIC_REZERVACE = den => `d1_rezervace_v2_${den}`;
const als = new AsyncLocalStorage();
const cistyStitek = s => String(s || "jine").toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 30) || "jine";
export const sStitkem = (stitek, fn) => als.run(cistyStitek(stitek), fn);
export const denUtc = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
let znamyStav = { den: "", n: 0 };
const zapsano = r => Number(r?.meta?.rows_written) || 0;

function polozka(stav, den = denUtc()) {
  if (!stav.has(den)) stav.set(den, { n: 0, rezervace: 0, rozpis: new Map() });
  return stav.get(den);
}
function pripis(stav, n) {
  if (!n) return;
  const p = polozka(stav), st = als.getStore() || "jine";
  p.n += n; p.rozpis.set(st, (p.rozpis.get(st) || 0) + n);
  if (znamyStav.den === denUtc()) znamyStav.n += n;
}
export function evidujRezervaci(db, den, kolik) {
  if (!db?.__mereni) return false;
  polozka(db.__mereni, den).rezervace += kolik;
  return true;
}
export function cekajiciZapisy(db, den = denUtc()) {
  return db?.__mereni?.get(den)?.n || 0;
}
function obalPrikaz(st, sql, stav) {
  const vraci = /\bRETURNING\b/i.test(sql);
  return {
    __puvodni: st,
    bind: (...a) => obalPrikaz(st.bind(...a), sql, stav),
    run: async () => { const r = await st.run(); pripis(stav, zapsano(r)); return r; },
    all: async () => { const r = await st.all(); pripis(stav, zapsano(r)); return r; },
    first: async sloupec => {
      if (!vraci) return sloupec === undefined ? st.first() : st.first(sloupec);
      const r = await st.all(); pripis(stav, zapsano(r));
      const radek = r.results?.[0] ?? null;
      return sloupec === undefined || radek === null ? radek : radek[sloupec];
    },
    raw: (...a) => st.raw(...a),
  };
}
export function meranaDB(db) {
  if (!db || db.__merena) return db;
  const stav = new Map();
  return new Proxy(db, {
    get(cil, k) {
      if (k === "__merena") return true;
      if (k === "__mereni") return stav;
      if (k === "__puvodni") return cil;
      if (k === "prepare") return sql => obalPrikaz(cil.prepare(sql), String(sql), stav);
      if (k === "batch") return async prikazy => {
        const r = await cil.batch(prikazy.map(p => p?.__puvodni || p));
        for (const x of r || []) pripis(stav, zapsano(x));
        return r;
      };
      const v = Reflect.get(cil, k);
      return typeof v === "function" ? v.bind(cil) : v;
    },
  });
}
export async function ulozMereni(db) {
  const stav = db?.__mereni;
  if (!stav) return;
  const cista = db.__puvodni;
  for (const [den, p] of stav) {
    if (!p.n && !p.rezervace) continue;
    // Konzervativní režie účetních řádků a jejich indexů, nikoli přesný účet.
    const rezie = p.rezervace ? 8 : 6;
    const n = p.n + rezie;
    const rozpis = new Map(p.rozpis);
    rozpis.set("mereni", (rozpis.get("mereni") || 0) + rezie);
    const kusy = [...rozpis].filter(([, v]) => v > 0);
    const prikazy = [
      cista.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES (?, ?, ?)
        ON CONFLICT(klic) DO UPDATE SET hodnota = CAST(CAST(nastaveni.hodnota AS INTEGER) + CAST(? AS INTEGER) AS TEXT)`)
        .bind(KLIC(den), String(n), Date.now() + 3 * 86400e3, n),
      cista.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '{}', ?)").bind(KLIC_ROZPIS(den), Date.now() + 40 * 86400e3)
    ];
    // Rozpis po menších skupinách nepřekročí limit D1 parametrů.
    for (let i = 0; i < kusy.length; i += 80) {
      const cast = kusy.slice(i, i + 80);
      prikazy.push(cista.prepare(`UPDATE nastaveni SET hodnota = json_set(CASE WHEN json_valid(hodnota) THEN hodnota ELSE '{}' END, ${cast.map(([k]) => "'$." + k + "', COALESCE(json_extract(CASE WHEN json_valid(hodnota) THEN hodnota ELSE '{}' END, '$." + k + "'), 0) + ?").join(", ")}) WHERE klic = ?`)
        .bind(...cast.map(([, v]) => v), KLIC_ROZPIS(den)));
    }
    if (p.rezervace) prikazy.push(cista.prepare("UPDATE nastaveni SET hodnota = CAST(MAX(0, CAST(hodnota AS INTEGER) - ?) AS TEXT) WHERE klic = ?").bind(p.rezervace, KLIC_REZERVACE(den)));
    try {
      await cista.batch(prikazy);
      stav.delete(den);
    } catch (e) {
      // Nevyúčtovaná rezervace zůstane do konce dne (bezpečnější než uvolnit ji bez započtení).
      console.warn("měření D1: závěrečný batch selhal", String(e?.message || e).slice(0, 160));
    }
  }
}
export async function zapisyCelkem(db) {
  const den = denUtc(), cista = db?.__puvodni || db;
  let r;
  try { r = await cista.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(KLIC(den)).first(); }
  catch (e) {
    if (!/no such table/i.test(String(e?.message || e))) { znamyStav = { den: "", n: 0 }; return null; }
    r = null;
  }
  znamyStav = { den, n: (Number(r?.hodnota) || 0) + cekajiciZapisy(db, den) };
  return znamyStav.n;
}
export const zapisyCelkemOdhad = () => znamyStav.den === denUtc() ? znamyStav.n : Infinity;
