// Ochrana webu (audit 2026-11-29):
//  1) bezpečnostní hlavičky i pro HTML, které vytváří Worker (soubor public/_headers se na odpovědi Workeru nepoužije),
//  2) limit požadavků na jednu IP adresu (Cloudflare Rate Limiting binding – když chybí, nic se neomezuje),
//  3) pojistka denního limitu zápisů D1: nad hranicí veřejné adresy přestanou zapisovat, aby zbylo na sběr streamerů.
import { zapisyDnes, pripisZapisy } from "./prehled.js";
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
  if (!rl?.limit) return true;
  const ip = request.headers.get("CF-Connecting-IP") || "?";
  try { return (await rl.limit({ key: `${druh}:${ip}` })).success !== false; } catch { return true; }
}

// ---------- Pojistka denního limitu zápisů D1 ----------
// Nad VEREJNE_STOP zapsanými řádky za den (Free limit 100 000) veřejné adresy nezapisují: hlasování, nové odběry upozornění
// a ukládání nově zobrazených her se odmítne nebo přeskočí. Sběr streamerů má vlastní úsporný režim (prehled.js).
export const VEREJNE_STOP = 85000;
let stav = { den: "", n: 0, do: 0 };
let neprepsano = 0, posledniZapis = 0;

export async function verejneZapisyPovoleny(db) {
  const den = denPraha(Date.now());
  if (stav.den !== den || stav.do < Date.now()) {
    stav = { den, n: await zapisyDnes(db, den).catch(() => 0), do: Date.now() + 60e3 };
  }
  return stav.n + neprepsano < VEREJNE_STOP;
}
// Synchronní dotaz pro místa, kde se jen přeskakuje nepovinný zápis (stav z posledního ověření, max. 1 min starý).
export const usporaVerejnych = () => stav.den !== "" && stav.n + neprepsano >= VEREJNE_STOP;

// Veřejné zápisy se sčítají v paměti a do D1 se připíšou hromadně (1 zápis za ~25 operací nebo za minutu).
export function pripisVerejne(db, ctx, n = 1) {
  neprepsano += n;
  if (neprepsano < 25 && Date.now() - posledniZapis < 60e3) return;
  const k = neprepsano; neprepsano = 0; posledniZapis = Date.now();
  stav.n += k;
  const p = pripisZapisy(db, denPraha(Date.now()), k).catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(p);
}
