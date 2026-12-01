// Ochrana webu (audit 2026-11-29):
//  1) bezpečnostní hlavičky i pro HTML, které vytváří Worker (soubor public/_headers se na odpovědi Workeru nepoužije),
//  2) limit požadavků na jednu IP adresu (při chybě nebo chybějícím bindingu se chráněná operace odmítne),
//  3) pojistka denního limitu zápisů D1: nad hranicí veřejné adresy přestanou zapisovat, aby zbylo na sběr streamerů.
import { denPraha } from "./psani.js";

// Stejné hlavičky jako v public/_headers – při změně uprav obě místa.
export const HLAVICKY_HTML = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; media-src https://*.steamstatic.com https://steamcdn-a.akamaihd.net; connect-src 'self'; frame-src https://player.twitch.tv https://www.youtube-nocookie.com; font-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests",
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
export async function smiIp(env, binding, request, druh) {
  const rl = env[binding];
  if (!rl?.limit) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "?";
  try { return (await rl.limit({ key: `${druh}:${ip}` })).success !== false; } catch (e) {
    console.warn(`rate limit ${binding} nedostupný:`, String(e?.message || e));
    return false;
  }
}

// ---------- Pojistka denního limitu zápisů D1 ----------
// Každý veřejný zápis si předem atomicky odečte odhad z denního rozpočtu.
// Oddělený čítač zabrání dvojímu započítání poté, co sběr zapíše skutečné řádky do zapisy_<den>.
export const VEREJNE_STOP = 85000;
const klicVerejnych = (den) => `verejne_zapisy_${den}`;

export async function rezervujVerejneZapisy(db, odhad = 1) {
  const den = denPraha(Date.now());
  const potreba = Math.max(1, Math.ceil(Number(odhad) || 1));
  // +2 konzervativně pokrývá vlastní UPDATE čítače a jeho případnou denní inicializaci.
  const jednotky = potreba + 2;
  const klic = klicVerejnych(den);
  const klicSkutecnych = `zapisy_${den}`;

  try {
    // Inicializace je bezpečná i při souběhu: INSERT OR IGNORE ponechá jediný čítač dne.
    await db.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '0', ?)")
      .bind(klic, Date.now() + 3 * 86400e3).run();

    // Jediný podmíněný UPDATE je atomická rezervace. D1 serializuje zápisy; souběžné požadavky
    // proto nemohou oba spotřebovat stejný zbytek. Čítač sběru se kontroluje v téže SQL operaci.
    const rezervace = await db.prepare(`UPDATE nastaveni
      SET hodnota = CAST(CAST(hodnota AS INTEGER) + ? AS TEXT), plati_do = ?
      WHERE klic = ?
        AND CAST(hodnota AS INTEGER) + ? +
          COALESCE((SELECT CAST(hodnota AS INTEGER) FROM nastaveni WHERE klic = ?), 0) <= ?
      RETURNING hodnota`)
      .bind(jednotky, Date.now() + 3 * 86400e3, klic, jednotky, klicSkutecnych, VEREJNE_STOP).first();
    return !!rezervace;
  } catch (e) {
    console.warn("nelze rezervovat denní rozpočet D1:", String(e?.message || e));
    return false;
  }
}
