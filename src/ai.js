// Volání AI modelů. Hlavní: Groq (bezplatný tier). Záloha: Cloudflare Workers AI.
// Model se dá vyměnit v wrangler.jsonc (GROQ_MODEL, CF_MODEL) bez úprav kódu.

import { denUtc } from "./mereni.js";

// ---------- Měření spotřeby AI (2026-12-04) ----------
// Jeden řádek na UTC den: nastaveni.ai_<den> = JSON čítačů. Přičítá se atomicky jedním UPDATE s json_set (souběžné Crony
// si čísla nepřepíšou). 1 zapsaný řádek na volání AI. Groq navíc v hlavičkách hlásí, kolik požadavků mu dnes zbývá.
export const klicAi = (den = denUtc()) => `ai_${den}`;
async function zapisSpotrebu(env, pole, hlavicky) {
  const db = env.DB; // měřená D1 – zápis se započítá do denního součtu i rozpisu
  if (!db) return;
  try {
    const klic = klicAi();
    await db.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '{}', ?)").bind(klic, Date.now() + 40 * 86400e3).run();
    const sety = [], hodnoty = [];
    for (const [k, v] of Object.entries(pole)) { if (!/^[a-z_]{1,40}$/.test(k)) continue; sety.push(`'$.${k}', COALESCE(json_extract(hodnota, '$.${k}'), 0) + ?`); hodnoty.push(Math.round(Number(v) || 0)); }
    for (const [k, v] of Object.entries(hlavicky || {})) { if (!/^[a-z_]{1,40}$/.test(k) || v == null) continue; sety.push(`'$.${k}', ?`); hodnoty.push(v); }
    if (!sety.length) return;
    await db.prepare(`UPDATE nastaveni SET hodnota = json_set(CASE WHEN json_valid(hodnota) THEN hodnota ELSE '{}' END, ${sety.join(", ")}) WHERE klic = ?`).bind(...hodnoty, klic).run();
  } catch (e) { console.warn("měření AI:", e.message); } // měření nesmí shodit psaní
}
// Strop zálohy – atomická rezervace (2026-12-10, audit): jeden příkaz zvýší počítadlo pokusů cf_rez jen tehdy, když je
// pod stropem. Dva souběžné požadavky tak strop nepřekročí a započítá se i volání, jehož odpověď nešla převést na JSON
// (Cloudflare ho stejně účtuje). cf_poz dál počítá úspěšná volání (statistika v adminu).
async function rezervujZalohu(env) {
  const strop = Number(env.CF_AI_DENNE) || 40;
  try {
    const klic = klicAi();
    await env.DB.prepare("INSERT OR IGNORE INTO nastaveni (klic, hodnota, plati_do) VALUES (?, '{}', ?)").bind(klic, Date.now() + 40 * 86400e3).run();
    const r = await env.DB.prepare(`UPDATE nastaveni SET hodnota = json_set(CASE WHEN json_valid(hodnota) THEN hodnota ELSE '{}' END, '$.cf_rez',
        COALESCE(json_extract(hodnota, '$.cf_rez'), 0) + 1) WHERE klic = ? AND COALESCE(json_extract(hodnota, '$.cf_rez'), 0) < ?`).bind(klic, strop).run();
    if (r.meta?.changes) return true;
    await zapisSpotrebu(env, { cf_strop: 1 });
    return false;
  } catch { return false; } // bez databáze raději bez zálohy (nic se nezaplatí)
}
const LEHKE_UCELY = new Set(["patche", "preklady"]);
const ucelKlic = (u) => (/^[a-z]{1,20}$/.test(u || "") ? u : "jine");

