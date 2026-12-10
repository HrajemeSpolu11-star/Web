// Serverový radar: stav serverů her a herních služeb z jejich OFICIÁLNÍCH stavových stránek (nic se nedomýšlí).
//  • Statuspage (Atlassian) – /api/v2/summary.json: celkový stav, komponenty (skupiny), probíhající incidenty a plánované údržby.
//  • Riot Games – oficiální stavové JSON pro region EU (VALORANT, League of Legends).
// Zdroj, který neodpoví nebo má jiný formát, se na webu neukáže (žádný falešný „výpadek“ ani „vše v pořádku“).
// PlayStation Network, Xbox a Steam nemají veřejné strojové API → na webu jen odkaz na jejich oficiální stavovou stránku.
// Náklady: ~10 požadavků za 5 min (sdílená mezipaměť D1 → 1 zápis za 5 min, ~290 denně).
import { zMezipameti } from "./mezipamet.js";

const UA = "HerniPulsBot/0.1 (+https://github.com/HrajemeSpolu11-star/Web)";
const txt = (s, max = 160) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// [id, název, typ, adresa API, stránka pro lidi, které komponenty ukázat (regex, volitelné)]
const ZDROJE = [
  ["epic", "Epic Games (Fortnite, Rocket League, Fall Guys, obchod)", "statuspage", "https://status.epicgames.com/api/v2/summary.json", "https://status.epicgames.com", /fortnite|rocket league|fall guys|epic games store|login|epic online services/i],
  ["roblox", "Roblox", "statuspage", "https://status.roblox.com/api/v2/summary.json", "https://status.roblox.com"],
  ["discord", "Discord", "statuspage", "https://discordstatus.com/api/v2/summary.json", "https://discordstatus.com", /voice|api|gateway|media proxy/i],
  ["twitch", "Twitch", "statuspage", "https://status.twitch.com/api/v2/summary.json", "https://status.twitch.com"],
  ["kick", "Kick", "statuspage", "https://status.kick.com/api/v2/summary.json", "https://status.kick.com"],
  ["hypixel", "Hypixel (Minecraft server)", "statuspage", "https://status.hypixel.net/api/v2/summary.json", "https://status.hypixel.net"],
  ["valorant", "VALORANT (EU)", "riot", "https://valorant.secure.dyn.riotcdn.net/channels/public/x/status/eu.json", "https://status.riotgames.com/valorant?region=eu"],
  ["lol", "League of Legends (EU Nordic & East)", "riot", "https://lol.secure.dyn.riotcdn.net/channels/public/x/status/eun1.json", "https://status.riotgames.com/lol?region=eun1"],
  ["lol-euw", "League of Legends (EU West)", "riot", "https://lol.secure.dyn.riotcdn.net/channels/public/x/status/euw1.json", "https://status.riotgames.com/lol?region=euw1"],
];
// Bez veřejného strojového API – jen odkazy na oficiální stránky.
export const ODKAZY = [
  ["PlayStation Network", "https://status.playstation.com/"],
  ["Xbox", "https://support.xbox.com/xbox-live-status"],
  ["Steam (statistiky – oficiální stav serverů Steam nemá)", "https://store.steampowered.com/stats/"],
  ["Nintendo", "https://www.nintendo.co.jp/netinfo/en_US/index.html"],
  ["EA", "https://help.ea.com/en/service-updates/"],
  ["Ubisoft", "https://www.ubisoft.com/en-us/help/connectivity-and-performance/article/server-status/000064576"],
  ["Battle.net", "https://us.support.blizzard.com/en/article/000243010"],
];

const STAV_KOMP = { operational: "ok", degraded_performance: "potize", partial_outage: "potize", major_outage: "vypadek", under_maintenance: "udrzba" };
const STAV_IND = { none: "ok", minor: "potize", major: "vypadek", critical: "vypadek", maintenance: "udrzba" };
const PORADI = { ok: 0, udrzba: 1, potize: 2, vypadek: 3 };

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function zeStatuspage(d, filtr) {
  if (!d?.status?.indicator || !Array.isArray(d.components)) throw new Error("jiný formát");
  const komp = d.components.filter((c) => !c.group_id && (!filtr || filtr.test(c.name || "")))
    .map((c) => ({ nazev: txt(c.name, 60), stav: STAV_KOMP[c.status] || "ok" })).slice(0, 10);
  const incidenty = (d.incidents || []).filter((i) => i.status !== "resolved" && i.status !== "postmortem")
    .map((i) => ({ nazev: txt(i.name), od: i.started_at || i.created_at || null, odkaz: /^https:\/\//.test(i.shortlink || "") ? i.shortlink : null })).slice(0, 3);
  const ted = Date.now();
  const udrzby = (d.scheduled_maintenances || []).filter((m) => m.status !== "completed" && Date.parse(m.scheduled_for || 0) < ted + 48 * 3600e3)
    .map((m) => ({ nazev: txt(m.name), od: m.scheduled_for || null, do: m.scheduled_until || null })).slice(0, 3);
  let stav = STAV_IND[d.status.indicator] || "ok";
  for (const k of komp) if (PORADI[k.stav] > PORADI[stav]) stav = k.stav;
  if (stav === "ok" && udrzby.some((m) => Date.parse(m.od) <= ted)) stav = "udrzba";
  return { stav, komponenty: komp, incidenty, udrzby };
}

function zRiotu(d) {
  if (!d || !Array.isArray(d.incidents) || !Array.isArray(d.maintenances)) throw new Error("jiný formát");
  const nazev = (x) => txt((x.titles || []).find((t) => /^en/i.test(t.locale))?.content || x.titles?.[0]?.content || "");
  const incidenty = d.incidents.map((i) => ({ nazev: nazev(i), od: i.created_at || null, zavaznost: i.incident_severity || "" })).slice(0, 3);
  const udrzby = d.maintenances.map((m) => ({ nazev: nazev(m), od: m.created_at || null, stav: m.maintenance_status || "" })).slice(0, 3);
  const stav = d.incidents.some((i) => i.incident_severity === "critical") ? "vypadek"
    : d.incidents.length ? "potize" : d.maintenances.some((m) => m.maintenance_status === "in_progress") ? "udrzba" : "ok";
  return { stav, komponenty: [], incidenty, udrzby };
}

async function zjisti() {
  const casti = await Promise.allSettled(ZDROJE.map(async ([id, nazev, typ, api, stranka, filtr]) => {
    const d = await json(api);
    return { id, nazev, stranka, ...(typ === "riot" ? zRiotu(d) : zeStatuspage(d, filtr)) };
  }));
  // Zdroj, který neodpověděl, z výsledku nemizí (2026-12-10, audit): dřív pak web hlásil „všechny služby běží“,
  // i když stav některých vůbec neznal. Teď má stav „nezname“.
  return { sluzby: casti.map((c, i) => c.status === "fulfilled" ? c.value
    : { id: ZDROJE[i][0], nazev: ZDROJE[i][1], stranka: ZDROJE[i][4], stav: "nezname", komponenty: [], incidenty: [], udrzby: [] }), cas: new Date().toISOString() };
}

export async function apiServery(env) {
  const d = await zMezipameti(env.DB, "servery", 5 * 60e3, zjisti);
  return { ...d, odkazy: ODKAZY.map(([nazev, url]) => ({ nazev, url })) };
}
