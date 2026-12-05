// Ochrana webu (audit 2026-11-29):
//  1) bezpečnostní hlavičky i pro HTML, které vytváří Worker (soubor public/_headers se na odpovědi Workeru nepoužije),
//  2) limit požadavků na jednu IP adresu (při chybě nebo chybějícím bindingu se chráněná operace odmítne),
//  3) pojistka denního limitu zápisů D1: nad hranicí veřejné adresy přestanou zapisovat, aby zbylo na sběr streamerů.
import { denPraha } from "./psani.js";

// Stejné hlavičky jako v public/_headers – při změně uprav obě místa.
export const HLAVICKY_HTML = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; media-src https://*.steamstatic.com https://steamcdn-a.akamaihd.net; connect-src 'self'; frame-src 'self' https://player.twitch.tv https://www.youtube-nocookie.com; font-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};
export function pridejHlavicky(h) {
  for (const [k, v] of Object.entries(HLAVICKY_HTML)) h.set(k, v);
  return h;
}

// ---------- Limit na IP adresu ----------
// env.LIMIT_ZAPIS (POST: upozornění, anketa, přihlášení do adminu) a env.LIMIT_DRAHE (stránky her a hledání, které stahují
// data ze Steamu/IGDB a zapisují do D1). Počítá se jen to, co nešlo z mezipaměti.
// pokudChybi: co vrátit, když limit nejde ověřit. Zápisy a hesla = false (radši odmítnout), čtení stránek her = true
// (výpadek limitu nesmí zablokovat celý web – audit 2026-12-03).
export async function smiIp(env, binding, request, druh, pokudChybi = false) {
  const rl = env[binding];
  if (!rl?.limit) return pokudChybi;
  const ip = request.headers.get("CF-Connecting-IP") || "?";
  try { return (await rl.limit({ key: `${druh}:${ip}` })).success !== false; } catch (e) {
    console.warn(`rate limit ${binding} nedostupný:`, String(e?.message || e));
    return pokudChybi;
  }
}

// ---------- Pojistka denního limitu zápisů D1 ----------
// Počítá se SKUTEČNÝ součet všech zápisů dne (src/mereni.js – každý dotaz přes env.DB se měří, včetně Cronů).
// Nad VEREJNE_STOP veřejné adresy nezapisují: formuláře (anketa, upozornění, seznam přání) odpoví „zkus to zítra“
// a stránky her se jen zobrazí bez ukládání. Nad CRONY_STOP se pozastaví i vedlejší Crony (obchody, RSS, patche…),
// aby zbylo na sběr streamerů. (Audit 2026-12-03: předchozí verze počítala jen zápisy sběru streamerů.)
import { zapisyCelkem, zapisyCelkemOdhad, denUtc } from "./mereni.js";
import { nastavUsporu } from "./prehled.js";
// Hranice se odvozují od denního rozpočtu D1_DENNI_LIMIT (wrangler.jsonc). Free plán: 100 000/den (tvrdý limit).
// Workers Paid (Michal 2026-12-04): v ceně 50 mil. zápisů/měsíc, pak 1 $ za milion – rozpočet 1 500 000/den
// (31 × 1,5 mil. = 46,5 mil.) zaručí, že se nikdy nic nedoplácí. Nastavuje nastavLimity() na začátku požadavku/Cronu.
export let D1_LIMIT = 100000;
export let VEREJNE_STOP = 80000;
export let CRONY_STOP = 90000;
export function nastavLimity(env) {
  const L = Math.max(10000, Math.round(Number(env?.D1_DENNI_LIMIT) || 100000));
  D1_LIMIT = L; VEREJNE_STOP = Math.round(L * 0.8); CRONY_STOP = Math.round(L * 0.9);
  nastavUsporu(L);
}

// Kontrola bez rezervace (malé operace, 1 řádek). Když počítadlo nejde přečíst → false (radši odmítnout).
export async function verejneZapisyPovoleny(db, odhad = 1) {
  const n = await zapisyCelkem(db).catch(() => null);
  return n !== null && n + Math.max(1, Number(odhad) || 1) <= VEREJNE_STOP;
}

// Atomická rezervace pro formuláře a hromadné importy (anketa, upozornění, seznam přání 1 000, knihovna 250).
// Rezervace se sčítají v nastaveni.d1_rezervace_<UTC den> jediným podmíněným UPDATE: dva souběžné požadavky si
// nemůžou vzít stejný zbytek rozpočtu. Hranice = změřené zápisy + rezervace ≤ VEREJNE_STOP. Rezervace je jen horní
// odhad (skutečné zápisy se pak změří zvlášť), proto se do změřeného součtu nepřičítá. Chyba D1 → odmítnout.
export async function rezervujVerejneZapisy(db, odhad = 1) {
  const kolik = Math.max(1, Math.round(Number(odhad) || 1));
  const zmereno = await zapisyCelkem(db).catch(() => null);
  if (zmereno === null || zmereno + kolik > VEREJNE_STOP) return false;
  const cista = db?.__puvodni || db, klic = `d1_rezervace_${denUtc()}`, strop = VEREJNE_STOP - zmereno;
  try {
    await cista.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '0', ?)").bind(klic, Date.now() + 3 * 86400e3).run();
    const r = await cista.prepare(`UPDATE nastaveni SET hodnota = CAST(CAST(hodnota AS INTEGER) + CAST(? AS INTEGER) AS TEXT)
      WHERE klic = ? AND CAST(hodnota AS INTEGER) + CAST(? AS INTEGER) <= CAST(? AS INTEGER)`).bind(kolik, klic, kolik, strop).run();
    return !!r?.meta?.changes;
  } catch { return false; }
}
// Synchronní dotaz pro nepovinné zápisy (stav z posledního čtení, nejvýš 30 s starý).
export const usporaVerejnych = () => zapisyCelkemOdhad() >= VEREJNE_STOP;
