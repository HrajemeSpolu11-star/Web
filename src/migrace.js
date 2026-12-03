// Bezpečné přidání sloupce (audit 2026-12-03): když dvě instance spustí stejnou migraci současně, druhá dostane
// „duplicate column name“ – to je v pořádku. Každá JINÁ chyba se vyhodí, aby se schéma neoznačilo jako hotové napůl.
export async function pridejSloupec(db, tabulka, definice) {
  try {
    await db.prepare(`ALTER TABLE ${tabulka} ADD COLUMN ${definice}`).run();
  } catch (e) {
    if (!/duplicate column/i.test(String(e?.message || e))) throw e;
  }
}
