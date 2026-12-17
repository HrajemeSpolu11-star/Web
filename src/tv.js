// Režie Herní puls TV (2026-12-05): Michal z adminu řídí, co overlay v OBS ukazuje.
// Stav je JEDEN řádek nastaveni.tv_rezie (JSON). Zapisuje se jen při kliknutí v adminu; overlay ho každých ~15 s jen čte.
// Overlay nemůže nic měnit – čte /tv/rezie (jen s tajným klíčem TV, 2026-12-10: dřív veřejné /api/tv), změny jdou přes /api/admin/tv (heslo).

import { pridejHlavicky } from "./ochrana.js";
import { hlasTv, kanalStav } from "./hlas.js";

const KLIC = "tv_rezie";
const VYCHOZI = { hlas: true, hlasMin: 1, hlasZdroj: "prohlizec", pauza: false, dalsi: 0, vypnute: [], skryte: [], schvalovani: false, schvalene: [], rekni: null, pruh: "", pripnout: null, zmeneno: 0 };
const txt = (s, max) => String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const seznam = (a, max, delka = 140) => [...new Set((Array.isArray(a) ? a : []).map((x) => txt(x, delka)).filter(Boolean))].slice(0, max);

// Chyba čtení (2026-12-06) se NEMASKUJE výchozím stavem – jinak by výpadek D1 zrušil skrytí/schvalování
// a uložení z adminu by přepsalo skutečný stav výchozím. Rozbitý JSON = výchozí (nemá co zachraňovat).
export async function nactiRezii(db) {
  const r = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(KLIC).first();
  let ulozeno = {};
  try { ulozeno = r ? JSON.parse(r.hodnota) : {}; } catch { /* poškozený záznam */ }
  return { ...VYCHOZI, ...ulozeno };
}

// Veřejné čtení pro overlay. Při chybě null → 503 a overlay si nechá poslední známý stav.
export async function apiTv(env) {
  return nactiRezii(env.DB).catch(() => null);
}

// Admin: jedna akce na požadavek. Vrací nový stav.
// 2026-12-10 (audit): uložení je „porovnej a zapiš“ – zapíše se jen, když se stav mezitím nezměnil; jinak se znovu
// načte a akce se použije znovu (max. 5×). Dřív dvě rychlé změny (pauza + pruh) jedna druhou přepsaly.
export async function adminTv(env, b) {
  const db = env.DB;
  await db.prepare("INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES (?, ?, NULL) ON CONFLICT(klic) DO NOTHING").bind(KLIC, JSON.stringify(VYCHOZI)).run();
  for (let pokus = 0; pokus < 5; pokus++) {
    const radek = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(KLIC).first();
    const puvodni = radek?.hodnota ?? "";
    let ulozeno = {};
    try { ulozeno = JSON.parse(puvodni || "{}"); } catch { /* poškozený záznam */ }
    const s = upravRezii({ ...VYCHOZI, ...ulozeno }, b);
    if (s.chyba) return s;
    const z = await db.prepare("UPDATE nastaveni SET hodnota = ? WHERE klic = ? AND hodnota = ?").bind(JSON.stringify(s), KLIC, puvodni).run();
    if (z.meta?.changes) return s;
  }
  return { chyba: "Režii právě mění někdo jiný – zkus to znovu." };
}
function upravRezii(s, b) {
  const a = String(b?.akce || "");
  const klic = txt(b?.klic, 140);
  if (a === "pauza") s.pauza = !!b.zapnout;
  else if (a === "dalsi") s.dalsi = (Number(s.dalsi) || 0) + 1;
  else if (a === "blok") s.vypnute = b.zapnout ? s.vypnute.filter((x) => x !== klic) : seznam([...s.vypnute, klic], 40);
  else if (a === "skryt") s.skryte = b.zapnout ? seznam([klic, ...s.skryte], 300) : s.skryte.filter((x) => x !== klic);
  else if (a === "schvalit") s.schvalene = b.zapnout ? seznam([klic, ...s.schvalene], 300) : s.schvalene.filter((x) => x !== klic);
  else if (a === "schvalovani") s.schvalovani = !!b.zapnout;
  else if (a === "rekni") { const t = txt(b.text, 300); s.rekni = t ? { id: Date.now(), text: t } : null; }
  else if (a === "pruh") s.pruh = txt(b.text, 200);
  else if (a === "pripnout") { const n = txt(b.nadpis, 90), t = txt(b.text, 200); s.pripnout = n ? { nadpis: n, text: t } : null; }
  else if (a === "hlas") s.hlas = !!b.zapnout;
  else if (a === "hlasVzdy") s.hlasVzdy = !!b.zapnout;
  else if (a === "hlasZdroj") s.hlasZdroj = b.zdroj === "azure" ? "azure" : "prohlizec";
  else if (a === "hlasMin") s.hlasMin = [1, 2, 5].includes(Number(b.minut)) ? Number(b.minut) : 1;
  else if (a === "vychozi") Object.assign(s, VYCHOZI, { dalsi: s.dalsi });
  else return { chyba: "Neznámá akce" };
  s.zmeneno = Date.now();
  return s;
}

