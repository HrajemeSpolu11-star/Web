// Achievementy hry – „kolik lidí hru dohrálo“ (2026-12-04, přání Michala).
// Zdroje (oficiální Steam Web API):
//  • ISteamUserStats/GetGlobalAchievementPercentagesForApp – procento hráčů s každým achievementem (bez klíče),
//  • ISteamUserStats/GetSchemaForGame – názvy, popisy a ikony achievementů (potřebuje Secret STEAM_API_KEY, l=czech).
// Bez klíče ukážeme jen počet achievementů a rozložení vzácnosti (bez názvů).
// „Dohrálo“: jen když popis achievementu na Steamu VÝSLOVNĚ mluví o dokončení hry/příběhu/kampaně (nic se nedomýšlí).
// Mezipaměť v D1 (hra_info, klíč ach-<appid>) 7 dní – procenta se mění pomalu. Obnova = 1–2 požadavky.

import { usporaVerejnych } from "./ochrana.js";

const UA = "HerniPulsBot/0.1 (+https://github.com/HrajemeSpolu11-star/Web)";
const PLATNOST = 7 * 86400e3;
const https = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Popis, který říká „dokonči hru / příběh / kampaň“. Varianty s obtížností, časem apod. se vyřazují (nejsou „dohrání“).
const DOKONCENI = /(complete|finish|beat|dokonč|dohraj|dohrát|dohrál)[^.\d]{0,40}(the game|story|campaign|hru|příběh|kampaň|kampani)/i;
const NE_DOKONCENI = /hard|difficult|nightmare|insane|without|under \d|in less|speed|online|multiplayer|match|co-op|coop|zápas|ve dvou|deathless|no damage|obtížnost|těžk|bez |pod \d|za méně|chapter|kapitol|act \d|akt \d|level \d/i;

const cisloProc = (x) => { const n = Number(x); return Number.isFinite(n) ? Math.round(n * 10) / 10 : null; };

async function stahni(env, id) {
  const [proc, schema] = await Promise.allSettled([
    json(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${id}`),
    env.STEAM_API_KEY ? json(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${encodeURIComponent(env.STEAM_API_KEY)}&appid=${id}&l=czech`) : Promise.reject(new Error("bez klíče")),
  ]);
  const seznam = proc.status === "fulfilled" ? proc.value?.achievementpercentages?.achievements || [] : [];
  if (!seznam.length) return { zadne: true, cas: Date.now() };
  const popisy = new Map();
  for (const a of (schema.status === "fulfilled" ? schema.value?.game?.availableGameStats?.achievements || [] : [])) {
    popisy.set(String(a.name), { nazev: String(a.displayName || "").slice(0, 80), popis: a.hidden ? "" : String(a.description || "").slice(0, 160), ikona: https(a.icon) });
  }
  const vse = seznam.map((a) => ({ api: String(a.name), procento: cisloProc(a.percent), ...(popisy.get(String(a.name)) || {}) }))
    .filter((a) => a.procento != null).sort((a, b) => a.procento - b.procento);
  if (!vse.length) return { zadne: true, cas: Date.now() };
  const sNazvem = popisy.size > 0;
  const verejne = (a) => ({ nazev: a.nazev || "", popis: a.popis || "", ikona: a.ikona || "", procento: a.procento });
  // Kandidáti na „dohrání“: popis výslovně o dokončení hry, bez obtížnosti/časů. Víc kandidátů → nejčastější (= běžné dohrání).
  const kandidati = sNazvem ? vse.filter((a) => a.popis && DOKONCENI.test(a.popis) && !NE_DOKONCENI.test(a.popis + " " + a.nazev)) : [];
  const dohrani = kandidati.length ? kandidati.reduce((x, a) => (a.procento > x.procento ? a : x)) : null;
  const pasma = [[0, 1], [1, 10], [10, 50], [50, 101]].map(([od, do_]) => vse.filter((a) => a.procento >= od && a.procento < do_).length);
  return {
    celkem: vse.length, nazvy: sNazvem,
    prumer: Math.round((vse.reduce((s, a) => s + a.procento, 0) / vse.length) * 10) / 10,
    pasma, // počet achievementů: <1 %, 1–10 %, 10–50 %, 50 % a víc
    nejvzacnejsi: vse.slice(0, 5).map(verejne),
    nejcastejsi: vse.slice(-3).reverse().map(verejne),
    dohrani: dohrani ? verejne(dohrani) : null,
    cas: Date.now(),
  };
}

// Data z mezipaměti; chybějící stáhne hned, zastaralá obnoví na pozadí (stejně jako hra-data.js).
export async function achievementyHry(env, ctx, id) {
  if (!/^\d{1,10}$/.test(String(id || ""))) return null;
  const db = env.DB, klic = `ach-${id}`;
  const r = await db.prepare("SELECT data, cas FROM hra_info WHERE slug = ?").bind(klic).first().catch(() => null);
  const uloz = async () => {
    const data = await stahni(env, id);
    if (!usporaVerejnych()) await db.prepare("INSERT OR REPLACE INTO hra_info (slug, data, cas) VALUES (?, ?, ?)").bind(klic, JSON.stringify(data), Date.now()).run();
    return data;
  };
  let data = null;
  if (!r) data = await uloz().catch(() => null);
  else {
    try { data = JSON.parse(r.data); } catch { data = null; }
    // Zastaralé, nebo uložené bez názvů a mezitím přibyl klíč Steamu → obnova na pozadí.
    if (Date.now() - r.cas > PLATNOST || (env.STEAM_API_KEY && data && !data.zadne && !data.nazvy)) ctx.waitUntil(uloz().catch((e) => console.error("achievementy:", e)));
  }
  return data && !data.zadne ? data : null;
}
