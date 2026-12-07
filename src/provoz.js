// Provozní log (2026-12-07, Michal): přehled, jak se web každý den choval – admin, záložka „Provoz“.
// 1) Chyby serveru (odpovědi 5xx) a chyby v prohlížečích návštěvníků se SČÍTAJÍ po dnech v tabulce provoz_chyby
//    (stejná chyba = 1 řádek s počtem, ne řádek za každý výskyt).
// 2) Jednou denně (první běh */15 Cronu po půlnoci UTC) se uloží souhrn předchozího dne do provoz_souhrn (30 dní).
// Limity: každé započtení chyby = 1 zápis, ale s pevným denním stropem (server 500, prohlížeče 50) hlídaným přímo v SQL –
// nad stropem se nezapíše nic. Při úsporném režimu D1 (80 % rozpočtu) se nesbírá vůbec. Běžný den ~10–60 zápisů.
// Bez AI, bez externích služeb. Do tabulek se neukládá IP adresa ani nic, co by identifikovalo návštěvníka.
import { denUtc } from "./mereni.js";
import { usporaVerejnych, D1_LIMIT } from "./ochrana.js";
import { ULOHY, verejnyText } from "./denik.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS provoz_chyby (den TEXT NOT NULL, druh TEXT NOT NULL, klic TEXT NOT NULL, pocet INTEGER NOT NULL,
     zprava TEXT, posledni INTEGER NOT NULL, PRIMARY KEY (den, druh, klic))`,
  `CREATE TABLE IF NOT EXISTS provoz_souhrn (den TEXT PRIMARY KEY, data TEXT NOT NULL)`,
];
const STROP = { server: 500, prohlizec: 50 };
const DNU = 30;
let hotovo = false;
async function schema(db) {
  if (hotovo) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  hotovo = true;
}

// Skutečná příčina chyby k odpovědi 5xx (návštěvník vidí jen „Interní chyba“, admin potřebuje víc).
export const priciny = new WeakMap();
export function sPricinou(odpoved, pricina) { priciny.set(odpoved, String(pricina?.message || pricina || "")); return odpoved; }

// Adresa bez proměnných částí: /api/hra/zaklinac-3 → /api/hra/…, /hra/123 → /hra/…
export function klicCesty(cesta) {
  const c = String(cesta || "/").split("/").filter(Boolean);
  const pevne = c[0] === "api" || c[0] === "tv" || c[0] === "admin" ? 2 : 1;
  return "/" + c.slice(0, pevne).join("/") + (c.length > pevne ? "/…" : "");
}

const cisty = (t, max) => verejnyText(String(t || "")).replace(/\s+/g, " ").trim().slice(0, max);

// Započte jednu chybu (atomicky, se stropem). Nikdy nevyhodí výjimku – log nesmí shodit web.
export async function zapisChybu(db, druh, klic, zprava) {
  if (!STROP[druh] || usporaVerejnych()) return;
  try {
    await schema(db);
    const den = denUtc();
    await db.prepare(`INSERT INTO provoz_chyby (den, druh, klic, pocet, zprava, posledni)
      SELECT ?1, ?2, ?3, 1, ?4, ?5 WHERE (SELECT COALESCE(SUM(pocet), 0) FROM provoz_chyby WHERE den = ?1 AND druh = ?2) < ?6
      ON CONFLICT (den, druh, klic) DO UPDATE SET pocet = pocet + 1, zprava = COALESCE(excluded.zprava, zprava), posledni = excluded.posledni`)
      .bind(den, druh, cisty(klic, 200) || "?", cisty(zprava, 300) || null, Date.now(), STROP[druh]).run();
  } catch (e) { console.warn("provozní log:", e?.message || e); }
}

// POST /api/chyba-prohlizece – hlášení z app.js / tv.js. Origin + limit na IP hlídá index.js, tady jen obsah.
// Rezervace rozpočtu (rezervujVerejneZapisy) se nedělá schválně: sama by stála zápis a strop 50/den je pevný.
export async function hlaseniProhlizece(request, env, telo) {
  let b;
  try { b = JSON.parse(telo); } catch { return; }
  const zprava = cisty(b?.zprava, 200);
  if (!zprava) return;
  const cesta = (x) => { try { return new URL(String(x || ""), request.url).pathname; } catch { return ""; } };
  const soubor = cesta(b.soubor), stranka = klicCesty(cesta(b.stranka));
  const ua = request.headers.get("User-Agent") || "";
  const prohlizec = (/Edg\//.test(ua) ? "Edge" : /OBS\//.test(ua) ? "OBS" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "jiný")
    + (/Mobile|Android|iPhone/.test(ua) ? " (mobil)" : "");
  const misto = soubor ? `${soubor}:${Number(b.radek) || 0}` : "";
  // Klíč bez čísel, ať se stejná chyba s jiným ID sloučí do jednoho řádku.
  await zapisChybu(env.DB, "prohlizec", `${stranka} · ${zprava.replace(/\d+/g, "#").slice(0, 120)}`,
    `${zprava}${misto ? ` (${misto})` : ""} · ${prohlizec}`);
}

// ---------- Souhrn dne ----------
const dnyZpet = (den, n) => denUtc(Date.parse(den + "T00:00:00Z") - n * 86400e3);

async function sestavDen(env, den) {
  const db = env.DB;
  await schema(db);
  const od = Date.parse(den + "T00:00:00Z"), do_ = od + 86400e3;
  const vysledky = await db.batch([
    db.prepare("SELECT uloha, COUNT(*) AS behu, SUM(ok = 0) AS chyb, MAX(CASE WHEN ok = 0 THEN cas END) AS posl FROM denik WHERE cas >= ? AND cas < ? GROUP BY uloha").bind(od, do_),
    db.prepare("SELECT d.uloha, d.text FROM denik d WHERE d.ok = 0 AND d.cas >= ? AND d.cas < ? ORDER BY d.id DESC LIMIT 40").bind(od, do_),
    db.prepare("SELECT druh, klic, pocet, zprava, posledni FROM provoz_chyby WHERE den = ? ORDER BY pocet DESC LIMIT 40").bind(den),
    db.prepare("SELECT klic, hodnota FROM nastaveni WHERE klic IN (?, ?)").bind(`d1_zapisy_${den}`, `ai_${den}`),
    db.prepare("SELECT COUNT(*) AS n FROM clanky WHERE datum >= ? AND datum < ?").bind(od, do_),
    db.prepare("SELECT SUM(publikovano >= ?1 AND publikovano < ?2) AS zverejneno, SUM(vytvoreno >= ?1 AND vytvoreno < ?2 AND stav = 'koncept') AS konceptu FROM prispevky WHERE vytvoreno >= ?1 - 86400000 * 3 OR publikovano >= ?1").bind(od, do_),
    db.prepare("SELECT platforma, MAX(streamu) AS streamu, MAX(divaci) AS divaci FROM scena WHERE cas >= ? AND cas < ? GROUP BY platforma").bind(od, do_),
  ]).catch(() => null);
  if (!vysledky) throw new Error("databáze teď neodpovídá");
  const [ul, ulChyby, ch, nast, cl, pr, sc] = vysledky.map((r) => r.results || []);
  const posledniChyba = new Map();
  for (const r of ulChyby) if (!posledniChyba.has(r.uloha)) posledniChyba.set(r.uloha, verejnyText(r.text));
  const behy = new Map(ul.map((r) => [r.uloha, r]));
  const ulohy = Object.entries(ULOHY).map(([id, u]) => {
    const r = behy.get(id);
    return { id, nazev: u.nazev, interval: u.interval, behu: r?.behu || 0, chyb: r?.chyb || 0, chyba: posledniChyba.get(id) || null };
  });
  const n = Object.fromEntries(nast.map((r) => [r.klic, r.hodnota]));
  let ai = {};
  try { ai = JSON.parse(n[`ai_${den}`] || "{}"); } catch {}
  const zapisy = Number(n[`d1_zapisy_${den}`]) || 0;
  const chyby = ch.map((r) => ({ druh: r.druh, klic: r.klic, pocet: r.pocet, zprava: r.zprava, posledni: r.posledni }));
  const soucet = (druh) => chyby.filter((c) => c.druh === druh).reduce((a, c) => a + c.pocet, 0);
  const server500 = chyby.filter((c) => c.druh === "server" && /^500 /.test(c.klic)).reduce((a, c) => a + c.pocet, 0);
  const data = {
    den, ulohy, chyby,
    server: soucet("server"), server500, prohlizec: soucet("prohlizec"), strop: STROP,
    d1: { zapisy, limit: D1_LIMIT, procent: D1_LIMIT ? Math.round((zapisy / D1_LIMIT) * 1000) / 10 : 0 },
    ai: { groq: ai.groq_poz || 0, groqChyb: (ai.groq_chyb || 0) + (ai.groq_limit_chyb || 0), zaloha: ai.cf_poz || 0 },
    zpravy: cl[0]?.n || 0, clanky: { zverejneno: pr[0]?.zverejneno || 0, konceptu: pr[0]?.konceptu || 0 },
    scena: Object.fromEntries(sc.map((r) => [r.platforma, { streamu: r.streamu || 0, divaci: r.divaci || 0 }])),
  };
  // Hodnocení dne: červená = něco opravdu nefungovalo, žlutá = drobnosti, zelená = vše v pořádku.
  const cervene = [], zlute = [];
  const celyDen = Date.now() >= do_;
  for (const u of ulohy) {
    if (u.interval && celyDen && !u.behu) cervene.push(`${u.nazev}: za celý den neproběhla`);
    else if (u.chyb >= 3 && u.chyb >= u.behu / 2) cervene.push(`${u.nazev}: ${u.chyb} z ${u.behu} běhů s chybou`);
    else if (u.chyb) zlute.push(`${u.nazev}: ${u.chyb}× chyba`);
  }
  if (server500 >= 20) cervene.push(`chyby serveru 500: ${server500}×`);
  else if (data.server) zlute.push(`chyby serveru (5xx): ${data.server}×`);
  if (data.prohlizec) zlute.push(`chyby v prohlížečích: ${data.prohlizec}×`);
  if (data.d1.procent >= 80) cervene.push(`zápisy do databáze: ${data.d1.procent} % denního rozpočtu`);
  else if (data.d1.procent >= 70) zlute.push(`zápisy do databáze: ${data.d1.procent} % denního rozpočtu`);
  if (data.ai.groqChyb) zlute.push(`AI (Groq): ${data.ai.groqChyb}× chyba nebo limit`);
  data.stav = cervene.length ? "cervena" : zlute.length ? "zluta" : "zelena";
  data.duvody = [...cervene, ...zlute];
  return data;
}

// Cron */15: jednou denně uloží souhrn včerejška a smaže data starší než 30 dní. Když už souhrn je, stojí to 1 čtení.
export async function ulozSouhrnVcera(env) {
  const db = env.DB;
  await schema(db);
  const vcera = dnyZpet(denUtc(), 1);
  if (await db.prepare("SELECT 1 AS x FROM provoz_souhrn WHERE den = ?").bind(vcera).first()) return null;
  const data = await sestavDen(env, vcera);
  const hranice = dnyZpet(vcera, DNU);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO provoz_souhrn (den, data) VALUES (?, ?)").bind(vcera, JSON.stringify(data)),
    db.prepare("DELETE FROM provoz_souhrn WHERE den < ?").bind(hranice),
    db.prepare("DELETE FROM provoz_chyby WHERE den < ?").bind(hranice),
  ]);
  return data;
}

// GET /api/admin/provoz – dnešek se počítá živě, starší dny z uložených souhrnů.
export async function adminProvoz(env) {
  const db = env.DB;
  await schema(db);
  const dnes = await sestavDen(env, denUtc()).catch((e) => ({ den: denUtc(), chyba: String(e.message || e) }));
  const { results } = await db.prepare("SELECT data FROM provoz_souhrn ORDER BY den DESC LIMIT ?").bind(DNU).all();
  const dny = results.map((r) => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
  return { dnes, dny };
}
