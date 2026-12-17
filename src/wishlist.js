// Seznam přání ze Steamu: návštěvník zadá odkaz na svůj Steam profil, web načte jeho veřejný seznam přání
// (IWishlistService/GetWishlist – oficiální Steam Web API) a názvy her (IStoreBrowseService/GetItems).
// Web si NEUKLÁDÁ, čí seznam to je: hry se jen přidají do databáze her (ceny, čeština) a mezi sledované aktualizace.
// Seznam „Moje hry“ si drží prohlížeč návštěvníka (localStorage). GOG a Epic veřejné API pro seznam přání nemají.
// Požadavky: 1 (profil) + 1 (seznam) + až 5 (názvy po 100) = nejvýš 7 na jedno načtení; omezeno na 10 načtení za minutu.
import { zajistiSchemaHlidac, prikazyPridejHry, hryPodleId, naHru } from "./hlidac.js";
import { prikazyPridejSledovane, zajistiSchemaPatchu } from "./patche.js";
import { textOmezeny } from "./telo.js";
import { rezervujVerejneZapisy } from "./ochrana.js";

const MAX_HER = 500;
const UA = "HerniPuls/1.0 (+https://web.hernipuls.workers.dev)";

async function json(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.kod = r.status; throw e; }
  return r.json();
}

// Z textu, který návštěvník vloží, udělá SteamID64 (17 číslic).
async function steamIdZVstupu(env, vstup) {
  const t = String(vstup || "").trim().slice(0, 200);
  let m = /^(\d{17})$/.exec(t) || /steamcommunity\.com\/profiles\/(\d{17})/i.exec(t);
  if (m) return m[1];
  m = /steamcommunity\.com\/id\/([A-Za-z0-9_-]{2,32})/i.exec(t) || /^([A-Za-z0-9_-]{2,32})$/.exec(t);
  if (!m) return null;
  const jmeno = m[1];
  if (env.STEAM_API_KEY) {
    const d = await json(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${encodeURIComponent(env.STEAM_API_KEY)}&vanityurl=${encodeURIComponent(jmeno)}`);
    return d?.response?.success === 1 && /^\d{17}$/.test(d.response.steamid || "") ? d.response.steamid : null;
  }
  // Bez klíče: veřejný XML profil (obsahuje SteamID64).
  const r = await fetch(`https://steamcommunity.com/id/${encodeURIComponent(jmeno)}/?xml=1`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  const x = /<steamID64>(\d{17})<\/steamID64>/.exec(await textOmezeny(r, 20_000));
  return x ? x[1] : null;
}

async function smimNacist(db) {
  const minuta = Math.floor(Date.now() / 60e3);
  const r = await db.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('wishlist_limit', '1', ?)
    ON CONFLICT(klic) DO UPDATE SET hodnota = CASE WHEN nastaveni.plati_do = excluded.plati_do THEN CAST(nastaveni.hodnota AS INTEGER) + 1 ELSE 1 END,
      plati_do = excluded.plati_do WHERE nastaveni.plati_do <> excluded.plati_do OR CAST(nastaveni.hodnota AS INTEGER) < 10 RETURNING hodnota`).bind(minuta).first();
  return !!r && Number(r.hodnota) <= 10;
}

// POST /api/wishlist { steam: <odkaz na profil | SteamID64 | vlastní adresa>, druh: "knihovna" nebo "" }
// druh=knihovna: hry, které návštěvník vlastní (IPlayerService/GetOwnedGames – potřebuje Secret STEAM_API_KEY).
// Bere se nejvýš 100 her: nejdřív ty hrané za poslední 2 týdny, pak podle celkového času.
export async function apiWishlist(env, vstup, druh = "") {
  if (druh === "knihovna") return apiKnihovna(env, vstup);
  const db = env.DB;
  // Import může založit až 500 her a záznamů sledování. Rozpočet rezervujeme před DDL i zápisy.
  // Nejdřív levné kontroly a úspěšné načtení veřejného seznamu, teprve pak rezervace.
  if (!await smimNacist(db)) return { chyba: "Teď to zkouší moc lidí najednou. Zkus to za minutu.", status: 429 };
  const sid = await steamIdZVstupu(env, vstup).catch(() => null);
  if (!sid) return { chyba: "Tenhle Steam profil jsme nenašli. Vlož odkaz ve tvaru steamcommunity.com/id/jmeno nebo steamcommunity.com/profiles/číslo.", status: 404 };
  let d;
  try { d = await json(`https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${sid}`); }
  catch { return { chyba: "Steam teď seznam přání nevydal. Zkus to za chvíli.", status: 502 }; }
  const polozky = (d?.response?.items || []).filter((x) => Number.isInteger(x.appid)).sort((a, b) => (a.priority || 999) - (b.priority || 999)).slice(0, MAX_HER);
  if (!polozky.length) return { chyba: "Seznam přání je prázdný, nebo je skrytý. Na Steamu: Profil → Upravit profil → Nastavení soukromí → Detaily o hrách: Veřejné.", status: 404 };
  if (!await rezervujVerejneZapisy(db, 1000)) return { chyba: "Denní rozpočet databáze je vyčerpaný. Seznam přání zkus znovu zítra.", status: 503 };
  await zajistiSchemaHlidac(db);
  await zajistiSchemaPatchu(db);
  const ids = polozky.map((x) => String(x.appid));
  // Názvy: co už v databázi máme, nehledáme znovu.
  const znam = new Map((await hryPodleId(db, ids)).map((r) => [r.id, r]));
  const chybi = ids.filter((id) => !znam.has(id));
  const nove = [];
  for (let i = 0; i < chybi.length && i < 500; i += 100) {
    const davka = chybi.slice(i, i + 100);
    const vstupJson = JSON.stringify({ ids: davka.map((a) => ({ appid: Number(a) })), context: { language: "czech", country_code: "CZ" }, data_request: { include_basic_info: true } });
    try {
      const g = await json(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(vstupJson)}`);
      for (const it of g?.response?.store_items || []) if (it?.appid && it.name) nove.push({ id: String(it.appid), nazev: String(it.name).slice(0, 160) });
    } catch { /* názvy doplní později katalog */ }
  }
  const ted = Date.now();
  const prikazy = [...prikazyPridejHry(db, nove, ted), ...prikazyPridejSledovane(db, [...nove, ...[...znam.values()].map((r) => ({ id: r.id, nazev: r.nazev }))])];
  for (let i = 0; i < prikazy.length; i += 100) await db.batch(prikazy.slice(i, i + 100));
  const radky = new Map((await hryPodleId(db, ids)).map((r) => [r.id, r]));
  return { pocet: polozky.length, hry: ids.map((id) => radky.get(id)).filter(Boolean).map(naHru) };
}