// Groq (zdarma): u gpt-oss-120b limit 8 000 tokenů za minutu (vstup + vyhrazený výstup), 1 000 požadavků a 200 000 tokenů za den.
// Proto: 1) odhad velikosti a zkrácení podkladů, aby se požadavek do minutového limitu vešel; 2) při 429 počkat podle
// hlavičky retry-after (max 25 s) a zkusit znovu; 3) při 413 (moc velké) zkrátit podklady a zkusit znovu. Až pak záloha Cloudflare.
const TOKEN_ZNAKU = 3; // hrubý odhad pro češtinu/angličtinu (radši víc tokenů než míň)
const odhadTokenu = (messages) => Math.ceil(messages.reduce((a, m) => a + String(m.content || "").length, 0) / TOKEN_ZNAKU) + 20 * messages.length;
const spi = (ms) => new Promise((r) => setTimeout(r, ms));

// Zkrátí bloky „Text článku:“ v podkladech rovnoměrně na podíl délky (nadpisy a shrnutí zůstanou celé).
export function zkratPodklady(messages, podil) {
  return messages.map((m) => m.role !== "user" ? m : { ...m, content: String(m.content).replace(
    /(Text článku:\n)([\s\S]*?)(?=\n\n\[Zdroj |\n<\/podklady>|$)/g,
    (_, z, t) => z + (t.length > 400 ? t.slice(0, Math.max(400, Math.floor(t.length * podil))).replace(/\s+\S*$/, "") + " …" : t)) });
}

async function groq(env, messages, model = env.GROQ_MODEL || "openai/gpt-oss-120b", volby = {}) {
  const tpm = Number(env.GROQ_TPM) || 8000;
  let zprava = messages;
  // Vejít se do minutového limitu: vstup + výstup (min. 1 600 tokenů na článek v JSON) ≤ tpm s rezervou.
  for (let i = 0; i < 4 && odhadTokenu(zprava) > tpm - 1900; i++) zprava = zkratPodklady(zprava, 0.7);
  const vystup = Math.max(1600, Math.min(3000, tpm - 300 - odhadTokenu(zprava)));
  for (let pokus = 0; pokus < 3; pokus++) {
    const telo = { model, messages: zprava, temperature: Number.isFinite(volby.teplota) ? volby.teplota : 0.4, max_completion_tokens: vystup, response_format: { type: "json_object" } };
    if (model.includes("gpt-oss")) telo.reasoning_effort = "low";
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(telo),
      signal: AbortSignal.timeout(90000),
    });
    if (r.ok) {
      const d = await r.json();
      return { text: d.choices?.[0]?.message?.content || "", model: `groq:${model}`, tokeny: Number(d.usage?.total_tokens) || 0,
        zbyva: Number(r.headers.get("x-ratelimit-remaining-requests")), limitPoz: Number(r.headers.get("x-ratelimit-limit-requests")) };
    }
    if (r.status === 429) {
      // Denní limit (retry-after v hodinách) nemá smysl čekat – rovnou záloha.
      const cekat = Number(r.headers.get("retry-after")) || 10;
      // maxCekat (2026-12-05): psaní článku dělá 2–4 volání za sebou → na minutový limit se vyplatí počkat (Cron má čas).
      if (cekat > (volby.maxCekat || 25) || pokus === 2) {
        await zapisSpotrebu(env, { groq_limit_chyb: 1 }, cekat > 25 ? { groq_vycerpano: Date.now() } : null);
        throw new Error(`Groq HTTP 429 (limit, čekat ${Math.round(cekat)} s)`);
      }
      await spi(cekat * 1000 + 500);
      continue;
    }
    if (r.status === 413 && pokus < 2) { zprava = zkratPodklady(zprava, 0.6); continue; }
    throw new Error(`Groq HTTP ${r.status}`);
  }
  throw new Error("Groq: vyčerpány pokusy");
}

