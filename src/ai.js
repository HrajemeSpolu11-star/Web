// Volání AI modelů. Hlavní: Groq (bezplatný tier). Záloha: Cloudflare Workers AI.
// Model se dá vyměnit v wrangler.jsonc (GROQ_MODEL, CF_MODEL) bez úprav kódu.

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

async function groq(env, messages) {
  const model = env.GROQ_MODEL || "openai/gpt-oss-120b";
  const tpm = Number(env.GROQ_TPM) || 8000;
  let zprava = messages;
  // Vejít se do minutového limitu: vstup + výstup (min. 1 600 tokenů na článek v JSON) ≤ tpm s rezervou.
  for (let i = 0; i < 4 && odhadTokenu(zprava) > tpm - 1900; i++) zprava = zkratPodklady(zprava, 0.7);
  const vystup = Math.max(1600, Math.min(3000, tpm - 300 - odhadTokenu(zprava)));
  for (let pokus = 0; pokus < 3; pokus++) {
    const telo = { model, messages: zprava, temperature: 0.4, max_completion_tokens: vystup, response_format: { type: "json_object" } };
    if (model.includes("gpt-oss")) telo.reasoning_effort = "low";
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(telo),
      signal: AbortSignal.timeout(90000),
    });
    if (r.ok) {
      const d = await r.json();
      return { text: d.choices?.[0]?.message?.content || "", model: `groq:${model}` };
    }
    if (r.status === 429) {
      // Denní limit (retry-after v hodinách) nemá smysl čekat – rovnou záloha.
      const cekat = Number(r.headers.get("retry-after")) || 10;
      if (cekat > 25 || pokus === 2) throw new Error(`Groq HTTP 429 (limit, čekat ${Math.round(cekat)} s)`);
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
      return { text, model: `cf:${model}` };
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
  const chyby = [];
  if (env.GROQ_API_KEY) {
    try { const r = await groq(env, messages); return { data: vytahniJson(r.text), model: r.model }; }
    catch (e) { chyby.push(String(e.message || e)); }
  }
  if (env.AI) {
    try { const r = await workersAi(env, messages, volby); return { data: vytahniJson(r.text), model: r.model }; }
    catch (e) { chyby.push(String(e.message || e)); }
  }
  throw new Error("Žádný AI model nefungoval: " + (chyby.join("; ") || "není nastaven"));
}
