// Zápasy českých a slovenských esportových týmů (2026-12-04, přání Michala).
// Zdroj: PandaScore API (bezplatný tarif „Fixtures“: rozpisy a výsledky, 1 000 požadavků za hodinu).
// Potřebuje Secret PANDASCORE_TOKEN (Cloudflare → Worker web → Settings → Variables and Secrets). Bez něj se nic nestahuje.
// Týmy = ty, které mají v PandaScore zemi CZ nebo SK (údaj PandaScore, nic nedomýšlíme). Obnova seznamu týmů 1× denně.
// Zápasy: každou hodinu ~3–6 požadavků (probíhající, nadcházející, odehrané za 30 dní), 1 zápis do D1 (katalog).

import { nactiKatalog } from "./trendy.js";

const API = "https://api.pandascore.co";
const ZEME = ["CZ", "SK"];
const DEN = 86400e3;
const https = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");
const txt = (s, n = 100) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

async function api(env, cesta) {
  const r = await fetch(API + cesta, { headers: { Authorization: `Bearer ${env.PANDASCORE_TOKEN}`, Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  if (r.status === 401 || r.status === 403) throw new Error("PandaScore odmítl klíč (zkontroluj Secret PANDASCORE_TOKEN)");
  if (r.status === 429) throw new Error("PandaScore: vyčerpaný hodinový limit");
  if (!r.ok) throw new Error(`PandaScore HTTP ${r.status}`);
  return r.json();
}

async function nactiTymy(env) {
  const tymy = [];
  for (const z of ZEME) {
    for (let page = 1; page <= 3; page++) {
      const d = await api(env, `/teams?filter[location]=${z}&per_page=100&page=${page}`);
      if (!Array.isArray(d)) break;
      for (const t of d) if (t?.id && String(t.location || "").toUpperCase() === z) {
        tymy.push({ id: Number(t.id), nazev: txt(t.name, 60), zkratka: txt(t.acronym, 12), logo: https(t.image_url), zeme: z.toLowerCase(),
          hra: txt(t.current_videogame?.name, 40) });
      }
      if (d.length < 100) break;
    }
  }
  return tymy;
}

function zapas(m, nasi, cs) {
  const tymy = (m?.opponents || []).filter((o) => o?.type === "Team" && o.opponent).map((o) => {
    const t = o.opponent, sk = (m.results || []).find((r) => Number(r.team_id) === Number(t.id));
    return { id: Number(t.id), nazev: txt(t.name, 60), zkratka: txt(t.acronym, 12), logo: https(t.image_url), zeme: String(t.location || "").toLowerCase().slice(0, 2),
      skore: sk && Number.isFinite(Number(sk.score)) ? Number(sk.score) : null, nas: nasi.has(Number(t.id)) };
  });
  const streamy = (m?.streams_list || []).map((s) => ({ url: https(s.raw_url), jazyk: txt(s.language, 5).toLowerCase(), oficialni: !!s.official, hlavni: !!s.main }))
    .filter((s) => s.url);
  // České/slovenské vysílání, jinak hlavní stream. Twitch login → odkaz na profil streamera u nás.
  const vyber = streamy.filter((s) => s.jazyk === "cs" || s.jazyk === "sk");
  const twitch = (u) => /^https:\/\/(www\.)?twitch\.tv\/([a-z0-9_]{2,25})\/?$/i.exec(u)?.[2]?.toLowerCase() || "";
  return {
    id: Number(m.id), zacatek: m.begin_at || m.scheduled_at || null, konec: m.end_at || null, stav: txt(m.status, 20),
    hra: txt(m.videogame?.name, 40), liga: txt(m.league?.name, 80), liga_logo: https(m.league?.image_url), serie: txt(m.serie?.full_name, 80),
    turnaj: txt(m.tournament?.name, 80), bo: Number(m.number_of_games) || null, vitez: m.winner_id ? Number(m.winner_id) : null,
    tymy, streamy: (vyber.length ? vyber : streamy.filter((s) => s.hlavni).slice(0, 1)).slice(0, 3)
      .map((s) => ({ ...s, streamer: cs.has(twitch(s.url)) ? twitch(s.url) : "" })),
  };
}

export async function sberEsport(env, { tymyZnovu = false } = {}) {
  if (!env.PANDASCORE_TOKEN) return null;
  const db = env.DB;
  const pred = await nactiKatalog(db, "esport").catch(() => null);
  let tymy = pred?.tymy || [], tymyCas = pred?.tymy_cas || 0;
  if (tymyZnovu || !tymy.length || Date.now() - tymyCas > DEN) { tymy = await nactiTymy(env); tymyCas = Date.now(); }
  const ids = tymy.map((t) => t.id);
  const nasi = new Set(ids);
  const { results } = await db.prepare("SELECT lower(login) AS login FROM streameri WHERE platforma = 'twitch' AND skryty = 0 AND posledni_zive > ?")
    .bind(Date.now() - 90 * DEN).all().catch(() => ({ results: [] }));
  const cs = new Set(results.map((r) => r.login));
  const od = new Date(Date.now() - 30 * DEN).toISOString(), ted = new Date().toISOString();
  const zapasy = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const f = `filter[opponent_id]=${ids.slice(i, i + 50).join(",")}`;
    const [beh, prist, odehr] = await Promise.all([
      api(env, `/matches/running?${f}&per_page=50`),
      api(env, `/matches/upcoming?${f}&per_page=50&sort=begin_at`),
      api(env, `/matches/past?${f}&per_page=50&sort=-begin_at&range[begin_at]=${od},${ted}`),
    ]);
    for (const m of [...(beh || []), ...(prist || []), ...(odehr || [])]) if (m?.id && !zapasy.has(m.id)) zapasy.set(m.id, zapas(m, nasi, cs));
  }
  const vse = [...zapasy.values()].filter((z) => z.tymy.some((t) => t.nas));
  const data = {
    tymy, tymy_cas: tymyCas,
    zive: vse.filter((z) => z.stav === "running"),
    pristi: vse.filter((z) => z.stav === "not_started").sort((a, b) => String(a.zacatek).localeCompare(String(b.zacatek))).slice(0, 60),
    vysledky: vse.filter((z) => z.stav === "finished").sort((a, b) => String(b.zacatek).localeCompare(String(a.zacatek))).slice(0, 60),
  };
  await db.prepare("INSERT OR REPLACE INTO katalog (klic, data, cas) VALUES ('esport', ?, ?)").bind(JSON.stringify(data), Date.now()).run();
  return { tymu: tymy.length, zive: data.zive.length, pristi: data.pristi.length, vysledky: data.vysledky.length };
}

export async function apiEsport(env) {
  const d = await nactiKatalog(env.DB, "esport");
  if (!d) return { zapnuto: !!env.PANDASCORE_TOKEN, zive: [], pristi: [], vysledky: [], tymy: [], cas: null };
  const pouzite = new Set([...d.zive, ...d.pristi, ...d.vysledky].flatMap((z) => z.tymy.filter((t) => t.nas).map((t) => t.id)));
  return { zapnuto: !!env.PANDASCORE_TOKEN, zive: d.zive || [], pristi: d.pristi || [], vysledky: d.vysledky || [],
    tymy: (d.tymy || []).filter((t) => pouzite.has(t.id)), cas: d.cas };
}