// Workers AI: řada modelů – když jeden účet nesmí používat nebo nefunguje, zkusí se další.
// Gemma 3 je pro tento účet zakázaná („5018: This account is not allowed to access…“) – v seznamu není.
// Llama 3.1 8B je slabá: jen na krátká shrnutí, ne na samostatné články (volba bezSlabych).
const CF_MODELY = ["@cf/mistralai/mistral-small-3.1-24b-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"];
const SLABE = /8b|gemma/i;
async function workersAi(env, messages, volby = {}) {
  const modely = [...new Set([env.CF_MODEL, ...CF_MODELY].filter(Boolean))].filter((m) => !(volby.bezSlabych && SLABE.test(m)));
  const chyby = [];
  for (const model of modely) {
    try {
      const r = await env.AI.run(model, { messages, max_tokens: 3000, temperature: 0.4 });
      const text = typeof r?.response === "string" ? r.response : JSON.stringify(r?.response ?? "");
      if (!text) throw new Error("prázdná odpověď");
      vytahniJson(text); // ověřit, že je to JSON – jinak zkusit další model
      return { text, model: `cf:${model}`, tokeny: Number(r?.usage?.total_tokens) || 0 };
    } catch (e) { chyby.push(`${model.split("/").pop()}: ${String(e.message || e).slice(0, 80)}`); }
  }
  throw new Error(chyby.join("; "));
}

export function vytahniJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error("AI nevrátila JSON");
  return JSON.parse(m[0]);
}

// Zkusí Groq, při chybě Workers AI. Vrací { data (objekt z JSON), model }.
export async function zeptejSe(env, messages, volby = {}) {
  const chyby = [], u = ucelKlic(volby.ucel);
  // Když Workers AI nevrátí počet tokenů, odhad podle délky textu (jen pro přehled v adminu).
  const odhad = (r) => r.tokeny || odhadTokenu(messages) + Math.ceil(String(r.text || "").length / TOKEN_ZNAKU);
  if (env.GROQ_API_KEY) {
    // Rozdělení modelů (2026-12-04): Groq má limity zvlášť pro každý model. Články a kontrola faktů = hlavní model (120B),
    // shrnutí aktualizací a překlady = lehký model (20B) s vlastními 200 000 tokeny denně. Když lehký selže, zkusí se hlavní.
    const hlavni = env.GROQ_MODEL || "openai/gpt-oss-120b", lehky = env.GROQ_MODEL_LEHKY || "openai/gpt-oss-20b";
    const poradi = LEHKE_UCELY.has(u) && lehky !== hlavni ? [[lehky, "groql"], [hlavni, "groq"]] : [[hlavni, "groq"]];
    for (const [model, pfx] of poradi) {
      try {
        const r = await groq(env, messages, model, volby);
        const data = vytahniJson(r.text);
        await zapisSpotrebu(env, { [`${pfx}_poz`]: 1, [`${pfx}_tok`]: odhad(r), [`${u}_poz`]: 1, [`${u}_tok`]: odhad(r) },
          Number.isFinite(r.zbyva) ? { [`${pfx}_zbyva`]: r.zbyva, [`${pfx}_cas`]: Date.now() } : null);
        return { data, model: r.model };
      }
      catch (e) { chyby.push(String(e.message || e)); await zapisSpotrebu(env, { [`${pfx}_chyb`]: 1 }); }
    }
  }
  // Strop zálohy (2026-12-04): na Workers Paid se Workers AI nad 10 000 neuronů/den účtuje a Cloudflare „spend limit“
  // Workers AI nezahrnuje. Proto nejvýš CF_AI_DENNE volání denně (výchozí 40 ≈ v rámci bezplatných neuronů).
  // bezZalohy (2026-12-05): články a jejich kontrola jen přes Groq – slabší záloha dělala chyby a falešné výtky.
  if (env.AI && !volby.bezZalohy && (await rezervujZalohu(env))) {
    try {
      const r = await workersAi(env, messages, volby);
      const data = vytahniJson(r.text);
      await zapisSpotrebu(env, { cf_poz: 1, cf_tok: odhad(r), [`${u}_poz`]: 1, [`${u}_tok`]: odhad(r) });
      return { data, model: r.model };
    }
    catch (e) { chyby.push(String(e.message || e)); await zapisSpotrebu(env, { cf_chyb: 1 }); }
  }
  throw new Error("Žádný AI model nefungoval: " + (chyby.join("; ") || "není nastaven"));
}
