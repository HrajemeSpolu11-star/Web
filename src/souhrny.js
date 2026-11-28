// Denní souhrny streamerů (audit 2026-11-28, bod 2): hodiny vysílání za 30 dní (minut30) a růst sledujících za 30 dní
// (rust30) se dřív počítaly při každém zobrazení žebříčku poddotazem pro každého streamera (~22 000 čtených řádků
// na požadavek). Teď se spočítají jednou denně do sloupců tabulky streameri a žebříček je jen čte.
// Náklady: 1× denně jeden UPDATE – zapisuje jen streamery, u kterých se hodnota změnila (aktivní za posledních 31 dní),
// čte ~30 snímků na streamera. ALTER TABLE ADD COLUMN nepřepisuje řádky (nic nestojí).
let hotovo = false;
export async function zajistiSouhrny(db) {
  if (hotovo) return;
  const { results } = await db.prepare("PRAGMA table_info(streameri)").all();
  const s = new Set(results.map((c) => c.name));
  const p = [];
  if (!s.has("minut30")) p.push(db.prepare("ALTER TABLE streameri ADD COLUMN minut30 INTEGER"));
  if (!s.has("rust30")) p.push(db.prepare("ALTER TABLE streameri ADD COLUMN rust30 INTEGER"));
  if (!s.has("souhrn_den")) p.push(db.prepare("ALTER TABLE streameri ADD COLUMN souhrn_den TEXT"));
  if (p.length) await db.batch(p);
  hotovo = true;
}

const MINUT = `(SELECT COALESCE(SUM(n.minut), 0) FROM snimky n WHERE n.user_id = streameri.id AND n.den >= date('now', '-30 day'))`;
const RUST = `(streameri.sledujici - (SELECT n.sledujici FROM snimky n WHERE n.user_id = streameri.id AND n.sledujici IS NOT NULL
  AND n.den >= date('now', '-30 day') ORDER BY n.den LIMIT 1))`;

export async function spocitejSouhrny(env) {
  const db = env.DB;
  await zajistiSouhrny(db);
  const den = new Date().toISOString().slice(0, 10);
  const od = Date.now() - 31 * 86400e3;
  // Jen streameři aktivní za 31 dní (nebo s nenulovým starým součtem, ten se vynuluje). Zapisuje se jen při změně.
  const r = await db.prepare(`UPDATE streameri SET minut30 = ${MINUT}, rust30 = ${RUST}, souhrn_den = ?
    WHERE skryty = 0 AND (posledni_zive > ? OR COALESCE(minut30, 0) > 0)
      AND (minut30 IS NOT ${MINUT} OR rust30 IS NOT ${RUST} OR souhrn_den IS NULL)`).bind(den, od).run();
  return { zmeneno: r.meta?.changes || 0, zapsano: r.meta?.rows_written || 0 };
}

// Má žebříček už předpočítaná data? (Do prvního běhu se použije původní výpočet.)
export async function souhrnyPripraveny(db) {
  try {
    await zajistiSouhrny(db);
    const r = await db.prepare("SELECT 1 FROM streameri WHERE souhrn_den IS NOT NULL LIMIT 1").first();
    return !!r;
  } catch { return false; }
}
