// Čeští a slovenští speedrunneři (2026-12-04, přání Michala).
// Zdroj: oficiální veřejné API speedrun.com (v1, bez klíče, https://github.com/speedruncomorg/api).
// API neumí hledat hráče podle země, proto procházíme pevný seznam her (populární speedrunové hry + české hry)
// a v jejich žebříčcích (top 100 každé hlavní kategorie, celá hra) hledáme hráče, kteří mají v profilu zemi CZ nebo SK.
// Země je to, co si hráč sám vyplnil na speedrun.com – nic nedomýšlíme.
// Rozpočet: speedrun.com nás po ~25 rychlých požadavcích odmítal (420, 2026-12-04) → každou hodinu jen PO_HRACH her, po jedné
// s pauzou, nejdéle neobnovené první; při odmítnutí se běh hned ukončí. Celý seznam se tak projde zhruba za 5 hodin.
// 1 zápis do D1 za hodinu (katalog.speedrun – u každé hry její záznamy a čas obnovy).

import { normNazev } from "./hra-data.js";
import { nactiKatalog } from "./trendy.js";

const API = "https://www.speedrun.com/api/v1";
const UA = "HerniPulsBot/0.1 (+https://github.com/HrajemeSpolu11-star/Web)";
const ZEME = new Set(["cz", "sk"]);
const https = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");

// Názvy přesně podle speedrun.com (párování podle normalizovaného názvu – raději nic než špatná hra).
export const HRY_SPEEDRUN = [
  // české hry
  "Kingdom Come: Deliverance", "Kingdom Come: Deliverance II", "Mafia: The City of Lost Heaven", "Mafia II", "Mafia: Definitive Edition", "Mafia III",
  "Machinarium", "Samorost 3", "Botanicula", "Creaks", "Chuchel", "Factorio", "Beat Saber", "Vietcong", "Hidden & Dangerous",
  "Arma 3", "DayZ", "Silent Hill: The Short Message",
  // populární speedrunové hry
  "Super Mario 64", "Super Mario Odyssey", "Super Mario Bros.", "Celeste", "Hollow Knight", "Hollow Knight: Silksong", "Portal", "Portal 2",
  "Half-Life", "Half-Life 2", "Minecraft: Java Edition", "Minecraft: Bedrock Edition", "Elden Ring", "Dark Souls III", "Sekiro: Shadows Die Twice",
  "Hades", "Cuphead", "Ori and the Blind Forest", "The Legend of Zelda: Ocarina of Time", "The Legend of Zelda: Breath of the Wild",
  "Getting Over It with Bennett Foddy", "Subway Surfers", "Refunct", "Grand Theft Auto: San Andreas", "Grand Theft Auto: Vice City",
  "Spyro the Dragon", "Crash Bandicoot", "Titanfall 2", "Doom Eternal", "Resident Evil 2", "Resident Evil 4", "Lethal Company", "Ultrakill",
];

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  if (r.status === 420 || r.status === 429) throw new Error("speedrun.com: příliš mnoho požadavků");
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function najdiHru(nazev) {
  const d = await json(`${API}/games?name=${encodeURIComponent(nazev)}&max=10`);
  const cil = normNazev(nazev);
  const g = (d?.data || []).find((x) => normNazev(x?.names?.international) === cil);
  return g ? { id: String(g.id), nazev: String(g.names.international).slice(0, 100), url: https(g.weblink), obrazek: https(g.assets?.["cover-medium"]?.uri) } : null;
}

const casText = (s) => {
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return "";
  const ms = Math.round((n % 1) * 1000), cele = Math.floor(n);
  const h = Math.floor(cele / 3600), m = Math.floor((cele % 3600) / 60), sec = cele % 60;
  const zbytek = `${String(sec).padStart(2, "0")}${ms ? "." + String(ms).padStart(3, "0") : ""}`;
  return h ? `${h}:${String(m).padStart(2, "0")}:${zbytek}` : `${m}:${zbytek}`;
};

function zaznamyZHry(hra, zebricky) {
  const out = [];
  for (const lb of zebricky || []) {
    const kat = lb?.category?.data?.name ? String(lb.category.data.name).slice(0, 80) : "";
    const hraci = new Map((lb?.players?.data || []).filter((p) => p?.rel === "user" && p.id).map((p) => [String(p.id), p]));
    const pocet = (lb?.runs || []).length;
    for (const { place, run } of lb?.runs || []) {
      for (const pr of run?.players || []) {
        const u = pr?.rel === "user" ? hraci.get(String(pr.id)) : null;
        const zeme = String(u?.location?.country?.code || "").toLowerCase().slice(0, 2);
        if (!u || !ZEME.has(zeme)) continue;
        const twitch = /^https:\/\/(www\.)?twitch\.tv\/([a-z0-9_]{2,25})\/?$/i.exec(String(u.twitch?.uri || ""))?.[2]?.toLowerCase() || "";
        out.push({
          hrac: String(u.names?.international || "").slice(0, 60), hrac_url: https(u.weblink), zeme, twitch,
          hra: hra.nazev, hra_url: hra.url, obrazek: hra.obrazek, kategorie: kat,
          misto: Number(place) || 0, z: pocet, cas: casText(run?.times?.primary_t), cas_s: Number(run?.times?.primary_t) || 0,
          run_url: https(run?.weblink), video: https(run?.videos?.links?.[0]?.uri), datum: /^\d{4}-\d{2}-\d{2}$/.test(String(run?.date || "")) ? run.date : "",
        });
      }
    }
  }
  return out;
}

