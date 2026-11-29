// Týdenní anketa bez účtů (2026-11-28). Otázka se sestaví sama z dat webu: „Na kterou chystanou hru se nejvíc těšíš?“
// (4 nejočekávanější hry z kalendáře vydání), jinak „Kterou z nejsledovanějších her týdne hraješ?“ (hitparáda).
// Hlas: 1 na zařízení (náhodné ID v prohlížeči) a nejvýš 5 na jednu IP adresu (ukládá se jen otisk IP + týdne s tajnou solí, ne IP;
// po skončení týdne se otisk maže).
// Výsledky jsou anketa návštěvníků webu – ne průzkum, na webu je to tak i napsané.
// Zápisy: 1 řádek na hlas + 1 řádek na nový týden.
import { isoTyden, pondeli } from "./statistiky.js";
import { denPraha } from "./psani.js";
import { teloPozadavku } from "./telo.js";
import { jeNehra } from "./hitparada.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ankety (tyden TEXT PRIMARY KEY, otazka TEXT NOT NULL, moznosti TEXT NOT NULL, cas INTEGER)`,
  `CREATE TABLE IF NOT EXISTS anketa_hlasy (tyden TEXT NOT NULL, zarizeni TEXT NOT NULL, volba INTEGER NOT NULL, ip TEXT, cas INTEGER,
     PRIMARY KEY (tyden, zarizeni))`,
];
let hotovo = false;
async function schema(db) { if (hotovo) return; await db.batch(SCHEMA.map((s) => db.prepare(s))); hotovo = true; }
const MAX_NA_IP = 5;

async function sestavOtazku(db) {
  const k = await db.prepare("SELECT data FROM katalog WHERE klic = 'vydani'").first().catch(() => null);
  let hry = [];
  try { hry = JSON.parse(k?.data || "[]"); } catch { /* nic */ }
  const ted = Date.now() / 1000;
  const vyber = hry.filter((h) => h?.nazev && Number.isFinite(h.datum) && h.datum > ted && h.datum < ted + 90 * 86400)
    .sort((a, b) => (b.hype || 0) - (a.hype || 0)).slice(0, 4);
  if (vyber.length >= 3) return { otazka: "Na kterou chystanou hru se nejvíc těšíš?", moznosti: vyber.map((h) => String(h.nazev).slice(0, 80)) };
  const r = await db.prepare("SELECT data FROM hitparada WHERE druh = 'hry' ORDER BY tyden DESC LIMIT 1").first().catch(() => null);
  let hp = [];
  try { hp = JSON.parse(r?.data || "[]"); } catch { /* nic */ }
  const top = hp.filter((x) => !jeNehra(x.hra)).slice(0, 4).map((x) => String(x.hra).slice(0, 80));
  if (top.length >= 3) return { otazka: "Kterou z nejsledovanějších her týdne hraješ nejradši?", moznosti: top };
  return null;
}

async function aktualni(db) {
  const tyden = isoTyden(pondeli(denPraha(Date.now())));
  let a = await db.prepare("SELECT tyden, otazka, moznosti FROM ankety WHERE tyden = ?").bind(tyden).first();
  if (!a) {
    const o = await sestavOtazku(db);
    if (!o) return null;
    await db.prepare("INSERT OR IGNORE INTO ankety (tyden, otazka, moznosti, cas) VALUES (?, ?, ?, ?)").bind(tyden, o.otazka, JSON.stringify(o.moznosti), Date.now()).run();
    a = await db.prepare("SELECT tyden, otazka, moznosti FROM ankety WHERE tyden = ?").bind(tyden).first();
  }
  return a;
}

async function vysledky(db, a) {
  const moznosti = JSON.parse(a.moznosti);
  const { results } = await db.prepare("SELECT volba, COUNT(*) AS n FROM anketa_hlasy WHERE tyden = ? GROUP BY volba").bind(a.tyden).all();
  const hlasy = moznosti.map((_, i) => results.find((r) => r.volba === i)?.n || 0);
  return { tyden: a.tyden, otazka: a.otazka, moznosti, hlasy, celkem: hlasy.reduce((x, y) => x + y, 0) };
}

export async function apiAnketa(env) {
  await schema(env.DB);
  const a = await aktualni(env.DB);
  return a ? await vysledky(env.DB, a) : { otazka: null };
}

// Tajná náhodná sůl (audit 2026-11-29): s pevnou solí z repozitáře by šel otisk IPv4 adresy zpětně dohledat.
// Sůl je Secret ANKETA_SUL, nebo se jednou vygeneruje a uloží do D1 (nastaveni.anketa_sul) – nikde jinde není.
let sul = "";
async function solAnkety(env) {
  if (env.ANKETA_SUL) return String(env.ANKETA_SUL);
  if (sul) return sul;
  const nova = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES ('anketa_sul', ?, NULL)").bind(nova).run().catch(() => {});
  sul = (await env.DB.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'anketa_sul'").first().catch(() => null))?.hodnota || nova;
  return sul;
}
const otiskIp = async (ip, tyden, s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${tyden}|${s}`)))]
  .slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");

// Po skončení týdne už otisk IP není potřeba (slouží jen k limitu 5 hlasů na adresu) → smaže se. Volá Cron novinek.
export async function uklidAnkety(db) {
  const tyden = isoTyden(pondeli(denPraha(Date.now())));
  const r = await db.prepare("UPDATE anketa_hlasy SET ip = NULL WHERE tyden < ? AND ip IS NOT NULL").bind(tyden).run().catch(() => null);
  return r?.meta?.changes || 0;
}

// POST /api/anketa  { tyden, volba, zarizeni }
export async function hlasujAnketa(request, env) {
  const url = new URL(request.url);
  if (request.headers.get("Origin") && request.headers.get("Origin") !== url.origin) return { chyba: "Zakázáno", status: 403 };
  let b;
  try { b = JSON.parse(await teloPozadavku(request, 512)); } catch { return { chyba: "Neplatná data", status: 400 }; }
  const db = env.DB;
  await schema(db);
  const a = await aktualni(db);
  if (!a || b?.tyden !== a.tyden) return { chyba: "Tahle anketa už skončila.", status: 400 };
  const volba = Number(b.volba), zarizeni = String(b.zarizeni || "");
  if (!Number.isInteger(volba) || volba < 0 || volba >= JSON.parse(a.moznosti).length) return { chyba: "Neplatná volba", status: 400 };
  if (!/^[a-f0-9-]{20,40}$/i.test(zarizeni)) return { chyba: "Neplatné zařízení", status: 400 };
  const ip = await otiskIp(request.headers.get("CF-Connecting-IP") || "?", a.tyden, await solAnkety(env));
  const r = await db.prepare(`INSERT OR IGNORE INTO anketa_hlasy (tyden, zarizeni, volba, ip, cas)
    SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM anketa_hlasy WHERE tyden = ? AND ip = ?) < ?`)
    .bind(a.tyden, zarizeni, volba, ip, Date.now(), a.tyden, ip, MAX_NA_IP).run();
  return { ...(await vysledky(db, a)), zapocteno: !!r.meta?.changes };
}
