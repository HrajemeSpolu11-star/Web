// Zajímavosti pro Herní puls TV (2026-12-06): jednou za hodinu napíše AI (Groq) jednu delší zajímavost ze světa her a streamů –
// VÝHRADNĚ z podkladů našeho webu (zprávy, které web sesbíral za poslední 2 dny, dnešní výročí her, nejhranější hry na Steamu).
// AI sama na internet nevidí, takže se nesmí spoléhat na „vlastní znalosti“ – ty bývají vymyšlené.
// Pojistky: každé číslo v textu musí být v podkladech, jinak se zajímavost zahodí; vždy označená „napsala AI“ se zdrojem.
// Úložiště: 1 řádek nastaveni.zajimavosti (posledních 48), 1 zápis za hodinu. Admin (Režie TV) může zajímavost skrýt.
import { zeptejSe } from "./ai.js";
import { ZDROJE } from "./zdroje.js";
import { apiVyroci } from "./vyroci.js";

const KLIC = "zajimavosti";
const MAX = 48;
const nazevZdroje = Object.fromEntries(ZDROJE.map((z) => [z.id, z.nazev]));

export async function nactiZajimavosti(db) {
  try { const r = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(KLIC).first(); return r ? JSON.parse(r.hodnota) : []; }
  catch { return []; }
}
async function uloz(db, seznam) {
  await db.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES (?, ?, NULL)
    ON CONFLICT(klic) DO UPDATE SET hodnota = excluded.hodnota`).bind(KLIC, JSON.stringify(seznam.slice(0, MAX))).run();
}

// Veřejně pro TV: posledních 12 neskrytých (obsah se stejně ukazuje na streamu).
export async function apiZajimavosti(env) {
  return { zajimavosti: (await nactiZajimavosti(env.DB)).filter((z) => !z.skryta).slice(0, 12).map(({ id, cas, nadpis, text, zdroj }) => ({ id, cas, nadpis, text, zdroj })) };
}

export async function skrytZajimavost(env, id, skryt) {
  const s = await nactiZajimavosti(env.DB);
  const z = s.find((x) => x.id === id);
  if (!z) return { chyba: "Zajímavost nenalezena" };
  z.skryta = !!skryt;
  await uloz(env.DB, s);
  return { ok: true };
}

const SYSTEM = `Jsi Puls, maskot české herní TV. Napiš JEDNU zajímavost pro diváky – poutavě, česky, 4 až 6 vět (aspoň 350 znaků).
Mluv jako nadšený herní streamer: s energií a humorem, krátké věty, oslovuj diváky v množném čísle („Věděli jste…?“, „Představte si…“), klidně vtipná poznámka na konec.
Vyber z podkladů něco neobvyklého, překvapivého nebo zábavného ze světa her a streamů (kuriozita z vývoje, rekord, nečekané číslo, výročí).
PRAVIDLA: Používej VÝHRADNĚ fakta z podkladů. Nic nepřidávej z vlastních znalostí – žádná jiná čísla, data, jména ani tvrzení.
Každé číslo musí být přesně v podkladech. Nepiš reklamu ani výzvy ke koupi. Mluv k divákům („Věděli jste, že…“).
Odpověz jen JSON: {"nadpis": "krátký nadpis do 60 znaků", "text": "zajímavost", "podklad": číslo podkladu, ze kterého hlavně čerpáš}`;

export async function napisZajimavost(env) {
  const db = env.DB;
  const dosud = await nactiZajimavosti(db);
  const pouzite = new Set(dosud.flatMap((z) => z.clanky || []));
  // Podklady z našeho webu
  const { results } = await db.prepare(`SELECT id, nadpis, perex, zdroj_id FROM clanky WHERE datum > ? AND perex IS NOT NULL AND length(perex) > 120
    ORDER BY datum DESC LIMIT 60`).bind(Date.now() - 48 * 3600e3).all();
  const clanky = (results || []).filter((c) => !pouzite.has(c.id)).sort(() => Math.random() - 0.5).slice(0, 6);
  const podklady = clanky.map((c, i) => `[${i + 1}] ${nazevZdroje[c.zdroj_id] || c.zdroj_id}: ${c.nadpis}\n${String(c.perex).slice(0, 700)}`);
  const vyr = await apiVyroci(env).catch(() => ({ hry: [] }));
  for (const h of (vyr.hry || []).slice(0, 3)) podklady.push(`[${podklady.length + 1}] Výročí: hra ${h.nazev} vyšla v roce ${h.rok}, dnes je to ${h.pred} let.`);
  if (podklady.length < 3) return { stav: "málo podkladů" };

  const { data, model } = await zeptejSe(env, [
    { role: "system", content: SYSTEM },
    { role: "user", content: `Podklady:\n${podklady.join("\n\n")}` },
  ], { ucel: "zajimavosti", bezZalohy: true, maxCekat: 65, teplota: 0.6 });
  const nadpis = String(data?.nadpis || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const text = String(data?.text || "").replace(/\s+/g, " ").trim().slice(0, 900);
  if (!nadpis || text.length < 200) return { stav: "zahozeno: krátký nebo prázdný text" };
  // Kontrola: každé číslo musí být v podkladech (stejně jako u článků).
  const vse = podklady.join(" ");
  const cisla = new Set((vse.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(",", ".")));
  const cizi = [...`${nadpis} ${text}`.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", ".")).filter((c) => !cisla.has(c));
  if (cizi.length) return { stav: `zahozeno: čísla mimo podklady (${[...new Set(cizi)].slice(0, 4).join(", ")})` };

  const i = Math.max(1, Math.min(podklady.length, Number(data?.podklad) || 1)) - 1;
  const c = clanky[i];
  const zdroj = c ? (nazevZdroje[c.zdroj_id] || c.zdroj_id) : "výročí her (IGDB)";
  const z = { id: `z${Date.now().toString(36)}`, cas: Date.now(), nadpis, text, zdroj, model, clanky: clanky.map((x) => x.id), skryta: false };
  await uloz(db, [z, ...dosud]);
  return { stav: "ok", nadpis, zdroj };
}
