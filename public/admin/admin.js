{
  const PLATFORMY = ["PC", "PS5", "Xbox", "Switch"];
  const TYPY = ["Zpráva", "Oznámení", "Recenze", "Trailer", "Sleva", "Aktualizace"];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let polozky = [];

  // --- komunikace s API ---
  async function api(cesta, data) {
    const opt = data === undefined
      ? { credentials: "same-origin" }
      : { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Admin": "1" }, body: JSON.stringify(data) };
    const r = await fetch("/api/admin" + cesta, opt);
    let d = {};
    try { d = await r.json(); } catch {}
    if (!r.ok) throw new Error(d.chyba || `Chyba ${r.status}`);
    return d;
  }
  function zprava(text, typ = "ok") {
    const z = $("zprava");
    z.textContent = text;
    z.className = "adm-zprava " + (text ? typ : "");
    if (text && typ === "ok") setTimeout(() => { if (z.textContent === text) zprava(""); }, 5000);
  }
  const kdy = (ms) => ms ? new Date(ms).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

  // --- seznam ---
  async function nactiSeznam(stav) {
    $("seznam").innerHTML = `<p class="empty">Načítám…</p>`;
    try {
      polozky = await api("/prispevky?stav=" + encodeURIComponent(stav));
    } catch (e) {
      $("seznam").innerHTML = `<p class="empty">${esc(e.message)}</p>`;
      return;
    }
    if (!polozky.length) {
      $("seznam").innerHTML = `<p class="empty">${stav === "koncept" ? "Nic nečeká na schválení." : "Zatím žádné zveřejněné články."}</p>`;
      return;
    }
    $("seznam").innerHTML = polozky.map((p) => `
      <article class="adm-polozka">
        <h3>${esc(p.nadpis)}</h3>
        <div class="meta"><span class="adm-autor">${p.autor === "ai" ? "AI" : "Ručně"}</span>
          <span>${esc(kdy(p.publikovano || p.vytvoreno))}</span>${p.platformy.map((x) => `<span class="pf pf-${esc(x)}">${esc(x)}</span>`).join("")}</div>
        <p class="adm-help">${esc(p.perex)}</p>
        ${p.poznamka ? `<div class="adm-poznamka">Kontrola našla: \n${esc(p.poznamka)}</div>` : ""}
        <div class="tlacitka">
          <button class="adm-btn" data-akce="upravit" data-id="${esc(p.id)}">Upravit</button>
          ${p.stav === "publikovano"
            ? `<a class="adm-btn" href="/clanek/${esc(p.id)}" target="_blank" rel="noopener">Zobrazit</a>
               <button class="adm-btn" data-akce="koncept" data-id="${esc(p.id)}">Stáhnout z webu</button>`
            : `<button class="adm-btn adm-btn-primary" data-akce="publikovano" data-id="${esc(p.id)}">Zveřejnit</button>
               <button class="adm-btn" data-akce="zamitnuto" data-id="${esc(p.id)}">Zahodit</button>`}
        </div>
      </article>`).join("");
  }

  $("seznam").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-akce]");
    if (!b) return;
    const { akce, id } = b.dataset;
    if (akce === "upravit") { location.hash = "novy"; otevriEditor(polozky.find((p) => p.id === id)); return; }
    b.disabled = true;
    try {
      await api(`/prispevek/${encodeURIComponent(id)}/stav`, { stav: akce });
      zprava(akce === "publikovano" ? "Článek je zveřejněný." : akce === "zamitnuto" ? "Článek byl zahozen." : "Článek byl stažen z webu.");
      route();
    } catch (err) { zprava(err.message, "chyba"); b.disabled = false; }
  });

  $("napis-ted").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = "AI píše článek… (může to trvat až minutu)";
    try {
      const v = await api("/napis-ted", {});
      zprava(v.nadpis ? `${v.stav}: ${v.nadpis}` : `AI nenapsala článek: ${v.stav}`, v.nadpis ? "ok" : "chyba");
      route();
    } catch (err) { zprava(err.message, "chyba"); }
    b.disabled = false;
    b.textContent = "Nechat AI napsat článek teď";
  });

  // --- editor ---
  $("f-platformy").innerHTML = PLATFORMY.map((p) => `<label><input type="checkbox" value="${p}"> ${p}</label>`).join("");
  $("f-typ").innerHTML = TYPY.map((t) => `<option>${t}</option>`).join("");

  function otevriEditor(p) {
    p = p || {};
    $("f-id").value = p.id || "";
    $("f-nadpis").value = p.nadpis || "";
    $("f-perex").value = p.perex || "";
    $("f-text").value = p.text || "";
    $("f-typ").value = TYPY.includes(p.typ) ? p.typ : "Zpráva";
    $("f-obrazek").value = p.obrazek || "";
    $("f-zdroje").value = (p.zdroje || []).map((z) => `${z.nazev} | ${z.url}`).join("\n");
    $("f-platformy").querySelectorAll("input").forEach((i) => (i.checked = (p.platformy || []).includes(i.value)));
    $("f-poznamka").hidden = !p.poznamka;
    $("f-poznamka").textContent = p.poznamka ? "Kontrola našla:\n" + p.poznamka : "";
  }

  function nactiZdroje(text) {
    return text.split("\n").map((r) => r.trim()).filter(Boolean).map((r) => {
      const [nazev, url] = r.split("|").map((s) => s.trim());
      return { nazev, url };
    });
  }

  $("editor").addEventListener("submit", async (e) => {
    e.preventDefault();
    const stav = e.submitter?.dataset.stav || "koncept";
    const data = {
      nadpis: $("f-nadpis").value, perex: $("f-perex").value, text: $("f-text").value,
      typ: $("f-typ").value, obrazek: $("f-obrazek").value.trim(),
      platformy: [...$("f-platformy").querySelectorAll("input:checked")].map((i) => i.value),
      zdroje: nactiZdroje($("f-zdroje").value), stav,
    };
    if (data.nadpis.trim().length < 5) { zprava("Doplň nadpis (aspoň 5 znaků).", "chyba"); $("f-nadpis").focus(); return; }
    const spatne = data.zdroje.find((z) => !z.nazev || !/^https:\/\//.test(z.url || ""));
    if (spatne) { zprava("Každý zdroj musí mít tvar: Název | https://odkaz", "chyba"); $("f-zdroje").focus(); return; }
    const id = $("f-id").value;
    try {
      const v = await api(id ? `/prispevek/${encodeURIComponent(id)}` : "/prispevek", data);
      $("f-id").value = v.id;
      zprava(stav === "publikovano" ? "Článek je zveřejněný na webu." : "Koncept je uložený.");
      if (stav === "publikovano") { otevriEditor(); location.hash = "publikovano"; }
    } catch (err) { zprava(err.message, "chyba"); }
  });

  // Rozdělení vloženého textu: 1. řádek nadpis, 1. odstavec perex, zbytek text, řádky „Zdroj:“ jako zdroje.
  $("import-btn").addEventListener("click", () => {
    const zdroje = [];
    const radky = $("import-text").value.replace(/\r/g, "").split("\n").filter((r) => {
      const m = r.match(/^\s*zdroj(?:e)?\s*:\s*(.+)$/i);
      if (m) { zdroje.push(m[1].trim()); return false; }
      return true;
    });
    const bloky = radky.join("\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    if (!bloky.length) { zprava("Vlož nejdřív text článku.", "chyba"); return; }
    let [prvni, ...zbytek] = bloky;
    const radkyPrvni = prvni.split("\n");
    const nadpis = radkyPrvni.shift().replace(/^#+\s*/, "").replace(/^\*\*(.*)\*\*$/, "$1").trim();
    if (radkyPrvni.length) zbytek.unshift(radkyPrvni.join(" "));
    $("f-nadpis").value = nadpis;
    $("f-perex").value = (zbytek.shift() || "").replace(/\n/g, " ");
    $("f-text").value = zbytek.join("\n\n");
    if (zdroje.length) $("f-zdroje").value = zdroje.join("\n");
    zprava("Text je rozdělený do polí. Zkontroluj ho a ulož.");
  });

  // --- správa streamerů ---
  const SITE = [["web", "Web"], ["youtube", "YouTube"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["x", "X"], ["discord", "Discord"]];
  let sTimer;
  async function nactiStreamery() {
    const q = $("s-hledat").value.trim();
    let list;
    try { list = await api("/streameri?q=" + encodeURIComponent(q)); }
    catch (e) { $("s-seznam").innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
    $("s-seznam").innerHTML = list.length ? list.map((s) => `
      <form class="adm-polozka" data-id="${esc(s.id)}">
        <h3>${esc(s.jmeno || s.login)} <span class="adm-autor">${esc(s.platforma)}</span></h3>
        <div class="adm-checks">
          <label><input type="checkbox" name="skryty" ${s.skryty ? "checked" : ""}> Skrýt z webu</label>
          <label><input type="checkbox" name="overeno" ${s.overeno ? "checked" : ""}> Ověřený</label>
        </div>
        <div class="adm-odkazy">${SITE.map(([k, n]) => `<label>${n}<input name="${k}" inputmode="url" placeholder="https://…" value="${esc(s.odkazy?.[k] || "")}"></label>`).join("")}</div>
        ${s.youtube_stav ? `<p class="adm-autor">YouTube: ${s.youtube_stav.kanal ? `kanál nalezen (${esc(s.youtube_stav.kanal)}), videa se stahují` : esc(s.youtube_stav.chyba || "čeká na první načtení")}</p>` : s.odkazy?.youtube ? `<p class="adm-autor">YouTube: čeká na první načtení (do hodiny)</p>` : ""}
        <div class="tlacitka"><button class="adm-btn adm-btn-primary" type="submit">Uložit</button></div>
      </form>`).join("") : `<p class="empty">Nikoho jsme nenašli.</p>`;
  }
  $("s-hledat").addEventListener("input", () => { clearTimeout(sTimer); sTimer = setTimeout(nactiStreamery, 300); });
  $("s-seznam").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const odkazy = Object.fromEntries(SITE.map(([k]) => [k, f.elements[k].value.trim()]).filter(([, v]) => v));
    const spatne = Object.entries(odkazy).find(([, v]) => !/^https:\/\//.test(v));
    if (spatne) { zprava(`Odkaz ${spatne[0]} musí začínat https://`, "chyba"); return; }
    try {
      await api("/streamer/" + encodeURIComponent(f.dataset.id), { skryty: f.elements.skryty.checked, overeno: f.elements.overeno.checked, odkazy });
      zprava("Uloženo.");
    } catch (err) { zprava(err.message, "chyba"); }
  });

  // --- navigace ---
  function route() {
    const tab = ["koncept", "publikovano", "novy", "streameri", "tv", "provoz"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "koncept";
    document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
    $("seznam-sekce").hidden = tab === "novy" || tab === "streameri" || tab === "tv" || tab === "provoz";
    $("provoz-sekce").hidden = tab !== "provoz";
    if (tab === "provoz") nactiProvoz();
    $("tv-sekce").hidden = tab !== "tv";
    if (tab === "tv") tvStart(); else tvStop();
    $("editor-sekce").hidden = tab !== "novy";
    $("streameri-sekce").hidden = tab !== "streameri";
    if (tab === "streameri") nactiStreamery();
    else if (tab !== "novy" && tab !== "tv" && tab !== "provoz") nactiSeznam(tab);
  }
  // ---------- Provoz (2026-12-07) ----------
  const SVETLO = { zelena: ["🟢", "Vše v pořádku"], zluta: ["🟡", "Drobnosti"], cervena: ["🔴", "Problém"] };
  const cislo = (n) => Number(n || 0).toLocaleString("cs-CZ");
  const datumDne = (den) => { const [r, m, d] = String(den).split("-"); return `${Number(d)}. ${Number(m)}. ${r}`; };
  function provozDen(d, dnes) {
    if (d.chyba) return `<div class="adm-polozka"><h3>${dnes ? "Dnes" : esc(datumDne(d.den))}</h3><p class="empty">Nejde načíst: ${esc(d.chyba)}</p></div>`;
    const [ikona, slovo] = SVETLO[d.stav] || ["⚪", "?"];
    const ulohy = (d.ulohy || []).filter((u) => u.behu || u.interval).map((u) => `<tr class="${u.chyb ? "pv-zle" : ""}"><td>${esc(u.nazev)}</td><td>${cislo(u.behu)}</td><td>${cislo(u.chyb)}</td>
      <td>${u.chyba ? esc(u.chyba) : ""}</td></tr>`).join("");
    const chyby = (d.chyby || []).map((c) => `<li><b>${cislo(c.pocet)}×</b> ${c.druh === "server" ? "server" : "prohlížeč"} · <code>${esc(c.klic)}</code>
      ${c.zprava ? `<br><span class="adm-help">${esc(c.zprava)}</span>` : ""}</li>`).join("");
    const scena = Object.entries(d.scena || {}).map(([p, v]) => `${esc(p)}: ${cislo(v.streamu)} živých, ${cislo(v.divaci)} diváků`).join(" · ");
    const strop = (druh) => (d[druh] >= (d.strop?.[druh] || Infinity) ? " (dosažen denní strop – skutečně víc)" : "");
    return `<details class="adm-polozka pv-den pv-${esc(d.stav)}"${dnes || d.stav === "cervena" ? " open" : ""}>
      <summary><b>${ikona} ${dnes ? "Dnes (zatím)" : esc(datumDne(d.den))}</b> – ${slovo}${d.duvody?.length ? `<span class="adm-help"> · ${esc(d.duvody.slice(0, 2).join(" · "))}${d.duvody.length > 2 ? " …" : ""}</span>` : ""}</summary>
      ${d.duvody?.length ? `<ul class="pv-duvody">${d.duvody.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      <p class="meta">Zápisy do databáze: <b>${cislo(d.d1?.zapisy)}</b> (${esc(d.d1?.procent)} % denního rozpočtu) · AI: ${cislo(d.ai?.groq)} dotazů Groq${d.ai?.zaloha ? `, ${cislo(d.ai.zaloha)} záloha Cloudflare` : ""}${d.ai?.groqChyb ? `, ${cislo(d.ai.groqChyb)} chyb/limitů` : ""}<br>
        Nové zprávy z webů: ${cislo(d.zpravy)} · AI články: ${cislo(d.clanky?.zverejneno)} zveřejněno, ${cislo(d.clanky?.konceptu)} ke schválení${scena ? `<br>Špička scény: ${scena}` : ""}</p>
      <h4>Chyby serveru: ${cislo(d.server)}${strop("server")} · v prohlížečích: ${cislo(d.prohlizec)}${strop("prohlizec")}</h4>
      ${chyby ? `<ul class="pv-chyby">${chyby}</ul>` : `<p class="adm-help">Žádné chyby.</p>`}
      <h4>Úlohy na pozadí</h4>
      <div class="pv-tab"><table><thead><tr><th>Úloha</th><th>Běhů</th><th>Chyb</th><th>Poslední chyba</th></tr></thead><tbody>${ulohy}</tbody></table></div>
    </details>`;
  }
  async function nactiProvoz() {
    $("provoz-obsah").innerHTML = `<p class="empty">Načítám…</p>`;
    try {
      const d = await api("/provoz");
      $("provoz-obsah").innerHTML = provozDen(d.dnes, true) + (d.dny || []).map((x) => provozDen(x, false)).join("")
        + (d.dny?.length ? "" : `<p class="adm-help">Uložené dny se začnou objevovat od zítřka (souhrn se ukládá po skončení dne).</p>`);
    } catch (e) { $("provoz-obsah").innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  }
  $("provoz-obnovit").addEventListener("click", nactiProvoz);
  // ---------- Režie TV (2026-12-05) ----------
  let tvStav = null, tvCasovac = null;
  async function tvAkce(data, hlaska) {
    try { tvStav = await api("/tv", data); if (hlaska) zprava(hlaska); tvVykresli(); } catch (e) { zprava(e.message, "chyba"); }
  }
  function tvVykresli() {
    const s = tvStav || {};
    $("tv-pauza").textContent = s.pauza ? "▶ Pokračovat ve vysílání" : "⏸ Přestávka";
    $("tv-pauza").classList.toggle("adm-btn-primary", !!s.pauza);
    $("tv-schvalovani").checked = !!s.schvalovani;
    $("tv-hlas").checked = s.hlas !== false; $("tv-hlas-min").value = String(s.hlasMin || 1); $("tv-hlas-zdroj").value = s.hlasZdroj === "azure" ? "azure" : "prohlizec"; $("tv-hlas-vzdy").checked = !!s.hlasVzdy;
    const h = s.hlasStav;
    if (h && s.hlasZdroj !== "azure") $("tv-hlas-stav").textContent = `Hlas Windows (zdarma, bez limitu) · kanál ${h.zive ? "VYSÍLÁ – Puls mluví" : "nevysílá – Puls mlčí"}`;
    else if (h) $("tv-hlas-stav").textContent = !h.klic ? "Hlas zatím nejde – chybí klíč AZURE_SPEECH_KEY v Cloudflare."
      : `Tento měsíc ${h.znaku.toLocaleString("cs-CZ")} / ${h.limit.toLocaleString("cs-CZ")} znaků · kanál ${h.zive ? "VYSÍLÁ – Puls mluví" : "nevysílá – Puls mlčí"}`;
    const f = $("tv-ramec").contentWindow?.HP_TV;
    if (!f?.bloky) { $("tv-fronta").innerHTML = `<p class="empty">Čekám na náhled…</p>`; return; }
    const skryte = new Set(s.skryte || []), schv = new Set(s.schvalene || []), vyp = new Set(s.vypnute || []);
    $("tv-fronta").innerHTML = f.bloky.map((b) => `<div class="adm-polozka tv-blok${vyp.has(b.nazev) ? " vypnuto" : ""}">
      <div class="tv-blok-hlava"><b>${esc(b.nazev)}</b>${f.ted.blok === b.nazev ? ` <span class="tv-ted">právě běží</span>` : ""}
        <button class="adm-btn" data-tv="blok" data-klic="${esc(b.nazev)}" data-zap="${vyp.has(b.nazev) ? 1 : 0}">${vyp.has(b.nazev) ? "Zapnout blok" : "Vypnout blok"}</button></div>
      ${b.karty.map((k) => `<div class="tv-k${skryte.has(k.klic) ? " skryta" : ""}"><span>${esc(k.nadpis)} <small class="dim">${esc(k.info)}</small></span>
        ${s.schvalovani ? `<button class="adm-btn${schv.has(k.klic) ? " adm-btn-primary" : ""}" data-tv="schvalit" data-klic="${esc(k.klic)}" data-zap="${schv.has(k.klic) ? 0 : 1}">${schv.has(k.klic) ? "Schváleno ✓" : "Schválit"}</button>` : ""}
        <button class="adm-btn" data-tv="skryt" data-klic="${esc(k.klic)}" data-zap="${skryte.has(k.klic) ? 0 : 1}">${skryte.has(k.klic) ? "Vrátit" : "Skrýt"}</button></div>`).join("")}
    </div>`).join("");
  }
  function tvZaj(list) {
    if (!Array.isArray(list)) return;
    $("tv-zaj").innerHTML = list.length ? list.map((z) => `<div class="adm-polozka tv-k${z.skryta ? " skryta" : ""}"><span><b>${esc(z.nadpis)}</b><br>${esc(z.text)}
      <br><small class="dim">${esc(new Date(z.cas).toLocaleString("cs-CZ"))} · podle: ${esc(z.zdroj || "–")}</small></span>
      <button class="adm-btn" data-zaj="${esc(z.id)}" data-skryt="${z.skryta ? 0 : 1}">${z.skryta ? "Vrátit" : "Skrýt"}</button></div>`).join("") : `<p class="empty">Zatím žádné – první přibude do hodiny.</p>`;
  }
  $("tv-zaj").addEventListener("click", async (e) => { const b = e.target.closest("button[data-zaj]"); if (!b) return;
    try { const r = await api("/tv", { akce: "zajimavost", id: b.dataset.zaj, skryt: b.dataset.skryt === "1" }); tvZaj(r.zajimavosti); zprava(b.dataset.skryt === "1" ? "Zajímavost skryta." : "Zajímavost vrácena."); }
    catch (err) { zprava(err.message, "chyba"); } });
  $("tv-zaj-nova").addEventListener("click", async () => { $("tv-zaj-nova").disabled = true; zprava("Píšu zajímavost… (až minutu)");
    try { const r = await api("/tv", { akce: "zajimavostNova" }); tvZaj(r.zajimavosti); zprava(r.stav === "ok" ? `Hotovo: ${r.nadpis}` : `Nepovedlo se – ${r.stav}`, r.stav === "ok" ? "" : "chyba"); }
    catch (err) { zprava(err.message, "chyba"); } finally { $("tv-zaj-nova").disabled = false; } });
  async function tvStart() {
    try { tvStav = await api("/tv"); } catch (e) { zprava(e.message, "chyba"); }
    tvZaj(tvStav?.zajimavosti);
    if (tvStav?.obs) { $("tv-obs").value = tvStav.obs; if (!$("tv-ramec").src) $("tv-ramec").src = tvStav.obs + "&karta=8"; }
    $("tv-pruh").value = tvStav?.pruh || "";
    $("tv-pripnout-n").value = tvStav?.pripnout?.nadpis || ""; $("tv-pripnout-t").value = tvStav?.pripnout?.text || "";
    tvVykresli();
    clearInterval(tvCasovac); tvCasovac = setInterval(tvVykresli, 5000);
  }
  function tvStop() { clearInterval(tvCasovac); tvCasovac = null; }
  $("tv-fronta").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tv]"); if (!b) return;
    // Skrýt/vypnout: zapnout=true znamená „vrátit“ u bloku, u skrytí a schválení „přidat“.
    const a = b.dataset.tv, zap = b.dataset.zap === "1";
    tvAkce({ akce: a, klic: b.dataset.klic, zapnout: zap }, a === "blok" ? (zap ? "Blok zapnut." : "Blok vypnut.") : a === "skryt" ? (zap ? "Skryto." : "Vráceno.") : (zap ? "Schváleno." : "Schválení zrušeno."));
  });
  $("tv-obs-f").addEventListener("submit", async (e) => { e.preventDefault();
    try { await navigator.clipboard.writeText($("tv-obs").value); zprava("Adresa zkopírována – vlož ji v OBS do Zdroje prohlížeče."); }
    catch { $("tv-obs").select(); zprava("Označeno – zkopíruj ručně.", "chyba"); } });
  $("tv-nova").addEventListener("click", async () => {
    if (!confirm("Vytvořit novou tajnou adresu? Stará přestane fungovat a v OBS ji budeš muset vyměnit.")) return;
    try { tvStav = await api("/tv", { akce: "novaAdresa" }); $("tv-obs").value = tvStav.obs; $("tv-ramec").src = tvStav.obs + "&karta=8"; zprava("Nová adresa je připravená – vlož ji do OBS."); }
    catch (err) { zprava(err.message, "chyba"); } });
  $("tv-pauza").addEventListener("click", () => tvAkce({ akce: "pauza", zapnout: !tvStav?.pauza }, tvStav?.pauza ? "Vysílání pokračuje." : "Přestávka zapnuta."));
  $("tv-dalsi").addEventListener("click", () => tvAkce({ akce: "dalsi" }, "TV přeskočí na další blok."));
  $("tv-hlas").addEventListener("change", (e) => tvAkce({ akce: "hlas", zapnout: e.target.checked }, e.target.checked ? "Puls bude mluvit nahlas (jen když kanál vysílá)." : "Puls mlčí."));
  $("tv-hlas-vzdy").addEventListener("change", (e) => tvAkce({ akce: "hlasVzdy", zapnout: e.target.checked }, e.target.checked ? "Puls mluví i bez vysílání (test)." : "Puls mluví jen při vysílání."));
  $("tv-hlas-zdroj").addEventListener("change", (e) => tvAkce({ akce: "hlasZdroj", zdroj: e.target.value }, e.target.value === "azure" ? "Hlas Azure (potřebuje klíč)." : "Hlas Windows / prohlížeče."));
  $("tv-hlas-min").addEventListener("change", (e) => tvAkce({ akce: "hlasMin", minut: Number(e.target.value) }, `Puls promluví jednou za ${e.target.value} min.`));
  $("tv-schvalovani").addEventListener("change", (e) => tvAkce({ akce: "schvalovani", zapnout: e.target.checked }, e.target.checked ? "Na obraz jdou jen schválené položky." : "Schvalování vypnuto."));
  $("tv-rekni-f").addEventListener("submit", (e) => { e.preventDefault(); const t = $("tv-rekni").value.trim(); if (!t) return; tvAkce({ akce: "rekni", text: t }, "Puls to řekne do 15 s."); $("tv-rekni").value = ""; });
  $("tv-pruh-f").addEventListener("submit", (e) => { e.preventDefault(); tvAkce({ akce: "pruh", text: $("tv-pruh").value }, "Pruh uložen."); });
  $("tv-pripnout-f").addEventListener("submit", (e) => { e.preventDefault(); tvAkce({ akce: "pripnout", nadpis: $("tv-pripnout-n").value, text: $("tv-pripnout-t").value }, $("tv-pripnout-n").value.trim() ? "Připnuto." : "Odepnuto."); });
  $("tv-vychozi").addEventListener("click", () => { if (confirm("Zrušit pauzu, skrytí, vypnuté bloky, schvalování, pruh i připnutí?")) tvAkce({ akce: "vychozi" }, "Režie vrácena do výchozího stavu."); });

  addEventListener("hashchange", route);
  document.querySelector('.tabs a[data-tab="novy"]').addEventListener("click", () => otevriEditor());

  // ---------- Spotřeba limitů (2026-12-04) ----------
  const radek = (nazev, hodnota, limit, pozn = "") => {
    const pct = limit ? Math.min(100, Math.round((hodnota / limit) * 100)) : 0;
    return `<div class="lim-radek${pct >= 80 ? " lim-hodne" : pct >= 50 ? " lim-pul" : ""}"><div class="lim-hlava"><b>${esc(nazev)}</b><span>${cislo(hodnota)}${limit ? ` z ${cislo(limit)} (${pct} %)` : ""}</span></div>
      ${limit ? `<progress max="100" value="${pct}">${pct} %</progress>` : ""}${pozn ? `<small>${pozn}</small>` : ""}</div>`;
  };
  const NAZVY_ULOH = { twitch: "Sběr streamerů – Twitch", kick: "Sběr streamerů – Kick", cron_twitch: "Cron streamerů (ostatní)", rss: "Novinky (RSS)",
    cron_rss: "Cron novinek (ostatní)", katalog: "Obchody (Steam, Epic, GOG)", cron_katalog: "Cron obchodů (ostatní)", obsah: "Ceny, čeština, klipy, videa",
    cron_obsah: "Cron obsahu (ostatní)", psani: "AI články", ranni: "Ranní přehled", kalendar: "Kalendář a výročí", databaze: "Databáze her",
    souhrny: "Souhrny streamerů", trendy: "Trendy a cenový radar", patche: "Aktualizace her", cron_psani: "Cron psaní (ostatní)",
    web_stranky: "Návštěvy stránek", aktualizace: "Aktualizace (sběr)", studia: "Česká studia", gamepass: "Xbox Game Pass", akce: "Ověření akcí a odkazů", mereni: "Samotné měření", speedrun: "Čeští speedrunneři", zacinajici: "Začínající streameři", api_zacinajici: "Web – /api/zacinajici", esport: "Esport (PandaScore)", api_speedrun: "Web – /api/speedrun", api_esport: "Web – /api/esport", jine: "Nezařazené" };
  const UCELY = { clanky: "Články", patche: "Aktualizace her", preklady: "Překlady databáze", ranni: "Ranní přehled", jine: "Ostatní" };
  async function nactiLimity() {
    try {
      const d = await api("/limity"), dnes = d.dny[0], ai = dnes.ai || {}, L = d.limity;
      const d1 = d.d1Ted ?? dnes.d1;
      const casGroq = ai.groq_cas ? new Date(ai.groq_cas).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }) : "";
      const ucely = Object.keys(UCELY).filter((u) => ai[`${u}_poz`]).map((u) => `<li>${esc(UCELY[u])}: ${cislo(ai[`${u}_poz`])}× · ${cislo(ai[`${u}_tok`])} tokenů</li>`).join("");
      $("limity-souhrn").textContent = `· D1 ${Math.round((d1 / L.d1) * 100)} % · Groq ${Math.round(((ai.groq_tok || 0) / L.groqTok) * 100)} %`;
      $("limity-obsah").innerHTML = `
        <h3>Cloudflare – databáze D1</h3>
        ${radek("Zápisy do databáze", d1, L.d1, `${L.placeny ? "Workers Paid: denní rozpočet tak, aby se nepřekročilo 50 mil. zápisů v ceně za měsíc. " : ""}Pojistky: ${cislo(L.verejneStop)} = stop formulářům, ${cislo(L.cronyStop)} = stop vedlejším úlohám. Nuluje se v 1:00 (půlnoc UTC).`)}
        ${(() => {
          const r = Object.entries(dnes.rozpis || {}).sort((a, b) => b[1] - a[1]), suma = r.reduce((a, [, v]) => a + v, 0);
          if (!r.length) return `<p class="lim-pozn">Rozpis podle úloh se začal měřit 4. 12. dopoledne – za chvíli tu bude.</p>`;
          return `<h3>Kdo dnes zapisoval (od začátku měření)</h3><table class="lim-tab"><tbody>${r.slice(0, 14).map(([k, v]) =>
            `<tr><td>${esc(NAZVY_ULOH[k] || (k.startsWith("api_") ? `Web – /api/${k.slice(4)}` : k))}</td><td>${cislo(v)}</td><td>${Math.round((v / (suma || 1)) * 100)} %</td></tr>`).join("")}</tbody></table>`;
        })()}
        <h3>Groq – ${esc(d.model)}${d.groq ? "" : " (klíč není nastaven)"}</h3>
        ${radek("Požadavky", ai.groq_poz || 0, L.groqPoz, Number.isFinite(ai.groq_zbyva) ? `Groq sám hlásí: zbývá ${cislo(ai.groq_zbyva)} požadavků (v ${esc(casGroq)}).` : "")}
        ${radek("Tokeny", ai.groq_tok || 0, L.groqTok, "Tokeny = vstup + odpověď. Limit zdarma je i 8 000 tokenů za minutu – při překročení web chvíli počká.")}
        ${ai.groq_chyb ? `<p class="lim-varovani">Groq dnes ${cislo(ai.groq_chyb)}× selhal (z toho ${cislo(ai.groq_limit_chyb || 0)}× kvůli limitu)${ai.groq_vycerpano ? " – denní limit byl vyčerpán, psala záloha" : ""}.</p>` : ""}
        <h3>Groq – ${esc(d.modelLehky)} (aktualizace a překlady)</h3>
        ${radek("Požadavky", ai.groql_poz || 0, L.groqPoz, Number.isFinite(ai.groql_zbyva) ? `Groq sám hlásí: zbývá ${cislo(ai.groql_zbyva)} požadavků.` : "")}
        ${radek("Tokeny", ai.groql_tok || 0, L.groqTok)}
        ${ai.groql_chyb ? `<p class="lim-varovani">Lehký model dnes ${cislo(ai.groql_chyb)}× selhal – práci převzal hlavní model.</p>` : ""}
        <h3>Cloudflare Workers AI (záloha)</h3>
        ${radek("Požadavky", ai.cf_poz || 0, 40, ai.cf_strop ? `Denní strop zálohy dosažen – ${cislo(ai.cf_strop)}× AI neodpověděla, aby se neplatilo.` : "Strop 40 volání denně, aby záloha zůstala v bezplatných neuronech.")}
        ${radek("Tokeny", ai.cf_tok || 0, 0, "Cloudflare počítá limit v „neuronech“ (10 000 denně zdarma). Přesné číslo: Cloudflare → AI → Workers AI.")}
        ${ucely ? `<h3>Na co se AI dnes použila</h3><ul class="lim-ucely">${ucely}</ul>` : ""}
        <h3>Posledních 7 dní</h3>
        <table class="lim-tab"><thead><tr><th>Den (UTC)</th><th>D1 zápisy</th><th>Groq tokeny (120B + 20B)</th><th>Záloha</th></tr></thead><tbody>
        ${d.dny.map((x) => `<tr><td>${esc(x.den.slice(5).split("-").reverse().join(". "))}.</td><td>${cislo(x.d1)}</td><td>${cislo(x.ai?.groq_tok)}${x.ai?.groql_tok ? ` + ${cislo(x.ai.groql_tok)}` : ""}</td><td>${cislo(x.ai?.cf_poz)}×</td></tr>`).join("")}
        </tbody></table>
        <p class="lim-pozn">Měří se od 4. 12. 2026. AI čísla počítá web sám u každého volání.</p>`;
    } catch (e) { $("limity-obsah").innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  }
  $("limity").addEventListener("toggle", () => { if ($("limity").open) nactiLimity(); });
  nactiLimity();

  api("/ja").then((j) => {
    $("info").textContent = `Přihlášen: ${j.email || "?"} · AI: ${j.groq ? "Groq" : "jen záloha (Workers AI)"} · Zveřejňování: ${j.publikovat === "auto" ? "automaticky po kontrole" : "jen se schválením"}`;
  }).catch((e) => { $("info").textContent = e.message; });
  route();
}
