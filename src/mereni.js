// Měření VŠECH zápisů do D1 (audit 2026-12-03).
// Dřív se počítaly jen zápisy sběru streamerů (zapisy_<den>) a veřejných formulářů – RSS, obchody, patche, katalog, ceny…
// nikdo nesčítal, a tak 29. 11. denní limit 100 000 řádků přetekl, i když pojistka „viděla“ mnohem méně.
// Teď se env.DB obalí: každý výsledek dotazu nese meta.rows_written (včetně zápisů do indexů – přesně to, co D1 účtuje),
// součet se drží v paměti a hromadně připisuje do nastaveni.d1_zapisy_<UTC den>. Den je UTC, protože D1 nuluje limit
// v 00:00 UTC (= 01:00 našeho zimního času).

import { AsyncLocalStorage } from "node:async_hooks";

const KLIC = (den) => `d1_zapisy_${den}`;
export const KLIC_ROZPIS = (den) => `d1_rozpis_${den}`;
// Rozpis podle původce (2026-12-04): každý zápis se připíše štítku úlohy/trasy, ve které vznikl (AsyncLocalStorage –
// funguje i pro souběžné úlohy jednoho Cronu). Admin pak ukáže, kdo denní limit žere.
const als = new AsyncLocalStorage();
const cistyStitek = (s) => String(s || "jine").toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 30) || "jine";
export const sStitkem = (stitek, fn) => als.run(cistyStitek(stitek), fn);
const rozpis = new Map();
export const denUtc = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

let cekajici = 0;          // zapsané řádky, které ještě nejsou v počítadle
let posledniUlozeni = 0;
let znamyStav = { den: "", n: 0, cas: 0 }; // poslední přečtený stav počítadla (+ co přibylo od té doby v této instanci)

const zapsano = (r) => Number(r?.meta?.rows_written) || 0;
function pripis(n) {
  if (!n) return;
  cekajici += n;
  const st = als.getStore() || "jine";
  rozpis.set(st, (rozpis.get(st) || 0) + n);
  if (znamyStav.den === denUtc()) znamyStav.n += n;
}

// Obal příkazu: bind() vrací nový obalený příkaz, run()/all() sečtou rows_written. first()/raw() meta nevracejí –
// pro zápisy se v projektu používá run() a batch(); jen zápis s RETURNING přes first() se převádí na all()
// (u běžného SELECTu zůstává first(), aby se nenačítaly zbytečně všechny řádky).
function obalPrikaz(st, sql) {
  const vraci = /\bRETURNING\b/i.test(sql);
  return {
    __puvodni: st,
    bind: (...a) => obalPrikaz(st.bind(...a), sql),
    run: async () => { const r = await st.run(); pripis(zapsano(r)); return r; },
    all: async () => { const r = await st.all(); pripis(zapsano(r)); return r; },
    first: async (sloupec) => {
      if (!vraci) return sloupec === undefined ? st.first() : st.first(sloupec);
      const r = await st.all();
      pripis(zapsano(r));
      const radek = r.results?.[0] ?? null;
      return sloupec === undefined || radek === null ? radek : radek[sloupec];
    },
    raw: (...a) => st.raw(...a),
  };
}

export function meranaDB(db) {
  if (!db || db.__merena) return db;
  return new Proxy(db, {
    get(cil, k) {
      if (k === "__merena") return true;
      if (k === "__puvodni") return cil;
      if (k === "prepare") return (sql) => obalPrikaz(cil.prepare(sql), String(sql));
      if (k === "batch") return async (prikazy) => {
        const r = await cil.batch(prikazy.map((p) => p?.__puvodni || p));
        for (const x of r || []) pripis(zapsano(x));
        return r;
      };
      const v = Reflect.get(cil, k);
      return typeof v === "function" ? v.bind(cil) : v;
    },
  });
}

// Uloží načítané zápisy do počítadla (1 řádek). Volá se na konci každého požadavku / Cronu přes ctx.waitUntil,
// při běžném provozu nejvýš jednou za 30 s na instanci, aby samo měření nežralo limit.
export async function ulozMereni(db, vynutit = false) {
  if (!cekajici) return;
  if (!vynutit && cekajici < 50 && Date.now() - posledniUlozeni < 30e3) return;
  const n = cekajici + 1; // +1 = tento zápis sám
  cekajici = 0; posledniUlozeni = Date.now();
  const cista = db?.__puvodni || db;
  try {
    await cista.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES (?, ?, ?)
      ON CONFLICT(klic) DO UPDATE SET hodnota = CAST(CAST(nastaveni.hodnota AS INTEGER) + CAST(? AS INTEGER) AS TEXT)`)
      .bind(KLIC(denUtc()), String(n), Date.now() + 3 * 86400e3, n).run();
  } catch {
    // Při vyčerpaném limitu zápis selže – počet si necháme na příště (po půlnoci UTC se stejně nuluje).
    cekajici += n - 1;
    return;
  }
  // Rozpis (1 další řádek): štítky jsou jen [a-z0-9_], takže jdou bezpečně do cesty json_set.
  const kusy = [...rozpis].filter(([, v]) => v > 0);
  rozpis.clear();
  if (!kusy.length) return;
  kusy.push(["mereni", 2]);
  try {
    const den = denUtc();
    await cista.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '{}', ?)").bind(KLIC_ROZPIS(den), Date.now() + 40 * 86400e3).run();
    await cista.prepare(`UPDATE nastaveni SET hodnota = json_set(CASE WHEN json_valid(hodnota) THEN hodnota ELSE '{}' END, ${kusy.map(([k]) => `'$.${k}', COALESCE(json_extract(hodnota, '$.${k}'), 0) + ?`).join(", ")}) WHERE klic = ?`)
      .bind(...kusy.map(([, v]) => v), KLIC_ROZPIS(den)).run();
  } catch { for (const [k, v] of kusy) if (k !== "mereni") rozpis.set(k, (rozpis.get(k) || 0) + v); }
}

// Kolik řádků se dnes (UTC) do D1 zapsalo – změřený součet. Čte se nejvýš jednou za 30 s na instanci.
export async function zapisyCelkem(db) {
  const den = denUtc();
  if (znamyStav.den === den && Date.now() - znamyStav.cas < 30e3) return znamyStav.n;
  const cista = db?.__puvodni || db;
  let r;
  try { r = await cista.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(KLIC(den)).first(); }
  catch (e) {
    // Tabulka ještě neexistuje (nová databáze) = dnes nic nezapsáno. Jiná chyba → null a pojistky radši zastaví.
    if (!/no such table/i.test(String(e?.message || e))) return null;
    r = null;
  }
  znamyStav = { den, n: (Number(r?.hodnota) || 0) + cekajici, cas: Date.now() };
  return znamyStav.n;
}
// Synchronní odhad z posledního čtení (pro místa, kde se jen přeskakuje nepovinný zápis).
export const zapisyCelkemOdhad = () => (znamyStav.den === denUtc() ? znamyStav.n : 0);