const PO_HRACH = 10;
const pauza = (ms) => new Promise((r) => setTimeout(r, ms));

export async function sberSpeedrun(env) {
  const db = env.DB;
  const pred = await nactiKatalog(db, "speedrun").catch(() => null);
  // Uložené hry (i s jejich záznamy); starší formát (záznamy zvlášť) se převede.
  const hry = new Map((pred?.hry || []).map((h) => [normNazev(h.hledano || h.nazev), { ...h,
    zaznamy: Array.isArray(h.zaznamy) ? h.zaznamy : (pred?.zaznamy || []).filter((z) => z.hra === h.nazev), cas: h.cas || 0 }]));
  const nenalezeno = new Set((pred?.nenalezeno || []).filter((n) => HRY_SPEEDRUN.includes(n))); // jen hry, které jsou pořád v seznamu
  const chyby = [];
  // Nejdéle neobnovené hry první (nové hry mají cas 0); nenalezené zkusíme znovu nejdřív za den.
  const fronta = HRY_SPEEDRUN.filter((n) => !nenalezeno.has(n) || Date.now() - (pred?.nenalezeno_cas || 0) > 86400e3)
    .sort((a, b) => (hry.get(normNazev(a))?.cas || 0) - (hry.get(normNazev(b))?.cas || 0)).slice(0, PO_HRACH);
  let hotovo = 0;
  for (const nazev of fronta) {
    try {
      let hra = hry.get(normNazev(nazev)) || null;
      if (!hra?.id) { hra = await najdiHru(nazev); await pauza(1500); if (!hra) { nenalezeno.add(nazev); continue; } }
      nenalezeno.delete(nazev);
      const d = await json(`${API}/games/${encodeURIComponent(hra.id)}/records?top=100&scope=full-game&miscellaneous=no&skip-empty=true&max=8&embed=players,category`);
      const zaklad = { id: hra.id, nazev: hra.nazev, url: hra.url, obrazek: hra.obrazek, hledano: nazev };
      hry.set(normNazev(nazev), { ...zaklad, cas: Date.now(), zaznamy: zaznamyZHry(zaklad, d?.data).slice(0, 80) });
      hotovo++;
      await pauza(1500);
    } catch (e) {
      chyby.push(`${nazev}: ${String(e.message || e).slice(0, 60)}`);
      if (/příliš mnoho/.test(String(e.message))) break; // odmítnutí = dnes už nezatěžovat, zbytek příští hodinu
    }
  }
  // Propojení s českými streamery (Twitch účet uvedený na speedrun.com = login u nás) – přes všechny uložené záznamy.
  const vse = [...hry.values()].flatMap((h) => h.zaznamy || []);
  const loginy = [...new Set(vse.map((z) => z.twitch).filter(Boolean))].slice(0, 90);
  const nasi = new Set();
  if (loginy.length) {
    const { results } = await db.prepare(`SELECT lower(login) AS login FROM streameri WHERE platforma = 'twitch' AND skryty = 0 AND lower(login) IN (${loginy.map(() => "?").join(",")})`)
      .bind(...loginy).all().catch(() => ({ results: [] }));
    for (const r of results) nasi.add(r.login);
  }
  for (const z of vse) z.streamer = z.twitch && nasi.has(z.twitch) ? z.twitch : "";
  if (!hotovo && chyby.length && !hry.size) throw new Error(chyby.slice(0, 3).join("; "));
  const data = { hry: [...hry.values()], nenalezeno: [...nenalezeno], nenalezeno_cas: nenalezeno.size ? (pred?.nenalezeno_cas && [...nenalezeno].every((n) => (pred.nenalezeno || []).includes(n)) ? pred.nenalezeno_cas : Date.now()) : 0, chyby };
  await db.prepare("INSERT OR REPLACE INTO katalog (klic, data, cas) VALUES ('speedrun', ?, ?)").bind(JSON.stringify(data), Date.now()).run();
  const zaznamy = vse;
  return { her: hotovo, hracu: new Set(zaznamy.map((z) => z.hrac_url)).size, rekordu: zaznamy.filter((z) => z.misto === 1).length, nenalezeno: [...nenalezeno], chyby };
}

export async function apiSpeedrun(env) {
  const d = await nactiKatalog(env.DB, "speedrun");
  if (!d) return { zaznamy: [], hry: [], cas: null };
  const hry = (d.hry || []).filter((h) => h.cas || (h.zaznamy || []).length);
  const zaznamy = hry.flatMap((h) => (h.zaznamy || []).map(({ twitch, ...z }) => z))
    .concat(d.zaznamy && !hry.some((h) => Array.isArray(h.zaznamy)) ? d.zaznamy : [])
    .sort((a, b) => a.misto - b.misto || String(a.hra).localeCompare(String(b.hra)));
  return { zaznamy: zaznamy.slice(0, 500), hry: hry.map((h) => ({ nazev: h.nazev, url: h.url })), cas: d.cas };
}
