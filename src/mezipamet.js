// Sdílená mezipaměť v D1 pro drahé souhrny.
// Zámek v D1 zajišťuje jediný výpočet napříč datacentry; Map navíc sdílí výpočet v jednom isolate.
const SCHEMA = "CREATE TABLE IF NOT EXISTS mezipamet (klic TEXT PRIMARY KEY, data TEXT NOT NULL, cas INTEGER NOT NULL, zamek INTEGER)";
const ZAMEK_MS = 60e3;
const CEKANI_MS = 3000;
let hotovo = false;
const bezi = new Map();

async function zajisti(db) {
  if (hotovo) return;
  await db.prepare(SCHEMA).run();
  const { results } = await db.prepare("PRAGMA table_info(mezipamet)").all();
  // Souběžný první běh může sloupec přidat dřív – „duplicate column“ je pak v pořádku, jiná chyba se nahlásí.
  if (!results.some((c) => c.name === "zamek")) await db.prepare("ALTER TABLE mezipamet ADD COLUMN zamek INTEGER").run()
    .catch((e) => { if (!/duplicate column/i.test(String(e?.message || e))) throw e; });
  hotovo = true;
}

const nacti = (db, klic) => db.prepare("SELECT data, cas, zamek FROM mezipamet WHERE klic = ?").bind(klic).first();
const parsuj = (r) => {
  if (!r) return null;
  try { return JSON.parse(r.data); } catch { return null; }
};
const cekej = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function cekejNaVysledek(db, klic, maxMs, puvodni) {
  const konec = Date.now() + CEKANI_MS;
  while (Date.now() < konec) {
    await cekej(Math.min(500, Math.max(50, konec - Date.now())));
    const aktualni = await nacti(db, klic).catch(() => null);
    const data = parsuj(aktualni);
    if (data !== null && aktualni.cas && Date.now() - aktualni.cas < maxMs) return data;
    // Při přepočtu staršího záznamu je lepší vrátit stale data než spouštět druhý drahý dotaz.
    if (puvodni !== null) return puvodni;
    if (!aktualni || !aktualni.zamek || Date.now() - aktualni.zamek >= ZAMEK_MS) return null;
  }
  const posledni = await nacti(db, klic).catch(() => null);
  const data = parsuj(posledni);
  if (data !== null && posledni.cas) return data;
  if (puvodni !== null) return puvodni;
  // Studená cache a platný cizí zámek: nepočítat paralelně. Volající vrátí dočasnou chybu.
  if (posledni?.zamek && Date.now() - posledni.zamek < ZAMEK_MS) {
    const e = new Error("MEZIPAMET_BUSY: výpočet už probíhá");
    e.code = "MEZIPAMET_BUSY";
    throw e;
  }
  return null;
}

async function vypocitej(db, klic, vypocet, token, stara = null) {
  try {
    const data = await vypocet();
    // Cache je optimalizace: neúspěšné uložení nesmí zahodit úspěšně spočítanou odpověď.
    try {
      // Zápis smí dokončit jen vlastník aktuálního zámku; starý výpočet nesmí přepsat novější.
      await db.prepare("UPDATE mezipamet SET data = ?, cas = ?, zamek = NULL WHERE klic = ? AND zamek = ?")
        .bind(JSON.stringify(data), Date.now(), klic, token).run();
    } catch (e) {
      console.warn("mezipaměť nelze uložit:", String(e?.message || e));
      await db.prepare("UPDATE mezipamet SET zamek = NULL WHERE klic = ? AND zamek = ?")
        .bind(klic, token).run().catch(() => {});
    }
    return data;
  } catch (e) {
    await db.prepare("UPDATE mezipamet SET zamek = NULL WHERE klic = ? AND zamek = ?")
      .bind(klic, token).run().catch(() => {});
    if (stara !== null) return stara;
    throw e;
  }
}

export function zMezipameti(db, klic, maxMs, vypocet) {
  if (bezi.has(klic)) return bezi.get(klic);
  // Promise vložíme do Map ještě před prvním await – i souběh v jednom isolate tak sdílí jeden běh.
  const p = (async () => {
    try { await zajisti(db); }
    catch (e) {
      // Když D1 nedovolí ani vytvořit/ověřit tabulku, zachováme dostupnost stránky.
      console.warn("mezipaměť nedostupná:", String(e?.message || e));
      return vypocet();
    }

    const ted = Date.now();
    let r = await nacti(db, klic).catch(() => null);
    let stara = parsuj(r);
    if (stara !== null && r.cas && ted - r.cas < maxMs) return stara;

    // Neexistující řádek nejprve založíme se zámkem. Při souběhu vyhraje právě jeden INSERT.
    if (!r) {
      const vlozeni = await db.prepare("INSERT OR IGNORE INTO mezipamet (klic, data, cas, zamek) VALUES (?, 'null', 0, ?)")
        .bind(klic, ted).run().catch((e) => ({ chyba: e }));
      // Zápis do D1 nejde (např. vyčerpaný denní limit zápisů) → spočítat bez mezipaměti, ne vracet 503 (audit 2026-12-03).
      if (vlozeni?.chyba) { console.warn("mezipaměť bez zápisu:", String(vlozeni.chyba?.message || vlozeni.chyba)); return vypocet(); }
      if (vlozeni?.meta?.changes) return vypocitej(db, klic, vypocet, ted, null);
      r = await nacti(db, klic).catch(() => null);
      stara = parsuj(r);
    }

    // Platný cizí zámek: čekat na výsledek, případně vrátit stale data / dočasnou chybu.
    if (r?.zamek && ted - r.zamek < ZAMEK_MS) {
      const vysledek = await cekejNaVysledek(db, klic, maxMs, stara);
      if (vysledek !== null) return vysledek;
      r = await nacti(db, klic).catch(() => null);
      stara = parsuj(r);
    }

    // Atomické převzetí uvolněného nebo vypršelého zámku (platí i pro prázdný cold-cache řádek).
    const token = Date.now();
    const z = await db.prepare("UPDATE mezipamet SET zamek = ? WHERE klic = ? AND (zamek IS NULL OR zamek < ?)")
      .bind(token, klic, token - ZAMEK_MS).run().catch((e) => ({ chyba: e }));
    if (z?.chyba) {
      // Zámek nejde zapsat (limit zápisů D1): stará data jsou lepší než nic, jinak výpočet bez ukládání.
      console.warn("mezipaměť bez zápisu:", String(z.chyba?.message || z.chyba));
      return stara !== null ? stara : vypocet();
    }
    if (!z?.meta?.changes) {
      const aktualni = await nacti(db, klic).catch(() => null);
      const data = parsuj(aktualni);
      if (data !== null) return data;
      const chyba = new Error("MEZIPAMET_BUSY: výpočet už probíhá");
      chyba.code = "MEZIPAMET_BUSY";
      throw chyba;
    }
    return vypocitej(db, klic, vypocet, token, stara);
  })().finally(() => bezi.delete(klic));
  bezi.set(klic, p);
  return p;
}
