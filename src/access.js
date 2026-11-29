// Ověření přihlášení přes Cloudflare Access (JWT v hlavičce Cf-Access-Jwt-Assertion).
// Pokud Access ještě není nastavený (ACCESS_TEAM_DOMAIN / ACCESS_AUD), admin je zamčený pro všechny.

let certCache = { team: "", keys: [], do: 0 };

function b64url(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
}
const jsonZ = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function klice(team, obnovit = false) {
  if (!obnovit && certCache.team === team && certCache.do > Date.now()) return certCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error("certs " + r.status);
  const { keys } = await r.json();
  certCache = { team, keys: keys || [], do: Date.now() + 3600e3 };
  return certCache.keys;
}

// Náhradní přihlášení heslem (audit 2026-11-29): dokud není Cloudflare Access (čeká na vlastní doménu), admin jde otevřít
// heslem ze Secretu ADMIN_HESLO (aspoň 16 znaků). Prohlížeč sám ukáže okno pro jméno a heslo (HTTP Basic přes HTTPS),
// jméno je „admin“. Bez Secretu zůstává admin zamčený jako dřív. Když je nastavený Access, heslo se nepoužije.
async function otisk(t) { return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))); }
async function stejne(a, b) {
  const [x, y] = await Promise.all([otisk(a), otisk(b)]);
  let r = 0; for (let i = 0; i < x.length; i++) r |= x[i] ^ y[i];
  return r === 0;
}
async function overHeslo(request, env) {
  const heslo = String(env.ADMIN_HESLO || "");
  if (heslo.length < 16) return { ok: false, duvod: "Admin ještě není nastavený (chybí Cloudflare Access nebo heslo ADMIN_HESLO)." };
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return { ok: false, heslo: true, duvod: "Přihlas se jménem admin a heslem." };
  let jmeno = "", zadane = "";
  try { const t = atob(h.slice(6).trim()); const i = t.indexOf(":"); jmeno = t.slice(0, i); zadane = t.slice(i + 1); } catch { /* neplatné */ }
  if (jmeno === "admin" && await stejne(zadane, heslo)) return { ok: true, email: "admin (heslo)" };
  return { ok: false, heslo: true, spatne: true, duvod: "Špatné jméno nebo heslo." };
}

export async function overAdmina(request, env) {
  const team = String(env.ACCESS_TEAM_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const aud = String(env.ACCESS_AUD || "").trim();
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(team) || !aud) return overHeslo(request, env);

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, duvod: "Nejsi přihlášený." };
  try {
    const [h, p, s] = token.split(".");
    const hlava = jsonZ(h), obsah = jsonZ(p);
    if (hlava.alg !== "RS256") throw new Error("alg");
    let jwk = (await klice(team)).find((k) => k.kid === hlava.kid);
    if (!jwk) jwk = (await klice(team, true)).find((k) => k.kid === hlava.kid);
    if (!jwk) throw new Error("kid");
    const klic = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const platny = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", klic, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    if (!platny) throw new Error("podpis");
    const ted = Date.now() / 1000;
    const auds = Array.isArray(obsah.aud) ? obsah.aud : [obsah.aud];
    if (!auds.includes(aud)) throw new Error("aud");
    if (!obsah.exp || obsah.exp < ted) throw new Error("exp");
    if (obsah.nbf && obsah.nbf > ted + 60) throw new Error("nbf");
    if (obsah.iss !== `https://${team}`) throw new Error("iss");
    if (env.ADMIN_EMAIL && String(obsah.email || "").toLowerCase() !== String(env.ADMIN_EMAIL).toLowerCase()) throw new Error("email");
    return { ok: true, email: obsah.email || "" };
  } catch (e) {
    return { ok: false, duvod: "Přihlášení je neplatné." };
  }
}
