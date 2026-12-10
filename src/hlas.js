// Hlas maskota Puls (2026-12-05): text → řeč přes Azure AI Speech (český neuronový hlas), jen pro Herní puls TV.
// Pojistky, aby to nic nestálo a nikdo cizí to nezneužil:
//  • adresa /tv/hlas je za stejným tajným klíčem jako /tv/ (cookie) – veřejnost ji nevidí,
//  • mluví jen, když kanál TV_KANAL na Twitchi právě vysílá (dotaz na Twitch max. 1× za minutu, výsledek v mezipaměti),
//  • stejná věta se syntetizuje jednou a pak se bere z mezipaměti Cloudflare (30 dní),
//  • měsíční počítadlo znaků (nastaveni.hlas_<YYYY-MM>) – nad HLAS_MESICNE (výchozí 450 000 z 500 000 zdarma) Puls mlčí.
// Klíč: Cloudflare Secret AZURE_SPEECH_KEY, oblast AZURE_SPEECH_REGION (např. westeurope). Bez klíče se nic neděje (204).
import { token, helix } from "./twitch.js";

const HLAS = "cs-CZ-AntoninNeural";
const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const mesic = () => new Date().toISOString().slice(0, 7);
// Hlavička HTTP smí mít jen znaky do U+00FF – „ě“, „č“… by odpověď shodily (2026-12-10, audit). Proto zakódovat.
const hl = (t) => encodeURIComponent(t);
const ticho = (duvod) => new Response(null, { status: 204, headers: { "X-Hlas": hl(duvod), "Cache-Control": "no-store" } });

// Vysílá kanál právě teď? (Twitch Helix, výsledek 60 s v mezipaměti datacentra)
// Stav kanálu (2026-12-07): vysílá? + počet diváků – obojí z jednoho dotazu na Twitch, mezipaměť 60 s.
export async function kanalStav(env) {
  const kanal = String(env.TV_KANAL || "hernipuls").toLowerCase();
  const c = caches.default, klic = new Request(`https://mezipamet.local/tv-zive2/${kanal}`);
  const hit = await c.match(klic).catch(() => null);
  if (hit) { const [z, n] = (await hit.text()).split(":"); return { zive: z === "1", divaci: Number(n) || 0 }; }
  let zive = false, divaci = 0;
  try {
    let tok = await token(env);
    let d;
    try { d = await helix(env, `/streams?user_login=${encodeURIComponent(kanal)}`, tok); }
    catch (e) { if (e.kod !== 401) throw e; tok = await token(env, true); d = await helix(env, `/streams?user_login=${encodeURIComponent(kanal)}`, tok); }
    const s = (d?.data || []).find((x) => x.type === "live");
    zive = !!s; divaci = Number(s?.viewer_count) || 0;
  } catch { zive = false; }
  await c.put(klic, new Response(`${zive ? 1 : 0}:${divaci}`, { headers: { "Cache-Control": "max-age=60" } })).catch(() => {});
  return { zive, divaci };
}
export async function kanalZive(env) { return (await kanalStav(env)).zive; }

export async function spotrebaHlasu(env) {
  const r = await env.DB.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(`hlas_${mesic()}`).first().catch(() => null);
  return { znaku: Number(r?.hodnota) || 0, limit: Number(env.HLAS_MESICNE) || 450000, klic: !!env.AZURE_SPEECH_KEY };
}

// GET /tv/hlas?t=… (volá overlay; přístup už ověřil tvStranka)
export async function hlasTv(request, env) {
  const url = new URL(request.url);
  const text = String(url.searchParams.get("t") || "").replace(/\s+/g, " ").trim().slice(0, 320);
  if (!text) return ticho("prázdný text");
  if (!env.AZURE_SPEECH_KEY) return ticho("chybí AZURE_SPEECH_KEY");
  if (url.searchParams.get("test") !== "1" && !(await kanalZive(env))) return ticho("kanál nevysílá");

  // Mezipaměť podle textu – stejná věta se platí jen jednou.
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${HLAS}|${text}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const c = caches.default, klic = new Request(`https://mezipamet.local/tv-hlas/${hash}.mp3`);
  const hit = await c.match(klic).catch(() => null);
  if (hit) return new Response(hit.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Hlas": hl("z mezipaměti") } });

  // Rezervace znaků PŘED voláním Azure, atomicky v jednom příkazu (2026-12-10, audit): dva souběžné požadavky už
  // nemůžou oba projít kontrolou a překročit měsíční limit. Když Azure selže, rezervace se vrátí.
  const { limit } = await spotrebaHlasu(env);
  const kMes = `hlas_${mesic()}`;
  await env.DB.prepare("INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '0', ?) ON CONFLICT(klic) DO NOTHING").bind(kMes, Date.now() + 70 * 86400e3).run().catch(() => {});
  const rez = await env.DB.prepare("UPDATE nastaveni SET hodnota = CAST(hodnota AS INTEGER) + ? WHERE klic = ? AND CAST(hodnota AS INTEGER) + ? <= ?")
    .bind(text.length, kMes, text.length, limit).run().catch(() => null);
  if (!rez?.meta?.changes) return ticho("měsíční limit znaků");
  const vratit = () => env.DB.prepare("UPDATE nastaveni SET hodnota = MAX(0, CAST(hodnota AS INTEGER) - ?) WHERE klic = ?").bind(text.length, kMes).run().catch(() => {});
  const oblast = /^[a-z0-9]{3,30}$/.test(env.AZURE_SPEECH_REGION || "") ? env.AZURE_SPEECH_REGION : "westeurope";
  const ssml = `<speak version="1.0" xml:lang="cs-CZ"><voice name="${HLAS}"><prosody pitch="+6%" rate="+4%">${escXml(text)}</prosody></voice></speak>`;
  let r;
  try {
    r = await fetch(`https://${oblast}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": env.AZURE_SPEECH_KEY, "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "HerniPulsTV" },
      body: ssml, signal: AbortSignal.timeout(15000),
    });
  } catch { await vratit(); return ticho("Azure neodpověděl"); }
  if (!r.ok) { await vratit(); return ticho(`Azure HTTP ${r.status}`); }
  const zvuk = await r.arrayBuffer();
  // Spotřeba už je započtená rezervací výše (1 zápis na NOVOU větu; opakované jdou z mezipaměti).
  await c.put(klic, new Response(zvuk, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "max-age=2592000" } })).catch(() => {});
  return new Response(zvuk, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Hlas": hl("nová věta") } });
}
