// Čeští a slovenští speedrunneři (2026-12-04, přání Michala).
// Zdroj: oficiální veřejné API speedrun.com (v1, bez klíče, https://github.com/speedruncomorg/api).
// API neumí hledat hráče podle země, proto procházíme pevný seznam her (populární speedrunové hry + české hry)
// a v jejich žebříčcích (top 100 každé hlavní kategorie, celá hra) hledáme hráče, kteří mají v profilu zemi CZ nebo SK.
// Země je to, co si hráč sám vyplnil na speedrun.com – nic nedomýšlíme.
// Rozpočet: 1× denně, ~1 požadavek na hru (+1 při prvním dohledání ID hry) → ~45 požadavků denně, 1 zápis do D1 (katalog).

import { normNazev } from "./hra-data.js";
import { nactiKatalog } from "./trendy.js";

const API = "https://www.speedrun.com/api/v1";
const UA = "HerniPulsBot/0.1 (+https://github.com/HrajemeSpolu11-star/Web)";
const ZEME = new Set(["cz", "sk"]);
const https = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");

// Názvy přesně podle speedrun.com (párování podle normalizovaného názvu – raději nic než špatná hra).
export const HRY_SPEEDRUN = [
  // české hry
  "Kingdom Come: Deliverance", "Kingdom Come: Deliverance II", "Mafia", "Mafia II", "Mafia: Definitive Edition", "Mafia III",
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

export async function sberSpeedrun(env) {
  const db = env.DB;
  const pred = await nactiKatalog(db, "speedrun").catch(() => null);
  const znameId = new Map((pred?.hry || []).map((h) => [normNazev(h.hledano || h.nazev), h]));
  const nenalezeno = [], chyby = [], hry = [], zaznamy = [];
  // Po třech hrách najednou (API speedrun.com má limit ~100 požadavků za minutu).
  for (let i = 0; i < HRY_SPEEDRUN.length; i += 3) {
    await Promise.all(HRY_SPEEDRUN.slice(i, i + 3).map(async (nazev) => {
      try {
        let hra = znameId.get(normNazev(nazev)) || null;
        if (!hra) { hra = await najdiHru(nazev); if (!hra) { nenalezeno.push(nazev); return; } }
        hra = { ...hra, hledano: nazev };
        const d = await json(`${API}/games/${encodeURIComponent(hra.id)}/records?top=100&scope=full-game&miscellaneous=no&skip-empty=true&max=8&embed=players,category`);
        hry.push(hra);
        zaznamy.push(...zaznamyZHry(hra, d?.data));
      } catch (e) { chyby.push(`${nazev}: ${String(e.message || e).slice(0, 60)}`); }
    }));
  }
  // Propojení s českými streamery (Twitch účet uvedený na speedrun.com = login u nás).
  const loginy = [...new Set(zaznamy.map((z) => z.twitch).filter(Boolean))];
  if (loginy.length) {
    const { results } = await db.prepare(`SELECT login, jmeno FROM streameri WHERE platforma = 'twitch' AND skryty = 0 AND lower(login) IN (${loginy.map(() => "?").join(",")})`)
      .bind(...loginy).all().catch(() => ({ results: [] }));
    const nasi = new Map(results.map((r) => [String(r.login).toLowerCase(), r.jmeno || r.login]));
    for (const z of zaznamy) if (z.twitch && nasi.has(z.twitch)) z.streamer = z.twitch; else delete z.twitch;
  }
  zaznamy.sort((a, b) => a.misto - b.misto || a.hra.localeCompare(b.hra));
  if (!hry.length && chyby.length) throw new Error(chyby.slice(0, 3).join("; "));
  const data = { hry, zaznamy: zaznamy.slice(0, 400), nenalezeno, chyby };
  await db.prepare("INSERT OR REPLACE INTO katalog (klic, data, cas) VALUES ('speedrun', ?, ?)").bind(JSON.stringify(data), Date.now()).run();
  return { her: hry.length, zaznamu: zaznamy.length, hracu: new Set(zaznamy.map((z) => z.hrac_url)).size, rekordu: zaznamy.filter((z) => z.misto === 1).length, nenalezeno, chyby };
}

export async function apiSpeedrun(env) {
  const d = await nactiKatalog(env.DB, "speedrun");
  if (!d) return { zaznamy: [], hry: [], cas: null };
  return { zaznamy: d.zaznamy || [], hry: (d.hry || []).map((h) => ({ nazev: h.nazev, url: h.url })), cas: d.cas };
}
