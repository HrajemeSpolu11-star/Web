// Historie počtu hráčů (2026-12-04, přání Michala).
// Zdroj: oficiální Steam žebříček ISteamChartsService/GetMostPlayedGames určí 100 nejhranějších her (stahuje ho už Cron obchodů,
// katalog.js). Žebříček ale od 12/2026 neposílá počet hráčů „teď“ (concurrent_in_game), jen 24h špičku – proto se počet hráčů
// zjistí zvlášť přes ISteamUserStats/GetNumberOfCurrentPlayers (oficiální, bez klíče): 100 požadavků za hodinu po 20 najednou.
// Ukládá se 100 řádků za hodinu = ~2 400 zápisů denně (+ stejně mazání starých), tj. pod 0,5 % denního rozpočtu.
// Uchovává se 90 dní. Hra, která z top 100 vypadne, se dál neměří – graf u ní skončí (neznamená to 0 hráčů).
// Tabulka je nová a malá → primární klíč (id, hod) stačí pro čtení jedné hry; žádný další index (pravidlo 5).

const HODINA = 3600e3;
const DNI = 90;

export const SCHEMA_HRACI_HODINY = `CREATE TABLE IF NOT EXISTS hraci_hodiny (id TEXT NOT NULL, hod INTEGER NOT NULL, hraci INTEGER NOT NULL, PRIMARY KEY (id, hod))`;

// Počet hráčů právě teď pro seznam her (appid). Chyba u jedné hry = hra se tuhle hodinu přeskočí.
export async function hraciTed(ranks) {
  const ids = (ranks || []).map((r) => String(r?.appid || "")).filter((id) => /^\d{1,10}$/.test(id)).slice(0, 100);
  const out = [];
  for (let i = 0; i < ids.length; i += 20) {
    const casti = await Promise.allSettled(ids.slice(i, i + 20).map(async (id) => {
      const r = await fetch(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${id}`, { signal: AbortSignal.timeout(6000) });
      const d = r.ok ? await r.json() : null;
      return d?.response?.result === 1 ? { appid: id, concurrent_in_game: Number(d.response.player_count) } : null;
    }));
    for (const c of casti) if (c.status === "fulfilled" && c.value) out.push(c.value);
  }
  return out;
}

// ranks = [{ appid, concurrent_in_game }]. Vrací příkazy pro db.batch.
export function prikazyHraciHodiny(db, ranks, ted = Date.now()) {
  const hod = Math.floor(ted / HODINA);
  const p = (ranks || []).filter((r) => r && /^\d{1,10}$/.test(String(r.appid)) && Number.isFinite(r.concurrent_in_game) && r.concurrent_in_game > 0)
    .slice(0, 100)
    .map((r) => db.prepare("INSERT OR REPLACE INTO hraci_hodiny (id, hod, hraci) VALUES (?, ?, ?)").bind(String(r.appid), hod, Math.round(r.concurrent_in_game)));
  // Úklid jednou denně (ve 3:xx UTC), ne každou hodinu.
  if (p.length && new Date(ted).getUTCHours() === 3) p.push(db.prepare("DELETE FROM hraci_hodiny WHERE hod < ?").bind(hod - DNI * 24));
  return p;
}

let schemaHotovo = false;
export async function zajistiSchemaHraci(db) {
  if (schemaHotovo) return;
  await db.prepare(SCHEMA_HRACI_HODINY).run();
  schemaHotovo = true;
}

// Pro stránku hry: posledních 48 hodin po hodinách + denní maxima a průměry za 90 dní. Jen čtení.
export async function historieHracu(db, id) {
  if (!/^\d{1,10}$/.test(String(id || ""))) return null;
  await zajistiSchemaHraci(db);
  const od = Math.floor(Date.now() / HODINA) - DNI * 24;
  const { results } = await db.prepare("SELECT hod, hraci FROM hraci_hodiny WHERE id = ? AND hod >= ? ORDER BY hod").bind(String(id), od).all();
  if (!results.length) return null;
  const posledni = results[results.length - 1].hod;
  const hodiny = results.filter((r) => r.hod > posledni - 48).map((r) => ({ t: new Date(r.hod * HODINA).toISOString(), v: r.hraci }));
  const dny = new Map();
  for (const r of results) {
    const den = new Date(r.hod * HODINA).toISOString().slice(0, 10);
    const d = dny.get(den) || { den, max: 0, soucet: 0, n: 0 };
    d.max = Math.max(d.max, r.hraci); d.soucet += r.hraci; d.n++;
    dny.set(den, d);
  }
  const denni = [...dny.values()].map((d) => ({ den: d.den, max: d.max, prumer: Math.round(d.soucet / d.n), mereni: d.n }));
  const rekord = results.reduce((a, r) => (r.hraci > a.hraci ? r : a), results[0]);
  return {
    od: new Date(results[0].hod * HODINA).toISOString(), naposledy: new Date(posledni * HODINA).toISOString(),
    ted: results[results.length - 1].hraci, rekord: { hraci: rekord.hraci, cas: new Date(rekord.hod * HODINA).toISOString() },
    hodiny, dny: denni,
  };
}
