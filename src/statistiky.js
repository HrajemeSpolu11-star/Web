// Vlastní statistiky české scény z dat, která sami sbíráme z oficiálních API Twitche a Kicku:
//  • „Co hraje Česko“ – žebříček her podle hodin sledování za posledních 7 dní, srovnání s předchozími 7 dny.
//  • Týdenní report – pondělí až neděle (pražský čas), souhrn, hry, streameři, rekordy a milníky.
// Hodiny sledování = součet diváků v každém měření × skutečně uplynulé minuty od předchozího (max. 15).
// Stejnou metodu používají i zahraniční statistické weby. Souběžné běhy se nezapočítají dvakrát (rezervujMinuty).
import { denPraha } from "./psani.js";
import { slugHry } from "./twitch.js";
import { BEZ_KATEGORIE } from "./prehled.js";
import { maIndex } from "./indexy.js";

const DEN = 86400e3;
const posunDne = (den, n) => new Date(Date.parse(den + "T12:00:00Z") + n * DEN).toISOString().slice(0, 10);
const hodin = (divakoMinut) => Math.round((divakoMinut || 0) / 60);
const zmenaPct = (ted, pred) => (pred > 0 ? Math.round(((ted - pred) / pred) * 100) : null);

// Půlnoc daného dne v Praze jako UTC milisekundy (bere v úvahu letní/zimní čas).
// 2026-12-10 (audit): posun se dřív bral z poledne, takže ve dny změny času (29. 3., 25. 10.) vyšla půlnoc o hodinu vedle.
// Teď se posun zjistí přímo pro okamžik půlnoci (dvě iterace stačí).
const FMT_PRAHA = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
function posunPrahy(ms) {
  const p = Object.fromEntries(FMT_PRAHA.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
function pulnocPraha(den) {
  const z = Date.parse(den + "T00:00:00Z");
  let t = z - posunPrahy(z);
  t = z - posunPrahy(t);
  return t;
}
// Pondělí týdne, do kterého den patří, a ISO označení týdne (např. 2026-W48).
function pondeli(den) {
  const d = new Date(den + "T12:00:00Z");
  return posunDne(den, -((d.getUTCDay() + 6) % 7));
}
function pondeliPrvnihoTydne(rok) {
  const ctvrtyLeden = new Date(Date.UTC(rok, 0, 4, 12));
  return new Date(+ctvrtyLeden - ((ctvrtyLeden.getUTCDay() + 6) % 7) * DEN);
}
function isoTyden(pondeliDen) {
  const rok = new Date(Date.parse(pondeliDen + "T12:00:00Z") + 3 * DEN).getUTCFullYear(); // rok podle čtvrtka
  const tyden = 1 + Math.round((Date.parse(pondeliDen + "T12:00:00Z") - pondeliPrvnihoTydne(rok)) / (7 * DEN));
  return `${rok}-W${String(tyden).padStart(2, "0")}`;
}
function pondeliZTydne(id) {
  const m = /^(\d{4})-W(\d{2})$/.exec(id || "");
  if (!m || +m[2] < 1 || +m[2] > 53) return null;
  const den = new Date(+pondeliPrvnihoTydne(+m[1]) + (+m[2] - 1) * 7 * DEN).toISOString().slice(0, 10);
  return isoTyden(den) === id ? den : null; // neexistující týden (např. 2025-W53) → null (2026-12-10, audit)
}

async function zacatekDat(db) {
  const r = await db.prepare("SELECT MIN(den) AS od FROM hry_den").first();
  return r?.od || null;
}

// Hry za období [od, do] (dny včetně) – součty z hry_den.
function dotazHry(db, od, doDen, limit) {
  return db.prepare(`SELECT hra, SUM(divako_minut) AS dm, SUM(minut) AS m, MAX(max_divaku) AS spicka,
      SUM(CASE WHEN platforma = 'kick' THEN divako_minut ELSE 0 END) AS dm_kick
    FROM hry_den WHERE den BETWEEN ? AND ? AND hra <> ? GROUP BY hra ORDER BY dm DESC LIMIT ?`).bind(od, doDen, BEZ_KATEGORIE, limit);
}

function sestavHry(ted, pred, streameru) {
  const predMapa = new Map(pred.map((r, i) => [r.hra, { ...r, poradi: i + 1 }]));
  return ted.map((r, i) => {
    const p = predMapa.get(r.hra);
    return {
      hra: r.hra, slug: slugHry(r.hra), poradi: i + 1,
      hodin: hodin(r.dm), hodin_pred: p ? hodin(p.dm) : 0, zmena: zmenaPct(r.dm, p?.dm || 0),
      poradi_pred: p?.poradi || null, novinka: !p || hodin(p.dm) === 0,
      vysilani_hodin: Math.round((r.m || 0) / 60), spicka: r.spicka || 0,
      kick_podil: r.dm ? Math.round(((r.dm_kick || 0) / r.dm) * 100) : 0,
      streameru: streameru.get(r.hra) || 0,
    };
  });
}

// ---------- /api/cesko ----------
export async function apiCesko(env) {
  const db = env.DB;
  const ted = Date.now();
  const dnes = denPraha(ted);
  const od = posunDne(dnes, -6), predOd = posunDne(dnes, -13), predDo = posunDne(dnes, -7);
  const [h, p, c] = await db.batch([
    dotazHry(db, od, dnes, 30),
    dotazHry(db, predOd, predDo, 300),
    db.prepare("SELECT SUM(CASE WHEN den >= ? THEN divako_minut ELSE 0 END) AS ted, SUM(CASE WHEN den < ? THEN divako_minut ELSE 0 END) AS pred FROM hry_den WHERE den >= ?").bind(od, od, predOd),
  ]);
  // Počet streamerů jen u vybraných her (přes index hry) – dřív se kvůli tomu četla celá tabulka hry_streamera.
  const streameru = await pocetStreameru(db, h.results.map((r) => r.hra), ted - 7 * DEN, ted);
  const hry = sestavHry(h.results, p.results, streameru);
  return {
    od, do: dnes, data_od: await zacatekDat(db),
    celkem: { hodin: hodin(c.results[0]?.ted), hodin_pred: hodin(c.results[0]?.pred), zmena: zmenaPct(c.results[0]?.ted || 0, c.results[0]?.pred || 0) },
    hry,
    nahoru: hry.filter((x) => !x.novinka && x.zmena != null && x.hodin >= 10).sort((a, b) => b.zmena - a.zmena).slice(0, 5),
    novinky: hry.filter((x) => x.novinka && x.hodin >= 5).slice(0, 5),
    cas: new Date(ted).toISOString(),
  };
}

// ---------- /api/report?tyden=2026-W48 ----------
export async function apiReport(env, naStreamera, tydenId) {
  const db = env.DB;
  const ted = Date.now();
  const dnes = denPraha(ted);
  const aktualniPondeli = pondeli(dnes);
  // Bez parametru: poslední celý týden. „aktualni“ = rozběhnutý týden.
  let po = tydenId === "aktualni" ? aktualniPondeli : pondeliZTydne(tydenId) || posunDne(aktualniPondeli, -7);
  if (po > aktualniPondeli) po = aktualniPondeli;
  const ne = posunDne(po, 6), predPo = posunDne(po, -7), predNe = posunDne(po, -1);
  const odMs = pulnocPraha(po), doMs = pulnocPraha(posunDne(po, 7)), predOdMs = pulnocPraha(predPo);
  const probiha = po === aktualniPondeli;

  const idx = await maIndex(db, "idx_snimky_den");
  const [sc, scP, spicka, kanaly, kanalyP, h, hp, top, hodinyStr, rust, udal] = await db.batch([
    db.prepare(`SELECT platforma, SUM(divako_minut) AS dm, (SELECT COUNT(DISTINCT cas) FROM scena WHERE cas >= ?3 AND cas < ?4) AS mereni
      FROM hry_den WHERE den BETWEEN ?1 AND ?2 GROUP BY platforma`).bind(po, ne, odMs, doMs),
    db.prepare("SELECT SUM(divako_minut) AS dm FROM hry_den WHERE den BETWEEN ? AND ?").bind(predPo, predNe),
    db.prepare("SELECT cas, SUM(divaci) AS d, SUM(streamu) AS s FROM scena WHERE cas >= ? AND cas < ? GROUP BY cas ORDER BY d DESC LIMIT 1").bind(odMs, doMs),
    pocetKanalu(db, po, ne, idx),
    pocetKanalu(db, predPo, predNe, idx),
    dotazHry(db, po, ne, 15),
    dotazHry(db, predPo, predNe, 300),
    topStreameru(db, po, ne, "MAX(max_divaku)", "t_max", 5, idx),
    topStreameru(db, po, ne, "SUM(minut)", "t_minut", 5, idx),
    db.prepare(`SELECT s.*, (SELECT b.sledujici FROM snimky b WHERE b.user_id = s.id AND b.den BETWEEN ?1 AND ?2 AND b.sledujici IS NOT NULL ORDER BY b.den DESC LIMIT 1)
        - (SELECT a.sledujici FROM snimky a WHERE a.user_id = s.id AND a.den BETWEEN ?1 AND ?2 AND a.sledujici IS NOT NULL ORDER BY a.den LIMIT 1) AS t_rust
      FROM streameri s WHERE s.skryty = 0 AND EXISTS (SELECT 1 FROM snimky x WHERE x.user_id = s.id AND x.den BETWEEN ?1 AND ?2 AND x.sledujici IS NOT NULL)
      ORDER BY t_rust DESC LIMIT 5`).bind(po, ne),
    db.prepare(`SELECT s.*, u.typ AS u_typ, u.hodnota AS u_hodnota, u.cas AS u_cas FROM udalosti u JOIN streameri s ON s.id = u.user_id
      WHERE u.cas >= ? AND u.cas < ? AND s.skryty = 0 ORDER BY u.hodnota DESC LIMIT 12`).bind(odMs, doMs),
  ]);

  const div = Object.fromEntries(sc.results.map((r) => [r.platforma, r.dm || 0]));
  const celkemDm = (div.twitch || 0) + (div.kick || 0);
  const predDm = scP.results[0]?.dm || 0;
  const mereni = Math.max(0, ...sc.results.map((r) => r.mereni || 0));
  const hry = sestavHry(h.results, hp.results, await pocetStreameru(db, h.results.map((r) => r.hra), odMs, doMs - 1, true));
  const sp = spicka.results[0];
  const str = (r, extra) => ({ ...naStreamera(r, ted), ...extra });

  const souhrn = {
    hodin: hodin(celkemDm), hodin_pred: hodin(predDm), zmena: zmenaPct(celkemDm, predDm),
    hodin_twitch: hodin(div.twitch || 0), hodin_kick: hodin(div.kick || 0),
    prumer_divaku: mereni ? Math.round(celkemDm / 15 / mereni) : 0,
    spicka: sp ? { divaci: sp.d, streamu: sp.s, cas: new Date(sp.cas).toISOString() } : null,
    kanalu: kanaly.results[0]?.n || 0, kanalu_pred: kanalyP.results[0]?.n || 0,
    pokryti: Math.min(100, Math.round((mereni / (7 * 96)) * 100)), // kolik 15min měření z týdne máme
  };

  // Shrnutí větami – jen z čísel výše, nic domyšleného.
  const vety = [];
  if (souhrn.hodin) vety.push(`Diváci strávili u českých streamů ${souhrn.hodin.toLocaleString("cs-CZ")} hodin${souhrn.zmena != null && souhrn.hodin_pred ? ` (${souhrn.zmena >= 0 ? "+" : ""}${souhrn.zmena} % proti minulému týdnu)` : ""}.`);
  if (hry[0]) vety.push(`Nejsledovanější hrou byla ${hry[0].hra} s ${hry[0].hodin.toLocaleString("cs-CZ")} hodinami sledování.`);
  const skokan = hry.filter((x) => !x.novinka && x.zmena != null && x.hodin >= 20).sort((a, b) => b.zmena - a.zmena)[0];
  if (skokan && skokan.zmena > 0) vety.push(`Největší skok zaznamenala ${skokan.hra}: +${skokan.zmena} %.`);
  const nova = hry.find((x) => x.novinka && x.hodin >= 10 && hp.results.length);
  if (nova) vety.push(`Nově se do žebříčku dostala ${nova.hra}.`);
  if (top.results[0]) vety.push(`Nejvíc diváků najednou měl ${top.results[0].jmeno || top.results[0].login} (${Number(top.results[0].t_max).toLocaleString("cs-CZ")}).`);

  // Seznam týdnů, pro které máme data.
  const od = await zacatekDat(db);

  // Nově zachycené kanály (poprvé jsme je viděli vysílat tento týden) – má smysl až od druhého týdne měření.
  let novacci = [], klipy = [];
  if (od && od < po) {
    novacci = await db.prepare(`SELECT s.*, MAX(n.max_divaku) AS t_max FROM snimky n JOIN streameri s ON s.id = n.user_id
      WHERE n.den BETWEEN ?1 AND ?2 AND s.skryty = 0 AND NOT EXISTS (SELECT 1 FROM snimky b WHERE b.user_id = n.user_id AND b.den < ?1)
      GROUP BY s.id HAVING t_max >= 3 ORDER BY t_max DESC LIMIT 5`).bind(po, ne).all().then((r) => r.results).catch(() => []);
  }
  klipy = await db.prepare(`SELECT k.url, k.nazev, k.nahled, k.zhlednuti, k.delka, k.cas, s.jmeno, s.login, s.platforma, s.profilovka FROM klipy k
    JOIN streameri s ON s.id = k.streamer_id WHERE s.skryty = 0 AND k.cas >= ? AND k.cas < ? ORDER BY k.zhlednuti DESC LIMIT 6`)
    .bind(odMs, doMs).all().then((r) => r.results).catch(() => []);
  const tydny = [];
  if (od) for (let t = aktualniPondeli; t >= pondeli(od) && tydny.length < 60; t = posunDne(t, -7)) tydny.push({ id: isoTyden(t), od: t, do: posunDne(t, 6), probiha: t === aktualniPondeli });

  return {
    tyden: isoTyden(po), od: po, do: ne, probiha, souhrn, vety, hry,
    streameri: {
      divaci: top.results.map((r) => str(r, { hodnota: r.t_max })),
      hodiny: hodinyStr.results.map((r) => str(r, { hodnota: Math.round((r.t_minut || 0) / 60) })),
      rust: rust.results.filter((r) => r.t_rust > 0).map((r) => str(r, { hodnota: r.t_rust })),
      novacci: novacci.map((r) => str(r, { hodnota: r.t_max })),
    },
    klipy: klipy.map((k) => ({ url: k.url, nazev: k.nazev, nahled: k.nahled, zhlednuti: k.zhlednuti, delka: k.delka, cas: new Date(k.cas).toISOString(),
      jmeno: k.jmeno || k.login, login: k.login, platforma: k.platforma || "twitch", profilovka: /^https:\/\//.test(k.profilovka || "") ? k.profilovka : "" })),
    udalosti: udal.results.map((r) => str(r, { typ: r.u_typ, hodnota: r.u_hodnota, cas: new Date(r.u_cas).toISOString() })),
    tydny, data_od: od, cache: probiha ? 1800 : 86400,
  };
}

// Kolik streamerů hrálo dané hry v období (posledni v intervalu). Jen pro vyjmenované hry přes index idx_hry_streamera_hra.
async function pocetStreameru(db, hry, odMs, doMs, distinct = false) {
  const m = new Map();
  const seznam = [...new Set(hry)].slice(0, 90);
  if (!seznam.length) return m;
  const { results } = await db.prepare(`SELECT hra, COUNT(${distinct ? "DISTINCT user_id" : "*"}) AS n FROM hry_streamera
    WHERE hra IN (${seznam.map(() => "?").join(",")}) AND posledni BETWEEN ? AND ? GROUP BY hra`).bind(...seznam, odMs, doMs).all();
  for (const r of results) m.set(r.hra, r.n);
  return m;
}

// Top streamerů za období. S indexem snimky(den): nejdřív součet snímků jen za období, pak připojení streamerů.
// Bez indexu: původní tvar (procházejí se streameři a jejich snímky přes primární klíč) – součet přes celou tabulku
// snímků by bez indexu četl celou historii. `idx` = výsledek maIndex(db, "idx_snimky_den").
export function topStreameru(db, od, doDen, agregace, alias, limit = 5, idx = false) {
  if (idx) return db.prepare(`SELECT s.*, a.hodnota AS ${alias} FROM (SELECT user_id, ${agregace} AS hodnota FROM snimky INDEXED BY idx_snimky_den
      WHERE den BETWEEN ? AND ? GROUP BY user_id ORDER BY hodnota DESC LIMIT ${limit + 20}) a
    JOIN streameri s ON s.id = a.user_id WHERE s.skryty = 0 ORDER BY a.hodnota DESC LIMIT ${limit}`).bind(od, doDen);
  return db.prepare(`SELECT s.*, ${agregace.replace(/\b(max_divaku|minut)\b/g, "n.$1")} AS ${alias} FROM snimky n JOIN streameri s ON s.id = n.user_id
    WHERE n.den BETWEEN ? AND ? AND s.skryty = 0 GROUP BY s.id ORDER BY ${alias} DESC LIMIT ${limit}`).bind(od, doDen);
}
// Počet kanálů s aspoň 3 diváky v období (bez indexu přes streamery a primární klíč snímků).
export function pocetKanalu(db, od, doDen, idx = false) {
  if (idx) return db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM snimky INDEXED BY idx_snimky_den WHERE den BETWEEN ? AND ? AND max_divaku >= 3").bind(od, doDen);
  return db.prepare(`SELECT COUNT(*) AS n FROM streameri s WHERE EXISTS (SELECT 1 FROM snimky n WHERE n.user_id = s.id AND n.den BETWEEN ? AND ? AND n.max_divaku >= 3)`).bind(od, doDen);
}

// Sdílené pomocné funkce (hitparáda, měsíční zpráva).
export { posunDne, hodin, zmenaPct, pulnocPraha, pondeli, isoTyden, pondeliZTydne, zacatekDat, dotazHry };