// ---------- Tajná adresa TV (2026-12-05) ----------
// /tv/ vidí jen OBS (a náhled v adminu): adresa s klíčem ?klic=…, který se jednou vygeneruje a uloží do D1 (nastaveni.tv_klic).
// Bez klíče web odpoví 404, jako by stránka neexistovala. Po prvním otevření se klíč uloží do cookie jen pro /tv/,
// aby se načetly i styly a skript. Klíč jde v adminu vyměnit (stará adresa pak přestane fungovat).
const nahodny = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function tvKlic(db, nove = false) {
  if (!nove) {
    // Chyba čtení se propaguje (2026-12-06) – dřív by výpadek D1 vygeneroval nový klíč a OBS adresa by přestala fungovat.
    const r = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'tv_klic'").first();
    if (/^[0-9a-f]{32}$/.test(r?.hodnota || "")) return r.hodnota;
  }
  const k = nahodny();
  if (nove) {
    await db.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('tv_klic', ?, NULL)
      ON CONFLICT(klic) DO UPDATE SET hodnota = excluded.hodnota`).bind(k).run();
    return k;
  }
  // První vytvoření (2026-12-10, audit): při souběhu vyhraje jen jeden klíč a všichni dostanou ten uložený.
  await db.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES ('tv_klic', ?, NULL) ON CONFLICT(klic) DO NOTHING`).bind(k).run();
  const r = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = 'tv_klic'").first();
  return r?.hodnota || k;
}
const stejne = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
const cookie = (request) => (/(?:^|;\s*)hp_tv=([0-9a-f]{32})/.exec(request.headers.get("Cookie") || "") || [])[1] || "";

export async function tvStranka(request, env) {
  const url = new URL(request.url);
  const klic = await tvKlic(env.DB);
  const zUrl = url.searchParams.get("klic") || "";
  const ok = (zUrl && stejne(zUrl, klic)) || stejne(cookie(request), klic);
  if (!ok) {
    const nf = await env.ASSETS.fetch(new Request(new URL("/404.html", url)));
    const h = pridejHlavicky(new Headers(nf.headers)); h.set("Cache-Control", "no-store");
    return new Response(nf.body, { status: 404, headers: h });
  }
  if ((url.pathname === "/tv" || url.pathname === "/tv/") && zUrl && stejne(zUrl, klic)) {
    url.pathname = "/tv/";
    url.searchParams.delete("klic");
    return new Response(null, { status: 303, headers: {
      "Location": url.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
      "Set-Cookie": `hp_tv=${klic}; Path=/tv; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
    } });
  }
  if (url.pathname === "/tv/hlas") return hlasTv(request, env);
  // Stav režie pro overlay – jen s klíčem TV (2026-12-10, audit: dřív veřejně na /api/tv).
  if (url.pathname === "/tv/rezie") {
    const t = await apiTv(env);
    return new Response(JSON.stringify(t || { chyba: "Režie je dočasně nedostupná." }), { status: t ? 200 : 503, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  // Vysílá kanál? (pro hlas z prohlížeče – mluví jen při streamu; Twitch max. 1× za minutu, mezipaměť)
  if (url.pathname === "/tv/zive") return new Response(JSON.stringify(await kanalStav(env)), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }); // hlas Pulse – jen se stejným klíčem jako TV
  if (url.pathname === "/tv") return Response.redirect(`${url.origin}/tv/${url.search}`, 302);
  const r = await env.ASSETS.fetch(request);
  const h = pridejHlavicky(new Headers(r.headers));
  // Náhled v adminu: rámeček jen na vlastním webu.
  h.set("X-Frame-Options", "SAMEORIGIN");
  h.set("Content-Security-Policy", (h.get("Content-Security-Policy") || "").replace("frame-ancestors 'none'", "frame-ancestors 'self'").replace("media-src ", "media-src 'self' "));
  h.set("Cache-Control", "no-store");
  h.set("X-Robots-Tag", "noindex, nofollow");
  h.set("Referrer-Policy", "no-referrer");
  if (zUrl) h.append("Set-Cookie", `hp_tv=${klic}; Path=/tv; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
  return new Response(r.body, { status: r.status, headers: h });
}
