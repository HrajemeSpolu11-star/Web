// Začínající streameři (2026-12-05, přání Michala): pás „teď živě“ + tabulka, kdo roste. Aby web nebyl jen o největších.
// „Začínající“ (Michal 2026-12-05: do 15 diváků) = průměrná denní špička diváků za posledních 14 dní nejvýš HRANICE.
// Průměr místo rekordu: jeden nájezd (raid) nebo náhodná špička streamera nevyřadí. Kdo vyroste nad 15, ze seznamu „vyroste“.
// Čísla jen z vlastních denních záznamů (tabulka snimky ← oficiální API Twitche a Kicku), nic se nedomýšlí.
// Počítá se 1× denně v Cronu (čtení ~desítek tisíc řádků) a výsledek se uloží do katalog.zacinajici = 1 zápis denně.

import { nactiKatalog } from "./trendy.js";

export const HRANICE = 15;
const DEN = 86400e3;
const denIso = (t) => new Date(t).toISOString().slice(0, 10);

export async function spocitejZacinajici(env) {
  const db = env.DB, ted = Date.now();
  const odA = denIso(ted - 7 * DEN), odB = denIso(ted - 14 * DEN);
  const { results: lide } = await db.prepare(`SELECT id, login, jmeno, platforma, profilovka, max_divaku, prvni_videno, posledni_zive, sledujici
    FROM streameri WHERE skryty = 0 AND max_divaku > 0 AND max_divaku <= ?`).bind(HRANICE * 15).all(); // předvýběr, přesně se filtruje níž
  const mapa = new Map(lide.map((s) => [String(s.id), { s, A: [], B: [] }]));
  // Snímky za 14 dní (bez indexu na den – jednou denně v Cronu to nevadí, jsou to jen čtení).
  const { results: sn } = await db.prepare("SELECT user_id, den, max_divaku, minut, sledujici FROM snimky WHERE den > ?").bind(odB).all();
  for (const r of sn) {
    const m = mapa.get(String(r.user_id));
    if (!m) continue;
    (r.den > odA ? m.A : m.B).push(r);
  }
  const prumer = (l) => { const d = l.filter((x) => (x.minut || 0) > 0); return d.length ? d.reduce((a, x) => a + (x.max_divaku || 0), 0) / d.length : 0; };
  const hodin = (l) => Math.round(l.reduce((a, x) => a + (x.minut || 0), 0) / 60);
  const dny = (l) => l.filter((x) => (x.minut || 0) > 0).length;
  const sled = (l) => { const s = l.filter((x) => x.sledujici != null).sort((a, b) => a.den.localeCompare(b.den)); return s.length ? [s[0].sledujici, s[s.length - 1].sledujici] : null; };
  const radek = ({ s, A, B }) => {
    const pa = prumer(A), pb = prumer(B), sa = sled([...B, ...A]);
    return { id: String(s.id), login: s.login, jmeno: s.jmeno || s.login, platforma: s.platforma || "twitch", profilovka: s.profilovka || "",
      prumer: Math.round(pa * 10) / 10, prumer_pred: Math.round(pb * 10) / 10, zmena: pb > 0 ? Math.round(((pa - pb) / pb) * 100) : null,
      rekord: s.max_divaku || 0, hodin: hodin(A), dni: dny(A), dni_pred: dny(B),
      sledujici: s.sledujici ?? null, sledujici_zmena: sa && sa[1] != null && sa[0] != null ? sa[1] - sa[0] : null,
      nove: (s.prvni_videno || 0) > ted - 7 * DEN };
  };
  const vse = [...mapa.values()].filter((m) => dny(m.A) > 0 && prumer([...m.A, ...m.B]) <= HRANICE).map(radek);
  // Kdo roste: aspoň 2 dny vysílání v obou týdnech (jinak je srovnání náhoda), seřazeno podle růstu průměrné špičky.
  const rostou = vse.filter((r) => r.dni >= 2 && r.dni_pred >= 2 && r.prumer > r.prumer_pred && r.prumer >= 2)
    .sort((a, b) => (b.prumer - b.prumer_pred) - (a.prumer - a.prumer_pred) || (b.zmena || 0) - (a.zmena || 0)).slice(0, 30);
  // Nejpilnější: nejvíc odvysílaných hodin za 7 dní (vytrvalost je u začínajících to hlavní).
  const pilni = [...vse].sort((a, b) => b.hodin - a.hodin || b.dni - a.dni).slice(0, 20);
  // Noví u nás: poprvé zachyceni za posledních 7 dní (= nově vysílají česky, nebo jsme je dřív nezachytili).
  const novi = vse.filter((r) => r.nove).sort((a, b) => b.prumer - a.prumer).slice(0, 20);
  const data = { hranice: HRANICE, od: odB, do: denIso(ted), celkem: vse.length, aktivnich: vse.length, rostou, pilni, novi };
  await db.prepare("INSERT OR REPLACE INTO katalog (klic, data, cas) VALUES ('zacinajici', ?, ?)").bind(JSON.stringify(data), ted).run();
  return { celkem: vse.length, aktivnich: vse.length, rostou: rostou.length };
}

export async function apiZacinajici(env) {
  const d = await nactiKatalog(env.DB, "zacinajici");
  return d || { hranice: HRANICE, rostou: [], pilni: [], novi: [], cas: null };
}