const MAX_KNIHOVNA = 100;
async function apiKnihovna(env, vstup) {
  const db = env.DB;
  if (!env.STEAM_API_KEY) return { chyba: "Načítání knihovny her ještě není zapnuté (chybí klíč Steamu na serveru). Seznam přání funguje i bez něj.", status: 503 };
  // Knihovna zpracuje nejvýš 100 her; rezervace je atomická a proběhne před databázovými změnami.
  if (!await smimNacist(db)) return { chyba: "Teď to zkouší moc lidí najednou. Zkus to za minutu.", status: 429 };
  const sid = await steamIdZVstupu(env, vstup).catch(() => null);
  if (!sid) return { chyba: "Tenhle Steam profil jsme nenašli. Vlož odkaz ve tvaru steamcommunity.com/id/jmeno nebo steamcommunity.com/profiles/číslo.", status: 404 };
  let d;
  try { d = await json(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(env.STEAM_API_KEY)}&steamid=${sid}&include_appinfo=1&include_played_free_games=1`); }
  catch { return { chyba: "Steam teď knihovnu nevydal. Zkus to za chvíli.", status: 502 }; }
  const hry = (d?.response?.games || []).filter((g) => Number.isInteger(g.appid) && g.name)
    .sort((a, b) => (b.playtime_2weeks || 0) - (a.playtime_2weeks || 0) || (b.playtime_forever || 0) - (a.playtime_forever || 0)).slice(0, MAX_KNIHOVNA);
  if (!hry.length) return { chyba: "Knihovna je prázdná, nebo je skrytá. Na Steamu: Profil → Upravit profil → Nastavení soukromí → Detaily o hrách: Veřejné.", status: 404 };
  if (!await rezervujVerejneZapisy(db, 250)) return { chyba: "Denní rozpočet databáze je vyčerpaný. Knihovnu zkus znovu zítra.", status: 503 };
  await zajistiSchemaHlidac(db);
  await zajistiSchemaPatchu(db);
  const nove = hry.map((g) => ({ id: String(g.appid), nazev: String(g.name).slice(0, 160) }));
  const ted = Date.now();
  const prikazy = [...prikazyPridejHry(db, nove, ted), ...prikazyPridejSledovane(db, nove)];
  for (let i = 0; i < prikazy.length; i += 100) await db.batch(prikazy.slice(i, i + 100));
  const ids = nove.map((x) => x.id);
  const radky = new Map((await hryPodleId(db, ids)).map((r) => [r.id, r]));
  return { pocet: (d?.response?.game_count) || hry.length, hry: ids.map((id) => radky.get(id)).filter(Boolean).map(naHru) };
}
