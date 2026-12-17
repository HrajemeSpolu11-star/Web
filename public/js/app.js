(() => {
  const C = window.CONFIG || {};
  // Provozní log (2026-12-07): chyby v prohlížeči se pošlou na server (max 3 za načtení stránky, bez opakování stejné).
  // Jen chyby z vlastních skriptů webu – rozšíření prohlížeče a cizí skripty („Script error.“) se ignorují.
  {
    const poslane = new Set();
    const nahlas = (zprava, soubor, radek) => {
      zprava = String(zprava || "").slice(0, 200);
      if (!zprava || poslane.has(zprava) || poslane.size >= 3 || /^Script error|ResizeObserver loop/i.test(zprava)) return;
      if (soubor && !String(soubor).startsWith(location.origin)) return;
      poslane.add(zprava);
      try {
        fetch("/api/chyba-prohlizece", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ zprava, soubor: soubor || "", radek: radek || 0, stranka: location.pathname }) }).catch(() => {});
      } catch { /* hlášení nesmí nic rozbít */ }
    };
    window.addEventListener("error", (ev) => { if (ev.error || ev.message) nahlas(ev.message, ev.filename, ev.lineno); });
    window.addEventListener("unhandledrejection", (ev) => {
      const d = ev.reason;
      if (d instanceof Error && /^(AbortError|TypeError: (Failed to fetch|NetworkError|Load failed))/.test(`${d.name}: ${d.message}`)) return; // výpadek sítě není chyba webu
      nahlas(d instanceof Error ? `${d.name}: ${d.message}` : `Nezachycená chyba: ${String(d).slice(0, 120)}`, "", 0);
    });
  }
  const app = document.getElementById("app");
  const state = {
    clanky: [], zive: { streamy: [], hry: [] }, adresar: {}, hry: null,
    razeni: "sledujici", platforma: "", hledatS: "", hraZive: "", filtr: "Vše", hledat: "",
    kategorie: "", mali: false, udalost: null, prehled: null, zdrojNov: null, katNov: "",
    katalog: null, obsah: undefined, slevyObchod: "steam", topObchod: "steam", noveBrzy: "nove",
  };

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " mil." : n >= 1e3 ? (Math.round(n / 100) / 10).toString().replace(".", ",") + " tis." : String(n ?? 0);
  const https = (u) => /^https:\/\//.test(String(u || "")) ? u : "";
  const enc = encodeURIComponent;
  // Svislý obal hry ze Steamu (600×900) – stejný tvar jako obaly z databáze IGDB, aby karty her vypadaly všude stejně (2026-12-04).
  const obalSteam = (id) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(id)}/library_600x900.jpg`;
  // Když svislý obal neexistuje (starší hry), použije se náhradní obrázek z data-nahradni, jinak šedý zástupce.
  const nahradniObaly = (root) => root.querySelectorAll("img[data-nahradni]").forEach((img) => img.addEventListener("error", () => {
    const n = img.dataset.nahradni; img.removeAttribute("data-nahradni");
    if (n) img.src = n; else img.replaceWith(Object.assign(document.createElement("div"), { className: "ch-bez" }));
  }, { once: true }));
  // Formát data a čísel podle zvoleného jazyka (CZ / SK / EN) – nastavuje jazyk.js.
  const LOC = { sk: "sk-SK", en: "en-GB" }[window.HP_JAZYK] || "cs-CZ";
  // Česká množná čísla: 1 stream, 2–4 streamy, 5+ streamů.
  const pl = (n, a, b, c) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;

  // Bezpečnost: barvy pouze ve tvaru #abc / #aabbcc, odkazy pouze http(s).
  const barva = (v, zaloha) => /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(v)) ? v : zaloha;
  // Odkaz uvnitř webu: jen cesta začínající jedním „/“ (ne //, ne javascript:) – audit 29. 11.
  const vnitrni = (u, nahrada = "/") => (/^\/(?![\/\\])/.test(String(u || "")) ? String(u) : nahrada);
  function bezpecnaUrl(u) {
    try { const x = new URL(u, location.href); return x.protocol === "https:" || x.protocol === "http:" ? x.href : "#"; }
    catch { return "#"; }
  }
  // Styly se nastavují přes JS (CSSOM), takže CSP může zakázat inline styly.
  // 29. 11.: Vodorovné pásy (regály, police, galerie, plakáty…) jsou na celém webu bez viditelného posuvníku.
  // Na mobilu se táhnou prstem, na počítači mají šipky ‹ › (ukážou se jen, když je kam posouvat).
  const PASY = ".regal, .police, .galerie, .hp-plakaty, .radar-brzy-l, .rep-tydny, .srov-wrap, .hcz, .stories, .udalosti";
  function vylepsiPasy(root) {
    root.querySelectorAll(PASY).forEach((el) => {
      if (el.dataset.pas || !el.parentNode) return;
      el.dataset.pas = "1";
      const obal = document.createElement("div");
      obal.className = "pas-obal";
      el.parentNode.insertBefore(obal, el);
      obal.appendChild(el);
      for (const [smer, znak, popis] of [[-1, "‹", "Posunout zpět"], [1, "›", "Posunout dál"]]) {
        const b = document.createElement("button");
        b.type = "button"; b.className = `pas-sip ${smer < 0 ? "pas-zpet" : "pas-dal"}`; b.textContent = znak;
        b.setAttribute("aria-label", popis);
        b.addEventListener("click", () => el.scrollBy({ left: smer * Math.max(160, el.clientWidth * 0.85), behavior: malyPohyb() ? "auto" : "smooth" }));
        obal.appendChild(b);
      }
      const stav = () => {
        const max = el.scrollWidth - el.clientWidth;
        obal.classList.toggle("muze-zpet", max > 4 && el.scrollLeft > 4);
        obal.classList.toggle("muze-dal", max > 4 && el.scrollLeft < max - 4);
      };
      el.addEventListener("scroll", stav, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(stav).observe(el);
      stav();
    });
  }
  // Dlouhé poznámky k aktualizacím se zabalí (na mobilu nad ~240 px, na počítači nad ~380 px) – tlačítkem se rozbalí celé.
  // Nic se neschovává natrvalo, jen se karta nezvětší na několik obrazovek (audit 29. 11.).
  function sbalPatche(root) {
    root.querySelectorAll(".patch-detail:not([data-sb])").forEach((el) => {
      el.dataset.sb = "1";
      const limit = matchMedia("(max-width: 600px)").matches ? 240 : 380;
      if (el.scrollHeight <= limit + 80) return;
      el.classList.add("sbaleno");
      el.style.maxHeight = `${limit}px`;
      const b = el.nextElementSibling;
      if (b?.classList.contains("patch-vic")) {
        b.hidden = false;
        b.onclick = () => { const zavrit = !el.classList.contains("sbaleno"); el.classList.toggle("sbaleno", zavrit); el.style.maxHeight = zavrit ? `${limit}px` : "";
          b.textContent = zavrit ? "Zobrazit všechny změny" : "Sbalit"; if (zavrit) el.closest(".patch")?.scrollIntoView({ block: "nearest" }); };
      }
    });
  }
  // Pásy se vylepší po každém vykreslení obsahu (stránky se skládají přes innerHTML na mnoha místech).
  {
    let ceka = false;
    const kde = document.getElementById("app");
    if (kde && window.MutationObserver) new MutationObserver(() => {
      if (ceka) return; ceka = true;
      requestAnimationFrame(() => { ceka = false; vylepsiPasy(kde); doplnStreamery(kde); sbalPatche(kde); });
    }).observe(kde, { childList: true, subtree: true });
  }

  function obarvi(root) {
    requestAnimationFrame(() => nakresliEkg(root));
    root.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
    // Zpětné tlačítko vede na předchozí stránku webu → popisek „Zpět“ (bez historie vede na nadřazenou sekci s jejím názvem).
    if ((history.state?.n || 0) > 0) root.querySelectorAll("a.back, a.zpet-hub").forEach((a) => { a.textContent = "← Zpět"; });
    // Náhled streamu, který se nenačte: zmizí a ukáže se rozostřená profilovka streamera (žádná rozbitá ikona obrázku).
    root.querySelectorAll("img[data-nahled]").forEach((img) => {
      const pryc = () => { img.closest(".live-thumb")?.classList.add("bez-nahledu"); img.remove(); };
      if (img.complete && img.naturalWidth === 0 && img.src) pryc(); else img.addEventListener("error", pryc, { once: true });
    });
    // Obrázek, který se nenačte (smazaný banner, vypršelý náhled), nahradí náhradní pozadí.
    root.querySelectorAll("img[data-zaloha]").forEach((img) => img.addEventListener("error", () => { const b = img.closest(".banner"); img.remove(); b?.classList.add("banner-nahrada"); }, { once: true }));
    root.querySelectorAll("img.cover-img").forEach((img) => img.addEventListener("error", () => img.remove(), { once: true }));
    // Aktualizace bez obrázku: náhradní dlaždice s názvem hry (data-hra → CSS).
    root.querySelectorAll(".patch-obr img").forEach((img) => img.addEventListener("error", () => { img.parentElement.classList.add("bez-obr"); img.remove(); }, { once: true }));
    root.querySelectorAll("[data-a]").forEach((el) => {
      el.style.background = `linear-gradient(135deg,${barva(el.dataset.a, "#444")},${barva(el.dataset.b, "#111")})`;
    });
    root.querySelectorAll(".bar i[data-w]").forEach((i) => {
      const w = Math.max(2, Math.min(100, +i.dataset.w || 0)) + "%";
      if (malyPohyb()) i.style.width = w; else requestAnimationFrame(() => requestAnimationFrame(() => (i.style.width = w)));
    });
    dekodujNadpisy(root);
    root.querySelectorAll(".sloupce i[data-h], .hcz i[data-h]").forEach((i) => { i.style.height = Math.max(2, Math.min(100, +i.dataset.h || 0)) + "%"; });
    // Čísla „naběhnou“ jako skóre ve hře.
    if (!malyPohyb()) root.querySelectorAll("[data-count]").forEach((el) => {
      const cil = +el.dataset.count, pripona = el.dataset.suffix || "";
      if (!Number.isFinite(cil) || cil <= 0) return;
      // Souhrn v hlavičce se animuje jen jednou (ne při každém přepnutí filtru).
      if (el.dataset.once) { if (animovano.has(el.dataset.once)) return; animovano.add(el.dataset.once); }
      const start = performance.now(), delka = 900;
      const krok = (t) => {
        const p = Math.min(1, (t - start) / delka), e = 1 - Math.pow(1 - p, 3);
        el.textContent = num(Math.round(cil * e)) + pripona;
        if (p < 1) requestAnimationFrame(krok);
      };
      requestAnimationFrame(krok);
    });
  }
  const animovano = new Set();

  // Nadpisy sekcí se při prvním zobrazení „dekódují“ jako výstup AI: znaky se přeskupí do textu a dobliká kurzor.
  // Mění se jen první textový uzel nadpisu (odkazy a přepínače zůstávají). Každý nadpis jen jednou za návštěvu stránky.
  const ZNAKY_AI = "01<>/#*+=%?_";
  const dekodovano = new Set();
  let pozorovatel = null;
  function dekodujNadpis(el) {
    const uzel = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!uzel) return;
    const cil = uzel.textContent, delka = Math.min(900, 300 + cil.trim().length * 28), start = performance.now();
    const kurzor = document.createElement("span");
    kurzor.className = "ai-kurzor";
    kurzor.setAttribute("aria-hidden", "true");
    uzel.after(kurzor);
    el.classList.add("nt-bezi");
    const krok = (t) => {
      const p = Math.min(1, (t - start) / delka), hotovo = Math.floor(cil.length * p);
      uzel.textContent = cil.slice(0, hotovo) + [...cil.slice(hotovo)].map((z) => (z === " " ? " " : ZNAKY_AI[(Math.random() * ZNAKY_AI.length) | 0])).join("");
      if (p < 1) requestAnimationFrame(krok);
      else { uzel.textContent = cil; el.classList.remove("nt-bezi"); setTimeout(() => kurzor.remove(), 1600); }
    };
    requestAnimationFrame(krok);
  }
  function dekodujNadpisy(root) {
    if (malyPohyb() || !("IntersectionObserver" in window)) return;
    pozorovatel ||= new IntersectionObserver((zaznamy) => zaznamy.forEach((z) => {
      if (!z.isIntersecting) return;
      pozorovatel.unobserve(z.target);
      dekodujNadpis(z.target);
    }), { threshold: 0.6 });
    root.querySelectorAll(".section-title, .home-head h1, .cesko-head h2, .rep-head h2").forEach((el) => {
      const klic = location.pathname + "|" + el.textContent.trim().slice(0, 40);
      if (dekodovano.has(klic)) return;
      dekodovano.add(klic);
      pozorovatel.observe(el);
    });
  }

  // Stavový řádek AI: jen skutečné časy z dat (kdy se naposledy kontrolovalo), nic vymyšleného.
  const hhmm = (d) => new Date(d).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
  function dalsiKontrola(minuta) {
    const d = new Date(); d.setSeconds(0, 0);
    if (d.getMinutes() >= minuta) d.setHours(d.getHours() + 1);
    d.setMinutes(minuta);
    return d;
  }
  // Dřív „ai-cip“ s chybným popisem „Data ověřila AI“ – data z obchodů AI neověřuje, jsou přímo z oficiálního rozhraní.
  const aiCip = (zdroj, cas) => cas ? puvod("oficialni", zdroj, cas) : "";
  const malyPohyb = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const kostra = (n = 4, typ = "radek") => `<div class="kostry">${Array.from({ length: n }, () => `<div class="kostra kostra-${typ}"></div>`).join("")}</div>`;

  // Herní „achievement“ oznámení.
  function achievement(nazev, text) {
    document.querySelectorAll(".ach").forEach((e) => e.remove());
    const el = document.createElement("div");
    el.className = "ach";
    el.setAttribute("role", "status");
    el.innerHTML = `<div class="ach-ikona" aria-hidden="true">★</div><div><b>${esc(nazev)}</b><span>${esc(text)}</span></div>`;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add("ach-pryc"), 3200);
    setTimeout(() => el.remove(), 3800);
  }

  // ---------- Sdílení jako obrázek ----------
  // Karta 1080×1350 se nakreslí přímo v prohlížeči (canvas) jen z textu a čísel – žádné cizí obrázky, nic se neposílá na server.
  // Na mobilu se otevře nabídka Sdílet (Instagram, WhatsApp, Discord…), jinde se obrázek stáhne.
  // Znak loga (herní ovladač s EKG křivkou) na canvas – sdílené obrázky a odznaky.
  function kresliZnak(g, x, y, vel, a) {
    g.save(); g.translate(x, y); g.scale(vel / 64, vel / 64); g.globalAlpha = a;
    g.fillStyle = "#140f33"; g.beginPath(); g.roundRect(0, 0, 64, 64, 18); g.fill();
    const telo = new Path2D("M20 18.5h24c6.5 0 10.6 4.2 12 10.5l2.6 12c1 4.8-2.2 8.5-6.2 8.5-2.6 0-4.4-1.6-5.8-3.8l-3-4.7H20.4l-3 4.7c-1.4 2.2-3.2 3.8-5.8 3.8-4 0-7.2-3.7-6.2-8.5l2.6-12C9.4 22.7 13.5 18.5 20 18.5z");
    const go = g.createLinearGradient(5, 18, 59, 50); go.addColorStop(0, "#efe8ff"); go.addColorStop(1, "#a98bff");
    g.fillStyle = "#1d1645"; g.fill(telo); g.lineWidth = 3; g.lineJoin = "round"; g.strokeStyle = go; g.shadowColor = "rgba(169,139,255,.7)"; g.shadowBlur = 6; g.stroke(telo); g.shadowBlur = 0;
    g.lineCap = "round"; g.lineWidth = 2.6; g.strokeStyle = "#efe8ff"; g.stroke(new Path2D("M17.5 26v8M13.5 30h8"));
    g.fillStyle = "#c9b8ff"; for (const [cx, cy] of [[46.5, 26.8], [50.2, 30.4], [46.5, 34], [42.8, 30.4]]) { g.beginPath(); g.arc(cx, cy, 1.9, 0, 7); g.fill(); }
    g.strokeStyle = "#ff3d7f"; g.shadowColor = "rgba(255,61,127,.8)"; g.shadowBlur = 5; g.stroke(new Path2D("M23 31h3.4l2.2-6 3.4 11 2.8-7.6 1.6 2.6h3.4"));
    g.restore();
  }
  async function sdilejObrazek({ stitek, nadpis, radky = [], odkaz }) {
    const W = 1080, H = 1350, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    try { await Promise.all([document.fonts.load('800 80px "Rubik"'), document.fonts.load('500 40px "Rubik"')]); } catch {}
    const F = (v, s) => `${v} ${s}px "Rubik", system-ui, sans-serif`;
    g.fillStyle = "#16132e"; g.fillRect(0, 0, W, H);
    const z = g.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, 700);
    z.addColorStop(0, "rgba(155,92,255,.38)"); z.addColorStop(1, "rgba(155,92,255,0)");
    g.fillStyle = z; g.fillRect(0, 0, W, H);
    // znak loga: herní ovladač s EKG křivkou (stejný jako v hlavičce webu)
    const znak = (x, y, vel, a) => kresliZnak(g, x, y, vel, a);
    znak(760, 70, 280, 0.2); znak(76, 76, 72, 1);
    g.fillStyle = "#f4f1ff"; g.font = F(800, 46); g.textBaseline = "middle"; g.fillText("Herní puls", 165, 112);
    // štítek
    g.font = F(800, 34); const sw = g.measureText(stitek).width;
    g.fillStyle = "#ffc04d"; g.beginPath(); g.roundRect(72, 250, sw + 48, 64, 32); g.fill();
    g.fillStyle = "#2a1d00"; g.fillText(stitek, 96, 283);
    // nadpis (zalomení, max 3 řádky)
    let vel = 84; g.font = F(800, vel);
    const zalom = (t, max) => { const out = []; let r = ""; for (const s of t.split(" ")) { const z = r ? r + " " + s : s; if (g.measureText(z).width > max && r) { out.push(r); r = s; } else r = z; } return [...out, r]; };
    let rad = zalom(nadpis, W - 144);
    if (rad.length > 3) { vel = 66; g.font = F(800, vel); rad = zalom(nadpis, W - 144); }
    g.fillStyle = "#f4f1ff"; g.textBaseline = "alphabetic";
    let y = 420; rad.slice(0, 3).forEach((r) => { g.fillText(r, 72, y); y += vel * 1.12; });
    // čísla
    y += 30;
    // Dlaždice s čísly se přizpůsobí místu, které zbývá nad patičkou.
    const list = radky.slice(0, 4), mezera = 20, vyska = Math.min(150, (H - 190 - y - mezera * (list.length - 1)) / Math.max(1, list.length)), k = vyska / 150;
    for (const [cislo, popis] of list) {
      g.fillStyle = "rgba(255,255,255,.06)"; g.beginPath(); g.roundRect(72, y, W - 144, vyska, 28 * k); g.fill();
      g.fillStyle = "#ffc04d"; g.font = F(800, Math.round(64 * k)); g.fillText(String(cislo), 112, y + 88 * k);
      g.fillStyle = "#b9b2dc"; g.font = F(500, Math.round(32 * k)); g.fillText(String(popis).slice(0, 48), 112, y + 128 * k);
      y += vyska + mezera;
    }
    g.fillStyle = "#ffc04d"; g.fillRect(0, H - 14, W, 14);
    g.fillStyle = "#f4f1ff"; g.font = F(800, 32); g.fillText(location.host + (odkaz || ""), 72, H - 100);
    g.fillStyle = "#b9b2dc"; g.font = F(500, 28); g.fillText("Data ověřila AI z oficiálních zdrojů · Herní puls", 72, H - 56);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const soubor = new File([blob], `herni-puls-${(odkaz || "karta").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "karta"}.png`, { type: "image/png" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [soubor] })) { await navigator.share({ files: [soubor], title: nadpis, url: location.origin + (odkaz || "") }); return; }
    } catch (e) { if (e.name === "AbortError") return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = soubor.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const tlacitkoObrazek = (id) => `<button type="button" class="btn-maly" id="${id}">Sdílet jako obrázek</button>`;
  // Odznak pro streamery (PNG 640×360 – sedí do panelu pod streamem na Twitchi i Kicku). Kreslí se v prohlížeči, nic se neposílá.
  async function stahniOdznak({ poradi, jmeno, tyden, popis, kategorie = "Česká herní hitparáda" }) {
    const W = 640, H = 360, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    try { await Promise.all([document.fonts.load('800 80px "Rubik"'), document.fonts.load('500 24px "Rubik"')]); } catch {}
    const F = (v, s) => `${v} ${s}px "Rubik", system-ui, sans-serif`;
    g.fillStyle = "#16132e"; g.beginPath(); g.roundRect(0, 0, W, H, 28); g.fill();
    const z = g.createRadialGradient(W * 0.9, 0, 0, W * 0.9, 0, 460); z.addColorStop(0, "rgba(255,192,77,.35)"); z.addColorStop(1, "rgba(255,192,77,0)");
    g.fillStyle = z; g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(255,192,77,.65)"; g.lineWidth = 4; g.beginPath(); g.roundRect(2, 2, W - 4, H - 4, 26); g.stroke();
    kresliZnak(g, 36, 30, 52, 1);
    g.fillStyle = "#f4f1ff"; g.font = F(800, 26); g.textBaseline = "middle"; g.fillText("Herní puls", 100, 56);
    g.fillStyle = "#b9b2dc"; g.font = F(600, 20); g.fillText(kategorie, 100, 84);
    g.fillStyle = "#ffc04d"; g.font = F(800, 150); g.textBaseline = "alphabetic"; g.fillText(`#${poradi}`, 32, 262);
    const x = 40 + g.measureText(`#${poradi}`).width + 26;
    g.fillStyle = "#f4f1ff"; g.font = F(800, 34);
    let jm = String(jmeno); while (g.measureText(jm).width > W - x - 32 && jm.length > 3) jm = jm.slice(0, -2) + "…";
    g.fillText(jm, x, 190);
    g.fillStyle = "#b9b2dc"; g.font = F(500, 22); g.fillText(popis.slice(0, 40), x, 226); g.fillText(tyden, x, 258);
    g.fillStyle = "#ffc04d"; g.fillRect(0, H - 12, W, 12);
    g.fillStyle = "#b9b2dc"; g.font = F(500, 18); g.fillText(`${location.host}/hitparada · měřeno z oficiálních API Twitche a Kicku`, 36, H - 34);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `herni-puls-hitparada-${String(jmeno).toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // Odkaz na hru: hry ze Steamu mají vlastní stránku u nás (/hra/steam/ID), ostatní vedou do obchodu.
  const steamIdHry = (h) => h.obchod === "steam" || /store\.steampowered\.com\/app\/\d+/.test(h.url || "") ? String(h.id || (/app\/(\d+)/.exec(h.url || "") || [])[1] || "") : "";
  function odkazHry(h) {
    const id = steamIdHry(h);
    return /^\d+$/.test(id) ? `href="/hra/steam/${id}"` : `href="${esc(bezpecnaUrl(h.url))}" target="_blank" rel="noopener noreferrer"`;
  }

  // ---------- Čeština a hlídač cen ----------
  // Čeština podle údajů na Steamu: 2 = dabing, 1 = titulky/rozhraní, 0 = bez češtiny, null = zatím neověřeno.
  function czStitek(h, uplny = false) {
    if (h.cestina === 2) return `<span class="cz cz-dabing">CZ dabing</span>`;
    if (h.cestina === 1) return `<span class="cz">CZ texty</span>`;
    if (uplny && h.cestina === 0) return `<span class="cz cz-ne">bez češtiny</span>`;
    if (uplny && h.cestina == null) return `<span class="cz cz-nevim">čeština se ověřuje</span>`;
    return "";
  }
  function hlidane() { try { return JSON.parse(localStorage.getItem("hp_hlidam") || "[]"); } catch { return []; } }
  const ulozHlidane = (l) => { try { localStorage.setItem("hp_hlidam", JSON.stringify(l.slice(0, 200))); } catch {} };
  const hlidam = (id) => hlidane().some((x) => x.id === String(id));
  const tlacitkoHlidat = (h) => `<button type="button" class="hlidat${hlidam(h.id) ? " on" : ""}" data-hlidat="${esc(h.id)}" data-nazev="${esc(h.nazev)}"
      aria-pressed="${hlidam(h.id)}">${hlidam(h.id) ? "🔔 Hlídám" : "🔔 Hlídat cenu"}</button>`;
  async function odberPush() {
    if (!pushZapnuto()) await zapniUpozorneni();
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) { await zapniUpozorneni(); return odberPush(); }
    return sub;
  }
  async function nastavHlidani(id, nazev, zapnout, cil = null) {
    const sub = await odberPush();
    const r = await fetch(`/api/push/${zapnout ? "hlidat" : "nehlidat"}`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint, steam_id: String(id), nazev, cil }) });
    const v = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(v.chyba || "Nepodařilo se uložit.");
    const l = hlidane().filter((x) => x.id !== String(id));
    if (zapnout) l.unshift({ id: String(id), nazev, cil });
    ulozHlidane(l);
  }
  // Jedno místo pro všechna tlačítka „Hlídat cenu“ (karty, stránka hry, čeština, hlídač).
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-hlidat]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.dataset.hlidat, zapnout = !hlidam(id);
    b.disabled = true;
    try {
      await nastavHlidani(id, b.dataset.nazev || "", zapnout);
      document.querySelectorAll(`[data-hlidat="${CSS.escape(id)}"]`).forEach((x) => {
        x.classList.toggle("on", zapnout); x.setAttribute("aria-pressed", zapnout); x.textContent = zapnout ? "🔔 Hlídám" : "🔔 Hlídat cenu";
      });
      achievement(zapnout ? "Hlídám cenu" : "Hlídání zrušeno", zapnout ? "Dám ti vědět, až bude ve slevě." : b.dataset.nazev || "");
    } catch (err) { achievement("Nejde to", err.message || "Zkus to znovu."); }
    finally { b.disabled = false; }
  }, true);

  // ---------- Sledované hry („Sledovat hru“ + blok Moje hry na Domů) ----------
  // Seznam je jen v prohlížeči. Když jsou zapnutá upozornění, server zná pouze ID hry u tvého push odběru.
  function sledovane() { try { return JSON.parse(localStorage.getItem("hp_sledovane") || "[]"); } catch { return []; } }
  const ulozSledovane = (l) => { try { localStorage.setItem("hp_sledovane", JSON.stringify(l.slice(0, 100))); } catch {} };
  const sleduji = (slug) => sledovane().some((x) => x.slug === slug);
  const tlacitkoSledovat = (h) => !h?.slug ? "" : `<button type="button" class="sledovat${sleduji(h.slug) ? " on" : ""}" data-sledovat="${esc(h.slug)}"
      data-nazev="${esc(h.nazev || "")}" data-steam="${esc(h.steam_id || "")}" aria-pressed="${sleduji(h.slug)}">${sleduji(h.slug) ? "★ Sleduji" : "☆ Sledovat hru"}</button>`;
  // Vypnutí všech upozornění (dřív funkce existovala, ale nikde nebylo tlačítko – audit 29. 11.).
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-vypnout-push]");
    if (!b) return;
    if (!confirm("Vypnout všechna upozornění na tomto zařízení?")) return;
    try { await vypniUpozorneni(); }
    catch (err) { achievement("Upozornění se nepodařilo vypnout", err.message || "Zkus to znovu."); return; }
    b.replaceWith(Object.assign(document.createElement("span"), { className: "dim", textContent: "Upozornění vypnutá." }));
    b.closest(".oblibeni-pruh")?.querySelector(".dim")?.remove?.();
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-sledovat]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const slug = b.dataset.sledovat, zapnout = !sleduji(slug), nazev = b.dataset.nazev || "";
    const l = sledovane().filter((x) => x.slug !== slug);
    if (zapnout) l.unshift({ slug, nazev, steam_id: b.dataset.steam || null });
    ulozSledovane(l);
    document.querySelectorAll(`[data-sledovat="${CSS.escape(slug)}"]`).forEach((x) => {
      x.classList.toggle("on", zapnout); x.setAttribute("aria-pressed", zapnout); x.textContent = zapnout ? "★ Sleduji" : "☆ Sledovat hru";
    });
    b.disabled = true;
    let upozorneni = false, chyba = "";
    try {
      if (pushPodpora() && (zapnout || pushZapnuto())) {
        const sub = await odberPush();
        const r = await fetch(`/api/push/${zapnout ? "sledovat" : "nesledovat"}`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint, slug, nazev, steam_id: b.dataset.steam || null }) });
        const v = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(v.chyba || "Nepodařilo se uložit.");
        upozorneni = true;
      }
    } catch (err) { chyba = err.message || ""; }
    finally { b.disabled = false; }
    if (!zapnout) achievement("Už nesleduji", nazev);
    else achievement("Sleduji hru", upozorneni ? "Dám ti vědět o aktualizaci, slevě, vydání a novinkách. Najdeš ji na Domů v bloku Moje hry."
      : `Najdeš ji na Domů v bloku Moje hry.${chyba ? ` Upozornění nejdou: ${chyba}` : ""}`);
  }, true);
  // Když si někdo zapne upozornění později, pošleme serveru i dříve sledované hry (jednou za den).
  let sledSyncBezi = false;
  async function synchronizujSledovane() {
    const l = sledovane();
    if (sledSyncBezi || !l.length || !pushZapnuto() || !pushPodpora()) return;
    sledSyncBezi = true;
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg && await reg.pushManager.getSubscription();
      if (!sub) return;
      const otisk = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint)))).map(b => b.toString(16).padStart(2, "0")).join("");
      const st = JSON.parse(localStorage.getItem("hp_sled_sync_v2") || "null");
      const hotove = new Set(st?.otisk === otisk && Date.now() - st.cas < 864e5 && Array.isArray(st.hotove) ? st.hotove.filter(slug => l.some(h => h.slug === slug)) : []);
      let retry = false, pocet = 0;
      const uloz = () => localStorage.setItem("hp_sled_sync_v2", JSON.stringify({ otisk, cas: st?.otisk === otisk && Date.now() - st.cas < 864e5 ? st.cas : Date.now(), hotove: [...hotove] }));
      for (const h of l.slice(0, 100)) {
        if (hotove.has(h.slug) || !sledovane().some(x => x.slug === h.slug)) continue;
        if (!pushZapnuto()) return;
        if (pocet++ >= 10) { retry = true; break; }
        const r = await fetch("/api/push/sledovat", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint, slug: h.slug, nazev: h.nazev, steam_id: h.steam_id }) });
        if (!r.ok) { retry = r.status === 429 || r.status >= 500; break; }
        hotove.add(h.slug); uloz();
      }
      if (retry) setTimeout(synchronizujSledovane, 65000);
    } catch { setTimeout(synchronizujSledovane, 65000); }
    finally { sledSyncBezi = false; }
  }
  setTimeout(synchronizujSledovane, 4000);
  async function blokMojeHry(el) {
    const l = sledovane();
    if (!el || !l.length) return;
    let d;
    try { d = await nacti(`moje-hry?s=${enc(l.slice(0, 40).map((x) => x.slug).join(","))}`); } catch { return; }
    const jm = new Map(l.map((x) => [x.slug, x.nazev]));
    el.innerHTML = `<div class="section-title">Moje hry · <span class="dim">${esc(pl(l.length, "sledovaná hra", "sledované hry", "sledovaných her"))}</span></div>
      <div class="moje-hry">${(d.hry || []).map((h) => {
        const cipy = [];
        if (h.zive) cipy.push(`<span class="mh-cip mh-zive">${esc(pl(h.zive, "stream živě", "streamy živě", "streamů živě"))}</span>`);
        if (h.steam?.zdarma) cipy.push(`<span class="mh-cip mh-sleva">zdarma</span>`);
        else if (h.steam?.sleva > 0) cipy.push(`<span class="mh-cip mh-sleva">−${Number(h.steam.sleva) || 0} % · ${esc(cena(h.steam.cena, h.steam.mena))}</span>`);
        if (h.patch && Date.now() - Date.parse(h.patch.datum) < 7 * 864e5) cipy.push(`<span class="mh-cip">aktualizace ${esc(kdy(Date.parse(h.patch.datum)))}</span>`);
        if (h.vydano && Date.parse(h.vydano) > Date.now()) cipy.push(`<span class="mh-cip">${esc(dnyDoVydani(h.vydano))}</span>`);
        const nazev = h.nazev || jm.get(h.slug) || h.slug;
        return `<a class="mh-hra" href="/databaze/${esc(h.slug)}">${https(h.obal) ? `<img src="${esc(h.obal)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="obal-bez">${esc(nazev[0] || "?")}</span>`}
          <div><b>${esc(nazev)}</b><div class="mh-cipy">${cipy.join("") || `<span class="dim">nic nového</span>`}</div></div></a>`;
      }).join("")}</div>
      <p class="source-note">Seznam máš jen v tomto prohlížeči. Údaje z uložených dat webu (Steam, Twitch, Kick, IGDB).</p>`;
    el.hidden = false;
  }

  function radekHry(h, { hlidac = false } = {}) {
    const cenaTxt = h.cena == null ? (h.vychazi ? "zatím se neprodává" : "") : h.cena === 0 ? "Zdarma"
      : `${h.sleva ? `<s>${esc(cena(h.puvodni, h.mena))}</s> <em>−${Number(h.sleva) || 0} %</em> ` : ""}<strong>${esc(cena(h.cena, h.mena))}</strong>`;
    const minTxt = h.min90 != null && h.cena != null && h.cena > 0
      ? (h.cena <= h.min90 ? `<span class="min90 min-ok">nejnižší cena za 90 dní</span>` : `<span class="min90">nejníž za 90 dní: ${esc(cena(h.min90, h.mena))}</span>`) : "";
    return `<div class="hrad">
      <a class="hrad-obr" ${odkazHry({ ...h, obchod: "steam" })}>${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</a>
      <div class="hrad-t"><a ${odkazHry({ ...h, obchod: "steam" })}><b>${esc(h.nazev)}</b></a>
        <div class="hrad-meta">${czStitek(h, true)}${hodnoceniHry(h)}</div>
        <div class="hrad-cena">${cenaTxt} ${minTxt}</div>
        ${hlidac ? `<div class="hrad-cil">${(() => { const x = hlidane().find((y) => y.id === String(h.id)); return x?.cil != null ? `Upozorním, až bude pod ${esc(cena(x.cil, "CZK"))}` : "Upozorním na jakoukoliv slevu"; })()}</div>` : ""}
      </div>
      <div class="hrad-akce">${tlacitkoHlidat(h)}${hlidac ? `<button type="button" class="cil-btn" data-cil="${esc(h.id)}" data-nazev="${esc(h.nazev)}">Cílová cena</button>` : ""}</div>
    </div>`;
  }

  // ---------- Má to češtinu? ----------
  async function strankaCestina() {
    nastavTitulek("Má to češtinu? – hry s češtinou ve slevě a zdarma");
    const filtr = new URLSearchParams(location.search).get("filtr") || "sleva";
    const q = new URLSearchParams(location.search).get("q") || "";
    app.innerHTML = `${hubHry("cestina", "Má to češtinu?", "Napiš název hry a hned uvidíš, jestli má český text nebo dabing, kolik stojí a jestli je ve slevě. Údaje o češtině bereme ze Steamu.")}
      <form class="hledat-hru" role="search"><input id="q-hra" type="search" placeholder="Např. Kingdom Come, Cyberpunk, Hollow Knight…" value="${esc(q)}" autocomplete="off" maxlength="60" aria-label="Název hry"><button type="submit">Hledat</button></form>
      <div class="mini-seg cz-filtry" role="group">${[["nove", "🆕 Nově česky"], ["sleva", "Ve slevě s češtinou"], ["zdarma", "Zdarma s češtinou"], ["dabing", "S českým dabingem"], ["vse", "Vše s češtinou"]]
        .map(([k, v]) => `<a class="ms-b${!q && k === filtr ? " on" : ""}" href="/cestina?filtr=${k}">${v}</a>`).join("")}</div>
      <div id="cz-vysledky">${kostra(5)}</div>
      <p class="source-note">Čeština podle údajů vydavatele na Steamu: „CZ texty“ = český text (rozhraní nebo titulky – Steam je v tomto seznamu nerozlišuje), „CZ dabing“ = Steam uvádí plnou podporu zvuku. Nejde o nezávisle ověřený stav hry. Ceny v Kč ze Steamu, kontrolujeme je několikrát denně; vždy platí cena v obchodě. Hry do databáze přibývají – když hru nenajdeš, hledání se zeptá přímo Steamu.</p>`;
    app.querySelector(".hledat-hru").onsubmit = (e) => { e.preventDefault(); const v = app.querySelector("#q-hra").value.trim(); jdi(v ? `/cestina?q=${enc(v)}` : "/cestina"); };
    if (!q && filtr === "nove") {
      // Lokalizační radar: hry, kterým nově přibyla čeština, a aktualizace, které češtinu zmiňují.
      let r;
      try { r = await nacti("nove-cesky"); } catch { r = { nove: [], aktualizace: [] }; }
      const el = document.getElementById("cz-vysledky");
      if (!el) return;
      const UROVEN = { 0: "bez češtiny", 1: "české texty", 2: "český dabing" };
      el.innerHTML = `${r.nove?.length ? `<div class="hrady">${r.nove.map((h) => radekHry({ ...h, cestina: h.na })
          .replace('<div class="hrad-cena">', `<span class="cz-zmena">${esc(datumKr(h.den))}: ${esc(UROVEN[h.z] || "")} → ${esc(UROVEN[h.na] || "")}</span><div class="hrad-cena">`)).join("")}</div>`
        : `<p class="empty">Zatím jsme nezachytili žádnou hru, které by nově přibyla čeština. Jazyky her kontrolujeme na Steamu průběžně (každá hra jednou za 30 dní) – první nálezy se tu objeví postupně.</p>`}
        ${r.aktualizace?.length ? `<div class="section-title">Aktualizace, které zmiňují češtinu</div>
          <div class="slist">${r.aktualizace.map((a) => `<a class="srow" href="${esc(bezpecnaUrl(a.url))}" target="_blank" rel="noopener noreferrer"><div class="info"><h3>${esc(a.nadpis)}</h3><p class="dim">${esc(a.hra)} · ${esc(datumKr(a.datum))}</p></div></a>`).join("")}</div>` : ""}
        <p class="source-note">Lokalizační radar: změnu češtiny poznáme porovnáním s minulou kontrolou jazyků na Steamu (údaje vydavatele). Aktualizace = oficiální oznámení na Steamu, jejichž nadpis zmiňuje češtinu. ${tecka("oficialni", "Steam")}</p>`;
      obarvi(el);
      return;
    }
    let d;
    try { d = await nacti(`cestina?${q ? `q=${enc(q)}` : `filtr=${enc(filtr)}`}`); } catch { d = { hry: [] }; }
    const el = document.getElementById("cz-vysledky");
    if (!el) return;
    const p = d.pocty || {};
    el.innerHTML = (!q && p.vse ? `<p class="dim">Ověřeno ${esc(num(p.vse))} her, z toho ${esc(num(p.cz || 0))} s češtinou a ${esc(num(p.dabing || 0))} s dabingem.</p>` : "")
      + (Array.isArray(d.hry) && d.hry.length ? `<div class="hrady">${d.hry.map((h) => radekHry(h)).join("")}</div>`
        : `<p class="empty">${q ? "Nic jsme nenašli. Zkus anglický název hry, jak je na Steamu." : "Databáze se teprve plní – zkus to za hodinu nebo hledej konkrétní hru."}</p>`);
    obarvi(el);
  }

  // ---------- Hlídač cen ----------
  async function strankaHlidac() {
    nastavTitulek("Hlídač cen – upozornění na slevy her");
    const l = hlidane();
    app.innerHTML = `${hubHry("hlidac", "Hlídač cen", "Vyber si hry a my ti pošleme upozornění, až budou ve slevě nebo pod tvou cenou. Bez registrace a bez e-mailu – stačí povolit upozornění v prohlížeči.")}
      ${!pushPodpora() ? `<p class="info-box">Tenhle prohlížeč upozornění nepodporuje. Na iPhonu si web nejdřív přidej na plochu (Sdílet → Přidat na plochu) a otevři ho odtamtud.</p>` : ""}
      <form class="hledat-hru" role="search"><input id="q-hra" type="search" placeholder="Přidat hru – napiš název…" autocomplete="off" maxlength="60" aria-label="Název hry"><button type="submit">Najít</button></form>
      <div id="hl-hledani"></div>
      <section class="blok seznam-prani" id="seznam-prani">
        <div class="section-title">Můj seznam přání ze Steamu</div>
        <p class="dim">Vlož odkaz na svůj Steam profil a načteme tvůj seznam přání: ceny, slevy, češtinu a novinky k aktualizacím těch her.
          Seznam se uloží jen v tomhle prohlížeči, k nám se neukládá, čí je.</p>
        <form class="hledat-hru" id="f-prani"><input id="q-prani" type="text" inputmode="url" placeholder="steamcommunity.com/id/tvoje-jmeno" autocomplete="off" maxlength="200" aria-label="Odkaz na Steam profil" value="${esc((() => { try { return localStorage.getItem("hp_steam") || ""; } catch { return ""; } })())}"><button type="submit">Seznam přání</button><button type="button" id="b-knihovna">Moje hry</button></form>
        <p class="dim pc-pozn">„Moje hry“ načte až 100 her z tvé knihovny na Steamu (nejdřív ty, co hraješ teď) – pak ti hlídáme jejich aktualizace a slevy na DLC.</p>
        <p class="dim pc-pozn">Seznam musí být veřejný: Steam → Profil → Upravit profil → Nastavení soukromí → Detaily o hrách: Veřejné. GOG a Epic seznamy přání přes oficiální rozhraní nezveřejňují.</p>
        <div id="prani-seznam"></div>
      </section>
      <div class="section-title">Moje hlídané hry</div>
      <div id="hl-seznam">${l.length ? kostra(Math.min(4, l.length)) : `<p class="empty">Zatím nic nehlídáš. Najdi hru výše nebo klikni na „Hlídat cenu“ u kterékoliv hry na webu.</p>`}</div>
      <section class="blok" id="cenovy-radar"></section>
      <p class="source-note">Ceny hlídaných her kontrolujeme každou hodinu přímo na Steamu (v Kč). Upozornění přijde jednou za slevu – a znovu, jen když cena klesne ještě níž. Hlídané hry jsou uložené u tvého odběru upozornění; vypnutím upozornění se smažou. <a href="/soukromi.html">Soukromí</a></p>`;
    blokCenovyRadar(document.getElementById("cenovy-radar"));
    app.querySelector(".hledat-hru").onsubmit = async (e) => {
      e.preventDefault();
      const v = app.querySelector("#q-hra").value.trim(), out = document.getElementById("hl-hledani");
      if (v.length < 2) return;
      out.innerHTML = kostra(3);
      try { const d = await nacti(`cestina?q=${enc(v)}`); out.innerHTML = d.hry.length ? `<div class="hrady">${d.hry.slice(0, 6).map((h) => radekHry(h)).join("")}</div>` : `<p class="dim">Nic jsme nenašli – zkus anglický název ze Steamu.</p>`; }
      catch { out.innerHTML = `<p class="dim">Hledání se nepovedlo, zkus to znovu.</p>`; }
    };
    // Seznam přání
    const vykresliPrani = (hry) => {
      const el = document.getElementById("prani-seznam");
      if (!el) return;
      if (!hry.length) { el.innerHTML = ""; return; }
      const serazene = [...hry].sort((a, b) => (b.sleva || 0) - (a.sleva || 0));
      const vSleve = serazene.filter((h) => h.sleva > 0).length, cesky = serazene.filter((h) => h.cestina > 0).length;
      el.innerHTML = `<p class="prani-souhrn"><b>${pl(hry.length, "hra", "hry", "her")}</b> · ve slevě <b>${vSleve}</b> · s češtinou <b>${cesky}</b>
          · <a href="/aktualizace?f=moje">aktualizace mých her</a></p>
        <div class="vyd-akce"><button type="button" class="btn-maly" id="hlidat-vse">🔔 Hlídat slevy u všech</button><button type="button" class="btn-maly" id="prani-smazat">Odebrat seznam</button></div>
        <div class="hrady">${serazene.slice(0, 200).map((h) => radekHry(h)).join("")}</div>`;
      el.querySelector("#prani-smazat").onclick = () => { try { localStorage.removeItem("hp_moje"); } catch {} el.innerHTML = ""; };
      el.querySelector("#hlidat-vse").onclick = async (e) => {
        const b = e.target; b.disabled = true;
        const uz = new Set(hlidane().map((x) => x.id));
        const zbyva = serazene.filter((h) => !uz.has(String(h.id))).slice(0, 200);
        let n = 0;
        for (const h of zbyva) {
          try { await nastavHlidani(h.id, h.nazev, true); n++; b.textContent = `Přidávám… ${n}/${zbyva.length}`; }
          catch (err) { achievement("Hotovo jen částečně", err.message); break; }
        }
        achievement("Hlídám slevy", `${pl(n, "nová hra", "nové hry", "nových her")} v hlídání.`);
        strankaHlidac();
      };
    };
    const moje = mojeHry();
    if (moje.length) nacti(`steam-hry?ids=${moje.map((x) => x.id).join(",")}`).then((d) => vykresliPrani(d.hry || [])).catch(() => {});
    const nactiSteam = async (knihovna) => {
      const v = document.getElementById("q-prani").value.trim(), el = document.getElementById("prani-seznam");
      if (v.length < 2) return;
      el.innerHTML = kostra(3);
      try {
        const r = await fetch("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ steam: v, druh: knihovna ? "knihovna" : "" }), signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.chyba || "Seznam se nepodařilo načíst.");
        // Knihovna se k „mým hrám“ přidá (seznam přání zůstane), seznam přání ho nahradí jako dřív.
        const nove = d.hry.map((h) => ({ id: String(h.id), nazev: h.nazev }));
        const vysledek = knihovna ? [...new Map([...mojeHry(), ...nove].map((x) => [x.id, x])).values()] : nove;
        try { localStorage.setItem("hp_steam", v); localStorage.setItem("hp_moje", JSON.stringify(vysledek)); } catch {}
        if (knihovna) nacti(`steam-hry?ids=${vysledek.slice(0, 200).map((x) => x.id).join(",")}`).then((x) => vykresliPrani(x.hry || [])).catch(() => vykresliPrani(d.hry));
        else vykresliPrani(d.hry);
        achievement(knihovna ? "Moje hry načteny" : "Seznam přání načten", `${pl(d.hry.length, "hra", "hry", "her")} ze Steamu.`);
      } catch (err) { el.innerHTML = `<p class="info-box">${esc(err.message)}</p>`; }
    };
    document.getElementById("f-prani").onsubmit = (e) => { e.preventDefault(); nactiSteam(false); };
    document.getElementById("b-knihovna").onclick = () => nactiSteam(true);
    if (!l.length) return;
    let d;
    try { d = await nacti(`steam-hry?ids=${l.map((x) => x.id).join(",")}`); } catch { d = { hry: [] }; }
    const el = document.getElementById("hl-seznam");
    if (!el) return;
    const mapa = new Map(d.hry.map((h) => [String(h.id), h]));
    el.innerHTML = `<div class="hrady">${l.map((x) => radekHry(mapa.get(x.id) || { id: x.id, nazev: x.nazev, url: `https://store.steampowered.com/app/${x.id}/`, cestina: null, cena: null }, { hlidac: true })).join("")}</div>`;
    el.querySelectorAll("[data-cil]").forEach((b) => b.onclick = async () => {
      const x = hlidane().find((y) => y.id === b.dataset.cil);
      const v = prompt(`Upozornit, až bude „${b.dataset.nazev}“ pod jakou cenou (Kč)? Nech prázdné = jakákoliv sleva.`, x?.cil ?? "");
      if (v === null) return;
      const c = v.trim() === "" ? null : Number(v.replace(",", ".").replace(/[^\d.]/g, ""));
      if (c != null && !(c >= 0)) { achievement("Neplatná cena", "Zadej číslo, např. 299."); return; }
      try { await nastavHlidani(b.dataset.cil, b.dataset.nazev, true, c); strankaHlidac(); }
      catch (err) { achievement("Nejde to", err.message); }
    });
  }

  // ---------- Sekce Hry: rozcestník (/pruvodce) a skupiny stránek ----------
  // Stránky jsou rozdělené do malých skupin, ať se návštěvník neztratí v dlouhé řadě odkazů.
  // Na každé stránce je jen odkaz zpět na rozcestník a záložky stejné skupiny.
  const SKUPINY_HER = [
    { id: "puls", nazev: "Puls her", barva: "#ff3d7f", polozky: [
      ["radar", "/radar", "Herní radar", "Co se právě děje: velké aktualizace, hry zdarma, rekordní ceny, rekordy streamerů, vydání."],
      ["trendy", "/trendy", "Rostoucí a upadající hry", "Které hry nabírají hráče a diváky a které je ztrácejí – podle skutečných čísel."],
      ["porovnat-hry", "/porovnat-hry", "Srovnávač her", "Dvě až čtyři hry vedle sebe: cena, čeština, hráči, pulsometr a herní DNA."],
      ["hitparada", "/hitparada", "Česká hitparáda", "Týdenní žebříček her a streamerů české scény s archivem všech týdnů."]] },
    { id: "najit", nazev: "Najdi si hru", barva: "#ffc04d", polozky: [
      ["databaze", "/databaze", "Databáze her", "Přes 300 tisíc her i pro konzole: popis česky, platformy, data vydání, obrázky, podobné hry."],
      ["co-hrat", "/co-hrat", "Co dnes hrát?", "Vyber, s kým, za kolik a jaký žánr – doporučíme hry, které hráči nejvíc chválí."],
      ["rozjede-se", "/rozjede-se", "Rozjede se mi to?", "Zadej grafiku a procesor, porovnáme je s požadavky hry."],
      ["cestina", "/cestina", "Má to češtinu?", "Zjisti, jestli má hra český text nebo dabing."]] },
    { id: "usetri", nazev: "Ušetři", barva: "#4fd88f", polozky: [
      ["obchody", "/obchody", "Slevy a hry zdarma", "Hry zdarma na Epicu a Steamu, největší slevy a žebříčky obchodů."],
      ["hlidac", "/hlidac", "Hlídač cen", "Dáme ti vědět, až bude hra ve slevě. A cenový radar: co je teď nejlevnější od začátku měření."]] },
    { id: "chysta", nazev: "Co se chystá", barva: "#5cc8ff", polozky: [
      ["vydani", "/vydani", "Kalendář vydání", "Co vychází, kdy, na čem a jestli bude česky."],
      ["aktualizace", "/aktualizace", "Aktualizace her", "Co přinesly nové patche oblíbených her – česky a stručně."],
      ["akce", "/akce", "Akce a odpočty", "Výprodeje, herní přenosy a veletrhy s odpočtem."],
      ["servery", "/servery", "Stav serverů", "Je výpadek, nebo je to u mě? Fortnite, VALORANT, LoL, Roblox, Discord a další."]] },
    { id: "tvurci", nazev: "Kdo hry dělá", barva: "#ff7a9c", polozky: [
      ["ceska-scena", "/ceska-scena", "Česká herní scéna", "Warhorse, Bohemia, Amanita a další – co je nového u českých studií."],
      ["studia", "/studia", "Studia a platformy", "Oficiální novinky a trailery velkých studií a PlayStationu, Xboxu, Nintenda."]] },
    { id: "hraj", nazev: "Zahraj si", barva: "#b47cff", polozky: [
      ["vyssi-nizsi", "/vyssi-nizsi", "Vyšší, nebo nižší?", "Denní minihra: tipni, která hra má víc hráčů. Každý den nové kolo."],
      ["speedrun", "/speedrun", "Čeští speedrunneři", "Kdo z Česka a Slovenska drží rekordy a místa v žebříčcích speedrun.com."],
      ["esport", "/esport", "České esportové týmy", "Kdy hrají české a slovenské týmy, výsledky a kde zápasy sledovat česky."]] },
  ];
  function hubHry(aktivni, nadpis, perex) {
    const sk = SKUPINY_HER.find((g) => g.polozky.some(([k]) => k === aktivni));
    const ik = IKONY[IKONA_STRANKY[aktivni]];
    // Záložky pod nadpisem = stejné položky jako menu karty v liště (2026-12-04), aby stránka a menu říkaly totéž.
    const karta = KARTA_SEKCE[aktivni] || "hry", mk = MENU_KARET[karta];
    const zalozky = mk ? mk.polozky.map(([, h, t]) => [h, t]) : [];
    const ted = location.pathname.replace(/\/+$/, "") || "/";
    return `${karta === "hry" ? `<a class="zpet-hub" href="/pruvodce">← Všechno o hrách</a>` : ""}
      <div class="cesko-head kanal"${sk ? ` data-barva="${sk.barva}"` : ""}>${ik ? `<span class="kanal-ikona" aria-hidden="true">${ik}</span>` : ""}<div><h1>${esc(nadpis)}</h1>${perex ? `<p>${perex}</p>` : ""}</div></div>
      ${zalozky.length > 1 ? `<nav class="hub-tabs" aria-label="${esc(nadpis)}">${zalozky.map(([h, t]) => `<a href="${h}" class="${h === ted ? "on" : ""}">${t}</a>`).join("")}</nav>` : ""}`;
  }
  function strankaPruvodce() {
    nastavTitulek("Všechno o hrách – nástroje, slevy, kalendář, studia");
    app.innerHTML = `<div class="cesko-head kanal" data-barva="#ffc04d"><span class="kanal-ikona" aria-hidden="true">${IKONY.hrat}</span><div><h1>Všechno o hrách</h1><p>Vyber, co tě zajímá. Každá stránka dělá jednu věc a dělá ji pořádně.</p></div></div>
      <div class="pruvodce">${SKUPINY_HER.map((g) => `<section class="pr-skupina" data-barva="${g.barva}">
        <h2>${esc(g.nazev)}</h2>
        <div class="pr-dlazdice">${g.polozky.map(([k, h, t, popis]) => `<a class="pr-dl" href="${h}"><span class="n-ikona" aria-hidden="true">${IKONY[IKONA_STRANKY[k]] || IKONY.hrat}</span><div><b>${t}</b><span>${popis}</span></div></a>`).join("")}</div>
      </section>`).join("")}</div>
      <p class="source-note">Hledáš streamery? Jsou v sekci <a href="/zive">Streameři</a>.</p>`;
    app.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
  }
  // ---------- Ranní přehled (AI) ----------
  const denCz = (den) => new Date(den + "T12:00:00Z").toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" });
  const bodyRanni = (r, max = 5) => `<ol class="ranni-body">${r.body.slice(0, max).map((b) => `<li><a href="/clanek/${esc(enc(b.clanek))}"><b>${esc(b.nadpis)}</b></a>
      <span>${esc(b.text)}</span><small class="dim">${esc(b.zdroj || "zdroj")}${b.jazyk === "cs" ? " · česky" : ""}</small></li>`).join("")}</ol>`;
  async function strankaRanni() {
    nastavTitulek("Ranní přehled – 5 nejdůležitějších herních zpráv");
    const den = new URLSearchParams(location.search).get("den") || "";
    app.innerHTML = `<a class="zpet-hub" href="/novinky">← Novinky</a><div class="cesko-head"><h1>Ranní přehled</h1></div>${kostra(5)}`;
    let r;
    try { r = await nacti("ranni" + (den ? `?den=${enc(den)}` : "")); } catch { r = { body: [], dny: [] }; }
    if (!location.pathname.startsWith("/ranni")) return;
    app.innerHTML = `<a class="zpet-hub" href="/novinky">← Novinky</a>
      <div class="cesko-head"><h1>Ranní přehled</h1><p>Každé ráno 5 nejdůležitějších věcí z herního světa za posledních 24 hodin. Čtení na dvě minuty.</p></div>
      ${r.body.length ? `<article class="ranni-karta ranni-cela">
          <header><span class="ai-stitek">Sestavila AI</span><h2>${esc(denCz(r.den))}</h2></header>
          ${bodyRanni(r, 10)}
          <p class="source-note">Přehled sestavila umělá inteligence jen ze zpráv, které web ráno nasbíral (${pl(r.zprav || 0, "zpráva", "zprávy", "zpráv")} za 24 h).
            Každý bod vede na původní zprávu se zdrojem. Body, ve kterých AI uvedla číslo, které ve zprávě není, web automaticky vyřadí.</p>
        </article>`
        : `<p class="empty">Dnešní přehled ještě není hotový – AI ho skládá každé ráno po 6. hodině. Mezitím <a href="/novinky">všechny novinky</a>.</p>`}
      ${r.dny.length > 1 ? `<div class="section-title">Starší přehledy</div><div class="mini-seg">${r.dny.map((d) =>
        `<a class="ms-b${d === r.den ? " on" : ""}" href="/ranni${d === r.dny[0] ? "" : `?den=${esc(d)}`}">${esc(new Date(d + "T12:00:00Z").toLocaleDateString(LOC, { day: "numeric", month: "numeric" }))}</a>`).join("")}</div>` : ""}`;
  }

  // ---------- Aktualizace her ----------
  const TYP_PATCHE = {
    velka: ["Velká aktualizace", "#ffc04d"], sezona: ["Nová sezóna", "#b47cff"], opravy: ["Opravy chyb", "#4fd88f"],
    rovnovaha: ["Úpravy rovnováhy", "#ff7a9c"], aktualizace: ["Aktualizace", "#5cc8ff"],
  };
  const SKUPINY_PATCHE = [["novinky", "Novinky"], ["hratelnost", "Úpravy hratelnosti"], ["opravy", "Opravy"], ["vykon", "Výkon a stabilita"]];
  // Slovníček: pevné vysvětlivky (nepíše je AI) – ukážou se jen pojmy, které se v aktualizaci opravdu objevují.
  const SLOVNICEK = [
    [/\bbuff/i, "Buff", "Posílení – zbraň, postava nebo schopnost je silnější než dřív."],
    [/\bnerf/i, "Nerf", "Oslabení – něco, co bylo moc silné, vývojáři zeslabili."],
    [/hotfix/i, "Hotfix", "Rychlá malá oprava, která řeší akutní chybu hned, bez čekání na velkou aktualizaci."],
    [/\bpatch/i, "Patch", "Aktualizace hry, která přidává obsah nebo opravuje chyby."],
    [/\bmeta\b/i, "Meta", "Nejsilnější a nejpoužívanější taktiky, zbraně nebo postavy v danou chvíli."],
    [/battle ?pass/i, "Battle pass", "Sezónní odměny, které odemykáš hraním; obvykle bezplatná a placená část."],
    [/\bpvp\b/i, "PvP", "Hráči proti hráčům."], [/\bpve\b/i, "PvE", "Hráči proti počítači (nepřátelům ve hře)."],
    [/matchmaking/i, "Matchmaking", "Systém, který ti hledá spoluhráče a soupeře do zápasu."],
    [/\branked|hodnocen/i, "Ranked", "Hodnocené zápasy, ve kterých stoupáš nebo klesáš v žebříčku."],
    [/\bexploit/i, "Exploit", "Zneužití chyby ve hře k nečekané výhodě."],
    [/cooldown/i, "Cooldown", "Čas, po který nejde schopnost znovu použít."],
    [/hitbox/i, "Hitbox", "Neviditelná oblast postavy nebo předmětu, která počítá zásahy."],
    [/netcode/i, "Netcode", "Jak hra posílá data přes internet – ovlivňuje zpoždění a „sekání“ v online hře."],
    [/anti-?cheat/i, "Anti-cheat", "Ochrana proti podvádění."], [/\bcrash/i, "Crash", "Pád hry."],
    [/\bfps\b/i, "FPS", "Snímky za sekundu – čím víc, tím plynulejší obraz. (Někdy také střílečka z pohledu první osoby.)"],
    [/\bdlc\b/i, "DLC", "Stahovatelný obsah navíc – rozšíření hry, často placené."],
    [/kosmet|cosmetic|skin/i, "Kosmetika / skin", "Vzhled postavy nebo zbraně, který nemění sílu."],
    [/\bspawn/i, "Spawn", "Místo nebo okamžik, kdy se objeví hráč, nepřítel nebo předmět."],
    [/\bloot/i, "Loot", "Kořist – předměty, které ve hře sbíráš."], [/\bxp\b|zkušenost/i, "XP", "Body zkušeností za hraní."],
  ];
  const mojeHry = () => { try { return JSON.parse(localStorage.getItem("hp_moje") || "[]"); } catch { return []; } };
  const typStitek = (t) => { const [n, c] = TYP_PATCHE[t] || TYP_PATCHE.aktualizace; return `<span class="patch-typ" data-barva="${c}">${esc(n)}</span>`; };
  function kartaPatche(p, mala = false) {
    const text = [p.nadpis, p.shrnuti, p.komu, ...SKUPINY_PATCHE.flatMap(([k]) => p.skupiny?.[k] || [])].join(" ");
    const pojmy = SLOVNICEK.filter(([re]) => re.test(text));
    return `<article class="patch${mala ? " patch-mala" : ""}">
      <a class="patch-obr" href="/hra/steam/${esc(p.steam_id)}" data-hra="${esc(p.hra)}"><img src="${esc(p.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>
      <div class="patch-t">
        <header>${typStitek(p.typ)}<a class="patch-hra" href="/hra/steam/${esc(p.steam_id)}">${esc(p.hra)}</a><span class="dim">${esc(kdy(new Date(p.datum)))}</span></header>
        ${kdoStr(p.hra)}
        <h3>${esc(p.nadpis)}</h3>
        ${p.stav === "hotovo" ? `<p class="patch-shrnuti">${esc(p.shrnuti)}</p>${p.komu && !mala ? `<p class="patch-komu"><b>Komu se to týká:</b> ${esc(p.komu)}</p>` : ""}
          ${mala ? "" : `<div class="patch-detail">${SKUPINY_PATCHE.filter(([k]) => (p.skupiny?.[k] || []).length).map(([k, n]) => `<div class="patch-skupina"><b>${n}</b><ul>${p.skupiny[k].map((z) => `<li>${esc(z)}</li>`).join("")}</ul></div>`).join("")}</div>
          <button type="button" class="patch-vic" hidden>Zobrazit všechny změny</button>`}
          ${!mala && pojmy.length ? `<details class="slovnicek"><summary>Slovníček (${pojmy.length})</summary><dl>${pojmy.map(([, t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join("")}</dl></details>` : ""}`
          : p.stav === "ceka" ? `<p class="dim patch-ceka">Shrnutí v češtině se připravuje – zatím si přečti originál.</p>` : `<p class="dim">Shrnutí není k dispozici – přečti si originální poznámky.</p>`}
        ${mala ? "" : `<footer>${p.stav === "hotovo" ? `<span class="ai-stitek">Shrnula AI</span>` : ""}<a href="${esc(bezpecnaUrl(p.url))}" target="_blank" rel="noopener noreferrer">Originální poznámky na Steamu</a></footer>`}
      </div></article>`;
  }
  async function strankaAktualizace() {
    nastavTitulek("Aktualizace her česky – co přinesly nové patche");
    if (!state.patche) app.innerHTML = `${hubHry("aktualizace", "Aktualizace her", "")}${kostra(4)}`;
    if (!state.patche || Date.now() - state.patche._cas > 5 * 60e3) {
      try { state.patche = { ...(await nacti("aktualizace")), _cas: Date.now() }; } catch { state.patche = { polozky: [], _cas: 0 }; }
    }
    if (!location.pathname.startsWith("/aktualizace")) return;
    const d = state.patche, q = new URLSearchParams(location.search), f = q.get("f") || "", hra = q.get("hra") || "";
    const moje = new Set([...mojeHry(), ...hlidane()].map((x) => String(x.id)));
    const FILTRY = [["", "Všechny"], ["velke", "Velké a sezóny"], ["opravy", "Opravy"], ["cesko", "Hraje Česko"], ["moje", `Moje hry${moje.size ? ` (${moje.size})` : ""}`]];
    let list = d.polozky;
    if (hra) list = list.filter((p) => p.hra === hra);
    if (f === "velke") list = list.filter((p) => p.typ === "velka" || p.typ === "sezona");
    if (f === "opravy") list = list.filter((p) => p.typ === "opravy" || p.typ === "rovnovaha");
    if (f === "cesko") list = list.filter((p) => p.cesko);
    if (f === "moje") list = list.filter((p) => moje.has(String(p.steam_id)));
    app.innerHTML = `${hubHry("aktualizace", "Aktualizace her", `Hlídáme oficiální oznámení vývojářů u ${d.sledovanych ? `<b>${esc(num(d.sledovanych))}</b>` : "stovek"} her na Steamu. Nová aktualizace se tu ukáže do pár hodin a AI ji česky vysvětlí: co přináší, komu se týká a co se změnilo.`)}
      <div class="chips chips-barvy">${FILTRY.map(([k, t]) => `<a class="chip${k === f && !hra ? " on" : ""}" href="/aktualizace${k ? `?f=${k}` : ""}">${t}</a>`).join("")}${hra ? `<a class="chip on" href="/aktualizace">${esc(hra)} ✕</a>` : ""}</div>
      ${f === "moje" && !moje.size ? `<p class="info-box">Zatím nemáš žádné „Moje hry“. Načti si <a href="/hlidac#seznam-prani">seznam přání ze Steamu</a> nebo si v Hlídači cen označ hry, které tě zajímají.</p>` : ""}
      ${list.length ? `<div class="patche">${list.slice(0, 60).map((p) => kartaPatche(p)).join("")}</div>`
        : `<p class="empty">${d.polozky.length ? "Tady zatím nic není – zkus jiný filtr." : "Seznam se teprve plní: web každých 15 minut prochází oficiální oznámení dalších her a nové aktualizace sem hned přidá."}</p>`}
      <p class="source-note">Zdroj: oficiální oznámení vývojářů na Steamu (kanál, kam píše sám vývojář). Sledujeme ~1 000 nejpopulárnějších her, hry, které se hrají v Česku, a hry ze seznamů přání.
        Shrnutí píše AI a web ho zveřejní, jen když v něm nejsou čísla, která v originále chybí. Slovníček je pevný, nepíše ho AI. GOG a Epic poznámky k aktualizacím přes oficiální rozhraní nezveřejňují.</p>`;
    app.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#5cc8ff")));
  }

  // ---------- Česká herní scéna ----------
  async function strankaCeskaScena() {
    nastavTitulek("Česká herní scéna – Warhorse, Bohemia, Amanita a další");
    app.innerHTML = `${hubHry("ceska-scena", "Česká herní scéna", "")}${kostra(4)}`;
    let d;
    try { d = await nacti("ceska-scena"); } catch { d = { studia: [], zpravy: [], videa: [] }; }
    if (!location.pathname.startsWith("/ceska-scena")) return;
    // Kdo z českých streamerů právě hraje hru českého studia.
    const hryStudii = new Map();
    for (const st of d.studia) for (const h of st.hry || []) hryStudii.set(normNazev(h.hra), { ...h, studio: st.nazev });
    const hrajou = state.zive.streamy.filter((s) => s.hra && hryStudii.has(normNazev(s.hra)));
    const czClanky = state.clanky.filter((c) => d.studia.some((st) => st.hry.some((h) => h.hra.length > 3 && normNazev(c.nadpis).includes(normNazev(h.hra)))) || /warhorse|bohemia interactive|amanita|scs software|keen software|hangar 13/i.test(c.nadpis)).slice(0, 6);
    app.innerHTML = `${hubHry("ceska-scena", "Česká herní scéna", "Studia z Česka dělají hry, které hraje celý svět. Tady je, co je u nich nového – z jejich oficiálních kanálů.")}
      <div class="cz-studia">${d.studia.map((s) => `<a class="cz-studio" href="/studio/${esc(s.slug)}">
          ${https(s.nahled?.obrazek) ? `<img src="${esc(s.nahled.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="cz-studio-bez">${esc(s.nazev[0])}</div>`}
          <div><b>${esc(s.nazev)}</b><span>${esc((s.hry || []).map((h) => h.hra).slice(0, 3).join(" · "))}</span></div></a>`).join("")}</div>
      ${hrajou.length ? `<div class="section-title">Právě streamují české hry</div><div class="live-grid">${hrajou.slice(0, 6).map(kartaZive).join("")}</div>` : ""}
      <div class="section-title">Novinky ze studií</div>
      ${d.zpravy.length ? `<div class="rec-list">${d.zpravy.slice(0, 8).map((z) => radekZpravy(z)).join("")}</div>` : `<p class="dim">Novinky se načítají postupně z blogů a oznámení na Steamu.</p>`}
      ${d.videa.length ? `<div class="section-title">Videa a trailery</div><div class="regal">${d.videa.map(kartaTraileru).join("")}</div>` : ""}
      ${czClanky.length ? `<div class="section-title">Píšou o nich</div><div class="rec-list">${czClanky.map((c) => `<a class="rec" href="/clanek/${esc(enc(c.id))}">
          ${https(c.obrazek) ? `<img src="${esc(c.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="rec-bez"></div>`}
          <div><b>${esc(c.nadpis)}</b><span class="dim">${esc(c.zdroje?.[0]?.nazev || "")} · ${esc(kdy(datum(c)))}</span>${kdoStr((c.hry || []).map((h) => h.nazev), c.nadpis)}</div></a>`).join("")}</div>` : ""}
      <p class="source-note">Zdroje: oficiální weby, blogy, YouTube kanály a oznámení na Steamu jednotlivých studií. Chybí ti tu české studio? Napiš nám.</p>`;
  }

  // ---------- Co dnes hrát? ----------
  const VOLBY_HRAT = [
    ["s", "S kým hraješ?", [["", "Je mi to jedno"], ["sam", "Sám"], ["koop", "S kamarády (kooperace)"], ["online", "Proti ostatním online"]]],
    ["n", "Kolik vás bude?", [["", "Nevím / jen já"], ["2", "Dva"], ["3", "Tři"], ["4", "Čtyři"], ["5", "Pět a víc"]]],
    ["cena", "Kolik chceš dát?", [["", "Je mi to jedno"], ["zdarma", "Nic – jen zdarma"], ["200", "Do 200 Kč"], ["500", "Do 500 Kč"]]],
    ["cz", "Čeština", [["", "Nevadí angličtina"], ["texty", "Aspoň české texty"], ["dabing", "Český dabing"]]],
    ["zanr", "Na co máš chuť?", [["", "Cokoliv"], ["1", "Akce"], ["25", "Adventura"], ["3", "RPG"], ["2", "Strategie"], ["28", "Simulace"], ["9", "Závody"], ["18", "Sport"], ["4", "Pohodovka"], ["23", "Indie"]]],
  ];
  async function strankaCoHrat() {
    nastavTitulek("Co dnes hrát? – doporučení her podle tebe");
    const q = new URLSearchParams(location.search);
    const vybrano = Object.fromEntries(VOLBY_HRAT.map(([k]) => [k, q.get(k) || ""]));
    const formular = `<form class="cohrat" aria-label="Co dnes hrát">${VOLBY_HRAT.map(([k, otazka, moznosti]) => `<fieldset><legend>${otazka}</legend>
        <div class="ch-volby">${moznosti.map(([v, t]) => `<label class="ch-v${vybrano[k] === v ? " on" : ""}"><input type="radio" name="${k}" value="${v}"${vybrano[k] === v ? " checked" : ""}><span>${t}</span></label>`).join("")}</div></fieldset>`).join("")}
      </form>`;
    app.innerHTML = `${hubHry("co-hrat", "Co dnes hrát?", "")}${formular}${kostra(4)}`;
    let d;
    try { d = await nacti("co-hrat?" + new URLSearchParams(Object.entries(vybrano).filter(([, v]) => v)).toString()); } catch { d = { hry: [], databaze: 0 }; }
    if (!location.pathname.startsWith("/co-hrat")) return;
    const rezim = (r) => [r & 1 && "pro jednoho", r & 2 && "kooperace", r & 4 && "online proti ostatním"].filter(Boolean).join(" · ");
    // Skupina: kolik hráčů hra podle IGDB umožní a kolik vyjde pro celou partu (každý potřebuje vlastní kopii).
    const skupinaHry = (h) => {
      if (!h.skupina) return "";
      const x = h.hraci, n = h.skupina.pocet;
      const hraci = x?.max ? `až ${x.max} hráčů${x.online_koop ? " online" : ""}${x.splitscreen ? " · rozdělená obrazovka" : ""}` : "počet hráčů IGDB neuvádí – ověř na stránce hry";
      const cenaSk = h.skupina.celkem === 0 ? "zdarma pro všechny" : h.skupina.celkem != null ? `pro ${n}: ${esc(cena(h.skupina.celkem, h.mena))} (každý svou kopii)` : "";
      return `<span class="ch-skupina${x?.max ? "" : " nevime"}">👥 ${esc(hraci)}${cenaSk ? ` · ${cenaSk}` : ""}${x?.jedna_kopie ? " · na jednom zařízení stačí jedna kopie" : ""}</span>`;
    };
    const cenaHry = (h) => h.zdarma || h.cena === 0 ? "Zdarma" : h.cena != null ? `${h.sleva ? `<s>${esc(cena(h.puvodni, h.mena))}</s> ` : ""}<b>${esc(cena(h.cena, h.mena))}</b>${h.sleva ? ` <em>−${Number(h.sleva) || 0} %</em>` : ""}` : "";
    app.innerHTML = `${hubHry("co-hrat", "Co dnes hrát?", "Ťukni na pár voleb a ukážeme hry, které hráči na Steamu nejvíc chválí. Výsledek se mění hned.")}${formular}
      <div class="section-title">${d.hry.length ? "Doporučujeme" : "Nic jsme nenašli"}</div>
      ${d.hry.length ? `<div class="ch-vysledky">${d.hry.map((h, i) => `<a class="ch-hra" href="/hra/steam/${esc(h.id)}">
          ${/^\d{1,10}$/.test(String(h.id)) ? `<img src="${esc(obalSteam(h.id))}" data-nahradni="${esc(https(h.obrazek))}" alt="" loading="lazy" referrerpolicy="no-referrer">`
            : https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ch-bez"></div>`}
          <div class="ch-t"><b>${i + 1}. ${esc(h.nazev)}</b>
            <span class="ch-meta">${czStitek(h)}${h.zanry.slice(0, 2).map((z) => `<span class="plat">${esc(z)}</span>`).join("")}</span>
            <span class="dim">${esc(rezim(h.rezim))}</span>
            <span class="ch-proc">${h.hodnoceni ? `👍 ${Number(h.hodnoceni.kladne) || 0} % hráčů doporučuje` : h.metacritic ? `Metacritic ${Number(h.metacritic) || 0}` : ""}${h.doporuceni ? ` · ${esc(num(h.doporuceni))} doporučení` : ""}</span>
            <span class="ch-cena">${cenaHry(h)}</span>${skupinaHry(h)}${kdoStr(h.nazev)}</div></a>`).join("")}</div>`
        : `<p class="empty">S těmihle volbami jsme nic nenašli. Zkus jednu volbu povolit (třeba cenu nebo češtinu).</p>`}
      ${d.skupina ? `<p class="source-note">Počet hráčů bereme z databáze IGDB ${puvod("databaze", "IGDB")}. Ověřený počet má ${pl(d.skupina.overeno, "hra", "hry", "her")}${d.skupina.nevime ? `, u ${pl(d.skupina.nevime, "hry", "her", "her")} ho IGDB neuvádí (jsou na konci)` : ""}${d.skupina.vyrazeno ? `, ${pl(d.skupina.vyrazeno, "hru", "hry", "her")} jsme vyřadili, protože vás tolik hrát nemůže` : ""}.
        Hraní napříč PC a konzolemi (crossplay) neuvádíme – spolehlivý zdroj pro něj není.</p>` : ""}
      <p class="source-note">Vybíráme z ${pl(d.databaze || 0, "hry", "her", "her")} ze Steamu, u kterých máme ověřené žánry, režimy hraní, češtinu a cenu (databáze každou hodinu roste).
        Pořadí: hodnocení hráčů nebo Metacritic a počet doporučení na Steamu. Nic nám nikdo neplatí.</p>`;
    nahradniObaly(app);
    app.querySelector(".cohrat").addEventListener("change", () => {
      const f = new FormData(app.querySelector(".cohrat"));
      const nove = new URLSearchParams([...f.entries()].filter(([, v]) => v));
      history.replaceState(null, "", "/co-hrat" + (nove.toString() ? "?" + nove : ""));
      strankaCoHrat().then(() => obarvi(app));
    });
  }

  // ---------- Původ dat (důvěryhodnost) ----------
  // Jednotný štítek u každého důležitého údaje: odkud je, jakého druhu a kdy byl zjištěn.
  const PUVOD = { mereno: "Změřeno námi", oficialni: "Oficiální data", databaze: "Databáze IGDB", ai: "AI souhrn" };
  const PUVOD_TIP = {
    mereno: "Čísla jsme sami naměřili z oficiálních rozhraní (Twitch, Kick, Steam) a spočítali podle pravidel popsaných na stránce O webu.",
    oficialni: "Údaj přímo z oficiálního zdroje – obchod, vývojář nebo rozhraní platformy. Vždy platí údaj u zdroje.",
    databaze: "Údaj z databáze her IGDB. Doplňuje ji komunita a vydavatelé, proto může být neúplný.",
    ai: "Text napsala AI podle oficiálního zdroje. Může obsahovat chybu – originál je vždy v odkazu.",
  };
  function puvod(druh, zdroj = "", cas = null) {
    if (!PUVOD[druh]) return "";
    const c = cas ? new Date(cas) : null;
    return `<span class="puvod puvod-${druh}" title="${esc(PUVOD_TIP[druh])}"><i aria-hidden="true"></i>${PUVOD[druh]}${zdroj && !(druh === "databaze" && zdroj === "IGDB") ? ` · ${esc(zdroj)}` : ""}${c && !isNaN(c) ? ` · ${esc(kdy(c))}` : ""}</span>`;
  }
  // Malá barevná tečka místo celého štítku – pro řádky v tabulkách a seznamech, kde by štítek u každého údaje rušil.
  // Na klepnutí / najetí ukáže, odkud údaj je; celé zdroje jsou jednou pod blokem.
  function tecka(druh, zdroj = "") {
    if (!PUVOD[druh]) return "";
    const t = `${PUVOD[druh]}${zdroj && !(druh === "databaze" && zdroj === "IGDB") ? ` · ${zdroj}` : ""}`;
    return `<span class="zt puvod-${druh}" tabindex="0" role="img" aria-label="${esc(t)}" title="${esc(t)}"><i aria-hidden="true"></i></span>`;
  }
  const legendaZdroju = (druhy) => `<span class="zt-legenda">${druhy.map((d) => `<span class="puvod-${d}"><i aria-hidden="true"></i>${PUVOD[d]}</span>`).join("")}</span>`;
  const datumKr = (d) => new Date(String(d).length === 10 ? d + "T12:00:00" : d).toLocaleDateString(LOC, { day: "numeric", month: "numeric", year: "numeric" });
  const dobaMereni = (dni) => dni >= 60 ? pl(Math.round(dni / 30), "měsíc", "měsíce", "měsíců") : pl(dni, "den", "dny", "dní");

  // ---------- Herní pulsometr ----------
  const PULS_NAZVY = { hraci: "Hráči na Steamu", scena: "Česká scéna", trend: "Trend na streamech", aktualizace: "Aktualizace", cena: "Cena teď" };
  const stavPulsu = (s) => s >= 80 ? "Hra žije naplno" : s >= 60 ? "Hodně aktivní" : s >= 40 ? "Stabilně aktivní" : s >= 20 ? "Klidnější období" : "Skoro ticho";
  const tridaPulsu = (s) => s >= 60 ? "p-hi" : s >= 30 ? "p-mid" : "p-lo";
  function hodnotaPulsu(s) {
    const v = s.hodnota;
    if (s.klic === "hraci") return `${num(v)} hráčů právě teď (celý svět)`;
    if (s.klic === "scena") return `${num(v)} h sledování za 7 dní`;
    if (s.klic === "trend") return `${v > 0 ? "+" : ""}${v} % proti předchozímu týdnu`;
    if (s.klic === "aktualizace") return v.dni == null ? "za 90 dní žádná" : `poslední před ${pl(v.dni, "dnem", "dny", "dny")} · ${pl(v.pocet, "aktualizace", "aktualizace", "aktualizací")} za 90 dní`;
    if (s.klic === "cena") return v === "zdarma" ? "hra je zdarma" : v ? `sleva −${Number(v) || 0} %` : "bez slevy";
    return "";
  }
  function pulsBlok(p, kratce = false) {
    if (!p) return "";
    if (p.skore == null) return kratce ? `<span class="dim">málo dat</span>` : `<section class="puls-blok puls-malo"><div><h2>Herní pulsometr</h2>
      <p class="dim">Na výpočet zatím nemáme dost změřených údajů (potřebujeme aspoň tři, mezi nimi hráče na Steamu nebo českou scénu). <a href="/o-webu#pulsometr">Jak počítáme</a></p></div></section>`;
    if (kratce) return `<span class="puls-mini ${tridaPulsu(p.skore)}"><b>${p.skore}</b>/100</span>`;
    return `<section class="puls-blok" aria-label="Herní pulsometr">
      <div class="puls-cislo ${tridaPulsu(p.skore)}"><b>${p.skore}</b><span>/100</span></div>
      <div class="puls-hlava"><h2>Herní pulsometr</h2><p class="puls-stav">${stavPulsu(p.skore)}</p>
        <p class="dim">Měří, jak živá je hra právě teď – ne jak je dobrá.</p></div>
      <ul class="puls-slozky">${p.slozky.map((s) => `<li><span class="ps-n">${PULS_NAZVY[s.klic] || s.klic} <small class="dim">váha ${s.vaha} %</small></span>
        <span class="bar"><i data-w="${Number(s.skore) || 0}"></i></span><b>${Number(s.skore) || 0}</b>
        <small class="ps-h">${esc(hodnotaPulsu(s))} ${tecka(s.druh, s.zdroj)}</small></li>`).join("")}</ul>
      <p class="source-note">Zdroje: Steam, Twitch, Kick a naše měření. ${legendaZdroju(["oficialni", "mereno"])}</p>
      ${p.chybi?.length ? `<p class="dim puls-chybi">Nepočítáno, protože to pro tuhle hru nemáme: ${p.chybi.map((k) => PULS_NAZVY[k] || k).join(", ")}. Váhy ostatních ukazatelů se poměrně navýšily.</p>` : ""}
      <details class="puls-jak"><summary>Jak pulsometr počítáme</summary>
        <ul><li><b>Hráči na Steamu (30 %)</b> – kolik lidí hraje právě teď, podle oficiálního rozhraní Steamu. Škála je logaritmická: 1 000 hráčů ≈ 50 bodů, milion hráčů = 100 bodů.</li>
        <li><b>Česká scéna (25 %)</b> – hodiny sledování na českých streamech (Twitch a Kick) za posledních 7 celých dní, v poměru k nejsledovanější hře týdne.</li>
        <li><b>Trend na streamech (15 %)</b> – změna sledovanosti proti předchozímu týdnu. 50 bodů = beze změny, 100 = dvojnásobek a víc, 0 = pokles o polovinu a víc. Jen když měříme aspoň 14 dní a hru někdo sledoval.</li>
        <li><b>Aktualizace (20 %)</b> – jak dávno vyšla poslední aktualizace podle oficiálních oznámení na Steamu. Dnes = 100 bodů, před 90 a více dny = 0. Jen u her, jejichž oznámení sledujeme.</li>
        <li><b>Cena teď (10 %)</b> – sleva v obchodě Steam (sleva 80 % a víc = 100 bodů, hra zdarma = 100).</li></ul>
        <p class="dim">Čísla nikdo neupravuje ručně a AI do nich nezasahuje. Pulsometr neříká, jestli je hra dobrá – jen jak moc se kolem ní teď něco děje.</p></details>
    </section>`;
  }

  // ---------- Cenový radar (text) ----------
  function cenovyText(r, st) {
    if (!r?.verdikt || r.verdikt.druh === "zdarma") return "";
    const od = datumKr(r.od), m = st?.mena || "CZK";
    const t = {
      malo: `Cenu sledujeme teprve ${pl(r.dni, "den", "dny", "dní")} (od ${od}) – na radu je zatím brzy.`,
      nejnizsi: `Teď je nejlevnější od ${od}, kdy cenu sledujeme.`,
      sleva: `Sleva −${Number(st?.sleva) || 0} %. Od ${od} byla nejníž za ${cena(r.min, m)}${r.min_den ? ` (${datumKr(r.min_den)})` : ""}.`,
      pockat: `Za ${dobaMereni(r.dni)} měření byla ve slevě ${r.slevovych_obdobi}×${r.obvykla_sleva ? `, obvykle −${r.obvykla_sleva} %` : ""}${r.posledni_sleva ? `, naposledy ${datumKr(r.posledni_sleva)}` : ""}. Pokud nespěcháš, může se vyplatit počkat.`,
      bez: `Za ${dobaMereni(r.dni)} měření (od ${od}) nebyla ve slevě ani jednou.`,
    }[r.verdikt.druh];
    return t ? `<div class="cenovy-radar cr-${esc(r.verdikt.druh)}"><b>Cenový radar</b><span>${esc(t)}</span>
      <small class="dim">Není to předpověď, jen to, co jsme naměřili. ${puvod("mereno", "Steam")}</small></div>` : "";
  }

  // ---------- Nákupní poradce (pevná pravidla nad naměřenými cenami) ----------
  const PORADCE = { koupit: ["Koupit teď", "pc-koupit"], dobra: ["Dobrá cena", "pc-dobra"], pockat: ["Spíš počkat", "pc-pockat"], nevime: ["Zatím nevíme", "pc-nevime"] };
  function poradceText(p, m) {
    return (p?.duvody || []).map((d) => ({
      malo: `Cenu měříme teprve ${pl(d.dni, "den", "dny", "dní")} – na radu je brzy.`,
      nafouknuta: `Pozor: „původní“ cena ${cena(d.puvodni, m)} je vyšší, než jakou jsme mimo slevy obvykle měřili (${cena(d.bezna, m)}). Skutečná sleva je asi −${d.skutecna ?? 0} %.`,
      nejnizsi: `Nejnižší cena od ${datumKr(d.od)}, kdy cenu měříme.`,
      blizko: `Jen kousek nad naměřeným minimem ${cena(d.min, m)}${d.min_den ? ` (${datumKr(d.min_den)})` : ""}.`,
      bylo_levneji: `Už byla levněji: ${cena(d.min, m)}${d.min_den ? ` (${datumKr(d.min_den)})` : ""}.`,
      pod_prumerem: `Pod průměrnou cenou za 90 dní (${cena(d.prumer90, m)}).`,
      slevy: `Teď bez slevy. Za dobu měření byla ve slevě ${d.pocet}×${d.obvykla ? `, obvykle −${d.obvykla} %` : ""}${d.posledni ? `, naposledy ${datumKr(d.posledni)}` : ""}; nejníž ${cena(d.nejnizsi, m)}.`,
      bez_slev: `Za ${dobaMereni(d.dni)} měření nebyla ve slevě – kdy bude, nevíme.`,
    }[d.k])).filter(Boolean);
  }
  function poradceBlok(r, st) {
    const p = r?.poradce;
    if (!p || !PORADCE[p.druh]) return "";
    const m = st?.mena || "CZK";
    const [nadpis, tr] = PORADCE[p.druh];
    const cisla = [p.prumer30 != null && ["průměr 30 dní", cena(p.prumer30, m)], p.prumer90 != null && ["průměr 90 dní", cena(p.prumer90, m)],
      p.bezna != null && ["běžná cena bez slevy", cena(p.bezna, m)], p.skutecna_sleva != null && ["skutečná sleva", `−${p.skutecna_sleva} %`]].filter(Boolean);
    return `<div class="poradce ${tr}"><div class="poradce-h"><span>Nákupní poradce</span><b>${esc(nadpis)}</b></div>
      <ul>${poradceText(p, m).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      ${cisla.length ? `<dl class="poradce-c">${cisla.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
      <small class="dim">Doporučení z cen, které jsme naměřili na Steamu – ne předpověď. ${puvod("mereno", "Steam")}</small></div>`;
  }

  // ---------- Ceny v dalších obchodech (IsThereAnyDeal / CheapShark) ----------
  // Druhý nezávislý zdroj cen: obchody mimo Steam (GOG, Humble, Fanatical…) a ověření slevy ze Steamu.
  // IsThereAnyDeal = ceny pro Česko. CheapShark (záloha bez klíče) zná jen ceny pro USA – proto u něj ceny neukazujeme, jen obchod a slevu.
  const csMisto = (steamId, sleva) => steamId ? `<div class="cs-ceny" data-cs-steam="${esc(steamId)}" data-sleva="${Number(sleva) || 0}"></div>` : "";
  const csBezCen = (zeme) => zeme === "US";
  const csZdrojOdkaz = (z) => z === "IsThereAnyDeal" ? `<a href="https://isthereanydeal.com" target="_blank" rel="noopener noreferrer">IsThereAnyDeal</a>`
    : `<a href="https://www.cheapshark.com" target="_blank" rel="noopener noreferrer">CheapShark</a>`;
  async function doplnCenyObchodu(root) {
    const el = root.querySelector("[data-cs-steam]");
    if (!el) return;
    let d;
    try { d = await nacti(`ceny-obchodu/${enc(el.dataset.csSteam)}`); } catch { return el.remove(); }
    if (!el.isConnected || !d?.obchody?.length) return el.remove();
    const bezCen = csBezCen(d.zeme), sid = d.steam_shop || "1";
    const steam = d.obchody.find((o) => o.obchod_id === sid), nase = Number(el.dataset.sleva) || 0;
    // Bez cen má smysl ukázat jen obchody, kde je hra ve slevě.
    const ostatni = d.obchody.filter((o) => o.obchod_id !== sid && (!bezCen || o.sleva > 0)).slice(0, 6);
    let overeni = "";
    if (steam && nase > 0) overeni = Math.abs(steam.sleva - nase) <= 1
      ? `<p class="cs-over">✓ Sleva −${nase} % na Steamu ověřena druhým zdrojem (${esc(d.zdroj)})</p>`
      : bezCen ? `<p class="cs-jinak dim">CheapShark uvádí na americkém Steamu slevu −${Number(steam.sleva) || 0} %. Slevy se mezi zeměmi můžou lišit – platí cena u nás na Steamu.</p>` : "";
    if (!ostatni.length && !overeni) return el.remove();
    el.innerHTML = `${ostatni.length ? `<div class="section-title">${bezCen ? "Ve slevě i v dalších obchodech" : "Ceny v dalších obchodech"}</div>
      <div class="cs-list">${ostatni.map((o) => `<a class="cs-r" href="${esc(bezpecnaUrl(o.url))}" target="_blank" rel="noopener noreferrer"><b>${esc(o.obchod)}</b>
        <span>${o.sleva > 0 ? `<em>−${Number(o.sleva) || 0} %</em> ` : ""}${bezCen ? "" : `<strong>${esc(cena(o.cena, o.mena || d.mena))}</strong>`}</span></a>`).join("")}</div>` : ""}
      ${overeni}
      <p class="source-note">${bezCen
        ? `Obchody a slevy podle ${csZdrojOdkaz(d.zdroj)}. Ceny neukazujeme – tento zdroj zná jen ceny pro USA. Platí cena v obchodě.`
        : `Ceny pro Česko podle ${csZdrojOdkaz(d.zdroj)}${d.nejlevneji_kdy?.cena != null ? `, historicky nejníž: ${esc(cena(d.nejlevneji_kdy.cena, d.mena))}` : ""}. Platí cena v obchodě.`} ${tecka("oficialni", d.zdroj)}</p>`;
  }
  // Řádek „slevy napříč obchody“ (Domů a Slevy). ✓ = stejnou slevu na Steamu naměřil i Herní puls.
  function radekCs(h, steamSlevy, bezCen) {
    const steamovy = h.obchod_id === "1" || h.obchod_id === "61";
    const nase = steamovy ? (h.steam_id && steamSlevy.get(h.steam_id)) ?? steamSlevy.get("n:" + normNazev(h.nazev)) : null;
    const over = nase != null && Math.abs(nase - h.sleva) <= 1;
    return `<a class="srow cs-row" href="${esc(bezpecnaUrl(h.url))}" target="_blank" rel="noopener noreferrer">
      ${https(h.obrazek) ? `<img class="cs-obr" src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
      <div class="info"><h3>${esc(h.nazev)}</h3><p class="dim">${esc(h.obchod)}${h.nejniz ? ` · historicky nejníž` : ""}${over ? ` · <span class="cs-ok">✓ ověřeno ve 2 zdrojích</span>` : ""}</p></div>
      <div class="num"><b>−${Number(h.sleva) || 0} %</b>${bezCen ? "" : esc(cena(h.cena, h.mena))}</div></a>`;
  }
  const mapaSlevSteam = (k) => new Map((k.steam_slevy || []).flatMap((h) => [[String(h.id), Number(h.sleva) || 0], ["n:" + normNazev(h.nazev), Number(h.sleva) || 0]]));
  const csInfo = (k) => k.cs_zdroj?.[0] || { zdroj: "CheapShark", zeme: "US" };

  // ---------- Historie hráčů a achievementy (2026-12-04) ----------
  const proc = (x) => `${(Math.round((Number(x) || 0) * 10) / 10).toLocaleString(LOC)} %`;
  function blokHracu(h) {
    if (!h || !(h.dny || []).length) return "";
    const dni = h.dny.length;
    return `<div class="section-title">Kolik lidí hru hraje</div>
      <div class="rep-dlazdice"><div><b>${esc(num(h.ted))}</b><span>hráčů při posledním měření (${esc(datumCasCz(h.naposledy))})</span></div>
        <div><b>${esc(num(h.rekord.hraci))}</b><span>nejvíc najednou od ${esc(datumKr(h.od))}</span></div></div>
      <div class="graf" id="graf-hraci"></div>
      <p class="source-note">${dni >= 2 ? `Nejvíc hráčů najednou v každém dni` : `Počet hráčů po hodinách`} – celý svět, jen Steam. Měříme každou hodinu, dokud je hra
        mezi 100 nejhranějšími na Steamu (od ${esc(datumKr(h.od))}, nejvýš 90 dní). ${puvod("mereno", "Steam")}</p>`;
  }
  function kresliHrace(h) {
    const el = document.getElementById("graf-hraci");
    if (!el || !h) return;
    const body = h.dny.length >= 2
      ? h.dny.map((x) => ({ v: x.max, d: new Date(x.den + "T12:00:00").toLocaleDateString(LOC, { day: "numeric", month: "numeric" }) }))
      : (h.hodiny || []).map((x) => ({ v: x.v, d: new Date(x.t).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }) }));
    if (body.length >= 2) graf(el, body, "Vývoj počtu hráčů na Steamu"); else el.remove();
  }
  function blokAchievementu(a) {
    if (!a || !a.celkem) return "";
    const PASMA = ["velmi vzácné (pod 1 %)", "vzácné (1–10 %)", "běžné (10–50 %)", "velmi běžné (50 % a víc)"];
    const maxP = Math.max(1, ...(a.pasma || []));
    const polozka = (x) => `<li>${https(x.ikona) ? `<img src="${esc(x.ikona)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
      <div><b>${esc(x.nazev)}</b>${x.popis ? `<span>${esc(x.popis)}</span>` : ""}</div><em>${esc(proc(x.procento))}</em></li>`;
    return `<div class="section-title">${a.dohrani ? "Kolik lidí hru dohrálo" : "Achievementy"}</div>
      ${a.dohrani ? `<div class="ach-dohrani"><b>${esc(proc(a.dohrani.procento))}</b><p>hráčů na Steamu má achievement za dokončení hry
        <strong>„${esc(a.dohrani.nazev)}“</strong>${a.dohrani.popis ? ` <span class="dim">(${esc(a.dohrani.popis)})</span>` : ""}</p></div>` : ""}
      <div class="rep-dlazdice"><div><b>${esc(num(a.celkem))}</b><span>achievementů ve hře</span></div>
        <div><b>${esc(proc(a.prumer))}</b><span>hráčů má v průměru každý achievement</span></div>
        ${a.nejvzacnejsi?.[0] ? `<div><b>${esc(proc(a.nejvzacnejsi[0].procento))}</b><span>má ten nejvzácnější</span></div>` : ""}</div>
      ${(a.pasma || []).length === 4 ? `<ul class="ach-pasma">${a.pasma.map((n, i) => `<li><span>${PASMA[i]}</span><i data-w="${Math.round((n / maxP) * 100)}"></i><b>${esc(num(n))}</b></li>`).join("")}</ul>` : ""}
      ${a.nazvy && a.nejvzacnejsi?.length ? `<div class="ach-sloupce"><div><h4>Nejvzácnější</h4><ul class="ach-list">${a.nejvzacnejsi.map(polozka).join("")}</ul></div>
        <div><h4>Nejčastější</h4><ul class="ach-list">${(a.nejcastejsi || []).map(polozka).join("")}</ul></div></div>` : ""}
      <p class="source-note">Procenta jsou z oficiální statistiky Steamu (hráči hry na Steamu, celý svět).${a.dohrani ? " Achievement za dokončení vybíráme jen tehdy, když to výslovně říká jeho popis na Steamu." : ""} ${puvod("oficialni", "Steam")}</p>`;
  }
  function kresliAchievementy() {
    app.querySelectorAll(".ach-pasma i[data-w]").forEach((el) => { el.style.width = `${Math.max(2, Number(el.dataset.w) || 0)}%`; });
  }

  // ---------- Lehká herní DNA ----------
  const hodinyHrani = (s) => { const h = s / 3600; return h < 2 ? (Math.round(h * 10) / 10).toLocaleString(LOC) : String(Math.round(h)); };
  function dnaBlok(dna) {
    if (!dna) return "";
    const ig = dna.igdb, stm = dna.steam, radky = [];
    const cipy = (list) => list.map((x) => `<span class="dna-c">${esc(x)}</span>`).join("");
    if (ig?.pohled?.length) radky.push(["Jak se hraje", cipy(ig.pohled), tecka("databaze", "IGDB")]);
    const skym = [];
    if (stm?.sam) skym.push("Pro jednoho");
    if (stm?.koop) skym.push("Kooperace");
    if (stm?.online) skym.push("Online proti ostatním");
    const h = ig?.hraci, igSkym = [];
    if (h?.online_koop_max) igSkym.push(`online kooperace až ${h.online_koop_max} hráčů`);
    else if (h?.online_koop) igSkym.push("online kooperace");
    if (h?.offline_koop_max) igSkym.push(`na jednom zařízení až ${h.offline_koop_max} hráčů`);
    if (h?.splitscreen) igSkym.push("rozdělená obrazovka");
    if (h?.online_max) igSkym.push(`online až ${h.online_max} hráčů`);
    if (skym.length) radky.push(["S kým", cipy(skym), tecka("oficialni", "Steam")]);
    if (igSkym.length) radky.push(["Kolik hráčů", cipy(igSkym), tecka("databaze", "IGDB")]);
    if (stm?.zanry?.length) radky.push(["Žánr", cipy(stm.zanry), tecka("oficialni", "Steam")]);
    if (ig?.temata?.length) radky.push(["Témata", cipy(ig.temata), tecka("databaze", "IGDB")]);
    if (ig?.delka?.bezne || ig?.delka?.vse) radky.push(["Délka hraní", `${ig.delka.bezne ? `hlavní příběh ≈ ${hodinyHrani(ig.delka.bezne)} h` : ""}${ig.delka.bezne && ig.delka.vse ? " · " : ""}${ig.delka.vse ? `všechno ≈ ${hodinyHrani(ig.delka.vse)} h` : ""}
      <small class="dim">(podle ${pl(Number(ig.delka.hlasu) || 0, "hráče", "hráčů", "hráčů")})</small>`, tecka("databaze", "IGDB")]);
    if (dna.aktivita) radky.push(["Aktivita vývojářů", dna.aktivita.dni == null ? "za 90 dní žádná aktualizace" : `${pl(dna.aktivita.pocet90, "aktualizace", "aktualizace", "aktualizací")} za 90 dní, poslední před ${pl(dna.aktivita.dni, "dnem", "dny", "dny")}`, tecka("mereno", "Steam")]);
    if (!radky.length) return "";
    return `<div class="section-title">Herní DNA</div>
      <dl class="dna">${radky.map(([k, v, p]) => `<div><dt>${k}</dt><dd>${v}<span class="dna-p">${p}</span></dd></div>`).join("")}</dl>
      <p class="source-note">Herní DNA skládáme jen ze skutečných údajů Steamu, databáze IGDB a z našeho měření. Co v nich není, si nevymýšlíme. ${legendaZdroju(["oficialni", "databaze", "mereno"])}</p>`;
  }
  // Série: na první pohled posledních 12 dílů (a tahle hra), celá série v rozbalovacím seznamu. Díly vedou na profil v databázi.
  function serieSeznam(serie) {
    if (!serie?.hry?.length || serie.hry.length < 2) return "";
    const pol = (x) => `<li class="${x.tato ? "tato" : ""}"><span>${x.rok || "?"}</span>${!x.tato && x.slug ? `<a href="/databaze/${esc(x.slug)}"><b>${esc(x.nazev)}</b></a>` : `<b>${esc(x.nazev)}</b>`}${x.typ ? `<small class="dim">${esc(x.typ)}</small>` : ""}${x.tato ? `<em>tato hra</em>` : ""}</li>`;
    const vse = serie.hry, kratce = vse.length > 14;
    return `<div class="section-title">Série: ${esc(serie.nazev)} <span class="dim">(${pl(vse.length, "hra", "hry", "her")})</span></div>
      ${kratce ? `<ol class="serie">${vse.slice(-12).map(pol).join("")}</ol>
        <details class="serie-cela"><summary>Zobrazit celou sérii (${pl(vse.length, "hra", "hry", "her")})</summary><ol class="serie">${vse.map(pol).join("")}</ol></details>`
      : `<ol class="serie">${vse.map(pol).join("")}</ol>`}`;
  }
  function serieBlok(ig) {
    if (!ig || (!ig.serie?.hry?.length && !ig.dlc?.length)) return "";
    return `${serieSeznam(ig.serie)}
      ${ig.dlc?.length ? `<div class="section-title">DLC a rozšíření${ig.dlc_celkem > ig.dlc.length ? ` <span class="dim">(${ig.dlc.length} z ${ig.dlc_celkem})</span>` : ""}</div>
        <ul class="dlc">${ig.dlc.map((x) => `<li><b>${esc(x.nazev)}</b><span class="dim">${x.druh === "rozsireni" ? "rozšíření" : "DLC"}${x.rok ? ` · ${x.rok}` : ""}</span></li>`).join("")}</ul>` : ""}
      <p class="source-note">${puvod("databaze", "IGDB")} ${ig.slug ? `<a href="/databaze/${esc(ig.slug)}">Celý profil hry v databázi</a> · ` : ""}${ig.url ? `<a href="${esc(bezpecnaUrl(ig.url))}" target="_blank" rel="noopener noreferrer">Hra na IGDB</a>` : ""}</p>`;
  }

  // ---------- Galerie hry (oficiální screenshoty a trailery ze Steamu) ----------
  function polozkyGalerie(st) {
    const vid = (st?.videa || []).filter((v) => https(v.nahled) && (https(v.mp4) || https(v.hls))).map((v) => ({ typ: "video", nahled: v.nahled, mp4: https(v.mp4), hls: https(v.hls), nazev: v.nazev || "" }));
    const obr = (st?.screenshoty || []).filter((x) => https(x.male) && https(x.velke)).map((x) => ({ typ: "obr", nahled: x.male, velke: x.velke }));
    return [...vid, ...obr];
  }
  function galerieHry(st, zdroj = "steam") {
    const p = polozkyGalerie(st);
    if (!p.length) return "";
    return `<div class="section-title">Obrázky a trailery</div>
      <div class="galerie" data-galerie>${p.map((x, i) => `<button type="button" class="gal-p${x.typ === "video" ? " gal-video" : ""}" data-i="${i}" aria-label="${x.typ === "video" ? "Přehrát trailer" : `Zvětšit obrázek ${i + 1}`}">
        <img src="${esc(x.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">${x.typ === "video" ? `<span class="gal-play" aria-hidden="true"></span>` : ""}</button>`).join("")}</div>
      <p class="source-note">${zdroj === "igdb" ? `Obrázky z databáze IGDB. ${puvod("databaze", "IGDB")}` : `Oficiální obrázky a trailery ze stránky hry na Steamu. ${puvod("oficialni", "Steam")}`}</p>`;
  }
  // Prohlížeč přes celou obrazovku: šipky, Esc, posun prstem. Trailer se načte až po otevření.
  function pripojGalerii(root, st) {
    const el = root.querySelector("[data-galerie]");
    if (!el) return;
    const p = polozkyGalerie(st);
    el.addEventListener("click", (e) => { const b = e.target.closest(".gal-p"); if (b) otevriProhlizec(p, +b.dataset.i, b, st?.url); });
  }
  function otevriProhlizec(p, start, puvodni, steamUrl) {
    let i = start;
    const box = document.createElement("div");
    box.className = "prohlizec"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Obrázky a trailery");
    box.innerHTML = `<div class="pr-obsah"></div>
      <button type="button" class="pr-zavrit" aria-label="Zavřít">✕</button>
      ${p.length > 1 ? `<button type="button" class="pr-sip pr-pred" aria-label="Předchozí">‹</button><button type="button" class="pr-sip pr-dal" aria-label="Další">›</button>` : ""}
      <span class="pr-pocet" aria-live="polite"></span>`;
    const obsah = box.querySelector(".pr-obsah"), pocet = box.querySelector(".pr-pocet");
    const ukaz = () => {
      const x = p[i];
      obsah.textContent = "";
      if (x.typ === "video") {
        const v = document.createElement("video");
        v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = "metadata"; v.poster = x.nahled;
        for (const [src, typ] of [[x.mp4, "video/mp4"], [x.hls, "application/vnd.apple.mpegurl"]]) {
          if (!src) continue;
          const s = document.createElement("source"); s.src = src; s.type = typ; v.appendChild(s);
        }
        // Prohlížeč video neumí přehrát (např. HLS v Chromu na počítači) → odkaz na trailer na Steamu.
        const nejde = () => { obsah.innerHTML = `<div class="pr-nejde"><img src="${esc(x.nahled)}" alt="" referrerpolicy="no-referrer"><p>Tenhle trailer tvůj prohlížeč neumí přehrát přímo.</p>
          ${steamUrl ? `<a class="btn-sek" href="${esc(bezpecnaUrl(steamUrl))}" target="_blank" rel="noopener noreferrer">Přehrát na Steamu</a>` : ""}</div>`; };
        const zdroje = [...v.querySelectorAll("source")];
        if (!zdroje.some((s) => v.canPlayType(s.type))) { nejde(); }
        else { zdroje[zdroje.length - 1].addEventListener("error", nejde); obsah.appendChild(v); }
      } else {
        const img = document.createElement("img");
        img.src = x.velke; img.alt = `Obrázek ${i + 1} z ${p.length}`; img.referrerPolicy = "no-referrer";
        obsah.appendChild(img);
      }
      pocet.textContent = `${i + 1} / ${p.length}`;
    };
    const posun = (d) => { i = (i + d + p.length) % p.length; ukaz(); };
    const zavri = () => {
      box.remove(); document.documentElement.classList.remove("bez-posunu");
      removeEventListener("keydown", klav); removeEventListener("popstate", zavri);
      puvodni?.focus?.();
    };
    const klav = (e) => {
      if (e.key === "Escape") zavri();
      else if (e.key === "ArrowLeft") posun(-1);
      else if (e.key === "ArrowRight") posun(1);
    };
    box.querySelector(".pr-zavrit").onclick = zavri;
    box.querySelector(".pr-pred")?.addEventListener("click", () => posun(-1));
    box.querySelector(".pr-dal")?.addEventListener("click", () => posun(1));
    box.addEventListener("click", (e) => { if (e.target === box || e.target === obsah) zavri(); });
    let x0 = null;
    box.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50 && p.length > 1) posun(dx < 0 ? 1 : -1); });
    addEventListener("keydown", klav); addEventListener("popstate", zavri);
    document.documentElement.classList.add("bez-posunu");
    document.body.appendChild(box);
    ukaz();
    box.querySelector(".pr-zavrit").focus();
  }

  // ---------- Databáze her (IGDB) ----------
  const dbOdkaz = (igdbUrl) => { const m = /igdb\.com\/games\/([a-z0-9-]{1,100})/.exec(String(igdbUrl || "")); return m ? `/databaze/${m[1]}` : ""; };
  const obalHry = (h, cip = "") => `<a class="obal" href="/databaze/${esc(h.slug)}">
      ${https(h.obal) ? `<img src="${esc(h.obal)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="obal-bez">${esc((h.nazev || "?")[0])}</span>`}
      ${cip ? `<span class="obal-cip">${esc(cip)}</span>` : ""}<b>${esc(h.nazev)}</b><small>${h.rok ? esc(String(h.rok)) : ""}${h.platformy?.length ? `${h.rok ? " · " : ""}${esc(h.platformy.slice(0, 3).join(", "))}` : ""}</small></a>`;
  // Chytré hledání: věta česky nebo filtry. Stejné názvy parametrů jako /api/databaze.
  const FILTRY_DB = ["dotaz", "platforma", "zanr", "rezim", "tema", "od", "do", "hodnoceni", "cz", "cena"];
  let nabidkaFiltru = null;
  function formFiltry(p, nab) {
    const vyber = (k, list, prazdne) => `<label><span>${prazdne}</span><select name="${k}"><option value="">${"Jakékoliv"}</option>${(list || []).map((x) =>
      `<option value="${esc(String(x.id))}"${p.get(k) === String(x.id) ? " selected" : ""}>${esc(x.nazev)}</option>`).join("")}</select></label>`;
    const vybrano = FILTRY_DB.slice(1).some((k) => p.get(k));
    return `<form class="db-chytre" id="f-chytre" role="search">
      <label class="db-veta"><span>Chytré hledání – napiš, co hledáš</span>
        <input name="dotaz" type="search" maxlength="160" autocomplete="off" value="${esc(p.get("dotaz") || "")}" placeholder="Např. kooperační horor na PS5 s češtinou do 500 Kč"></label>
      <details class="db-filtry"${vybrano ? " open" : ""}><summary>Filtry</summary><div class="db-filtry-mriz">
        ${vyber("platforma", nab?.platformy, "Platforma")}${vyber("zanr", nab?.zanry, "Žánr")}${vyber("rezim", nab?.rezimy, "Režim")}${vyber("tema", nab?.temata, "Téma")}
        <label><span>Vyšlo od roku</span><input name="od" type="number" min="1970" max="2100" inputmode="numeric" value="${esc(p.get("od") || "")}"></label>
        <label><span>Vyšlo do roku</span><input name="do" type="number" min="1970" max="2100" inputmode="numeric" value="${esc(p.get("do") || "")}"></label>
        <label><span>Hodnocení aspoň</span><select name="hodnoceni"><option value="">Jakékoliv</option>${[60, 70, 80, 90].map((x) => `<option value="${x}"${p.get("hodnoceni") === String(x) ? " selected" : ""}>${x}/100</option>`).join("")}</select></label>
        <label><span>Čeština</span><select name="cz"><option value="">Nezáleží</option><option value="1"${p.get("cz") === "1" ? " selected" : ""}>Aspoň české texty</option><option value="2"${p.get("cz") === "2" ? " selected" : ""}>Český dabing</option></select></label>
        <label><span>Cena na Steamu do (Kč)</span><input name="cena" type="number" min="0" max="10000" inputmode="numeric" value="${esc(p.get("cena") || "")}" placeholder="0 = zdarma"></label>
      </div></details>
      <div class="db-chytre-akce"><button type="submit">Najít hry</button>${vybrano || p.get("dotaz") ? `<a class="btn-sek" href="/databaze">Zrušit filtry</a>` : ""}</div>
    </form>`;
  }
  function pripojFiltry() {
    const f = document.getElementById("f-chytre");
    if (!f) return;
    f.onsubmit = (e) => {
      e.preventDefault();
      const p = new URLSearchParams();
      for (const [k, v] of new FormData(f)) if (String(v).trim() !== "") p.set(k, String(v).trim());
      jdi(p.toString() ? `/databaze?${p}` : "/databaze");
    };
  }
  async function strankaDatabaze() {
    const sp = new URLSearchParams(location.search);
    if (FILTRY_DB.some((k) => sp.get(k))) return strankaDatabazeFiltry(sp);
    const q = (new URLSearchParams(location.search).get("q") || "").trim().slice(0, 60);
    nastavTitulek(q ? `Hledání „${q}“ – databáze her` : "Databáze her – popis česky, platformy, data vydání");
    const hlava = hubHry("databaze", "Databáze her", "Přes 300 tisíc her od klasik po novinky – i hry jen pro konzole. Popis česky, platformy a data vydání, obrázky, hodnocení, série a podobné hry.");
    const form = `<form class="hledat-hru db-hledat" role="search" id="f-db"><input id="q-db" type="search" placeholder="Najdi hru – třeba Zelda, Mafia, Witcher…" autocomplete="off" maxlength="60" aria-label="Název hry" value="${esc(q)}"><button type="submit">Hledat</button></form>`;
    app.innerHTML = `${hlava}${form}${kostra(6, "banner")}`;
    const pripoj = () => {
      const f = document.getElementById("f-db");
      if (f) f.onsubmit = (e) => { e.preventDefault(); const v = document.getElementById("q-db").value.trim(); jdi(v.length >= 2 ? `/databaze?q=${enc(v)}` : "/databaze"); };
    };
    pripoj();
    let d;
    try { d = await nacti(q ? `databaze?q=${enc(q)}` : "databaze"); } catch { app.innerHTML = `${hlava}${form}<p class="empty">Databáze je teď nedostupná, zkus to za chvíli.</p>`; pripoj(); return; }
    if (!location.pathname.startsWith("/databaze")) return;
    app.innerHTML = `${hlava}${form}
      ${q ? `<div class="section-title">Výsledky pro „${esc(q)}“</div>
        ${d.hry.length ? `<div class="police police-mriz db-mriz">${d.hry.map((h) => obalHry(h)).join("")}</div>` : `<p class="empty">Nic jsme nenašli. Zkus anglický nebo původní název hry.</p>`}`
      : `<div class="section-title">Populární hry</div>
        ${d.hry.length ? `<div class="police police-mriz db-mriz">${d.hry.slice(0, 48).map((h, i) => obalHry(h, i < 10 ? `#${i + 1}` : "")).join("")}</div>` : `<p class="dim">Seznam populárních her se připravuje (obnovuje se jednou denně).</p>`}`}
      <p class="source-note">Údaje o hrách jsou z databáze IGDB, kterou doplňuje komunita a vydavatelé. ${puvod("databaze", "IGDB")} Popularita podle návštěvnosti IGDB.</p>`;
    pripoj();
    // Chytré hledání pod běžným hledáním (seznamy filtrů se načtou z IGDB jednou za týden).
    const fe = document.getElementById("f-db");
    if (fe) {
      fe.insertAdjacentHTML("afterend", `<div id="db-chytre-misto">${formFiltry(sp, nabidkaFiltru)}</div>`);
      pripojFiltry();
      if (!nabidkaFiltru) nacti("databaze-filtry").then((n) => { nabidkaFiltru = n; const m = document.getElementById("db-chytre-misto");
        if (m && !m.contains(document.activeElement)) { m.innerHTML = formFiltry(sp, n); pripojFiltry(); } }).catch(() => {});
    }
    if (!q) document.getElementById("q-db")?.focus({ preventScroll: true });
  }

  async function strankaDatabazeFiltry(sp) {
    nastavTitulek("Chytré hledání – databáze her");
    const hlava = hubHry("databaze", "Databáze her", "Najdi hru podle platformy, žánru, režimu, roku, hodnocení, češtiny nebo ceny – nebo to napiš jednou větou.");
    if (!nabidkaFiltru) nabidkaFiltru = await nacti("databaze-filtry").catch(() => null);
    app.innerHTML = `${hlava}${formFiltry(sp, nabidkaFiltru)}${kostra(6, "banner")}`;
    pripojFiltry();
    const p = new URLSearchParams();
    for (const k of FILTRY_DB) if (sp.get(k)) p.set(k, sp.get(k).slice(0, 160));
    let d;
    try { d = await nacti(`databaze?${p}`); } catch { app.innerHTML = `${hlava}${formFiltry(sp, nabidkaFiltru)}<p class="empty">Databáze je teď nedostupná, zkus to za chvíli.</p>`; pripojFiltry(); return; }
    if (!location.pathname.startsWith("/databaze")) return;
    const f = d.filtry || {}, nab = d.nabidka || nabidkaFiltru || {};
    const jm = (list, id) => (list || []).find((x) => x.id === id)?.nazev;
    const rozumim = [f.platforma && jm(nab.platformy, f.platforma), f.zanr && jm(nab.zanry, f.zanr), f.rezim && jm(nab.rezimy, f.rezim), f.tema && jm(nab.temata, f.tema),
      f.od && f.do && f.od === f.do ? `rok ${f.od}` : [f.od && `od ${f.od}`, f.do && `do ${f.do}`].filter(Boolean).join(" "), f.hodnoceni && `hodnocení ${f.hodnoceni}+`,
      f.cz === 2 ? "český dabing" : f.cz === 1 ? "čeština" : "", f.cena === 0 ? "zdarma" : f.cena != null ? `do ${f.cena} Kč` : "", f.q && `název „${f.q}“`].filter(Boolean);
    app.innerHTML = `${hlava}${formFiltry(sp, nab)}
      ${rozumim.length ? `<p class="db-rozumim"><b>Hledám:</b> ${rozumim.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</p>` : ""}
      <div class="section-title">${d.hry.length ? `Nalezeno: ${esc(pl(d.hry.length, "hra", "hry", "her"))}${d.hry.length >= 48 ? " (prvních 48)" : ""}` : "Nic jsme nenašli"}</div>
      ${d.hry.length ? `<div class="police police-mriz db-mriz">${d.hry.map((h) => `<div class="db-vysl">${obalHry(h, h.hodnoceni ? `${h.hodnoceni}/100` : "")}
          ${h.proc?.length ? `<div class="db-proc">${h.proc.map((x) => `<span>✓ ${esc(x)}</span>`).join("")}</div>` : ""}${kdoStr(h.nazev)}</div>`).join("")}</div>`
        : `<p class="empty">Zkus ubrat některý filtr${f.cz || f.cena != null ? " – čeština a cena jsou známé jen u her, které jsme propojili se Steamem" : ""}.</p>`}
      <p class="source-note">Platforma, žánr, režim, téma, rok a hodnocení podle IGDB. Čeština a cena podle Steamu – jen u her, které máme propojené se Steamem; ostatní hry tyto filtry vyřadí. Větu převádíme na filtry pevnými pravidly (ne AI) – co pravidla nepoznají, hledá se jako název hry. ${puvod("databaze", "IGDB")}</p>`;
    pripojFiltry();
  }

  async function strankaHraDatabaze(slugHry) {
    app.innerHTML = `<div class="profile hra-stranka"><div class="kostra kostra-banner"></div>${kostra(4)}</div>`;
    let d;
    try { d = await nacti(`databaze/${enc(slugHry)}`); }
    catch (e) {
      const nenalezeno = String(e.message) === "404";
      nastavTitulek(nenalezeno ? "Hra nenalezena" : "Databáze her");
      app.innerHTML = `<p class="empty">${nenalezeno ? "Hru jsme v databázi nenašli." : "Databáze her teď neodpovídá – zkus stránku obnovit za chvíli."} <a href="/databaze">Hledat v databázi her</a></p>`;
      return;
    }
    if (!location.pathname.startsWith("/databaze/")) return;
    const rok = d.vydano ? new Date(d.vydano).getFullYear() : "";
    nastavTitulek(`${d.nazev}${rok ? ` (${rok})` : ""} – popis, statistiky, streamy, ceny`);
    const en = document.documentElement.lang === "en";
    const popis = !en && d.preklad?.popis ? d.preklad.popis : d.popis_en;
    const pribeh = !en && d.preklad ? d.preklad.pribeh || "" : d.pribeh_en;
    const prelozeno = !en && !!d.preklad?.popis;
    const st = d.info?.steam || null, gog = d.info?.gog || null, ep = d.info?.epic || null, pas = d.pas || {};
    const sc = d.scena || { statistiky: { dny: [] }, zive: [], nejvic: [], klipy: [], clanky: [] };
    const stat = sc.statistiky || { dny: [] };
    const steamId = st?.id || d.steam?.id || d.steam_id || "";
    // Čeština: Steam (ověřený seznam jazyků obchodu) má přednost, jinak IGDB.
    const czSt = st?.cestina ? (st.cestina.dabing ? 2 : st.cestina.rozhrani ? 1 : 0) : d.steam?.cestina;
    const cz = czSt != null
      ? [czSt === 2 ? "✓ dabing i texty" : czSt === 1 ? "✓ texty" : "✗ bez češtiny", puvod("oficialni", "Steam")]
      : d.cestina ? [[d.cestina.dabing && "dabing", d.cestina.texty && "texty", d.cestina.titulky && !d.cestina.texty && "titulky"].filter(Boolean).join(", ") || "ano", puvod("databaze", "IGDB")] : null;
    const fakta = [
      cz && ["Čeština", `${cz[0]} ${cz[1]}`],
      d.pegi && ["Věkové hodnocení", esc(d.pegi)],
      d.vyvojari?.length && ["Vývojář", esc(d.vyvojari.join(", "))],
      d.vydavatele?.length && ["Vydavatel", esc(d.vydavatele.join(", "))],
      d.serie_jmeno && ["Série", esc(d.serie_jmeno)],
      d.delka?.bezne && ["Délka hraní", `hlavní příběh ≈ ${hodinyHrani(d.delka.bezne)} h${d.delka.vse ? ` · všechno ≈ ${hodinyHrani(d.delka.vse)} h` : ""}`],
      d.rodic && ["Patří ke hře", `<a href="/databaze/${esc(d.rodic.slug)}">${esc(d.rodic.nazev)}</a>`],
      radekProton(st), radekGamePass(d.info?.gamepass),
    ].filter(Boolean);
    // Statistiky ze všech zdrojů – jen ty, které pro hru opravdu máme.
    const dl = (hodnota, popisek, zdroj) => `<div class="db-stat"><b>${hodnota}</b><span>${popisek} ${zdroj}</span></div>`;
    const statistiky = [
      st?.hraci_ted != null && dl(esc(num(st.hraci_ted)), "hraje právě teď na Steamu (celý svět)", tecka("oficialni", "Steam")),
      d.steam_spicka && dl(esc(num(d.steam_spicka.hracu)), "denní špička hráčů na Steamu", tecka("mereno", "Steam")),
      st?.hodnoceni && dl(`${Number(st.hodnoceni.kladne) || 0} %`, `kladných recenzí na Steamu (${esc(num(st.hodnoceni.recenzi))})`, tecka("oficialni", "Steam")),
      st?.metacritic && dl(String(Number(st.metacritic)), "Metacritic", tecka("oficialni", "Steam")),
      d.kritici && dl(String(Number(d.kritici.skore) || 0), `hodnocení kritiků (${pl(Number(d.kritici.pocet) || 0, "recenze", "recenze", "recenzí")})`, tecka("databaze", "IGDB")),
      d.hraci && dl(String(Number(d.hraci.skore) || 0), `hodnocení hráčů IGDB (${esc(num(d.hraci.pocet))})`, tecka("databaze", "IGDB")),
      gog?.hodnoceni && dl(`${gog.hodnoceni.toLocaleString(LOC)} / 5`, "hodnocení na GOGu", tecka("oficialni", "GOG")),
      (stat.hodin7 || sc.zive.length) && dl(`${esc(num(stat.hodin7 || 0))} h`, "sledování na českých streamech za 7 dní", tecka("mereno", "Twitch + Kick")),
      stat.spicka7 && dl(esc(num(stat.spicka7)), "diváků ve špičce (česká scéna, 7 dní)", tecka("mereno", "Twitch + Kick")),
      pas.puls?.skore != null && dl(`${pas.puls.skore}/100`, "Herní pulsometr", tecka("mereno")),
    ].filter(Boolean);
    const obchod = (nazev, cls, url, radek, venku = true) => `<a class="obchod-r ${cls}" href="${esc(venku ? bezpecnaUrl(url) : vnitrni(url))}"${venku ? ` target="_blank" rel="noopener noreferrer"` : ""}><b>${nazev}</b><span>${radek}</span></a>`;
    const cenaTxt = (o) => o.zdarma || o.cena === 0 ? "Zdarma" : o.cena == null ? "Cena neuvedena"
      : `${o.sleva ? `<s>${esc(cena(o.puvodni, o.mena))}</s> <em>−${Number(o.sleva) || 0} %</em> ` : ""}<strong>${esc(cena(o.cena, o.mena))}</strong>`;
    const zname = new Set();
    const obchody = [
      st && (zname.add("Steam"), obchod("Steam", "ob-steam", st.url, cenaTxt(st))),
      !st && d.steam && (zname.add("Steam"), obchod("Steam", "ob-steam", `/hra/steam/${d.steam.id}`, cenaTxt(d.steam), false)),
      gog && (zname.add("GOG"), obchod("GOG", "ob-gog", gog.url, cenaTxt(gog))),
      ep && (zname.add("Epic Games Store"), obchod("Epic Games", "ob-epic", ep.url, ep.zdarma_ted ? `<strong>Zdarma</strong> ${ep.do ? esc(zbyva(ep.do)) : ""}` : `zdarma od ${esc(new Date(ep.od).toLocaleDateString(LOC))}`)),
      ...(d.obchody || []).filter((o) => !zname.has(o.nazev)).map((o) => obchod(esc(o.nazev), "", o.url, "otevřít obchod")),
    ].filter(Boolean);
    const hist = pas.ceny?.historie || [];
    const maxDen = Math.max(1, ...stat.dny.map((x) => x.hodin));
    const galerieSteam = st && ((st.screenshoty || []).length || (st.videa || []).length);
    const pozadi = https(st?.pozadi) || https(d.pozadi);
    const chipy = (l) => l.map((x) => `<span class="dna-c">${esc(x)}</span>`).join("");
    const dnaIgdb = [["Žánr", d.zanry], ["Témata", d.temata], ["Herní režimy", d.rezimy], ["Pohled", d.pohled]].filter(([, l]) => l?.length);
    const divaku = sc.zive.reduce((a, x) => a + (x.divaci || 0), 0);
    app.innerHTML = `${pozadi ? `<div class="hra-pozadi" aria-hidden="true"><img src="${esc(pozadi)}" alt="" referrerpolicy="no-referrer"></div>` : ""}<div class="profile hra-stranka">
      <a class="back" href="/databaze">← Databáze her</a>
      <div class="db-hlava">${https(d.obal) ? `<img class="db-obal" src="${esc(d.obal)}" alt="" referrerpolicy="no-referrer">` : `<span class="db-obal obal-bez">${esc(d.nazev[0] || "?")}</span>`}
        <div><h1>${esc(d.nazev)}</h1>
          <p class="dim">${rok ? `${esc(String(rok))}` : "Datum vydání zatím neznámé"}${d.vyvojari?.length ? ` · ${esc(d.vyvojari[0])}` : ""}</p>
          ${d.platformy?.length ? `<div class="db-plat">${d.platformy.map((x) => `<span class="plat">${esc(x)}</span>`).join("")}</div>` : ""}
          ${sc.zive.length ? `<a class="db-zive" href="#db-zive"><span class="zivy-bod" aria-hidden="true"></span>${pl(sc.zive.length, "český stream", "české streamy", "českých streamů")} právě živě · ${esc(num(divaku))} diváků</a>` : ""}</div></div>
      <div class="db-o-hre">
        ${popis ? `<div class="section-title">O hře</div><p class="db-popis popis">${esc(popis)}</p>
          <p class="source-note">${prelozeno ? `${puvod("ai", "přeloženo z IGDB")} <details class="db-orig"><summary>Zobrazit originál (anglicky)</summary><p class="popis">${esc(d.popis_en)}</p></details>` : `${puvod("databaze", "IGDB")}${!en ? " Český překlad se připravuje – zkus stránku obnovit za pár minut." : ""}`}</p>` : `<p class="dim">Popis hry v databázi zatím není.</p>`}
        ${pribeh ? `<details class="db-pribeh"><summary>Příběh</summary><p class="popis">${esc(pribeh)}</p></details>` : ""}
      </div>
      ${statistiky.length ? `<div class="section-title">Statistiky ze všech zdrojů</div><div class="db-staty">${statistiky.join("")}</div>
        <p class="source-note">Tečka u čísla ukazuje, odkud je – klepni na ni. ${legendaZdroju(["oficialni", "databaze", "mereno"])}</p>` : ""}
      <div class="hra-mriz">
      <aside class="hra-bok" aria-label="Pulsometr, ceny a kde hrát">
        ${pulsBlok(pas.puls)}
        ${obchody.length ? `<div class="section-title">Kde hrát a koupit</div><div class="obchody">${obchody.join("")}</div>${cenovyText(pas.ceny?.rozbor, st)}${poradceBlok(pas.ceny?.rozbor, st)}` : ""}
        ${csMisto(st?.id || d.steam?.id, st ? st.sleva : d.steam?.sleva)}
        ${steamId ? `<p class="db-steam-odkaz"><a href="/hra/steam/${esc(enc(steamId))}">Stránka hry ze Steamu – historie cen, srovnání</a></p>` : ""}
        <div class="hra-hlidat">${tlacitkoSledovat({ slug: slugHry, nazev: d.nazev, steam_id: steamId })}${steamId && !(st?.zdarma || d.steam?.zdarma) ? tlacitkoHlidat({ id: steamId, nazev: d.nazev }) : ""}${tlacitkoObrazek("hra-obr")}</div>
        ${fakta.length ? `<dl class="fakta">${fakta.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""}
        ${steamId ? `<p class="pas-srov"><a class="btn-sek" href="/porovnat-hry?ids=${esc(enc(steamId))}">Porovnat s jinou hrou</a></p>` : ""}
        ${d.oficialni ? `<p class="pas-srov"><a class="btn-sek" href="${esc(bezpecnaUrl(d.oficialni))}" target="_blank" rel="noopener noreferrer">Oficiální web hry</a></p>` : ""}
      </aside>
      <div class="hra-hlavni">
        ${sc.zive.length ? `<div class="section-title" id="db-zive">Právě streamují · Česko</div><div class="live-grid">${sc.zive.slice(0, 6).map(kartaZive).join("")}</div>
          ${sc.zive.length > 6 ? `<p class="dim">a dalších ${sc.zive.length - 6}${d.cesko_slug ? ` – <a href="/hra/${esc(d.cesko_slug)}">všichni</a>` : ""}</p>` : ""}` : ""}
        ${galerieSteam ? galerieHry(st) : galerieHry({ screenshoty: d.obrazky || [], videa: [] }, "igdb")}
        ${!galerieSteam && d.videa?.length ? `<div class="section-title">Trailery</div><div class="db-videa">${d.videa.map((v) => `<a href="https://www.youtube.com/watch?v=${esc(enc(v.id))}" target="_blank" rel="noopener noreferrer">
            <img src="https://i.ytimg.com/vi/${esc(enc(v.id))}/hqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="gal-play" aria-hidden="true"></span><b>${esc(v.nazev || "Trailer")}</b></a>`).join("")}</div>
          <p class="source-note">Trailery se otevřou na YouTube.</p>` : ""}
        ${hist.length >= 2 ? `<div class="section-title">Vývoj ceny na Steamu</div><div class="graf" id="graf-cena"></div>
          <p class="source-note">Nejnižší cena každého dne od ${esc(datumKr(hist[0].den))}, kdy cenu sledujeme (nejvýš 400 dní), v Kč. ${puvod("mereno", "Steam")}</p>` : ""}
        ${blokHracu(pas.hraci)}${blokAchievementu(pas.achievementy)}
        ${d.vydani?.length ? `<div class="section-title">Vydání podle platforem</div><dl class="fakta db-vydani">${d.vydani.map((v) => `<div><dt>${esc(v.platforma)}</dt><dd>${esc(new Date(v.datum).toLocaleDateString(LOC, { day: "numeric", month: "numeric", year: "numeric" }))}</dd></div>`).join("")}</dl>` : ""}
        ${pas.dna ? dnaBlok(pas.dna) : dnaIgdb.length ? `<div class="section-title">Herní DNA</div><dl class="dna">${dnaIgdb.map(([k, l]) => `<div><dt>${k}</dt><dd>${chipy(l)}<span class="dna-p">${tecka("databaze", "IGDB")}</span></dd></div>`).join("")}</dl>` : ""}
        ${(pas.patche || []).length ? `<div class="section-title">Poslední aktualizace · <a href="/aktualizace?hra=${esc(enc(steamId))}">všechny</a></div>
          <ul class="pas-patche">${pas.patche.map((x) => `<li><span class="rr-typ" data-barva="${(TYP_PATCHE[x.typ] || TYP_PATCHE.aktualizace)[1]}">${(TYP_PATCHE[x.typ] || TYP_PATCHE.aktualizace)[0]}</span>
            <a href="${esc(bezpecnaUrl(x.url))}" target="_blank" rel="noopener noreferrer"><b>${esc(x.nadpis)}</b></a><small class="dim">${esc(datumKr(x.datum))}</small>
            ${x.shrnuti ? `<p>${esc(x.shrnuti)} ${puvod("ai", "podle oznámení na Steamu")}</p>` : ""}</li>`).join("")}</ul>` : ""}
        <div class="section-title">Na českých streamech</div>
        ${stat.hodin7 || sc.nejvic.length ? `<div class="rep-dlazdice"><div><b>${esc(num(stat.hodin7 || 0))}</b><span>hodin sledování za 7 dní</span></div><div><b>${esc(num(stat.spicka7 || 0))}</b><span>diváků ve špičce</span></div></div>
          ${stat.dny.length > 1 ? `<div class="sloupce" role="img" aria-label="Hodiny sledování po dnech">${stat.dny.map((x) => `<i data-h="${Math.round((x.hodin / maxDen) * 100)}" title="${esc(datumKr(x.den))}: ${x.hodin} h"></i>`).join("")}</div>
            <p class="source-note">Hodiny sledování po dnech za posledních 30 dní (od začátku měření). ${puvod("mereno", "Twitch + Kick")}</p>` : ""}`
          : `<p class="dim">Tuhle hru zatím nikdo z českých streamerů nevysílal (od začátku našeho měření). Jakmile ji někdo začne hrát, objeví se tu statistiky.</p>`}
        ${historieCesko(sc.historie, { patche: pas.patche || [], ceny: pas.ceny?.historie || [] })}
        ${sc.nejvic.length ? `<div class="section-title">Kdo ji hraje nejvíc</div><div class="slist">${sc.nejvic.slice(0, 8).map((x, i) => radekStreamera(x, i, "hra")).join("")}</div>` : ""}
        ${(sc.klipy || []).length ? `<div class="section-title">Nejlepší klipy</div><div class="regal">${sc.klipy.map((v) => kartaVidea(v, true)).join("")}</div>` : ""}
        ${(sc.clanky || []).length ? `<div class="section-title">Novinky o hře</div><div class="grid">${sc.clanky.slice(0, 6).map((c) => kartaClanku(c, 1)).join("")}</div>` : ""}
        ${st?.pozadavky && (st.pozadavky.min.length || st.pozadavky.dop.length) ? `<details class="pozadavky"><summary>Systémové požadavky (PC)</summary>
          <div class="poz-sloupce">${st.pozadavky.min.length ? `<div><b>Minimální</b><ul>${st.pozadavky.min.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
          ${st.pozadavky.dop.length ? `<div><b>Doporučené</b><ul>${st.pozadavky.dop.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}</div>
          <p class="source-note">Podle stránky hry na Steamu.</p></details>
          <div class="hw-na-hre" id="hw-hra"><b>Rozjede se mi to?</b> <a href="/rozjede-se?hra=${esc(st.id)}">Porovnat s mým počítačem</a></div>` : ""}
        ${serieSeznam(d.serie)}
        ${d.dlc?.length ? `<div class="section-title">DLC a rozšíření</div><ul class="dlc">${d.dlc.map((x) => `<li><b>${esc(x.nazev)}</b><span class="dim">${x.druh === "rozsireni" ? "rozšíření" : "DLC"}${x.rok ? ` · ${x.rok}` : ""}</span></li>`).join("")}</ul>` : ""}
        ${d.podobne?.length ? `<div class="section-title">Podobné hry</div><div class="police police-mriz db-mriz">${d.podobne.map((h) => obalHry(h)).join("")}</div>` : ""}
        <p class="source-note">Údaje o hře jsou z databáze IGDB${d.cas ? ` (stav ${esc(kdy(new Date(d.cas)))})` : ""}${st ? ", ceny, hodnocení a počet hráčů ze Steamu" : ""}${gog ? " a GOGu" : ""}; streamy měříme sami z API Twitche a Kicku. ${d.url ? `<a href="${esc(bezpecnaUrl(d.url))}" target="_blank" rel="noopener noreferrer">Hra na IGDB</a>` : ""}</p>
      </div></div></div>`;
    pripojGalerii(app, galerieSteam ? st : { screenshoty: d.obrazky || [], videa: [] });
    // Sdílet jako obrázek – stejně jako dřív na stránce /hra (jedna stránka hry, 2026-12-04).
    const ho = document.getElementById("hra-obr");
    if (ho) ho.onclick = () => sdilejObrazek({ stitek: "Hra", nadpis: d.nazev, odkaz: location.pathname,
      radky: [st?.cena != null && [st.zdarma || st.cena === 0 ? "Zdarma" : cena(st.cena, st.mena), st.sleva ? `na Steamu, sleva −${Number(st.sleva) || 0} %` : "na Steamu"],
        czSt != null && [czSt === 2 ? "CZ dabing" : czSt === 1 ? "CZ texty" : "Bez češtiny", "čeština podle Steamu"],
        st?.hodnoceni && [`${st.hodnoceni.kladne} %`, `kladných recenzí z ${num(st.hodnoceni.recenzi)}`],
        stat.hodin7 && [`${num(stat.hodin7)} h`, "sledování na českých streamech za 7 dní"]].filter(Boolean) });
    doplnCenyObchodu(app);
    const gc = document.getElementById("graf-cena");
    if (gc) graf(gc, hist.map((x) => ({ v: x.cena, d: new Date(x.den + "T12:00:00").toLocaleDateString(LOC, { day: "numeric", month: "numeric" }) })), "Vývoj ceny na Steamu");
    kresliHrace(pas.hraci); kresliAchievementy();
    const poz = app.querySelector(".hra-pozadi img");
    if (poz) poz.addEventListener("error", () => poz.parentElement.remove(), { once: true });
    barvyHry();
    const hwEl = document.getElementById("hw-hra"), pc = mujPc();
    if (hwEl && st?.pozadavky && (pc.gpu || pc.cpu || pc.ram)) nactiHw().then((H) => {
      if (document.getElementById("hw-hra") !== hwEl) return;
      hwEl.innerHTML = `<b>Rozjede se mi to?</b> <span class="dim">(tvůj uložený počítač · <a href="/rozjede-se?hra=${esc(st.id)}">změnit</a>)</span>${vyhodnotHw(H, pc, st.pozadavky)}`;
    }).catch(() => {});
  }

  // ---------- Herní radar ----------
  const TYP_RADARU = {
    aktualizace: ["Aktualizace", "#5cc8ff"], zdarma: ["Zdarma", "#4fd88f"], cena: ["Nejnižší cena", "#ffc04d"],
    rekord: ["Streameři", "#b47cff"], trend: ["Trend", "#ff7a9c"], vydani: ["Vydání", "#39d5ff"], vyroci: ["Výročí", "#8b5cff"],
    gamepass: ["Game Pass", "#4fd88f"],
  };
  function textRadaru(u) {
    if (u.typ === "aktualizace") return [`${u.hra}: ${(TYP_PATCHE[u.podtyp] || TYP_PATCHE.aktualizace)[0]}`, u.text || u.nadpis];
    if (u.typ === "zdarma") return [`${u.hra} je zdarma na Epicu`, u.do ? `Zdarma: ${zbyva(u.do)}` : ""];
    if (u.typ === "cena") return [`${u.hra} za ${cena(u.cena, u.mena)}`, `Nejnižší cena od ${datumKr(u.od)}, kdy ji sledujeme · sleva −${Number(u.sleva) || 0} %`];
    if (u.typ === "rekord") return u.podtyp === "milnik" ? [`${u.streamer.jmeno} překonal ${num(u.hodnota)} sledujících`, "Milník sledujících"] : [`${u.streamer.jmeno}: nový rekord ${num(u.hodnota)} diváků`, "Nejvíc diváků najednou od začátku našeho měření"];
    if (u.typ === "trend" && u.oblast === "steam") return [`${u.hra} prudce roste na Steamu`, `${num(u.hracu)} hráčů ve špičce, před týdnem ${num(u.hracu_pred)} (+${u.zmena} %)`];
    if (u.typ === "trend") return [u.podtyp === "oziva" ? `${u.hra} znovu ožívá na českých streamech` : u.podtyp === "nova" ? `${u.hra} je nově na české scéně` : `${u.hra} prudce roste na českých streamech`,
      `${num(u.hodin)} h sledování za 7 dní, týden předtím ${num(u.hodin_pred)} h${u.zmena != null ? ` (+${u.zmena} %)` : ""}`];
    if (u.typ === "vydani") return [`Vyšlo: ${u.hra}`, [(u.platformy || []).join(", "), u.cestina > 0 ? (u.cestina === 2 ? "CZ dabing" : "CZ texty") : ""].filter(Boolean).join(" · ")];
    if (u.typ === "gamepass") return u.podtyp === "zmizelo" ? [`Z Game Passu odešlo: ${u.hra}`, "Už není v katalogu Xbox Game Pass pro Česko"]
      : [`Nově v Game Passu: ${u.hra}`, u.pc ? "Xbox Game Pass – i na PC" : "Xbox Game Pass – konzole"];
    if (u.typ === "vyroci") return [`${u.hra} slaví ${pl(Number(u.pred) || 0, "rok", "roky", "let")}`, `Vyšlo v roce ${Number(u.rok) || ""}`];
    return [u.hra || "", ""];
  }
  function radekRadaru(u) {
    const [t, popis] = textRadaru(u), typ = TYP_RADARU[u.typ] || ["", "#888"];
    const venku = /^https?:/i.test(u.odkaz || "");
    const obr = u.typ === "rekord" ? (https(u.streamer?.profilovka) ? `<img class="rr-av" src="${esc(u.streamer.profilovka)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="rr-bez"></span>`)
      : https(u.obrazek) ? `<img src="${esc(u.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="rr-bez"></span>`;
    return `<a class="radar-r" href="${esc(venku ? bezpecnaUrl(u.odkaz) : vnitrni(u.odkaz, "/radar"))}"${venku ? ` target="_blank" rel="noopener noreferrer"` : ""}>
      <span class="rr-obr">${obr}</span>
      <span class="rr-t"><span class="rr-typ" data-barva="${typ[1]}">${typ[0]}</span><b>${esc(t)}</b>${popis ? `<span class="rr-p">${esc(popis)}</span>` : ""}
      <small>${puvod(u.ai ? "ai" : u.druh, u.zdroj)} <span class="dim">${esc(kdy(new Date(u.cas)))}</span></small>${u.typ === "rekord" ? "" : kdoStr(u.hra, t)}</span></a>`;
  }
  function denRadaru(iso) {
    const d = new Date(iso), dnes = new Date(), vcera = new Date(Date.now() - 864e5);
    const k = (x) => x.toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
    return k(d) === k(dnes) ? "Dnes" : k(d) === k(vcera) ? "Včera" : d.toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "numeric" });
  }
  async function strankaRadar() {
    nastavTitulek("Herní radar – co se právě děje ve hrách");
    const typ = new URLSearchParams(location.search).get("typ") || "";
    const hlava = hubHry("radar", "Herní radar", "Co se právě děje: velké aktualizace, hry zdarma, rekordní ceny, rekordy streamerů, rostoucí hry a vydání – na jednom místě a průběžně.");
    if (!state.radar || Date.now() - state.radarCas > 6e5) {
      app.innerHTML = `${hlava}${kostra(6)}`;
      try { state.radar = await nacti("radar"); state.radarCas = Date.now(); } catch { app.innerHTML = `${hlava}<p class="empty">Radar se nepodařilo načíst. Zkus to za chvíli.</p>`; return; }
    }
    if (!location.pathname.startsWith("/radar")) return;
    const d = state.radar;
    const pocty = {};
    for (const u of d.udalosti) pocty[u.typ] = (pocty[u.typ] || 0) + 1;
    const list = d.udalosti.filter((u) => !typ || u.typ === typ);
    const dny = [];
    for (const u of list) { const den = denRadaru(u.cas); if (!dny.length || dny[dny.length - 1][0] !== den) dny.push([den, []]); dny[dny.length - 1][1].push(u); }
    app.innerHTML = `${hlava}
      <div class="chips chips-barvy">${[["", "Vše"], ...Object.entries(TYP_RADARU).filter(([k]) => pocty[k]).map(([k, v]) => [k, `${v[0]} (${pocty[k]})`])].map(([k, t]) =>
        `<a class="chip${k === typ ? " on" : ""}" href="/radar${k ? `?typ=${k}` : ""}">${t}</a>`).join("")}</div>
      ${!typ && d.brzy.length ? `<section class="radar-brzy"><div class="section-title">Vychází do 7 dní · <a href="/vydani">kalendář</a></div>
        <div class="police police-mriz">${d.brzy.slice(0, 10).map((h) => `<a class="obal" href="${esc(vnitrni(h.odkaz, "/vydani"))}">
          ${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="obal-bez">${esc((h.hra || "?")[0])}</span>`}
          <span class="obal-cip">${esc(dnyDoVydani(h.cas).replace("vychází ", ""))}</span><b>${esc(h.hra)}</b><small>${esc(datumVydani(h.cas))}</small></a>`).join("")}</div></section>` : ""}
      ${dny.length ? dny.map(([den, u]) => `<section class="radar-den"><h2>${esc(den)}</h2><div class="radar-l">${u.map(radekRadaru).join("")}</div></section>`).join("")
        : `<p class="empty">Za posledních 7 dní tu zatím nic není. Radar se plní z aktualizací her, obchodů a našeho měření streamů.</p>`}
      <p class="source-note">Radar nic nevymýšlí – každá položka pochází z dat, která web sbírá (oficiální oznámení na Steamu, obchody Epic a Steam, databáze IGDB, naše měření Twitche a Kicku). Barevný štítek u položky říká, odkud je. <a href="/o-webu#data">Jak počítáme</a></p>`;
    app.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
  }

  // ---------- Rostoucí a upadající hry ----------
  const STAVY_TRENDU = [
    ["prudce_roste", "Prudce roste", "#4fd88f"], ["oziva", "Znovu ožívá", "#39d5ff"], ["nova", "Nově na české scéně", "#5cc8ff"], ["roste", "Roste", "#9be27a"],
    ["stabilni", "Stabilní", "#b9b3d9"], ["klesa", "Klesá", "#ffb44d"], ["vyrazne_klesa", "Výrazně klesá", "#ff6b6b"],
  ];
  async function strankaTrendy() {
    nastavTitulek("Rostoucí a upadající hry – trendy na Steamu a českých streamech");
    const oParam = new URLSearchParams(location.search).get("o");
    const oblast = oParam === "steam" ? "steam" : oParam === "analytika" ? "analytika" : "cesko";
    const hlava = hubHry("trendy", "Rostoucí a upadající hry", "Které hry nabírají hráče a diváky a které je ztrácejí. Jen z čísel, která opravdu měříme.");
    if (!state.trendy || Date.now() - state.trendyCas > 18e5) {
      app.innerHTML = `${hlava}${kostra(6)}`;
      try { state.trendy = await nacti("trendy"); state.trendyCas = Date.now(); } catch { app.innerHTML = `${hlava}<p class="empty">Trendy se nepodařilo načíst.</p>`; return; }
    }
    if (!location.pathname.startsWith("/trendy")) return;
    const t = state.trendy, x = t[oblast];
    const prepinac = `<nav class="hub-tabs" aria-label="Oblast"><a href="/trendy" class="${oblast === "cesko" ? "on" : ""}">Česká scéna (streamy)</a><a href="/trendy?o=steam" class="${oblast === "steam" ? "on" : ""}">Steam (hráči)</a><a href="/trendy?o=analytika" class="${oblast === "analytika" ? "on" : ""}">Žánry a komunity</a></nav>`;
    if (oblast === "analytika") return strankaAnalytika(hlava, prepinac);
    let obsah;
    if (!x || !x.dostupne) {
      const od = x?.od ? datumKr(x.od) : null;
      obsah = `<p class="info-box">${oblast === "cesko"
        ? `Trend spočítáme, až budeme mít aspoň 14 celých dní záznamů.${od ? ` Měříme od ${od}.` : ""}`
        : `Denní špičku hráčů na Steamu ukládáme${od ? ` od ${od}` : " od teď"}. Srovnání s týdnem předtím bude k dispozici po 8 dnech ukládání.`}</p>`;
    } else {
      const skup = STAVY_TRENDU.map(([k, n, b]) => [k, n, b, x.polozky.filter((p) => p.stav === k)]).filter((s) => s[3].length);
      const hodnota = (p) => oblast === "steam"
        ? `<b>${esc(num(p.hracu))}</b><small>před týdnem ${esc(num(p.hracu_pred))}</small>`
        : `<b>${esc(num(p.hodin))} h</b><small>předtím ${esc(num(p.hodin_pred))} h</small>`;
      const odkaz = (p) => oblast === "steam" ? `/hra/steam/${enc(p.steam_id)}` : `/hra/${enc(p.slug)}`;
      obsah = skup.map(([k, n, b, list]) => `<section class="trend-sk" data-barva="${b}"><h2><i aria-hidden="true"></i>${n} <span class="dim">(${list.length})</span></h2>
        <div class="slist">${list.slice(0, 10).map((p) => `<a class="srow trend-r" href="${esc(odkaz(p))}">
          ${https(p.obrazek) ? `<img class="tr-obr" src="${esc(p.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="tr-obr tr-bez"></span>`}
          <div class="info"><h3>${esc(p.hra)}</h3></div>
          <div class="num tr-num">${hodnota(p)}${p.zmena != null ? `<em class="${p.zmena >= 0 ? "plus" : "minus"}">${p.zmena > 0 ? "+" : ""}${p.zmena} %</em>` : ""}</div></a>`).join("")}</div></section>`).join("")
        || `<p class="empty">Žádná hra zatím nesplňuje podmínky (aspoň 10 h sledování týdně).</p>`;
      obsah += `<p class="source-note">${oblast === "cesko"
        ? `Hodiny sledování na českých streamech (Twitch a Kick) za 7 celých dní ${esc(datumKr(x.obdobi.od))}–${esc(datumKr(x.obdobi.do))} proti 7 dnům předtím. Jen hry s aspoň 10 h týdně. Prudce roste = dvojnásobek a víc, roste = +25 % a víc, klesá = −25 % a víc, výrazně klesá = −60 % a víc. „Znovu ožívá“ = hra se dřív hrála, týden skoro vůbec a teď zase (aspoň 15 h). Jeden velký streamer dokáže číslo hodně pohnout. ${puvod("mereno", "Twitch + Kick", t.cas)}`
        : `Nejvíc hráčů najednou za 24 h podle oficiálního žebříčku Steamu (${esc(datumKr(x.den))}) proti stejnému údaji z ${esc(datumKr(x.srovnani))}. Jen hry z žebříčku zhruba 100 nejhranějších, které v něm byly oba dny a měly aspoň 1 000 hráčů. Prudce roste = +50 % a víc, roste = +15 %, klesá = −15 %, výrazně klesá = −40 %. Hra, která z žebříčku vypadla, tu není – neznamená to, že je „mrtvá“. ${puvod("mereno", "Steam", t.cas)}`}</p>`;
    }
    app.innerHTML = `${hlava}${prepinac}${obsah}`;
    app.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
  }

  // ---------- Analytika žánrů a komunit (záložka na /trendy) ----------
  async function strankaAnalytika(hlava, prepinac) {
    app.innerHTML = `${hlava}${prepinac}${kostra(5)}`;
    let a;
    try { a = await nacti("analytika"); } catch { app.innerHTML = `${hlava}${prepinac}<p class="empty">Analytiku se nepodařilo načíst.</p>`; return; }
    if (!location.pathname.startsWith("/trendy")) return;
    const zmena = (z) => z == null ? "" : `<em class="${z >= 0 ? "plus" : "minus"}">${z > 0 ? "+" : ""}${z} %</em>`;
    const odkazHryA = (h) => h.igdb_slug ? `/databaze/${enc(h.igdb_slug)}` : h.slug ? `/hra/${enc(h.slug)}` : h.id ? `/hra/steam/${enc(h.id)}` : "/trendy";
    const obr = (h) => https(h.obrazek) ? `<img class="tr-obr" src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="tr-obr tr-bez"></span>`;
    const maxZ = Math.max(1, ...(a.zanry || []).map((z) => z.hodin));
    const casti = [];
    if (!a.dostupne) casti.push(`<p class="info-box">Žánry a komunity spočítáme, až budeme mít aspoň 14 celých dní záznamů ze streamů.${a.od ? ` Měříme od ${esc(datumKr(a.od))}.` : ""}</p>`);
    else {
      casti.push(`<section class="blok"><div class="section-title">Žánry na české scéně – hodiny sledování za 7 dní</div>
        ${(a.zanry || []).length ? `<div class="an-zanry">${a.zanry.map((z) => `<div class="an-z"><div class="an-z-t"><b>${esc(z.zanr)}</b><span>${esc(num(z.hodin))} h ${zmena(z.zmena)}</span></div>
          <div class="bar"><i data-w="${Math.round((z.hodin / maxZ) * 100)}"></i></div>
          <small class="dim">${esc(pl(z.her, "hra", "hry", "her"))}${z.top?.length ? ` · nejvíc ${esc(z.top.join(", "))}` : ""}</small></div>`).join("")}</div>` : `<p class="dim">Zatím málo spárovaných her.</p>`}
        <p class="source-note">Hodiny sledování na českých streamech (Twitch a Kick) ${esc(datumKr(a.obdobi.od))}–${esc(datumKr(a.obdobi.do))} proti 7 dnům předtím. Žánr podle Steamu; hra může mít víc žánrů, proto se hodiny nesčítají do 100 %. Spárovat se Steamem umíme ${a.pokryti != null ? `${esc(String(a.pokryti))} %` : "část"} sledovaných hodin – zbytek (např. hry jen pro konzole) v žánrech chybí. ${puvod("mereno", "Twitch + Kick + Steam", a.cas)}</p></section>`);
      casti.push(`<section class="blok"><div class="section-title">Rostoucí české komunity</div>
        ${(a.komunity || []).length ? `<div class="slist">${a.komunity.map((h) => `<a class="srow trend-r" href="${esc(odkazHryA(h))}">${obr(h)}<div class="info"><h3>${esc(h.hra)}</h3></div>
          <div class="num tr-num"><b>${esc(pl(h.streamu, "stream", "streamy", "streamů"))}</b><small>minulý týden ${esc(num(h.streamu_pred))}</small></div></a>`).join("")}</div>` : `<p class="dim">Tento týden žádná hra nepřibrala streamy.</p>`}
        <p class="source-note">Nejvíc českých streamů, které hru hrály najednou na jedné platformě – tento týden proti minulému. Jen hry s aspoň 3 streamy. ${puvod("mereno", "Twitch + Kick", a.cas)}</p></section>`);
    }
    casti.push(`<section class="blok"><div class="section-title">Nejčastěji ve slevě (90 dní)</div>
      ${(a.slevy || []).length ? `<div class="slist">${a.slevy.map((h) => `<a class="srow trend-r" href="${esc(odkazHryA(h))}">${obr(h)}<div class="info"><h3>${esc(h.nazev)}</h3></div>
        <div class="num tr-num"><b>${esc(pl(h.dni, "den", "dny", "dní"))}</b><small>až −${esc(String(h.max))} %</small></div></a>`).join("")}</div>` : `<p class="dim">Zatím máme málo historie cen.</p>`}
      <p class="source-note">Počet dní se slevou na Steamu za posledních 90 dní, jen hry, jejichž cenu měříme aspoň 60 dní. ${puvod("mereno", "Steam", a.cas)}</p></section>`);
    casti.push(`<section class="blok"><div class="section-title">Nejvíc aktualizací (30 dní)</div>
      ${(a.aktualizace || []).length ? `<div class="slist">${a.aktualizace.map((h) => `<a class="srow trend-r" href="${esc(odkazHryA(h))}">${obr(h)}<div class="info"><h3>${esc(h.nazev)}</h3><span class="dim">naposledy ${esc(kdy(Date.parse(h.posledni)))}</span></div>
        <div class="num tr-num"><b>${esc(pl(h.pocet, "oznámení", "oznámení", "oznámení"))}</b></div></a>`).join("")}</div>` : `<p class="dim">Zatím žádné aktualizace.</p>`}
      <p class="source-note">Oficiální oznámení vývojářů na Steamu u her, které sledujeme. ${puvod("oficialni", "Steam", a.cas)}</p></section>`);
    app.innerHTML = `${hlava}${prepinac}${casti.join("")}`;
    app.querySelectorAll(".bar i[data-w]").forEach((el) => { el.style.width = `${Math.max(2, Math.min(100, Number(el.dataset.w) || 0))}%`; });
  }

  // ---------- Srovnávač her ----------
  async function strankaSrovnani() {
    nastavTitulek("Srovnávač her – cena, čeština, hráči a pulsometr vedle sebe");
    const ids = [...new Set((new URLSearchParams(location.search).get("ids") || "").split(",").filter((x) => /^\d{1,10}$/.test(x)))].slice(0, 4);
    const hlava = hubHry("porovnat-hry", "Srovnávač her", "Vyber dvě až čtyři hry a uvidíš je vedle sebe: cenu, češtinu, hodnocení, počet hráčů, pulsometr i herní DNA.");
    const nastavIds = (nove) => { history.replaceState(null, "", "/porovnat-hry" + (nove.length ? `?ids=${nove.join(",")}` : "")); strankaSrovnani().then(() => obarvi(app)); };
    const hledani = `<form class="hledat-hru" role="search" id="f-srov"><input id="q-srov" type="search" placeholder="Přidat hru – napiš název…" autocomplete="off" maxlength="60" aria-label="Název hry"${ids.length >= 4 ? " disabled" : ""}><button type="submit"${ids.length >= 4 ? " disabled" : ""}>Najít</button></form><div id="srov-hledani"></div>`;
    app.innerHTML = `${hlava}${hledani}${ids.length ? kostra(5) : `<p class="dim">Začni tím, že najdeš první hru. Hry můžeš přidat i ze stránky hry tlačítkem „Porovnat s jinou hrou“.</p>`}`;
    const pripojHledani = () => {
      const f = document.getElementById("f-srov");
      if (!f) return;
      f.onsubmit = async (e) => {
        e.preventDefault();
        const q = document.getElementById("q-srov").value.trim(), box = document.getElementById("srov-hledani");
        if (q.length < 2) return;
        box.innerHTML = kostra(2);
        let r;
        try { r = await nacti("cestina?q=" + enc(q)); } catch { box.innerHTML = `<p class="dim">Hledání se nepovedlo.</p>`; return; }
        const hry = (r.hry || []).filter((h) => !ids.includes(String(h.id))).slice(0, 8);
        box.innerHTML = hry.length ? `<div class="srov-vysl">${hry.map((h) => `<button type="button" data-id="${esc(h.id)}">${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<b>${esc(h.nazev)}</b><span>Přidat</span></button>`).join("")}</div>`
          : `<p class="dim">Nic jsme nenašli. Zkus anglický název hry ze Steamu.</p>`;
        box.querySelectorAll("button[data-id]").forEach((b) => b.onclick = () => nastavIds([...ids, b.dataset.id].slice(0, 4)));
      };
    };
    pripojHledani();
    if (!ids.length) return;
    let d;
    try { d = await nacti("srovnani?ids=" + ids.join(",")); } catch { app.innerHTML = `${hlava}${hledani}<p class="empty">Srovnání se nepodařilo načíst.</p>`; pripojHledani(); return; }
    if (!location.pathname.startsWith("/porovnat-hry")) return;
    const hry = d.hry.filter((h) => !h.nenalezeno);
    const czT = (c) => !c ? "–" : c.dabing ? "✓ dabing i texty" : c.rozhrani ? "✓ texty" : "✗ bez češtiny";
    const cenaT = (h) => h.zdarma || h.cena === 0 ? "Zdarma" : h.cena == null ? "–" : `${esc(cena(h.cena, h.mena))}${h.sleva ? ` <em>−${Number(h.sleva) || 0} %</em>` : ""}`;
    const maxHracu = (h) => { const x = h.dna?.igdb?.hraci; if (!x) return "–"; const m = Math.max(x.online_koop_max || 0, x.offline_koop_max || 0, x.online_max || 0); return m ? `až ${m}` : "neuvedeno"; };
    const rezimT = (h) => h.dna?.steam ? [h.dna.steam.sam && "sám", h.dna.steam.koop && "kooperace", h.dna.steam.online && "online"].filter(Boolean).join(", ") || "–" : "–";
    const radky = [
      ["Cena na Steamu", (h) => cenaT(h), tecka("oficialni", "Steam")],
      ["Nákupní poradce", (h) => h.rozbor?.poradce && PORADCE[h.rozbor.poradce.druh] ? `<b>${esc(PORADCE[h.rozbor.poradce.druh][0])}</b>${h.rozbor.poradce.nafouknuta ? `<br><small>nafouknutá „původní“ cena</small>` : ""}` : "–", tecka("mereno", "Steam")],
      ["Cenový radar", (h) => h.rozbor ? (h.rozbor.nejnizsi_ted && h.sleva ? "nejlevnější od začátku měření" : h.rozbor.dni < 30 ? `měříme ${pl(h.rozbor.dni, "den", "dny", "dní")}` : `nejníž ${esc(cena(h.rozbor.min, h.mena))} · slev ${h.rozbor.slevovych_obdobi}×`) : "–", tecka("mereno", "Steam")],
      ["Cena na GOGu", (h) => h.gog?.cena != null ? `${esc(cena(h.gog.cena, h.gog.mena))}${h.gog.sleva ? ` <em>−${Number(h.gog.sleva) || 0} %</em>` : ""}` : "–", tecka("oficialni", "GOG")],
      ["Čeština", (h) => czT(h.cestina), tecka("oficialni", "Steam")],
      ["Hodnocení hráčů", (h) => h.hodnoceni ? `${Number(h.hodnoceni.kladne) || 0} % z ${esc(num(h.hodnoceni.recenzi))}` : "–", tecka("oficialni", "Steam")],
      ["Metacritic", (h) => h.metacritic ? String(Number(h.metacritic)) : "–", tecka("oficialni", "Steam")],
      ["Hraje právě teď", (h) => h.hraci_ted != null ? esc(num(h.hraci_ted)) : "–", tecka("oficialni", "Steam")],
      ["Pulsometr", (h) => h.puls ? pulsBlok(h.puls, true) : "–", tecka("mereno")],
      ["Česká scéna (7 dní)", (h) => { const s = h.puls?.slozky?.find((x) => x.klic === "scena"); return s ? `${esc(num(s.hodnota))} h` : "–"; }, tecka("mereno", "Twitch + Kick")],
      ["Režimy", rezimT, tecka("oficialni", "Steam")],
      ["Počet hráčů", maxHracu, tecka("databaze", "IGDB")],
      ["Pohled", (h) => esc((h.dna?.igdb?.pohled || []).join(", ") || "–"), tecka("databaze", "IGDB")],
      ["Hlavní příběh", (h) => h.dna?.igdb?.delka?.bezne ? `≈ ${hodinyHrani(h.dna.igdb.delka.bezne)} h` : "–", tecka("databaze", "IGDB")],
      ["Aktualizace (90 dní)", (h) => h.dna?.aktivita ? (h.dna.aktivita.dni == null ? "žádná" : `${h.dna.aktivita.pocet90}× · poslední před ${pl(h.dna.aktivita.dni, "dnem", "dny", "dny")}`) : "nesledujeme", tecka("mereno", "Steam")],
      ["DLC a rozšíření", (h) => h.dlc_celkem != null ? String(h.dlc_celkem) : "–", tecka("databaze", "IGDB")],
      ["Vydáno", (h) => esc(h.vydani || "–"), tecka("oficialni", "Steam")],
      ["Vývojář", (h) => esc((h.vyvojari || []).join(", ") || "–"), tecka("oficialni", "Steam")],
    ];
    app.innerHTML = `${hlava}${hledani}
      <div class="srov-wrap"><table class="srov"><thead><tr><th></th>${hry.map((h) => `<th><a href="/hra/steam/${esc(h.id)}">${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" referrerpolicy="no-referrer">` : ""}<b>${esc(h.nazev)}</b></a>
        <button type="button" class="srov-pryc" data-id="${esc(h.id)}" aria-label="Odebrat ze srovnání">Odebrat</button></th>`).join("")}</tr></thead>
      <tbody>${radky.map(([n, f, p]) => `<tr><th scope="row">${n} ${p}</th>${hry.map((h) => `<td>${f(h)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="source-note">Tečka u řádku ukazuje, odkud údaj je – klepni na ni. ${legendaZdroju(["oficialni", "databaze", "mereno"])}</p>
      ${hry.length < 2 ? `<p class="dim">Přidej ještě aspoň jednu hru.</p>` : ""}
      ${d.hry.some((h) => h.nenalezeno) ? `<p class="dim">Některou hru jsme na Steamu nenašli, ve srovnání chybí.</p>` : ""}
      <p class="source-note">„–“ znamená, že údaj nemáme – nic nedoplňujeme odhadem. Ceny vždy platí v obchodě. Údaje z obchodů obnovujeme nejvýš po 12 hodinách.</p>`;
    app.querySelectorAll(".srov-pryc").forEach((b) => b.onclick = () => nastavIds(ids.filter((x) => x !== b.dataset.id)));
    pripojHledani();
  }

  // ---------- Cenový radar (Hlídač): hry na nejnižší ceně od začátku měření ----------
  async function blokCenovyRadar(el) {
    let d;
    try { d = await nacti("cenovy-radar"); } catch { return; }
    if (!el.isConnected || !(d.hry || []).length) return;
    el.innerHTML = `<div class="section-title">Cenový radar: nejnižší cena od začátku měření</div>
      <div class="slist">${d.hry.slice(0, 8).map((h, i) => `<a class="srow" href="/hra/steam/${esc(h.id)}"><span class="rank">${i + 1}</span>
        <div class="info"><h3>${esc(h.nazev)}</h3><div class="sub">sledujeme od ${esc(datumKr(h.od))}${h.slevovych_obdobi > 1 ? ` · ve slevě ${h.slevovych_obdobi}×` : ""}</div></div>
        <div class="num"><b>${esc(cena(h.cena, h.mena))}</b>−${Number(h.sleva) || 0} %</div></a>`).join("")}</div>
      <p class="source-note">Jen hry, jejichž cenu sledujeme aspoň 30 dní. „Nejnižší“ znamená nejnižší za dobu našeho měření, ne v celé historii hry. ${puvod("mereno", "Steam", d.cas)} <a href="/radar?typ=cena">Na radaru</a></p>`;
  }

  // ---------- Rozjede se mi to? ----------
  let hwNacteni = null;
  const nactiHw = () => hwNacteni || (hwNacteni = new Promise((ok, chyba) => {
    if (window.HP_HW) return ok(window.HP_HW);
    const sc = document.createElement("script"); sc.src = "/js/hw.js"; sc.onload = () => ok(window.HP_HW); sc.onerror = chyba; document.head.appendChild(sc);
  }));
  const mujPc = () => { try { return JSON.parse(localStorage.getItem("hp_pc") || "{}"); } catch { return {}; } };
  const ulozPc = (pc) => { try { localStorage.setItem("hp_pc", JSON.stringify(pc)); } catch {} };
  const VERDIKT = { dop: ["Doporučené nastavení", "ok"], min: ["Minimální nastavení", "stredne"], ne: ["Nestačí", "ne"] };
  // Vyhodnocení jedné hry: vrací HTML s výsledkem pro grafiku, procesor a paměť.
  function vyhodnotHw(H, pc, poz) {
    const min = H.rozeberPozadavky(poz.min), dop = H.rozeberPozadavky(poz.dop);
    const gpu = H.najdiGpu(pc.gpu || "")[0], cpu = H.najdiCpu(pc.cpu || "")[0], ram = Number(pc.ram) || null;
    const casti = [
      ["Grafika", gpu?.nazev, H.porovnej(gpu?.vykon, min.gpu, dop.gpu), dop.gpuText || min.gpuText],
      ["Procesor", cpu?.nazev, H.porovnej(cpu?.vykon, min.cpu, dop.cpu), dop.cpuText || min.cpuText],
      ["Paměť RAM", ram ? `${ram} GB` : "", H.porovnej(ram, min.ram, dop.ram, 1), dop.ram ? `${dop.ram} GB` : min.ram ? `${min.ram} GB` : ""],
    ];
    const zname = casti.map((c) => c[2]).filter(Boolean);
    const celkem = !zname.length ? null : zname.includes("ne") ? "ne" : zname.includes("min") ? "min" : "dop";
    return `<div class="hw-vysledek hw-${celkem ? VERDIKT[celkem][1] : "nevim"}">
      <p class="hw-verdikt">${celkem === "dop" ? "Mělo by to jet i na doporučené nastavení." : celkem === "min" ? "Mělo by to jet, spíš na nižší nastavení." : celkem === "ne" ? "Některá část nejspíš nestačí." : "Z požadavků hry jsme nedokázali nic porovnat."}</p>
      <ul>${casti.map(([nazev, moje, v, pozad]) => `<li><b>${nazev}</b> <span>${moje ? esc(moje) : `<span class="dim">nezadáno</span>`}</span>
        <i class="hw-${v ? VERDIKT[v][1] : "nevim"}">${v ? VERDIKT[v][0] : "nevíme"}</i>${pozad ? `<small class="dim">hra chce: ${esc(pozad)}</small>` : ""}</li>`).join("")}</ul>
      ${zname.length < 3 ? `<p class="dim">„Nevíme“ = tvoje komponenta nebo text požadavků není v naší tabulce, nebo jsi ji nezadal.</p>` : ""}</div>`;
  }
  function formularPc(pc, H) {
    return `<form class="pc-form" autocomplete="off">
      <label>Grafická karta<input name="gpu" list="hw-gpu" value="${esc(pc.gpu || "")}" placeholder="např. RTX 3060, RX 6600, GTX 1060"></label>
      <label>Procesor<input name="cpu" value="${esc(pc.cpu || "")}" placeholder="např. i5-12400, Ryzen 5 5600"></label>
      <label>Paměť RAM (GB)<input name="ram" type="number" min="1" max="256" inputmode="numeric" value="${esc(pc.ram || "")}" placeholder="16"></label>
      <datalist id="hw-gpu">${H.GPU.map((g) => `<option value="${esc(g.nazev)}">`).join("")}</datalist>
      <button type="submit">Uložit můj počítač</button>
      <p class="dim pc-pozn">Ukládá se jen v tvém prohlížeči, nikam to neposíláme. Nevíš? Windows: Start → „Správce úloh“ → Výkon.</p></form>`;
  }
  function napojFormularPc(el, poUlozeni) {
    el.querySelector(".pc-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      ulozPc({ gpu: String(f.get("gpu") || "").slice(0, 60), cpu: String(f.get("cpu") || "").slice(0, 60), ram: Math.min(256, Math.max(0, parseInt(f.get("ram"), 10) || 0)) || "" });
      poUlozeni();
    });
  }
  async function strankaRozjede() {
    nastavTitulek("Rozjede se mi to? – porovnání počítače s požadavky hry");
    const q = new URLSearchParams(location.search);
    const id = /^\d{1,10}$/.test(q.get("hra") || "") ? q.get("hra") : "";
    app.innerHTML = `${hubHry("rozjede-se", "Rozjede se mi to?", "")}${kostra(3)}`;
    let H;
    try { H = await nactiHw(); } catch { app.innerHTML = `${hubHry("rozjede-se", "Rozjede se mi to?", "")}<p class="empty">Nástroj se nepodařilo načíst. Zkus obnovit stránku.</p>`; return; }
    let hra = null;
    if (id) { try { hra = await nacti("hra-steam/" + id); } catch {} }
    if (!location.pathname.startsWith("/rozjede-se")) return;
    const pc = mujPc();
    const poz = hra?.info?.steam?.pozadavky;
    app.innerHTML = `${hubHry("rozjede-se", "Rozjede se mi to?", "Zadej svůj počítač jednou a u každé hry hned uvidíš, jestli na ni stačí. Porovnáváme s požadavky, které hra uvádí na Steamu.")}
      <div class="rozjede">
        <section><h2 class="h-maly">1. Tvůj počítač</h2>${formularPc(pc, H)}</section>
        <section><h2 class="h-maly">2. Hra</h2>
          <form class="hledat-hru" role="search"><input id="q-hw" type="search" placeholder="Název hry, např. Cyberpunk 2077" autocomplete="off" maxlength="60" aria-label="Název hry"><button type="submit">Hledat</button></form>
          <div id="hw-nalez"></div>
          ${hra ? `<div class="hw-hra">${https(hra.info?.steam?.obrazek) ? `<img src="${esc(hra.info.steam.obrazek)}" alt="" referrerpolicy="no-referrer">` : ""}<a href="/hra/steam/${esc(id)}"><b>${esc(hra.nazev || hra.info?.steam?.nazev || "")}</b></a></div>
            ${poz && (poz.min.length || poz.dop.length) ? (pc.gpu || pc.cpu || pc.ram ? vyhodnotHw(H, pc, poz) : `<p class="dim">Vyplň vlevo svůj počítač a ulož ho.</p>`) : `<p class="dim">Tahle hra na Steamu neuvádí požadavky pro PC.</p>`}` : `<p class="dim">Vyhledej hru a vyber ji ze seznamu.</p>`}
        </section>
      </div>
      <p class="source-note">Výsledek je orientační. Výkon grafik a procesorů porovnáváme podle tabulky sestavené z veřejných herních testů (průměry);
        skutečný výkon závisí na rozlišení, nastavení, ovladačích i chlazení. U požadavků „A / B“ stačí splnit jednu z možností.</p>`;
    napojFormularPc(app, () => { strankaRozjede().then(() => obarvi(app)); achievement("Uloženo", "Tvůj počítač si pamatujeme v tomhle prohlížeči."); });
    app.querySelector(".hledat-hru").addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = document.getElementById("q-hw").value.trim();
      const out = document.getElementById("hw-nalez");
      if (v.length < 2) return;
      out.innerHTML = kostra(2);
      try {
        const r = await nacti(`cestina?q=${enc(v)}`);
        out.innerHTML = (r.hry || []).length ? `<div class="hw-nalez">${r.hry.slice(0, 8).map((h) => `<a href="/rozjede-se?hra=${esc(h.id)}">${esc(h.nazev)}</a>`).join("")}</div>` : `<p class="dim">Nic jsme nenašli.</p>`;
      } catch { out.innerHTML = `<p class="dim">Hledání teď nefunguje, zkus to za chvíli.</p>`; }
    });
  }

  // ---------- Vyšší, nebo nižší? (denní minihra) ----------
  // Stejné pořadí pro všechny v daný den (náhoda ze semínka = datum), ať se dá porovnat skóre s kamarády.
  function nahodaZeDne(den) {
    let x = [...den].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 2166136261);
    return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  }
  const KOL = 10;
  async function strankaVyssiNizsi() {
    nastavTitulek("Vyšší, nebo nižší? – denní herní minihra");
    app.innerHTML = `${hubHry("vyssi-nizsi", "Vyšší, nebo nižší?", "")}${kostra(2)}`;
    let d;
    try { d = await nacti("vyssi-nizsi"); } catch { d = { sady: {} }; }
    if (!location.pathname.startsWith("/vyssi-nizsi")) return;
    const sady = Object.entries(d.sady || {}).filter(([, s]) => (s.hry || []).length >= 6);
    if (!sady.length) { app.innerHTML = `${hubHry("vyssi-nizsi", "Vyšší, nebo nižší?", "")}<p class="empty">Hra potřebuje čerstvá data – zkus to za chvíli.</p>`; return; }
    const volba = new URLSearchParams(location.search).get("sada");
    const [klic, sada] = sady.find(([k]) => k === volba) || sady[0];
    // Sestavení dvojic: řetěz náhodně zamíchaných her, sousedi s různou hodnotou.
    const rnd = nahodaZeDne(d.den + klic);
    const hry = [...sada.hry].sort(() => rnd() - 0.5);
    const kola = [];
    for (let i = 0; i + 1 < hry.length && kola.length < KOL; i++) if (hry[i].hodnota !== hry[i + 1].hodnota) kola.push([hry[i], hry[i + 1]]);
    const ulozKlic = `hp_vn_${d.den}_${klic}`;
    let stav; try { stav = JSON.parse(localStorage.getItem(ulozKlic) || "null"); } catch {}
    stav = stav && Array.isArray(stav.odpovedi) ? stav : { odpovedi: [] };
    let rekord = 0; try { rekord = Number(localStorage.getItem(`hp_vn_rekord_${klic}`)) || 0; } catch {}
    const karta = (h, ukazat) => `<div class="vn-hra">${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" referrerpolicy="no-referrer">` : `<div class="vn-bez">${esc(h.nazev[0])}</div>`}
      <b>${esc(h.nazev)}</b>${ukazat ? `<span class="vn-cislo">${esc(num(h.hodnota))}<small>${esc(sada.jednotka)}</small></span>` : `<span class="vn-cislo vn-skryte">?</span>`}</div>`;
    const vykresli = () => {
      const k = stav.odpovedi.length, body = stav.odpovedi.filter(Boolean).length, konec = k >= kola.length;
      const [a, b] = kola[Math.min(k, kola.length - 1)];
      app.innerHTML = `${hubHry("vyssi-nizsi", "Vyšší, nebo nižší?", "Denní minihra se skutečnými čísly. Každý den nové kolo – stejné pro všechny, ať můžeš porovnat skóre s kamarády.")}
        ${sady.length > 1 ? `<div class="mini-seg">${sady.map(([kk, s]) => `<a class="ms-b${kk === klic ? " on" : ""}" href="/vyssi-nizsi?sada=${kk}">${esc(s.nazev)}</a>`).join("")}</div>` : ""}
        <div class="vn" aria-live="polite">
          <div class="vn-stav"><span>Kolo ${Math.min(k + 1, kola.length)} / ${kola.length}</span><span>Skóre <b>${body}</b></span>${rekord ? `<span class="dim">rekord ${rekord}</span>` : ""}</div>
          ${konec ? `<div class="vn-konec"><p class="vn-velke">${body} / ${kola.length}</p>
              <p>${body === kola.length ? "Perfektní! Tohle se povede málokomu." : body >= kola.length * 0.7 ? "Výborně, máš přehled." : body >= kola.length * 0.4 ? "Slušné. Zítra to dáš líp." : "Čísla umí překvapit. Zítra nové kolo!"}</p>
              <p class="vn-tecky">${stav.odpovedi.map((x) => (x ? "🟩" : "🟥")).join("")}</p>
              <div class="vyd-akce"><button type="button" class="btn-maly" id="vn-sdilet">Sdílet výsledek</button> ${tlacitkoObrazek("vn-obr")}</div></div>`
            : `<p class="vn-otazka">${esc(sada.otazka)}</p>
              <div class="vn-dvojice">${karta(a, true)}<span class="vn-vs">vs</span>${karta(b, false)}</div>
              <p class="vn-otazka-mala">Má <b>${esc(b.nazev)}</b> víc, nebo míň než <b>${esc(a.nazev)}</b>?</p>
              <div class="vn-tlacitka"><button type="button" data-vn="1">▲ Víc</button><button type="button" data-vn="0">▼ Míň</button></div>`}
        </div>
        <p class="source-note">Čísla: ${esc(sada.zdroj)}.</p>`;
      app.querySelectorAll("[data-vn]").forEach((t) => t.onclick = () => {
        const vic = t.dataset.vn === "1", spravne = vic === (b.hodnota > a.hodnota);
        app.querySelectorAll("[data-vn]").forEach((x) => (x.disabled = true));
        const skryte = app.querySelector(".vn-skryte");
        if (skryte) { skryte.classList.remove("vn-skryte"); skryte.classList.add(spravne ? "vn-dobre" : "vn-spatne"); skryte.innerHTML = `${esc(num(b.hodnota))}<small>${esc(sada.jednotka)}</small>`; }
        stav.odpovedi.push(spravne);
        try { localStorage.setItem(ulozKlic, JSON.stringify(stav)); } catch {}
        if (stav.odpovedi.length >= kola.length) {
          const body = stav.odpovedi.filter(Boolean).length;
          if (body > rekord) { rekord = body; try { localStorage.setItem(`hp_vn_rekord_${klic}`, String(body)); } catch {} }
        }
        setTimeout(vykresli, malyPohyb() ? 300 : 1100);
      });
      const text = () => `Vyšší, nebo nižší? (${sada.nazev}) ${new Date(d.den + "T12:00:00Z").toLocaleDateString(LOC)}: ${stav.odpovedi.filter(Boolean).length}/${kola.length}\n${stav.odpovedi.map((x) => (x ? "🟩" : "🟥")).join("")}\n${location.origin}/vyssi-nizsi`;
      const bs = document.getElementById("vn-sdilet");
      if (bs) bs.onclick = async () => {
        try { if (navigator.share) await navigator.share({ text: text() }); else { await navigator.clipboard.writeText(text()); achievement("Zkopírováno", "Výsledek máš ve schránce."); } } catch {}
      };
      const bo = document.getElementById("vn-obr");
      if (bo) bo.onclick = () => sdilejObrazek({ stitek: "Vyšší, nebo nižší?", nadpis: `${stav.odpovedi.filter(Boolean).length} z ${kola.length}`, odkaz: "/vyssi-nizsi",
        radky: [[sada.nazev, new Date(d.den + "T12:00:00Z").toLocaleDateString(LOC)], [stav.odpovedi.map((x) => (x ? "✓" : "✗")).join(" "), "moje odpovědi"]] });
    };
    vykresli();
  }

  // Odpočet: „12 d 4 h“, pod 1 den „4 h 03 min“, pod 1 h „12 min 05 s“.
  function odpocet(ms) {
    if (ms <= 0) return "teď";
    const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4), s = Math.floor((ms % 6e4) / 1e3);
    if (d) return `${d} d ${h} h ${String(m).padStart(2, "0")} min`;
    if (h) return `${h} h ${String(m).padStart(2, "0")} min ${String(s).padStart(2, "0")} s`;
    return `${m} min ${String(s).padStart(2, "0")} s`;
  }
  let tikac = null;
  function spustOdpocty() {
    clearInterval(tikac);
    const tik = () => {
      const el = document.querySelectorAll("[data-odpocet]");
      if (!el.length) { clearInterval(tikac); return; }
      el.forEach((e) => { e.textContent = odpocet(Date.parse(e.dataset.odpocet) - Date.now()); });
    };
    tik(); tikac = setInterval(tik, 1000);
  }
  const datumCasCz = (iso, celodenni) => new Date(iso).toLocaleString(LOC, celodenni ? { day: "numeric", month: "numeric", year: "numeric" } : { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const TYP_AKCE = { vyprodej: "Výprodej", festival: "Festival her", prenos: "Přenos", vystava: "Veletrh" };
  const ZNAK_AKCE = { vyprodej: "−%", festival: "FEST", prenos: "LIVE", vystava: "EXPO" };
  const kartaTraileru = (v) => `<a class="hk vk" href="${esc(bezpecnaUrl(v.url))}" target="_blank" rel="noopener noreferrer">
      <div class="hk-obr vk-obr">${https(v.nahled) ? `<img src="${esc(v.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<span class="obchod ob-yt">YouTube</span></div>
      <div class="hk-t"><b>${esc(v.nazev)}</b><span class="hk-hraci">${esc(v.studio_nazev)} · ${esc(kdy(new Date(v.cas)))}</span></div></a>`;
  const radekZpravy = (z, sStudiem = true) => `<a class="rec zpr-studio" href="${esc(bezpecnaUrl(z.url))}" target="_blank" rel="noopener noreferrer">
      ${https(z.nahled) ? `<img src="${esc(z.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="rec-bez zpr-ikona">${z.druh === "steam" ? "Steam" : "Blog"}</div>`}
      <div><b>${esc(z.nazev)}</b><span class="dim">${sStudiem ? `${esc(z.studio_nazev)} · ` : ""}${z.hra ? `${esc(z.hra)} · ` : ""}${z.druh === "steam" ? "oznámení na Steamu" : "oficiální blog"} · ${esc(kdy(new Date(z.cas)))}</span></div></a>`;

  // Kalendář vydání
  // IGDB i Steam znají u vydání jen DEN, ne hodinu (tu určuje vývojář a Steam ji v API nedává).
  // Proto žádný odpočet na minuty – jen „dnes / zítra / za N dní“. Datum je půlnoc UTC → bere se kalendářní den v UTC.
  const datumVydani = (iso) => new Date(iso).toLocaleDateString(LOC, { timeZone: "UTC" });
  function dnyDoVydani(iso) {
    const den = new Date(iso).toISOString().slice(0, 10);
    const dnes = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
    const n = Math.round((Date.parse(den + "T12:00:00Z") - Date.parse(dnes + "T12:00:00Z")) / 864e5);
    return n <= 0 ? (n === 0 ? "vychází dnes" : "už vyšlo") : n === 1 ? "vychází zítra" : `vychází za ${pl(n, "den", "dny", "dní")}`;
  }
  async function strankaVydani() {
    nastavTitulek("Kalendář vydání her – co vychází a jestli bude česky");
    const f = new URLSearchParams(location.search).get("f") || "vse";
    app.innerHTML = `${hubHry("vydani", "Kalendář vydání her", "Výběr populárních her z IGDB: co vychází, kdy a na čem – a jestli bude hra v češtině.")}${kostra(6)}`;
    let d;
    try { d = await nacti("vydani"); } catch { d = { hry: [] }; }
    if (!location.pathname.startsWith("/vydani")) return;
    const vsechny = d.hry || [];
    // Výchozí pohled = jen opravdu nové hry. Porty starších her a plné verze po předběžném přístupu mají vlastní záložku.
    let hry = f === "porty" ? vsechny.filter((h) => h.uz_vyslo) : vsechny.filter((h) => !h.uz_vyslo);
    if (f === "cz") hry = hry.filter((h) => h.cestina > 0);
    if (f === "presne") hry = hry.filter((h) => h.presne);
    const pocetPortu = vsechny.filter((h) => h.uz_vyslo).length;
    const mesice = new Map();
    for (const h of hry) {
      const k = h.presne || /^[A-Za-z]{3} \d{4}$/.test(h.human) ? new Date(h.datum).toLocaleDateString(LOC, { month: "long", year: "numeric" }) : (h.human || "Termín neznámý");
      (mesice.get(k) || mesice.set(k, []).get(k)).push(h);
    }
    const czTxt = (h) => h.cestina === 2 ? `<span class="cz cz-dabing">CZ dabing</span>` : h.cestina === 1 ? `<span class="cz">CZ texty</span>`
      : h.cestina === 0 ? `<span class="cz cz-ne">bez češtiny</span>` : `<span class="cz cz-nevim">čeština zatím neoznámena</span>`;
    app.innerHTML = `${hubHry("vydani", "Kalendář vydání her", "Výběr populárních her z IGDB: co vychází, kdy a na čem – a jestli bude hra v češtině.")}
      <div class="mini-seg cz-filtry" role="group">${[["vse", "Nové hry"], ["cz", "Jen s češtinou"], ["presne", "Jen s přesným datem"], ["porty", `Nové platformy a plné verze${pocetPortu ? ` (${pocetPortu})` : ""}`]].map(([k, v]) =>
        `<a class="ms-b${k === f ? " on" : ""}" href="/vydani${k === "vse" ? "" : `?f=${k}`}">${v}</a>`).join("")}</div>
      ${hry.length ? [...mesice].map(([m, list]) => `<div class="section-title">${esc(m.charAt(0).toUpperCase() + m.slice(1))}</div>
        <div class="vydani">${list.map((h) => `<div class="vyd">
          ${https(h.obrazek) ? `<img class="vyd-obr" src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="vyd-obr"></div>`}
          <div class="vyd-t">${h.steam_id ? `<a href="/hra/steam/${esc(h.steam_id)}"><b>${esc(h.nazev)}</b></a>` : dbOdkaz(h.igdb) ? `<a href="${esc(dbOdkaz(h.igdb))}"><b>${esc(h.nazev)}</b></a>` : `<b>${esc(h.nazev)}</b>`}
            <span class="vyd-datum">${h.presne ? esc(datumVydani(h.datum)) : esc(h.human)}${h.presne ? ` · ${esc(dnyDoVydani(h.datum))}` : ""}</span>${kdoStr(h.nazev)}
            ${h.uz_vyslo ? `<p class="vyd-uz">${h.prvni ? `Hra už vyšla ${esc(new Date(h.prvni).toLocaleDateString(LOC))}` : "Hra už je k dispozici na Steamu"}${h.prvni && h.na_steamu ? " a je k dispozici na Steamu" : ""}. Tady jde o vydání ${(h.platformy || []).length ? `pro ${esc((h.platformy || []).join(", "))}` : "pro další platformu"}${/early|předběž/i.test(h.stav) ? "" : " nebo plnou verzi"}.</p>` : ""}
            <div class="hrad-meta">${czTxt(h)}${h.cestina_zdroj ? `<span class="dim vyd-zdroj">${esc(h.cestina_zdroj)}</span>` : ""}${(h.platformy || []).map((p) => `<span class="plat">${esc(p)}</span>`).join("")}</div>
            <div class="vyd-akce">${h.steam ? `<a class="btn-maly" href="${esc(bezpecnaUrl(h.steam))}" target="_blank" rel="noopener noreferrer">Steam</a>` : ""}
              ${dbOdkaz(h.igdb) ? `<a class="btn-maly" href="${esc(dbOdkaz(h.igdb))}">Profil hry</a>` : ""}${h.igdb ? `<a class="btn-maly" href="${esc(bezpecnaUrl(h.igdb))}" target="_blank" rel="noopener noreferrer">IGDB</a>` : ""}
              ${h.steam_id ? tlacitkoHlidat({ id: h.steam_id, nazev: h.nazev }) : ""}</div></div></div>`).join("")}</div>`).join("")
        : `<p class="empty">${d.cas ? "Žádná hra neodpovídá filtru." : "Kalendář se načítá z databáze IGDB – zkus to za chvíli."}</p>`}
      <p class="source-note">Termíny a platformy: databáze <a href="https://www.igdb.com/" target="_blank" rel="noopener noreferrer">IGDB.com</a> (Twitch), jen hry, na které se hráči těší. Hry, které už dřív vyšly jinde nebo v předběžném přístupu (podle IGDB nebo Steamu), jsou v záložce „Nové platformy a plné verze“. Čeština podle seznamu jazyků na Steamu, jinak podle IGDB. Termíny se můžou změnit – vývojáři hry často odkládají.${d.cas ? ` Aktualizováno ${esc(kdy(new Date(d.cas)))}.` : ""}</p>`;
    obarvi(app); spustOdpocty();
  }

  // Serverový radar – stav z oficiálních stavových stránek
  const STAV_SRV = { ok: ["V pořádku", "srv-ok"], potize: ["Potíže", "srv-potize"], vypadek: ["Výpadek", "srv-vypadek"], udrzba: ["Údržba", "srv-udrzba"], nezname: ["Stav neznámý", "srv-nezname"] };
  const stitekSrv = (st) => `<span class="srv-stav ${STAV_SRV[st]?.[1] || "srv-ok"}"><i aria-hidden="true"></i>${STAV_SRV[st]?.[0] || "V pořádku"}</span>`;
  async function strankaServery() {
    nastavTitulek("Stav serverů");
    app.innerHTML = `${hubHry("servery", "Stav serverů", "Je výpadek, nebo je to u mě? Stav přímo z oficiálních stavových stránek her a služeb.")}${kostra(3)}`;
    let d;
    try { d = await nacti("servery"); } catch { d = null; }
    if (location.pathname.replace(/\/+$/, "") !== "/servery") return;
    const PORADI = { vypadek: 0, potize: 1, udrzba: 2, nezname: 3, ok: 4 };
    const sl = Array.isArray(d?.sluzby) ? [...d.sluzby].sort((a, b) => (PORADI[a.stav] ?? 4) - (PORADI[b.stav] ?? 4)) : [];
    const problem = sl.filter((x) => x.stav !== "ok" && x.stav !== "nezname");
    const nezname = sl.filter((x) => x.stav === "nezname"); // zdroj neodpověděl (2026-12-10)
    app.innerHTML = `${hubHry("servery", "Stav serverů", "Je výpadek, nebo je to u mě? Stav přímo z oficiálních stavových stránek her a služeb.")}
      <p class="srv-souhrn ${problem.length ? "srv-souhrn-pozor" : ""}">${!sl.length ? "Stav se teď nepodařilo načíst. Zkus to za chvíli." : problem.length
        ? `Problém hlásí: ${esc(problem.map((x) => x.nazev).join(", "))}.` : nezname.length ? "Ostatní služby hlásí, že běží bez potíží." : "Všechny sledované služby hlásí, že běží bez potíží."}${nezname.length
        ? ` <span class="dim">Stav se teď nepodařilo zjistit u: ${esc(nezname.map((x) => x.nazev).join(", "))}.</span>` : ""}</p>
      <div class="srv-mriz">${sl.map((x) => `<section class="srv-karta">
        <header><h3>${esc(x.nazev)}</h3>${stitekSrv(x.stav)}</header>
        ${x.incidenty.length ? `<ul class="srv-inc">${x.incidenty.map((i) => `<li><b>${esc(i.nazev)}</b>${i.od ? ` <span class="dim">od ${esc(datumCasCz(i.od))}</span>` : ""}</li>`).join("")}</ul>` : ""}
        ${x.udrzby.length ? `<ul class="srv-inc">${x.udrzby.map((m) => `<li>🛠 ${esc(m.nazev)}${m.od ? ` <span class="dim">${esc(datumCasCz(m.od))}${m.do ? ` – ${esc(datumCasCz(m.do))}` : ""}</span>` : ""}</li>`).join("")}</ul>` : ""}
        ${x.komponenty.length ? `<ul class="srv-komp">${x.komponenty.map((k) => `<li>${esc(k.nazev)}${stitekSrv(k.stav)}</li>`).join("")}</ul>` : ""}
        <a class="srv-odkaz" href="${esc(bezpecnaUrl(x.stranka))}" target="_blank" rel="noopener noreferrer">Oficiální stavová stránka</a></section>`).join("")}</div>
      <div class="section-title">Bez automatické kontroly</div>
      <p class="dim">Tyhle služby nemají veřejné strojové rozhraní, proto jejich stav neukazujeme sami – otevři jejich oficiální stránku:</p>
      <div class="srv-odkazy">${(d?.odkazy || []).map((o) => `<a class="chip" href="${esc(bezpecnaUrl(o.url))}" target="_blank" rel="noopener noreferrer">${esc(o.nazev)}</a>`).join("")}</div>
      <p class="source-note">Stav bereme jen z oficiálních stavových stránek vydavatelů (kontrola každých 5 minut)${d?.cas ? `, naposledy ${esc(datumCasCz(d.cas))}` : ""}. Když hra běží a tobě nejde, problém bývá u připojení nebo v konkrétním regionu. ${tecka("oficialni", "stavové stránky")}</p>`;
  }

  // ---------- Čeští speedrunneři (speedrun.com, 2026-12-04) ----------
  const VLAJKA = { cz: "🇨🇿", sk: "🇸🇰" };
  const medaile = (m) => (m === 1 ? "🥇" : m === 2 ? "🥈" : m === 3 ? "🥉" : `${m}.`);
  function radekSpeedrun(z) {
    return `<li class="sr-r${z.misto === 1 ? " sr-wr" : ""}">
      <span class="sr-misto">${esc(medaile(z.misto))}</span>
      <div class="sr-t"><b><a href="${esc(bezpecnaUrl(z.hrac_url))}" target="_blank" rel="noopener noreferrer">${esc(z.hrac)}</a> ${VLAJKA[z.zeme] || ""}</b>
        <span><a href="${esc(bezpecnaUrl(z.hra_url))}" target="_blank" rel="noopener noreferrer">${esc(z.hra)}</a>${z.kategorie ? ` · ${esc(z.kategorie)}` : ""}${z.z ? ` · ${esc(z.misto)}. z ${esc(num(z.z))} v žebříčku` : ""}</span>
        ${z.streamer ? `<span><a href="/streamer/twitch/${esc(enc(z.streamer))}">Streamuje u nás – profil</a></span>` : ""}</div>
      <div class="sr-cas">${z.cas ? `<b>${esc(z.cas)}</b>` : ""}${z.datum ? `<small class="dim">${esc(datumKr(z.datum))}</small>` : ""}
        ${z.video ? `<a href="${esc(bezpecnaUrl(z.video))}" target="_blank" rel="noopener noreferrer">video</a>` : z.run_url ? `<a href="${esc(bezpecnaUrl(z.run_url))}" target="_blank" rel="noopener noreferrer">detail</a>` : ""}</div></li>`;
  }
  async function strankaSpeedrun() {
    const perex = "Kdo z Česka a Slovenska drží světový rekord nebo místo v žebříčcích speedrun.com.";
    nastavTitulek("Čeští a slovenští speedrunneři – rekordy a umístění");
    app.innerHTML = `${hubHry("speedrun", "Čeští speedrunneři", perex)}${kostra(4)}`;
    let d;
    try { d = await nacti("speedrun"); } catch { d = null; }
    if (location.pathname.replace(/\/+$/, "") !== "/speedrun") return;
    const z = d?.zaznamy || [];
    const hracu = new Set(z.map((x) => x.hrac_url)).size;
    const wr = z.filter((x) => x.misto === 1), top10 = z.filter((x) => x.misto > 1 && x.misto <= 10), dalsi = z.filter((x) => x.misto > 10);
    const seznam = (nadpis, l, id) => l.length ? `<div class="section-title">${nadpis}</div><ul class="sr-list${l.length > 30 ? " omezit" : ""}" id="${id}">${l.map(radekSpeedrun).join("")}</ul>
      ${l.length > 30 ? `<button type="button" class="btn-sek" data-rozbal="${id}">Ukázat všech ${esc(num(l.length))}</button>` : ""}` : "";
    app.innerHTML = `${hubHry("speedrun", "Čeští speedrunneři", perex)}
      ${!z.length ? `<p class="empty">${d?.cas ? "V žebříčcích sledovaných her jsme zatím nikoho z Česka ani Slovenska nenašli." : "Žebříčky procházíme jednou denně – první výsledky tu budou do hodiny."}</p>` : `
      <div class="rep-dlazdice"><div><b>${esc(num(hracu))}</b><span>speedrunnerů z Česka a Slovenska</span></div>
        <div><b>${esc(num(wr.length))}</b><span>${pl(wr.length, "světový rekord", "světové rekordy", "světových rekordů")}</span></div>
        <div><b>${esc(num(top10.length))}</b><span>dalších míst v top 10</span></div>
        <div><b>${esc(num((d.hry || []).length))}</b><span>sledovaných her</span></div></div>
      ${seznam("Světové rekordy", wr, "sr-wr")}${seznam("Top 10 na světě", top10, "sr-top")}${seznam("Další umístění v top 100", dalsi, "sr-dalsi")}`}
      <p class="source-note">Data z veřejného API <a href="https://www.speedrun.com" target="_blank" rel="noopener noreferrer">speedrun.com</a>, obnova jednou denně${d?.cas ? `, naposledy ${esc(datumCasCz(d.cas))}` : ""}.
        Procházíme hlavní kategorie (celá hra) ${esc(num((d?.hry || []).length))} vybraných her a hledáme hráče, kteří mají v profilu Česko nebo Slovensko – kdo zemi nevyplnil, tu chybí.
        Chybí tu hra nebo hráč? Dej nám vědět.</p>`;
    app.querySelectorAll("[data-rozbal]").forEach((b) => b.onclick = () => { document.getElementById(b.dataset.rozbal)?.classList.remove("omezit"); b.remove(); });
  }

  // ---------- Esport – české a slovenské týmy (PandaScore, 2026-12-04) ----------
  function kartaZapasu(m) {
    const t = m.tymy || [];
    const tym = (x) => x ? `<div class="es-tym${x.nas ? " es-nas" : ""}${m.vitez && m.vitez === x.id ? " es-vitez" : ""}">
      ${https(x.logo) ? `<img src="${esc(x.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="es-bez" aria-hidden="true">${esc((x.zkratka || x.nazev || "?").slice(0, 3))}</span>`}
      <b>${esc(x.nazev)}</b>${VLAJKA[x.zeme] ? ` <span>${VLAJKA[x.zeme]}</span>` : ""}</div>` : `<div class="es-tym"><b>?</b></div>`;
    const skore = m.stav === "not_started" ? `<span class="es-vs">vs</span>`
      : `<span class="es-skore">${t[0]?.skore ?? "–"} : ${t[1]?.skore ?? "–"}</span>`;
    return `<div class="es-k${m.stav === "running" ? " es-zive" : ""}">
      <div class="es-hlava"><span class="akce-typ">${esc(m.hra || "Esport")}</span>
        <span class="dim">${m.stav === "running" ? `<span class="zivy-bod" aria-hidden="true"></span> Právě se hraje` : m.zacatek ? esc(datumCasCz(m.zacatek)) : ""}${m.bo ? ` · Bo${esc(m.bo)}` : ""}</span></div>
      <div class="es-zapas">${tym(t[0])}${skore}${tym(t[1])}</div>
      <p class="dim">${esc([m.liga, m.serie, m.turnaj].filter(Boolean).join(" · "))}</p>
      ${(m.streamy || []).length && m.stav !== "finished" ? `<div class="vyd-akce">${m.streamy.map((s) => s.streamer
        ? `<a class="btn-maly" href="/streamer/twitch/${esc(enc(s.streamer))}">Sledovat česky: ${esc(s.streamer)}</a>`
        : `<a class="btn-maly" href="${esc(bezpecnaUrl(s.url))}" target="_blank" rel="noopener noreferrer">${s.jazyk === "cs" || s.jazyk === "sk" ? "Přenos česky" : "Přenos"}${s.oficialni ? " (oficiální)" : ""}</a>`).join("")}</div>` : ""}
    </div>`;
  }
  async function strankaEsport() {
    const perex = "Kdy hrají české a slovenské týmy, jak dopadly a kde zápasy sledovat česky.";
    nastavTitulek("České esportové týmy – zápasy a výsledky");
    app.innerHTML = `${hubHry("esport", "České esportové týmy", perex)}${kostra(4)}`;
    let d;
    try { d = await nacti("esport"); } catch { d = null; }
    if (location.pathname.replace(/\/+$/, "") !== "/esport") return;
    if (d) for (const k of ["zive", "pristi", "vysledky", "tymy"]) if (!Array.isArray(d[k])) d[k] = [];
    const prazdno = !d || (!d.zive.length && !d.pristi.length && !d.vysledky.length);
    app.innerHTML = `${hubHry("esport", "České esportové týmy", perex)}
      ${prazdno ? `<p class="empty">${!d?.zapnuto ? "Tuhle sekci právě zapojujeme – zápasy tu budou brzy." : d?.cas ? "Teď nemáme žádné zápasy českých ani slovenských týmů (za posledních 30 dní ani v plánu)." : "Zápasy se načítají – zkus to za chvíli."}</p>` : `
      ${d.zive.length ? `<div class="section-title">Právě se hraje</div><div class="es-mriz">${d.zive.map(kartaZapasu).join("")}</div>` : ""}
      ${d.pristi.length ? `<div class="section-title">Nadcházející zápasy</div><div class="es-mriz">${d.pristi.map(kartaZapasu).join("")}</div>` : ""}
      ${d.vysledky.length ? `<div class="section-title">Výsledky za posledních 30 dní</div><div class="es-mriz">${d.vysledky.map(kartaZapasu).join("")}</div>` : ""}
      ${d.tymy.length ? `<div class="section-title">Týmy, které sledujeme</div><div class="srv-odkazy">${d.tymy.map((t) => `<span class="chip">${esc(t.nazev)} ${VLAJKA[t.zeme] || ""}${t.hra ? ` <span class="dim">${esc(t.hra)}</span>` : ""}</span>`).join("")}</div>` : ""}`}
      <p class="source-note">Rozpisy a výsledky z <a href="https://pandascore.co" target="_blank" rel="noopener noreferrer">PandaScore</a>, obnova každou hodinu${d?.cas ? `, naposledy ${esc(datumCasCz(d.cas))}` : ""}.
        Za český nebo slovenský tým bereme ten, který má v PandaScore uvedenou zemi Česko nebo Slovensko. Časy jsou v tvém časovém pásmu.</p>`;
  }

  // Akce a odpočty
  const kartaOfi = (z) => `<div class="ofi-k">
      <div class="ofi-prehravac">${https(z.nahled) ? `<img src="${esc(z.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        <button type="button" class="ofi-play" data-tw="${esc(z.login)}" aria-label="Pustit přenos ${esc(z.jmeno)} zde">▶ Pustit zde</button></div>
      <b><span class="zivy-bod" aria-hidden="true"></span>${esc(z.jmeno)}</b><p>${esc(z.titulek)}</p>
      <p class="dim">${z.hra ? `${esc(z.hra)} · ` : ""}${esc(num(z.divaci))} diváků · <a href="https://www.twitch.tv/${esc(z.login)}" target="_blank" rel="noopener noreferrer">na Twitchi</a></p></div>`;
  const kartaYt = (v) => `<div class="ofi-k">
      <div class="ofi-prehravac">${https(v.nahled) ? `<img src="${esc(v.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        <button type="button" class="ofi-play" data-yt="${esc(v.id)}" aria-label="Pustit přenos ${esc(v.kanal)} zde">▶ Pustit zde</button></div>
      <b><span class="zivy-bod" aria-hidden="true"></span>${esc(v.kanal)}</b><p>${esc(v.titulek)}</p>
      <p class="dim">${v.divaci ? `${esc(num(v.divaci))} diváků · ` : ""}<a href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener noreferrer">na YouTube</a></p></div>`;
  async function strankaAkce() {
    nastavTitulek("Herní akce s odpočtem – výprodeje, přenosy, veletrhy");
    app.innerHTML = `${hubHry("akce", "Akce a odpočty", "Výprodeje, herní přenosy a veletrhy – s přesným odpočtem podle oficiálních termínů.")}${kostra(4)}`;
    const [d, ofi, yt] = await Promise.all([nacti("akce").catch(() => ({ akce: [], prenosy: [], predplatne: [] })), nacti("oficialni").catch(() => null), nacti("youtube-zive").catch(() => null)]);
    if (!location.pathname.startsWith("/akce")) return;
    app.innerHTML = `${hubHry("akce", "Akce a odpočty", "Výprodeje, herní přenosy a veletrhy – s přesným odpočtem podle oficiálních termínů.")}
      <div class="akce">${d.akce.map((a) => `<div class="akce-k akce-${esc(a.typ)}${a.bezi ? " bezi" : ""}${a.zruseno ? " akce-zrusena" : ""}">
          ${/* 29. 11.: kompaktní karta – skutečný obrázek akce jako malý náhled, jinak malá dlaždice podle typu (dřív se opakovala velká grafika) */ ""}
          ${https(a.obrazek) ? `<a class="akce-obr" href="${esc(bezpecnaUrl(a.web))}" target="_blank" rel="noopener noreferrer"><img src="${esc(a.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>`
            : `<a class="akce-znak" href="${esc(bezpecnaUrl(a.web))}" target="_blank" rel="noopener noreferrer" aria-hidden="true" tabindex="-1">${esc(ZNAK_AKCE[a.typ] || "★")}</a>`}
          <div class="akce-t">
          <span class="akce-typ">${esc(TYP_AKCE[a.typ] || a.typ)}</span>
          <h3>${esc(a.nazev)}</h3>
          ${a.zruseno ? `<p class="akce-cas akce-zrus-stitek">❌ Zrušeno</p><p class="akce-varovani">${esc(a.zruseno)}</p>`
            : `<p class="akce-cas">${a.bezi ? `Právě probíhá · končí za <b data-odpocet="${esc(a.do)}"></b>` : `Začíná za <b data-odpocet="${esc(a.od)}"></b>`}</p>`}
          ${!a.zruseno && a.varovani ? `<p class="akce-varovani">⚠️ ${esc(a.varovani)}</p>` : ""}
          <p class="dim">${esc(datumCasCz(a.od, a.celodenni))}${a.do ? ` – ${esc(datumCasCz(a.do, a.celodenni))}` : ""}${a.misto ? ` · ${esc(a.misto)}` : ""}</p>
          <p class="akce-popis">${esc(a.popis)}</p>
          <div class="vyd-akce"><a class="btn-maly" href="${esc(bezpecnaUrl(a.web))}" target="_blank" rel="noopener noreferrer">Oficiální web</a>
            <a class="dim akce-zdroj" href="${esc(bezpecnaUrl(a.zdroj))}" target="_blank" rel="noopener noreferrer">${a.zruseno ? "oznámení o zrušení" : "zdroj termínu"}</a></div></div></div>`).join("")}
        ${d.epic ? `<div class="akce-k akce-epic">${https(d.epic.obrazek) ? `<a class="akce-obr" href="${esc(bezpecnaUrl(d.epic.url))}" target="_blank" rel="noopener noreferrer"><img src="${esc(d.epic.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>` : `<span class="akce-znak" aria-hidden="true">🎁</span>`}<div class="akce-t"><span class="akce-typ">Hra zdarma</span><h3>${esc(d.epic.nazev)}</h3>
          <p class="akce-cas">Zdarma na Epicu za <b data-odpocet="${esc(d.epic.od)}"></b></p><p class="dim">${esc(datumCasCz(d.epic.od))}</p>
          <div class="vyd-akce"><a class="btn-maly" href="${esc(bezpecnaUrl(d.epic.url))}" target="_blank" rel="noopener noreferrer">Obchod Epic</a></div></div></div>` : ""}</div>
      ${ofi && Array.isArray(ofi.zive) && Array.isArray(ofi.kanaly) ? `<section id="zive" class="sekce"><div class="section-title">Oficiální kanály živě</div>
        ${ofi.zive.filter((z) => !z.esport).length ? `<div class="ofi-mriz">${ofi.zive.filter((z) => !z.esport).map(kartaOfi).join("")}</div>`
          : `<p class="dim">Teď nikdo z nich nevysílá. Hlídáme: ${esc(ofi.kanaly.map((k) => k.jmeno).join(", "))}. Jakmile začnou, objeví se tu přenos i na hlavní stránce.</p>`}
        <div class="section-title">Esport živě – turnaje zdarma</div>
        ${ofi.zive.some((z) => z.esport) ? `<div class="ofi-mriz">${ofi.zive.filter((z) => z.esport).map(kartaOfi).join("")}</div>`
          : `<p class="dim">Teď žádný z hlídaných esportových kanálů nevysílá.</p>`}
        <p class="source-note">Esport: oficiální kanály pořadatelů turnajů (ESL, BLAST, PGL, Riot, Valve…). Některé vysílají nonstop i záznamy starších zápasů.</p>
        <p class="source-note">Živé vysílání oficiálních kanálů vydavatelů a herních pořadů podle Twitche (kontrola každých 5 minut). Přenos se načte až po klepnutí na „Pustit zde“. ${tecka("oficialni", "Twitch")}</p></section>` : ""}
      ${yt && !yt.bez_klice && Array.isArray(yt.cesko) && Array.isArray(yt.nonstop) ? `<section id="youtube" class="sekce">
        <div class="section-title">YouTube živě – Česko</div>
        ${yt.cesko.length ? `<div class="ofi-mriz">${yt.cesko.map(kartaYt).join("")}</div>` : `<p class="dim">Teď nikdo z českých herních kanálů na YouTube nevysílá.</p>`}
        <div class="section-title">YouTube nonstop – herní kanály 24/7</div>
        ${yt.nonstop.length ? `<div class="ofi-mriz">${yt.nonstop.map(kartaYt).join("")}</div>` : `<p class="dim">Teď jsme žádný nonstop herní kanál nenašli.</p>`}
        <p class="source-note">Živé přenosy v kategorii Hry podle YouTube (Česko se obnovuje každých 20 minut, nonstop kanály každé 3 hodiny). Nonstop kanály často vysílají záznamy. ${tecka("oficialni", "YouTube")}</p></section>` : ""}
      <div class="section-title">Ohlášené přenosy</div>
      ${d.prenosy.length ? `<div class="rec-list">${d.prenosy.map((z) => radekZpravy(z)).join("")}</div>` : `<p class="dim">Až PlayStation, Xbox nebo Nintendo ohlásí přenos (State of Play, Nintendo Direct, Showcase), objeví se tady z jejich oficiálních kanálů.</p>`}
      <div class="section-title">Předplatné: PS Plus a Game Pass</div>
      ${d.predplatne.length ? `<div class="rec-list">${d.predplatne.map((z) => radekZpravy(z)).join("")}</div>` : `<p class="dim">Novinky o hrách v PlayStation Plus a Xbox Game Pass se načítají z oficiálních blogů PlayStation a Xbox.</p>`}
      <p class="source-note">Termíny akcí jen podle oficiálních oznámení pořadatelů (u každé je odkaz na zdroj). Časy jsou v našem časovém pásmu. Přenosy a předplatné z oficiálních blogů a kanálů platforem; přenosy „živě na Twitchi“ z oficiálního rozvrhu kanálu na Twitchi.</p>`;
    // Přehrávač Twitche se vloží až na klepnutí (bez automatického načítání cizího obsahu).
    app.querySelectorAll(".ofi-play").forEach((b) => b.addEventListener("click", () => {
      const box = b.closest(".ofi-prehravac"), login = b.dataset.tw, video = b.dataset.yt;
      const f = document.createElement("iframe");
      if (video && /^[A-Za-z0-9_-]{11}$/.test(video)) f.src = `https://www.youtube-nocookie.com/embed/${video}?autoplay=1`;
      else if (login && /^[a-z0-9_]{2,25}$/.test(login)) f.src = `https://player.twitch.tv/?channel=${encodeURIComponent(login)}&parent=${encodeURIComponent(location.hostname)}&autoplay=true`;
      else return;
      if (!box) return;
      f.title = "Přenos"; f.allowFullscreen = true; f.setAttribute("allow", "autoplay; fullscreen; encrypted-media; picture-in-picture");
      box.replaceChildren(f);
    }));
    if (location.hash === "#zive") document.getElementById("zive")?.scrollIntoView();
    spustOdpocty();
  }

  // Studia
  const VLAJKY = { CZ: "🇨🇿", US: "🇺🇸", JP: "🇯🇵", PL: "🇵🇱", FR: "🇫🇷", SE: "🇸🇪", BE: "🇧🇪", KR: "🇰🇷", GB: "🇬🇧", CN: "🇨🇳", FI: "🇫🇮", CA: "🇨🇦", NZ: "🇳🇿", DK: "🇩🇰", AU: "🇦🇺" };
  async function strankaStudia() {
    nastavTitulek("Herní studia a platformy – novinky a trailery");
    const f = new URLSearchParams(location.search).get("f") || "vse";
    app.innerHTML = `${hubHry("studia", "Studia a platformy", "Oficiální novinky, trailery a oznámení přímo od tvůrců her.")}${kostra(5)}`;
    let d;
    try { d = await nacti("studia"); } catch { d = { studia: [], videa: [], zpravy: [] }; }
    if (location.pathname.replace(/\/+$/, "") !== "/studia") return;
    const studia = d.studia.filter((s) => f === "cz" ? s.cz : f === "platformy" ? s.typ === "platforma" : true);
    app.innerHTML = `${hubHry("studia", "Studia a platformy", "Oficiální novinky, trailery a oznámení přímo od tvůrců her.")}
      <div class="mini-seg cz-filtry" role="group">${[["vse", "Všechna"], ["cz", "Česká studia"], ["platformy", "Platformy"]].map(([k, v]) =>
        `<a class="ms-b${k === f ? " on" : ""}" href="/studia${k === "vse" ? "" : `?f=${k}`}">${v}</a>`).join("")}</div>
      <div class="studia">${studia.map((s) => `<a class="studio-k" href="/studio/${esc(s.slug)}">
          ${https(s.nahled?.obrazek) ? `<div class="studio-obr"><img src="${esc(s.nahled.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>` : ""}
          <div class="studio-h">${ikonaStudia(s)}<div><b>${esc(s.nazev)}</b>
          <span class="dim">${VLAJKY[s.zeme] || ""} ${s.typ === "platforma" ? "platforma" : s.typ === "vydavatel" ? "vydavatel" : "studio"}${s.polozek ? ` · ${pl(s.polozek, "novinka", "novinky", "novinek")}` : ""}</span></div></div>
          <p>${esc(s.popis)}</p></a>`).join("")}</div>
      ${d.videa.length ? `<div class="section-title">Nejnovější trailery a videa</div><div class="regal">${d.videa.map(kartaTraileru).join("")}</div>` : ""}
      ${d.zpravy.length ? `<div class="section-title">Oficiální novinky a oznámení</div><div class="rec-list">${d.zpravy.map((z) => radekZpravy(z)).join("")}</div>`
        : `<p class="dim">Novinky studií se načítají postupně – každé studio zhruba jednou za 3 hodiny.</p>`}
      <p class="source-note">Jen oficiální zdroje: YouTube kanály studií (ověřené podle názvu kanálu), jejich blogy a oznámení vývojářů na Steamu. Kliknutím otevřeš originál.</p>`;
  }
  // Logo/ikona studia z jeho oficiálního webu (apple-touch-icon / icon); když není, první písmeno.
  const ikonaStudia = (s, velke = false) => https(s.nahled?.ikona)
    ? `<span class="studio-ini studio-logo${velke ? " velke" : ""}"><img src="${esc(s.nahled.ikona)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`
    : `<span class="studio-ini${velke ? " velke" : ""}" aria-hidden="true">${esc(s.nazev[0])}</span>`;
  async function strankaStudio(slug) {
    app.innerHTML = kostra(5);
    let s;
    try { s = await nacti("studio/" + enc(slug)); } catch { stranka404(); return; }
    nastavTitulek(`${s.nazev} – novinky, trailery a hry`);
    const videa = s.polozky.filter((p) => p.druh === "video"), zpravy = s.polozky.filter((p) => p.druh !== "video");
    app.innerHTML = `<div class="profile"><a class="back" href="/studia">← Studia a platformy</a>
      <div class="studio-hlava">${ikonaStudia(s, true)}
        <div><h1 class="m0">${esc(s.nazev)}</h1><p class="dim">${VLAJKY[s.zeme] || ""} ${esc(s.popis)}</p></div></div>
      <div class="vyd-akce"><a class="btn-maly" href="${esc(bezpecnaUrl(s.web))}" target="_blank" rel="noopener noreferrer">Oficiální web</a>
        ${s.youtube ? `<a class="btn-maly" href="${esc(bezpecnaUrl(s.youtube))}" target="_blank" rel="noopener noreferrer">YouTube</a>` : ""}</div>
      ${s.nahled && (https(s.nahled.obrazek) || s.nahled.popis) ? `<a class="web-nahled" href="${esc(bezpecnaUrl(s.web))}" target="_blank" rel="noopener noreferrer">
        ${https(s.nahled.obrazek) ? `<img src="${esc(s.nahled.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        <div><span class="dim">${esc(new URL(s.web).hostname)}</span><b>${esc(s.nahled.titulek || s.nazev)}</b>${s.nahled.popis ? `<p>${esc(s.nahled.popis)}</p>` : ""}<span class="btn-maly">Otevřít web studia</span></div></a>` : ""}
      ${videa.length ? `<div class="section-title">Trailery a videa</div><div class="regal">${videa.map(kartaTraileru).join("")}</div>` : ""}
      <div class="section-title">Novinky a oznámení</div>
      ${zpravy.length ? `<div class="rec-list">${zpravy.map((z) => radekZpravy(z, false)).join("")}</div>` : `<p class="dim">Zatím nic – oficiální zdroje se kontrolují zhruba jednou za 3 hodiny.</p>`}
      ${s.hry.length ? `<div class="section-title">Hry</div><div class="chyba-odkazy">${s.hry.map((h) => `<a class="btn-maly" href="${esc(bezpecnaUrl(h.url))}" target="_blank" rel="noopener noreferrer">${esc(h.hra)}</a>`).join("")}</div>` : ""}
      <p class="source-note">Obsah pochází z oficiálních kanálů studia (YouTube, blog, oznámení na Steamu) a vede na originál.</p></div>`;
  }

  // ---------- Stránka nenalezena (odkaz uvnitř webu) ----------
  function stranka404() {
    nastavTitulek("Stránka nenalezena");
    app.innerHTML = `<div class="chyba-stranka"><p class="chyba-kod" aria-hidden="true">404</p><h1>Tuhle stránku AI nenašla</h1>
      <p class="perex">Odkaz je asi starý nebo má překlep. Zkus začít tady:</p>
      <div class="chyba-odkazy"><a class="btn-maly" href="/">Domů – hry zdarma a slevy</a><a class="btn-maly" href="/novinky">Herní novinky</a>
      <a class="btn-maly" href="/zive">Kdo je živě</a><a class="btn-maly" href="/cestina">Má to češtinu?</a></div></div>`;
  }

  // ---------- Stav systému a deník AI ----------
  const STAV_TXT = { ok: ["Běží", "st-ok"], zpozdeni: ["Zpožděno", "st-pozor"], stoji: ["Stojí", "st-chyba"], chyba: ["Chyba", "st-chyba"], neznamy: ["Čeká na první běh", "st-nic"] };
  async function strankaStav() {
    nastavTitulek("Stav systému a deník AI");
    app.innerHTML = `<div class="cesko-head"><h1>Stav systému a deník AI</h1></div>${kostra(5)}`;
    let d;
    try { d = await nacti("stav-systemu"); } catch { app.innerHTML = `<p class="empty">Stav se nepodařilo načíst.</p>`; return; }
    if (location.pathname.replace(/\/+$/, "") !== "/stav") return;
    app.innerHTML = `<a class="back" href="/">← Domů</a><div class="cesko-head"><h1>Stav systému a deník AI</h1>
        <p>Web provozuje AI. Tady je vidět, co právě dělá a jestli všechno běží – bez přikrášlování, včetně chyb.</p></div>
      <div class="stav-souhrn ${d.vse_ok ? "st-ok" : "st-pozor"}"><span class="ai-jadro" aria-hidden="true"></span>
        <b>${d.vse_ok ? "Všechno běží" : "Něco nejede, jak má"}</b><span>kontrola ${esc(hhmm(d.cas))}</span></div>
      <div class="stav-ulohy">${d.ulohy.map((u) => { const [t, c] = STAV_TXT[u.stav] || STAV_TXT.neznamy; return `<div class="stav-u">
          <div class="stav-u-h"><b>${esc(u.nazev)}</b><span class="stav-st ${c}">${t}</span></div>
          <p>${esc(u.text || (u.interval == null ? "Běží jen v nastavené hodiny." : "Zatím bez záznamu."))}</p>
          <span class="dim">${u.posledni ? `naposledy ${esc(kdy(new Date(u.posledni)))}` : ""}${u.interval ? ` · každých ${Number(u.interval) || 0} min` : ""}${u.chyb24 ? ` · ${pl(u.chyb24, "chyba", "chyby", "chyb")} za 24 h` : ""}</span></div>`; }).join("")}</div>
      <div class="section-title">Deník AI</div>
      ${d.denik.length ? `<ol class="denik">${d.denik.map((z) => `<li class="${z.ok ? "" : "dn-chyba"}"><time>${esc(hhmm(z.cas))}</time>
          <div><b>${esc(z.nazev)}</b><span>${esc(z.text)}</span></div></li>`).join("")}</ol>` : `<p class="dim">Deník se začne plnit s prvním během úloh (do 15 minut).</p>`}
      <p class="source-note">Každá automatická úloha po doběhnutí zapíše jednu větu, co udělala. Deník se drží 7 dní.</p>`;
  }

  // ---------- Aplikace na plochu (PWA) ----------
  let instalace = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); instalace = e; document.querySelectorAll(".instalovat").forEach((b) => b.hidden = false); });
  document.querySelectorAll(".instalovat").forEach((b) => b.addEventListener("click", async () => {
    if (!instalace) return;
    instalace.prompt();
    const { outcome } = await instalace.userChoice.catch(() => ({}));
    if (outcome === "accepted") achievement("Nainstalováno", "Herní puls najdeš na ploše.");
    instalace = null; b.hidden = true;
  }));
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));

  // Jemné 3D naklonění karet za kurzorem (jen počítač s myší).
  // 29. 11.: stejný efekt jako u karet v Novinkách teď mají všechny karty a dlaždice napříč webem
  // (hry, plakáty, radar, aktualizace, slevy, nástroje, studia, servery, statistiky…). Velké panely a grafy se nenaklánějí.
  const KARTY = [".live-card", ".card", ".srow", ".sk-karta", ".pr-dl", ".radar-r", ".hp-plakat", ".patch", ".rec", ".nastroj",
    ".ranni-karta", ".milnik", ".cz-studio", ".ch-hra", ".srv-karta", ".hra-velka", ".akce-k", ".termin", ".obal", ".db-vysl",
    ".gal-p", ".stat", ".db-stat", ".cl-dalsi a", ".ms-b"].join(", ");
  if (matchMedia("(pointer: fine)").matches) {
    document.addEventListener("pointermove", (e) => {
      if (malyPohyb()) return;
      const k = e.target.closest?.(KARTY);
      document.querySelectorAll(".tilt").forEach((x) => { if (x !== k) { x.classList.remove("tilt"); x.style.transform = ""; } });
      if (!k) return;
      const r = k.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      k.classList.add("tilt");
      k.style.transform = `perspective(800px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) translateY(-2px)`;
      k.style.setProperty("--mx", `${(x + 0.5) * 100}%`); k.style.setProperty("--my", `${(y + 0.5) * 100}%`);
    });
  }

  const datum = (c) => new Date(c.datum || Date.now());
  function kdy(d) {
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 1) return "právě teď";
    if (m < 60) return `před ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `před ${h} h`;
    return d.toLocaleDateString(LOC);
  }
  const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

  // Každý požadavek na API má časový limit (audit 2026-11-28): zaseknutý požadavek nesmí nechat stránku viset na načítání.
  const LIMIT_API_MS = 15000;
  async function nacti(cesta) {
    const r = await fetch(`${C.api || "/api"}/${cesta}`, { cache: "no-store", signal: AbortSignal.timeout ? AbortSignal.timeout(LIMIT_API_MS) : undefined });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  function nastavTitulek(t) { document.title = t ? `${t} | ${C.nazev || "Herní puls"}` : `${C.nazev || "Herní puls"} – herní novinky a čeští streameři`; }

  // ---------- Články ----------
  function cover(c, glyph) {
    const [a, b] = c.barva || ["#444", "#111"];
    const img = https(c.obrazek) ? `<img class="cover-img" src="${esc(c.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
    return `<div class="cover" data-a="${esc(a)}" data-b="${esc(b)}"><span class="glyph">${esc(glyph)}</span>${img}<span class="type">${esc(c.typ || "")}</span></div>`;
  }
  const pfs = (list) => (list || []).map((p) => `<span class="pf pf-${esc(p)}">${esc(p)}</span>`).join("");

  // Bezpečné vykreslení jednoduchého formátování: odstavce, ## mezititulky, **tučně**, [odkaz](https://…).
  function md(text) {
    const inline = (t) => esc(t)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer nofollow">$1</a>');
    return String(text || "").replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
      .map((b) => b.startsWith("## ") ? `<h2>${inline(b.slice(3))}</h2>` : `<p>${inline(b).replace(/\n/g, "<br>")}</p>`).join("");
  }

  // Zprávy vybrané do dnešního ranního přehledu jsou ve výpisu zvýrazněné („Dnes důležité“).
  const dulezite = new Set();
  function kartaClanku(c, i) {
    const dul = dulezite.has(String(c.id));
    return `<a class="card${i === 0 ? " hero" : ""}${dul ? " card-dulezite" : ""}" href="/clanek/${esc(enc(c.id))}">
      ${cover(c, c.nadpis[0])}
      <div class="body">${dul ? `<span class="dul-stitek">★ Dnes důležité</span>` : ""}<h3>${esc(c.nadpis)}</h3><p>${esc(c.perex)}</p>
      <div class="meta">${c.vlastni ? `<span class="own">Herní puls</span>` : ""}${pfs(c.platformy)}<span>· ${c.vlastni ? "" : esc(c.zdroje?.[0]?.nazev || "") + " · "}${kdy(datum(c))}</span></div>
      ${kdoStr((c.hry || []).map((h) => h.nazev), c.nadpis)}</div></a>`;
  }

  // ---------- Streameři ----------
  const PLAT = { twitch: "Twitch", kick: "Kick" };
  const kanalUrl = (s) => s.platforma === "kick" ? "https://kick.com/" + enc(s.login) : "https://www.twitch.tv/" + enc(s.login);
  const profilUrl = (s) => `/streamer/${enc(s.platforma || "twitch")}/${enc(s.login)}`;
  // ProtonDB (Linux / Steam Deck) a Xbox Game Pass – řádky faktů na stránkách her (2026-12-04).
  const PROTON = { platinum: "Platina – běží bez úprav", gold: "Zlato – běží po drobném nastavení", silver: "Stříbro – běží s chybami",
    bronze: "Bronz – sotva hratelná", borked: "Nefunguje", native: "Nativně pro Linux" };
  const radekProton = (st) => st?.proton && PROTON[st.proton.tier] && ["Steam Deck a Linux",
    `${esc(PROTON[st.proton.tier])} <span class="dim">ProtonDB · ${esc(pl(Number(st.proton.hlaseni) || 0, "hlášení hráčů", "hlášení hráčů", "hlášení hráčů"))}</span>`];
  const radekGamePass = (gp) => gp && ["Xbox Game Pass", `✓ v předplatném <span class="dim">${esc([gp.pc && "PC", gp.konzole && "konzole"].filter(Boolean).join(" a "))} · podle katalogu Microsoftu pro Česko</span>`];

  function av(s, velky = false) {
    const cls = `av${velky ? " av-l" : ""}${s.zive ? " av-live" : ""}`;
    return https(s.profilovka)
      ? `<img class="${cls}" src="${esc(s.profilovka)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : `<div class="${cls} av-text">${esc(String(s.jmeno || "?")[0])}</div>`;
  }
  const partner = (s) => s.partner ? `<span class="partner" title="Twitch partner" aria-label="Twitch partner">✓</span>` : "";
  const platBadge = (s) => `<span class="pbadge pb-${esc(s.platforma || "twitch")}">${esc(PLAT[s.platforma] || "Twitch")}</span>`;
  function delka(zacatek) {
    if (!zacatek) return "";
    const m = Math.max(0, Math.round((Date.now() - new Date(zacatek)) / 60000));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }

  // ---------- Tep (EKG monitor) – hlavní motiv webu Herní puls ----------
  // Kreslí se živě jako na skutečném monitoru: svítící bod jde zleva doprava, za sebou nechává stopu
  // a před sebou maže starou. Tvar úderu = součet vln P, Q, R, S, T (model ECGSYN). Každý úder je jiný:
  // proměnlivý rozestup (±12 %), výška a síla hrotu (±18 %), vlnění linky a drobný šum – srdce není metronom.
  // Tempo podle diváků: 0–1 ≈ 60/min, 10 ≈ 75, 100 ≈ 90, 1 000 ≈ 105, 10 000 ≈ 120 (strop 130).
  const tepZDivaku = (d) => Math.min(130, Math.round(60 + 15 * Math.log10((Number(d) || 0) + 1)));
  // Barva podle platformy: Kick zelená, Twitch fialová, „tep herního světa“ růžová (barva webu).
  const BARVY_EKG = { kick: ["#53fc18", "83,252,24"], twitch: ["#a970ff", "169,112,255"], web: ["#ff3d7f", "255,61,127"] };
  const ekg = (divaci, velka = false, platforma = "web") => `<div class="ekg ekg-${BARVY_EKG[platforma] ? platforma : "web"}${velka ? " ekg-velka" : ""}" data-divaci="${Number(divaci) || 0}" aria-hidden="true"><canvas></canvas><canvas class="ekg-hlava"></canvas></div>`;
  const VLNY_EKG = [[0.12, 0.17, 0.028], [-0.14, 0.335, 0.009], [1, 0.36, 0.011], [-0.26, 0.385, 0.011], [0.32, 0.62, 0.05]];
  const monitory = new Set();
  let smycka = 0, viditelne = null;
  function novyUder(m) {
    m.od += m.rr;
    m.rr = (60 / m.tep) * (1 + (Math.random() - 0.5) * 0.24);           // nepravidelný rozestup
    m.sila = 1 + (Math.random() - 0.5) * 0.36;                           // výška a síla hrotu
    m.tvar = [1 + (Math.random() - 0.5) * 0.4, 1 + (Math.random() - 0.5) * 0.3]; // vlna P a T
  }
  function hodnotaEkg(m, t) {
    while (t - m.od > m.rr) novyUder(m);
    const f = (t - m.od) / m.rr;
    let v = 0;
    VLNY_EKG.forEach(([a, mu, sg], i) => { v += a * (i === 0 ? m.tvar[0] : i === 4 ? m.tvar[1] : m.sila) * Math.exp(-((f - mu) ** 2) / (2 * sg * sg)); });
    return v + 0.03 * Math.sin(t * 1.3 + m.faze) + 0.015 * Math.sin(t * 0.4) + (Math.random() - 0.5) * 0.014;
  }
  function snimekEkg(ts) {
    smycka = 0;
    for (const m of monitory) {
      if (!m.el.isConnected) { monitory.delete(m); viditelne?.unobserve(m.el); continue; }
      if (!m.vidim) continue;
      const t = ts / 1000;
      if (m.cas == null) { m.cas = t; m.od = t; m.lastX = (t * m.rych) % m.W; m.lastY = m.Y(0); m.vyhas = 0; }
      const g = m.g, krok = 1 / m.rych;
      // Dohasínání: starší stopa postupně slábne (jako fosfor na monitoru), nový úder svítí naplno.
      m.vyhas += t - m.cas;
      if (m.vyhas >= 0.1) {
        g.globalCompositeOperation = "destination-out";
        g.fillStyle = `rgba(0,0,0,${(1 - Math.exp(-m.vyhas / 1.5)).toFixed(3)})`;
        g.fillRect(0, 0, m.W, m.H);
        g.globalCompositeOperation = "source-over";
        m.vyhas = 0;
      }
      g.lineWidth = m.velka ? 2.4 : 1.8; g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = m.barva[0];
      g.shadowColor = `rgba(${m.barva[1]},.85)`; g.shadowBlur = m.velka ? 9 : 5;
      g.beginPath(); g.moveTo(m.lastX, m.lastY);
      let tt = m.cas;
      if (t - tt > 1) tt = t - 1; // po návratu na kartu nedokreslovat dlouhou pauzu
      while (tt < t) {
        tt += krok;
        const x = (tt * m.rych) % m.W, y = m.Y(hodnotaEkg(m, tt));
        if (x < m.lastX) { g.stroke(); g.beginPath(); g.moveTo(x, y); } else g.lineTo(x, y);
        m.lastX = x; m.lastY = y;
      }
      g.stroke(); m.cas = t;
      g.shadowBlur = 0;
      const mez = m.velka ? 16 : 9;
      g.clearRect(m.lastX + 1.5, 0, mez, m.H);
      if (m.lastX + mez > m.W) g.clearRect(0, 0, m.lastX + mez - m.W, m.H);
      const h = m.h;
      h.clearRect(0, 0, m.W, m.H); h.fillStyle = "#fff"; h.shadowColor = m.barva[0]; h.shadowBlur = 16;
      h.beginPath(); h.arc(m.lastX, m.lastY, m.velka ? 3.2 : 2.3, 0, 7); h.fill();
    }
    if (monitory.size) smycka = requestAnimationFrame(snimekEkg);
  }
  // Připraví monitory ve všech .ekg v kořeni (volá se z obarvi). Animují se jen ty, které jsou vidět.
  function nakresliEkg(root) {
    viditelne ||= new IntersectionObserver((z) => z.forEach((e) => { const m = e.target._ekg; if (m) { m.vidim = e.isIntersecting; if (!m.vidim) m.cas = null; } }));
    root.querySelectorAll(".ekg[data-divaci]:not([data-hotovo])").forEach((el) => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const [c, ch] = el.querySelectorAll("canvas");
      const dpr = Math.min(2, devicePixelRatio || 1);
      for (const x of [c, ch]) { x.width = W * dpr; x.height = H * dpr; }
      const g = c.getContext("2d"), h = ch.getContext("2d");
      g.scale(dpr, dpr); h.scale(dpr, dpr);
      const velka = el.classList.contains("ekg-velka"), tep = tepZDivaku(el.dataset.divaci);
      const barva = BARVY_EKG[(/ekg-(kick|twitch|web)/.exec(el.className) || [])[1] || "web"];
      const m = { el, g, h, W, H, velka, tep, barva, rr: 60 / tep, sila: 1, tvar: [1, 1], faze: Math.random() * 6,
        rych: W / (velka ? 4.2 : 3), Y: (v) => H * 0.64 - v * H * (velka ? 0.42 : 0.46), vidim: false };
      if (malyPohyb()) { // klidný statický záznam bez pohybu
        g.strokeStyle = barva[0]; g.lineWidth = 1.8; g.beginPath();
        m.od = 0;
        for (let x = 0; x <= W; x++) { const y = m.Y(hodnotaEkg(m, x / m.rych)); x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      } else {
        el._ekg = m; monitory.add(m); viditelne.observe(el);
      }
      el.dataset.hotovo = "1";
    });
    if (monitory.size && !smycka) smycka = requestAnimationFrame(snimekEkg);
  }
  // Řádek „tep“ streamera: avatar, jméno, hra, křivka, diváci a tepy za minutu.
  const radekTepu = (s) => `<a class="tep${s.platforma === "kick" ? " kick" : ""}" href="${esc(profilUrl(s))}">${av(s)}
      <div class="tep-t"><b>${esc(s.jmeno)}</b><span>${esc(s.hra || "")}</span></div>${ekg(s.divaci, false, s.platforma === "kick" ? "kick" : "twitch")}
      <div class="tep-n"><b>${num(s.divaci || 0)}</b><span class="tep-min">${tepZDivaku(s.divaci)}/min</span></div></a>`;

  function kartaZive(s) {
    return `<a class="live-card" href="${esc(profilUrl(s))}">
      <div class="live-thumb">${https(s.nahled) ? `<img src="${esc(s.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-nahled>` : ""}${https(s.profilovka) ? `<img class="live-thumb-zaloha" src="${esc(s.profilovka)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        <span class="live-badge">ŽIVĚ</span>${platBadge(s)}<span class="live-viewers">${num(s.divaci || 0)} diváků</span>
        ${s.zacatek ? `<span class="live-time">${esc(delka(s.zacatek))}</span>` : ""}</div>
      <div class="live-info">${av(s)}<div class="info"><h3>${esc(s.jmeno)}${partner(s)}</h3>
        <div class="sub">${esc(s.hra || "")}</div><div class="sub dim">${esc(s.titulek || "")}</div></div></div>
      <div class="live-tep live-${s.platforma === "kick" ? "kick" : "twitch"}">${ekg(s.divaci, false, s.platforma === "kick" ? "kick" : "twitch")}<span class="tep-min">${tepZDivaku(s.divaci)}/min</span></div></a>`;
  }

  const RAZENI = { sledujici: "Sledující", divaci: "Rekord diváků", hodiny: "Odvysíláno (naše měření)", rust: "Růst (naše měření)" };
  function hodnota(s, razeni) {
    if (razeni === "divaci") return [num(s.max_divaku), "diváků max."];
    if (razeni === "hodiny") return [Math.round((s.minut30 || 0) / 60) + " h", "za 30 dní"];
    if (razeni === "rust") return [s.rust30 == null ? "–" : (s.rust30 > 0 ? "+" : "") + num(s.rust30), "sledujících"];
    if (razeni === "hra") return [(s.hodin || 0) + " h", "v této hře"];
    return [s.sledujici == null ? "–" : num(s.sledujici), "sledujících"];
  }
  // Živý stav ze seznamu /api/zive (obnovuje se po 2 min přímo z Twitche a Kicku) má přednost před údajem z databáze,
  // který platí až 40 min – jinak by u streamera, který skončil, chvíli dál svítilo „Živě“ (2026-12-09).
  function zivyStav(s) {
    if (!state.zive?.nacteno) return s;
    if (!state.zive._mapa) state.zive._mapa = new Map(state.zive.streamy.map((z) => [klicS(z), z]));
    const z = state.zive._mapa.get(klicS(s));
    return { ...s, zive: !!z, hra: z ? z.hra : null };
  }
  function radekStreamera(s, i, razeni = "sledujici") {
    s = zivyStav(s);
    const [h, popis] = hodnota(s, razeni);
    return `<a class="srow" href="${esc(profilUrl(s))}">
      ${i != null ? `<span class="rank">${i + 1}</span>` : ""}${av(s)}
      <div class="info"><h3>${esc(s.jmeno)}${partner(s)} ${platBadge(s)}</h3>
        <div class="sub">${s.zive ? `<span class="dot-live"></span>Živě: ${esc(s.hra || "")}` : esc(s.posledni_hra ? "Naposledy: " + s.posledni_hra : "")}</div></div>
      <div class="num"><b>${esc(h)}</b>${esc(popis)}</div></a>`;
  }

  // Graf počtu sledujících (vykresluje se podle skutečné šířky kontejneru).
  function graf(el, body, popisek = "Vývoj počtu sledujících") {
    const W = el.clientWidth || 320, H = 160, P = 8;
    const ys = body.map((b) => b.v), min = Math.min(...ys), max = Math.max(...ys), rozsah = max - min || 1;
    const x = (i) => P + (i / Math.max(body.length - 1, 1)) * (W - 2 * P);
    const y = (v) => H - 22 - ((v - min) / rozsah) * (H - 44);
    const cara = body.map((b, i) => `${x(i).toFixed(1)},${y(b.v).toFixed(1)}`).join(" ");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(popisek)}">
      <polygon class="g-area" points="${x(0)},${H - 22} ${cara} ${x(body.length - 1)},${H - 22}"></polygon>
      <polyline class="g-line" points="${cara}"></polyline>
      <text class="g-txt" x="${P}" y="${H - 6}">${esc(body[0].d)}</text>
      <text class="g-txt" x="${W - P}" y="${H - 6}" text-anchor="end">${esc(body[body.length - 1].d)}</text>
      <text class="g-txt" x="${W - P}" y="14" text-anchor="end">${esc(num(max))}</text></svg>`;
  }

  // ---------- Oblíbení (jen v tomto prohlížeči) ----------
  const klicS = (s) => `${s.platforma || "twitch"}:${String(s.login || "").toLowerCase()}`;
  function oblibeni() { try { return JSON.parse(localStorage.getItem("hp_oblibeni") || "[]"); } catch { return []; } }
  const jeOblibeny = (s) => oblibeni().includes(klicS(s));
  function prepniOblibeny(s) {
    const o = oblibeni(), k = klicS(s), i = o.indexOf(k);
    if (i >= 0) o.splice(i, 1); else o.unshift(k);
    try { localStorage.setItem("hp_oblibeni", JSON.stringify(o.slice(0, 100))); } catch {}
    synchronizujPush();
    return i < 0;
  }

  // ---------- Upozornění „je živě“ (Web Push, bez účtu) ----------
  const pushPodpora = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const pushZapnuto = () => { try { return localStorage.getItem("hp_push") === "1"; } catch { return false; } };
  function b64ToU8(b) {
    const p = "=".repeat((4 - (b.length % 4)) % 4), raw = atob((b + p).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
  async function posliOdber(sub) {
    const r = await fetch("/api/push/odber", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint, oblibeni: oblibeni() }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).chyba || "Odběr se nepodařilo uložit.");
  }
  async function zapniUpozorneni() {
    if (!pushPodpora()) throw new Error("Tvůj prohlížeč upozornění nepodporuje. Na iPhonu si nejdřív přidej web na plochu (Sdílet → Přidat na plochu) a otevři ho odtamtud.");
    const povoleni = await Notification.requestPermission();
    if (povoleni !== "granted") throw new Error("Upozornění jsou v prohlížeči zakázaná. Povol je v nastavení webu a zkus to znovu.");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const { klic } = await (await fetch("/api/push/klic")).json();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(klic) });
    await posliOdber(sub);
    try { localStorage.setItem("hp_push", "1"); } catch {}
  }
  async function vypniUpozorneni() {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) {
      const r = await fetch("/api/push/zrusit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).chyba || "Server odběr nesmazal. Zkus to znovu.");
      await sub.unsubscribe();
    }
    try { localStorage.removeItem("hp_push"); localStorage.removeItem("hp_sled_sync_v2"); } catch {}
  }
  async function synchronizujPush() {
    if (!pushZapnuto() || !pushPodpora()) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) await posliOdber(sub);
    } catch {}
  }

  // ---------- Kategorie a události ----------
  const KATEGORIE = [
    ["povidani", "Povídání a IRL", /just chatting|irl|talk shows|podcast|pools|asmr|travel|food|i'm only sleeping|special events|music|art|makers/i],
    ["strilecky", "Střílečky", /counter-strike|valorant|call of duty|warzone|apex|fortnite|battlefield|rainbow six|pubg|escape from tarkov|overwatch|the finals|arc raiders|delta force|marvel rivals|rust|dayz|hunt: showdown|halo|destiny/i],
    ["strategie", "Strategie a MMO", /world of tanks|world of warships|world of warcraft|league of legends|dota|hearthstone|teamfight|age of empires|civilization|total war|starcraft|path of exile|lost ark|new world|eve online|warthunder|war thunder|crusader kings|hearts of iron|europa universalis|albion|runescape|final fantasy xiv|guild wars|throne and liberty/i],
    ["zavody", "Závody a sport", /truck simulator|forza|gran turismo|f1|assetto|iracing|euro truck|american truck|ea sports fc|fifa|nba 2k|nhl|rocket league|football manager|trackmania|farming simulator|snowrunner/i],
    ["sandbox", "Sandbox a přežití", /minecraft|grand theft auto|gta|roblox|terraria|ark|valheim|palworld|7 days to die|the forest|sons of the forest|project zomboid|satisfactory|factorio|subnautica|enshrouded|sims/i],
  ];
  const kategorieHry = (hra) => (KATEGORIE.find(([, , re]) => re.test(hra || "")) || ["ostatni"])[0];
  const STOP = new Set("dnes stream streamu streamujeme hrajeme jdeme hraju live zive chill komunita komunitou vecer vecerni ranni nove novy prvni day den lets play with this that from your have just gaming game games mapa drops sleva slevy giveaway".split(" "));
  // Když víc lidí streamuje stejnou hru a v titulcích mají stejné slovo (např. „major“), je to událost.
  function najdiUdalosti(streamy) {
    const podleHry = new Map();
    for (const s of streamy) if (s.hra) (podleHry.get(s.hra) || podleHry.set(s.hra, []).get(s.hra)).push(s);
    const vysledek = [];
    for (const [hra, list] of podleHry) {
      if (list.length < 3) continue;
      const slovaHry = new Set(normal(hra).split(/[^a-z0-9]+/));
      const pocty = new Map();
      for (const s of list) for (const w of new Set(normal(s.titulek).split(/[^a-z0-9]+/)))
        if (w.length >= 4 && !STOP.has(w) && !slovaHry.has(w) && !/^\d+$/.test(w)) pocty.set(w, (pocty.get(w) || 0) + 1);
      const [slovo, n] = [...pocty].sort((a, b) => b[1] - a[1])[0] || [];
      if (slovo && n >= 3) vysledek.push({ hra, slovo, streamy: list.filter((s) => normal(s.titulek).includes(slovo)) });
    }
    return vysledek.sort((a, b) => b.streamy.length - a.streamy.length).slice(0, 3);
  }

  // Hlavička sekce Streameři: kdo je živě (bubliny) + podsekce Živě / Žebříček / Hry.
  function hubHlava(aktivni) {
    const { streamy } = state.zive;
    const divaku = streamy.reduce((a, s) => a + (s.divaci || 0), 0);
    const pod = [["zive", "/zive", "Živě"], ["zebricek", "/streameri", "Žebříček"], ["zacinajici", "/zacinajici", "Začínající"], ["hry", "/hry", "Co hraje Česko"], ["report", "/report", "Týden na scéně"], ["hitparada", "/hitparada", "Hitparáda"], ["zprava", "/zprava", "Měsíční zpráva"], ["prehled", "/prehled", "Přehled"]];
    const obl = new Set(oblibeni());
    const mojiZive = streamy.filter((s) => obl.has(klicS(s)));
    return `<div class="live-head"><h1>Čeští streameři</h1>
        <p>${streamy.length ? `Právě ${streamy.length >= 2 && streamy.length <= 4 ? "vysílají" : "vysílá"} ${pl(streamy.length, "streamer", "streameři", "streamerů")} pro <b class="hub-cislo" data-count="${divaku}" data-once="hub">${num(divaku)}</b> diváků.` : "Teď nikdo nevysílá – mrkni na žebříček nebo hry."}</p>
        ${streamy.length ? (() => { const plat = (p) => { const l = streamy.filter((s) => (s.platforma === "kick") === (p === "kick")); return [l.length, l.reduce((a, s) => a + (s.divaci || 0), 0)]; };
          const [tn, td] = plat("twitch"), [kn, kd] = plat("kick");
          return `<p class="plat-rozpad"><span class="pr-tw">Twitch: ${esc(pl(tn, "stream", "streamy", "streamů"))} · ${esc(num(td))} diváků</span><span class="pr-ki">Kick: ${esc(pl(kn, "stream", "streamy", "streamů"))} · ${esc(num(kd))} diváků</span></p>`; })() : ""}</div>
      ${obl.size ? `<div class="oblibeni-pruh"><b>Tvoji oblíbení</b> ${mojiZive.length ? `– právě živě: ${mojiZive.map((s) => `<a href="${esc(profilUrl(s))}">${esc(s.jmeno)}</a>`).join(", ")}` : `– teď nikdo z ${obl.size} nevysílá`}${pushZapnuto() ? ` <span class="dim">· upozornění zapnutá</span> <button type="button" class="link-btn" data-vypnout-push>Vypnout upozornění</button>` : ""}</div>` : ""}
      ${streamy.length ? `<div class="stories" aria-label="Právě živě">${[...mojiZive, ...streamy.filter((s) => !obl.has(klicS(s)))].slice(0, 24).map((s) =>
        `<a class="story${s.platforma === "kick" ? " kick" : ""}${obl.has(klicS(s)) ? " fav" : ""}" href="${esc(profilUrl(s))}"><div class="ring">${av(s)}</div><b>${esc(s.jmeno)}</b><span>${num(s.divaci || 0)} diváků</span></a>`).join("")}</div>` : ""}
      ${aktivni === "zive" || aktivni === "zacinajici" ? pasZacinajicich(streamy, obl) : ""}
      <nav class="hub-tabs">${pod.map(([k, h, t]) => `<a href="${h}" class="${k === aktivni ? "on" : ""}">${t}</a>`).join("")}</nav>`;
  }
  // Pás začínajících streamerů, kteří teď vysílají (do 15 diváků – Michal 2026-12-05) – pořadí se každý den zamíchá, ať nikoho neupřednostníme (2026-12-05).
  function pasZacinajicich(streamy, obl) {
    const den = new Date().toISOString().slice(0, 10);
    const h = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const velci = new Set(streamy.slice(0, 24).map(klicS));
    const mali = streamy.filter((s) => (s.divaci || 0) <= 15 && !velci.has(klicS(s))).sort((a, b) => h(den + klicS(a)) - h(den + klicS(b))).slice(0, 40);
    if (!mali.length) return "";
    return `<div class="zac-hlava"><b>Začínající streameři</b><span class="dim">teď živě do 15 diváků · ${pl(streamy.filter((s) => (s.divaci || 0) <= 15).length, "stream", "streamy", "streamů")} · pořadí se denně mění</span>
        <a href="/zacinajici">Kdo roste →</a></div>
      <div class="stories stories-male" aria-label="Začínající streameři právě živě">${mali.map((s) =>
        `<a class="story${s.platforma === "kick" ? " kick" : ""}${obl.has(klicS(s)) ? " fav" : ""}" href="${esc(profilUrl(s))}"><div class="ring">${av(s)}</div><b>${esc(s.jmeno)}</b><span>${num(s.divaci || 0)} ${(s.divaci || 0) === 1 ? "divák" : (s.divaci || 0) >= 2 && (s.divaci || 0) <= 4 ? "diváci" : "diváků"}</span></a>`).join("")}</div>`;
  }

  // ---------- Začínající streameři: kdo roste, nejpilnější, noví (2026-12-05) ----------
  async function strankaZacinajici() {
    nastavTitulek("Začínající čeští streameři – kdo roste");
    app.innerHTML = `${hubHlava("zacinajici")}${kostra(5)}`;
    let d;
    try { d = await nacti("zacinajici"); } catch { d = null; }
    if (location.pathname.replace(/\/+$/, "") !== "/zacinajici") return;
    const radek = (r, i, druh) => `<a class="zac-r" href="${esc(profilUrl(r))}">
        <span class="zac-p">${i + 1}.</span>${av(r)}
        <span class="zac-j"><b>${esc(r.jmeno)}</b>${platBadge(r)}${r.nove ? ` <span class="zac-novy">nově u nás</span>` : ""}</span>
        ${druh === "rostou"
          ? `<span class="zac-c"><b>${esc(num(Math.round(r.prumer_pred)))} → ${esc(num(Math.round(r.prumer)))}</b><small>průměrná denní špička diváků</small></span>
             <span class="zac-c zac-up"><b>${r.zmena != null ? `+${esc(String(r.zmena))} %` : "↑"}</b><small>proti minulému týdnu</small></span>`
          : `<span class="zac-c"><b>${esc(num(Math.round(r.prumer)))}</b><small>průměrná denní špička</small></span>`}
        <span class="zac-c"><b>${esc(String(r.hodin))} h</b><small>${esc(pl(r.dni, "den", "dny", "dní"))} vysílání</small></span>
        ${r.sledujici_zmena ? `<span class="zac-c"><b>${r.sledujici_zmena > 0 ? "+" : ""}${esc(num(r.sledujici_zmena))}</b><small>sledujících</small></span>` : ""}</a>`;
    const tab = (id, nadpis, popis, l, druh) => l?.length ? `<div class="section-title">${nadpis}</div><p class="dim zac-popis">${popis}</p>
      <div class="zac-tab" id="${id}">${l.map((r, i) => radek(r, i, druh)).join("")}</div>` : "";
    app.innerHTML = `${hubHlava("zacinajici")}
      <p class="zac-uvod">Velcí streameři jsou vidět sami. Tady jsou ti, kteří teprve začínají: v průměru mají nejvýš ${esc(String(d?.hranice || 15))} diváků najednou.
        ${d?.aktivnich ? `Za posledních 7 dní jich vysílalo <b>${esc(num(d.aktivnich))}</b>.` : ""}</p>
      ${!d?.cas ? `<p class="empty">Přehled se počítá jednou denně – první čísla tu budou do hodiny.</p>` : `
      ${tab("zac-rostou", "Kdo nejvíc roste", "Srovnání posledních 7 dní s týdnem před tím (aspoň 2 dny vysílání v obou týdnech).", d.rostou, "rostou")}
      ${tab("zac-pilni", "Nejpilnější", "Nejvíc odvysílaných hodin za posledních 7 dní.", d.pilni, "pilni")}
      ${tab("zac-novi", "Nově u nás", "Poprvé jsme je zachytili za posledních 7 dní.", d.novi, "novi")}
      ${(d.rostou || []).length ? `<p><button type="button" class="btn-maly" id="zac-sdilet">Sdílet žebříček jako obrázek</button></p>` : ""}`}
      <p class="source-note">Čísla z našich denních záznamů z oficiálních API Twitche a Kicku (měříme od 26. 11. 2026)${d?.cas ? `, přepočítáno ${esc(kdy(new Date(d.cas)))}` : ""}.
        „Průměrná denní špička“ = průměr nejvyššího počtu diváků najednou ve dnech, kdy streamer vysílal. Začínající = tahle hodnota za 14 dní je nejvýš 15; kdo vyroste výš, ze seznamu „vyroste“. Sledující jen u Twitche (Kick je nezveřejňuje).
        <a href="/soukromi#streameri">Jsi to ty? Úprava nebo odstranění profilu</a></p>`;
    const b = document.getElementById("zac-sdilet");
    if (b) b.onclick = () => sdilejObrazek({ stitek: "Začínající streameři", nadpis: "Kdo tento týden nejvíc roste",
      odkaz: "/zacinajici", radky: d.rostou.slice(0, 4).map((r) => [r.jmeno.slice(0, 22), `${num(Math.round(r.prumer_pred))} → ${num(Math.round(r.prumer))} diváků${r.zmena != null ? ` (+${r.zmena} %)` : ""}`]) });
  }

  // Společné ovládání sekce Streameři: hledání podle jména + přepínač platformy.
  function ovladani() {
    const plat = [["", "Vše"], ["twitch", "Twitch"], ["kick", "Kick"]];
    return `<div class="filtry">
      <input class="search" id="qs" type="search" placeholder="Hledat streamera podle jména" autocomplete="off" value="${esc(state.hledatS)}">
      <div class="seg" role="group" aria-label="Platforma">${plat.map(([k, v]) =>
        `<button type="button" class="seg-b${k === state.platforma ? " on" : ""}${k ? " seg-" + k : ""}" data-p="${k}" aria-pressed="${k === state.platforma}">${v}</button>`).join("")}</div></div>`;
  }
  function napojOvladani(prekresli, zpozdeni) {
    app.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => { state.platforma = b.dataset.p; prekresli(); });
    const inp = document.getElementById("qs");
    if (!inp) return;
    let t;
    inp.oninput = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        state.hledatS = inp.value.trim().slice(0, 40);
        await prekresli();
        const n = document.getElementById("qs");
        if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
      }, zpozdeni);
    };
  }
  const normal = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

  // Kategorie novinek – podle typu zprávy a klíčových slov (funguje i pro starší zprávy).
  const KAT_NOV = [
    ["oznameni", "Oznámení a vydání", /oznámení|announce|reveal|release date|vyjde|vydání|delay|odklad|launch/i],
    ["recenze", "Recenze", /recenze|review/i],
    ["trailery", "Trailery", /trailer|gameplay video|teaser/i],
    ["slevy", "Slevy a hry zdarma", /sleva|zdarma|free|sale|deal|discount|bundle/i],
    ["aktualizace", "Aktualizace", /aktualizace|update|patch|season|sezóna|dlc|expansion/i],
    ["esport", "Esport", /esport|tournament|turnaj|major|championship|grand final/i],
    ["streamovani", "Streamování", /streamování|twitch|kick|streamer|youtuber/i],
    ["hardware", "Hardware", /hardware|gpu|nvidia|geforce|radeon|amd|steam deck|ps5 pro|handheld|rtx|monitor/i],
  ];
  const katClanku = (c) => KAT_NOV.filter(([, , re]) => re.test(`${c.typ || ""} ${c.nadpis} ${c.perex || ""}`)).map(([k]) => k);
  const ceskyClanek = (c) => c.vlastni || c.jazyk === "cs";
  // Jazyk návštěvníka: čeština a slovenština → nejdřív české weby, angličtina → zahraniční.
  const domaciJazyk = () => (window.HP_JAZYK === "en" ? "en" : "cs");
  const vJazyku = (c) => (domaciJazyk() === "cs" ? ceskyClanek(c) : !ceskyClanek(c));
  function zdrojNovinek() {
    if (state.zdrojNov !== null) return state.zdrojNov;
    return state.clanky.some(vJazyku) ? domaciJazyk() : "";
  }

  // ---------- Stránky ----------
  // Novinky: nahoře velké karty, pod nimi plynule archiv – přehledný seznam po dnech (malý obrázek, nadpis, zdroj, čas).
  const VELKYCH_ZPRAV = 12;
  function denZpravy(ms) {
    const d = new Date(ms), dnes = new Date(), vcera = new Date(Date.now() - 864e5);
    const stejny = (a, b) => a.toDateString() === b.toDateString();
    if (stejny(d, dnes)) return "Dnes";
    if (stejny(d, vcera)) return "Včera";
    const t = d.toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function archivZprav(list) {
    if (!list.length) return "";
    const dny = new Map();
    for (const c of list) { const k = denZpravy(datum(c)); (dny.get(k) || dny.set(k, []).get(k)).push(c); }
    return `<div class="archiv">${[...dny].map(([den, zpr]) => `<section class="archiv-den"><h2 class="archiv-nadpis">${esc(den)}</h2>
      <ul class="archiv-list">${zpr.map((c) => `<li><a href="/clanek/${esc(enc(c.id))}">
        ${https(c.obrazek) ? `<img src="${esc(c.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="archiv-bez" data-a="${esc((c.barva || [])[0] || "#444")}" data-b="${esc((c.barva || [])[1] || "#111")}">${esc((c.nadpis || "?")[0])}</span>`}
        <span class="archiv-t"><b>${esc(c.nadpis)}</b><small>${c.vlastni ? "Herní puls" : esc(c.zdroje?.[0]?.nazev || "")}${ceskyClanek(c) && !c.vlastni ? " · česky" : ""} · ${esc(new Date(datum(c)).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }))}</small></span></a></li>`).join("")}</ul></section>`).join("")}</div>`;
  }
  function strankaNovinky() {
    nastavTitulek("");
    if (state.ranniNov === undefined) {
      state.ranniNov = null;
      nacti("ranni").then((r) => {
        state.ranniNov = r;
        (r?.body || []).forEach((b) => dulezite.add(String(b.clanek)));
        if (location.pathname.replace(/\/+$/, "") === "/novinky" && window.scrollY < 200) { strankaNovinky(); obarvi(app); }
      }).catch(() => {});
    }
    const platformy = ["Vše", "PC", "PlayStation", "Xbox", "Switch"];
    const q = state.hledat.toLowerCase();
    const zdroj = zdrojNovinek();
    const list = state.clanky
      .filter((c) => !zdroj || (zdroj === "cs" ? ceskyClanek(c) : !ceskyClanek(c)))
      .filter((c) => !state.katNov || katClanku(c).includes(state.katNov))
      .filter((c) => state.filtr === "Vše" || (c.platformy || []).some((x) => x === state.filtr || (state.filtr === "PlayStation" && /^(PS4|PS5)$/.test(x))))
      .filter((c) => !q || (c.nadpis + " " + c.perex).toLowerCase().includes(q))
      .sort((a, b) => datum(b) - datum(a));
    // Nahoru jako hlavní článek dej nejnovější vlastní článek (pokud je z posledních 24 h).
    const hi = list.findIndex((c) => c.vlastni && Date.now() - datum(c) < 864e5);
    if (hi > 0) list.unshift(...list.splice(hi, 1));
    const zive = state.zive.streamy.slice(0, 4);
    const pocetCz = state.clanky.filter(ceskyClanek).length;
    const kat = KAT_NOV.filter(([k]) => state.clanky.some((c) => katClanku(c).includes(k)));
    app.innerHTML = `<div class="news-head"><h1>Novinky</h1><p>Co je nového ve světě her – nejčerstvější zprávy nahoře, obnovuje se samo.</p></div>
      ${state.ranniNov?.body?.length ? `<section class="ranni-karta ranni-nov">
          <header><span class="ai-stitek">Sestavila AI</span><h2><a href="/ranni">Ranní přehled</a></h2><span class="dim">${esc(denCz(state.ranniNov.den))}</span></header>
          ${bodyRanni(state.ranniNov, 3)}
          <a class="btn-maly" href="/ranni">Celý přehled – 5 nejdůležitějších zpráv</a></section>`
        : `<a class="ranni-odkaz" href="/ranni"><span class="ai-stitek">AI</span><b>Ranní přehled</b><span>5 nejdůležitějších zpráv dne na dvě minuty čtení</span></a>`}
      <div class="filtry">
        <input class="search" id="q" type="search" placeholder="Hledat ve zprávách" value="${esc(state.hledat)}">
        <div class="seg" role="group" aria-label="Odkud">${[["", "Vše"], ["cs", "České weby"], ["en", "Ze zahraničí"]].map(([k, v]) =>
          `<button type="button" class="seg-b${k === zdroj ? " on" : ""}" data-z="${k}" aria-pressed="${k === zdroj}">${v}</button>`).join("")}</div>
      </div>
      ${zdroj === "cs" && !pocetCz ? `<p class="dim">České herní weby zatím nedodávají zprávy – ověřujeme jejich RSS kanály. Do té doby tu najdeš jen články Herního pulsu.</p>` : ""}
      <div class="chips chips-barvy" role="group" aria-label="Kategorie"><button type="button" class="chip chip-vse${state.katNov ? "" : " on"}" data-kn="" aria-pressed="${!state.katNov}">Všechny kategorie</button>${kat.map(([k, n]) =>
        `<button type="button" class="chip chip-${k}${k === state.katNov ? " on" : ""}" data-kn="${k}" aria-pressed="${k === state.katNov}">${n}</button>`).join("")}</div>
      <div class="chips chips-barvy" role="group" aria-label="Platforma">${platformy.map((p) => `<button type="button" class="chip chip-${p === "Vše" ? "vse" : p.toLowerCase()}${p === state.filtr ? " on" : ""}" data-f="${p}" aria-pressed="${p === state.filtr}">${p === "Vše" ? "Všechny platformy" : p}</button>`).join("")}</div>
      ${list.length ? `<div class="grid">${list.slice(0, VELKYCH_ZPRAV).map(kartaClanku).join("")}</div>${archivZprav(list.slice(VELKYCH_ZPRAV))}`
        : `<p class="empty">${state.clanky.length ? "Nic jsme nenašli." : "Sběr novinek právě běží. První zprávy se objeví do 15 minut."}</p>`}
      ${state.clanky.length && !state.archivKonec ? `<div class="archiv-dalsi"><button type="button" class="btn-maly" id="starsi">Načíst starší zprávy</button></div>` : ""}
      ${zive.length ? `<div class="section-title">Právě živě · <a href="/zive">všichni</a></div><div class="live-grid">${zive.map(kartaZive).join("")}</div>` : ""}`;
    app.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { state.filtr = b.dataset.f; strankaNovinky(); obarvi(app); });
    app.querySelectorAll("[data-kn]").forEach((b) => b.onclick = () => { state.katNov = b.dataset.kn; strankaNovinky(); obarvi(app); });
    app.querySelectorAll("[data-z]").forEach((b) => b.onclick = () => { state.zdrojNov = b.dataset.z; strankaNovinky(); obarvi(app); });
    const bs = document.getElementById("starsi");
    if (bs) bs.onclick = async () => {
      bs.disabled = true; bs.textContent = "Načítám…";
      const nejstarsi = Math.min(...state.clanky.map((c) => datum(c)));
      try {
        const starsi = await nacti(`clanky?limit=100&pred=${Math.floor(nejstarsi)}`);
        const ma = new Set(state.clanky.map((c) => c.id));
        const nove = (Array.isArray(starsi) ? starsi : []).filter((c) => !ma.has(c.id));
        if (!nove.length) state.archivKonec = true;
        state.clanky = [...state.clanky, ...nove];
      } catch { achievement("Nejde to", "Starší zprávy se nepodařilo načíst, zkus to znovu."); }
      const y = scrollY; strankaNovinky(); obarvi(app); scrollTo(0, y);
    };
    const inp = document.getElementById("q");
    inp.oninput = () => { state.hledat = inp.value; const pos = inp.selectionStart; strankaNovinky(); obarvi(app); const n = document.getElementById("q"); n.focus(); n.setSelectionRange(pos, pos); };
  }

  // Související zprávy k článku: nejdřív ty, které sdílejí hru nebo výrazná slova z nadpisu, pak nejnovější.
  function souvisejici(c, max = 5) {
    const slova = (t) => new Set(normal(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 5));
    const moje = slova(`${c.nadpis} ${(c.hry || []).map((h) => h.nazev).join(" ")}`);
    return state.clanky.filter((x) => x.id !== c.id && x.nadpis)
      .map((x) => ({ x, b: [...slova(x.nadpis)].filter((w) => moje.has(w)).length }))
      .sort((a, b) => (b.b - a.b) || (datum(b.x) - datum(a.x))).slice(0, max).map((v) => v.x);
  }
  const malyObal = (c) => https(c.obrazek)
    ? `<img class="cl-obal" src="${esc(c.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="cl-obal cl-obal-bez" data-a="${esc((c.barva || [])[0] || "#444")}" data-b="${esc((c.barva || [])[1] || "#111")}">${esc((c.nadpis || "?")[0])}</span>`;

  async function strankaClanek(id) {
    let c = state.clanky.find((x) => x.id === id);
    if (!c) { try { c = await nacti("clanek/" + enc(id)); } catch {} }
    if (!c || !c.nadpis) { nastavTitulek("Článek nenalezen"); app.innerHTML = `<p class="empty">Článek nenalezen. <a href="/novinky">Zpět na novinky</a></p>`; return; }
    nastavTitulek(c.nadpis);
    const nadpis = c.nadpis.toLowerCase();
    const streameri = state.zive.streamy.filter((s) => s.hra && s.hra.length > 3 && nadpis.includes(s.hra.toLowerCase())).slice(0, 4);
    const hra = streameri[0]?.hra;
    // 29. 11.: Boky stránky už nejsou prázdné – pozadí z obrázku zprávy (rozostřené, jako u stránky hry), vlevo karta „O zprávě“,
    // vpravo další zprávy. Na mobilu jsou bloky pod článkem.
    const pozadi = https(c.obrazek);
    const zdroj = c.zdroje?.[0]?.nazev || "";
    const slov = `${c.perex || ""} ${c.md || ""}`.split(/\s+/).filter(Boolean).length;
    const puvodTxt = c.ai ? "Napsala AI" : c.vlastni ? "Redakce Herní puls" : "Převzato z RSS";
    const dalsi = souvisejici(c);
    const info = [
      ["Typ", esc(c.typ || "Zpráva")],
      zdroj && ["Zdroj", `<span data-nepreklad>${esc(zdroj)}</span>`],
      ["Vyšlo", esc(kdy(datum(c)))],
      c.jazyk && !c.vlastni && ["Jazyk zdroje", c.jazyk === "en" ? "Anglicky" : "Česky"],
      c.md && slov > 120 ? ["Doba čtení", `${Math.max(1, Math.round(slov / 200))} min`] : !c.vlastni && ["Rozsah", "Krátká zpráva – celý text je u zdroje"],
      (c.platformy || []).length && ["Platformy", pfs(c.platformy)],
      ["Původ", puvodTxt],
    ].filter(Boolean);
    app.innerHTML = `${pozadi ? `<div class="hra-pozadi clanek-pozadi" aria-hidden="true"><img src="${esc(pozadi)}" alt="" referrerpolicy="no-referrer"></div>`
      : `<div class="clanek-zare" aria-hidden="true" data-a="${esc((c.barva || [])[0] || "#7c5cff")}" data-b="${esc((c.barva || [])[1] || "#1b1440")}"></div>`}
    <div class="clanek-mriz">
    <article class="article clanek-karta">
      <a class="back" href="/novinky">← Zpět na novinky</a>
      <div class="article-cover">${cover(c, c.nadpis[0])}${zdroj ? `<span class="cl-zdroj-stitek" data-nepreklad>${esc(zdroj)}</span>` : ""}</div>
      <h1>${esc(c.nadpis)}</h1>
      <div class="meta">${pfs(c.platformy)}<span>· ${kdy(datum(c))}</span>${zdroj && !c.vlastni ? `<span>· <span data-nepreklad>${esc(zdroj)}</span></span>` : ""}${c.ai ? `<span class="cl-ai">AI</span>` : ""}</div>
      <p class="perex">${esc(c.perex)}</p>
      <div class="text">${c.md ? md(c.md) : ""}</div>
      ${c.url && !c.vlastni ? `<a class="btn-source" href="${esc(bezpecnaUrl(c.url))}" target="_blank" rel="noopener noreferrer">Číst celý článek na ${esc(c.zdroje?.[0]?.nazev || "zdroji")} →</a>` : ""}
      ${(c.hry || []).length ? `<div class="clanek-hry"><b>Hry v článku:</b> ${c.hry.map((h) => `<a class="chip" href="/databaze/${esc(h.slug)}">${esc(h.nazev)}</a>`).join("")}</div>` : ""}
      <div class="sources"><b>${(c.zdroje || []).length > 1 ? "Zdroje" : "Zdroj"}:</b> ${(c.zdroje || []).map((z) => `<a href="${esc(bezpecnaUrl(z.url))}" target="_blank" rel="noopener noreferrer nofollow">${esc(z.nazev)}</a>`).join(", ")}
        <div class="ai-note">${c.ai ? "Článek napsala AI na základě uvedených zdrojů a prošel automatickou kontrolou faktů." : c.vlastni ? "Článek redakce Herní puls." : "Zpráva byla automaticky převzata z RSS kanálu zdroje. Celý článek najdeš u autora."}</div></div>
      ${streameri.length ? `<div class="section-title">Tuhle hru právě streamují · <a href="/hra/${esc(slug(hra))}">vše o hře</a></div><div class="live-grid">${streameri.map(kartaZive).join("")}</div>` : ""}
    </article>
    <aside class="clanek-bok clanek-levy" aria-label="O zprávě">
      <div class="cl-panel"><h2 class="cl-nadpis">O zprávě</h2>
        <dl class="cl-info">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        <button type="button" class="btn-sek cl-sdilet" id="cl-sdilet">Sdílet zprávu</button>
      </div>
    </aside>
    ${dalsi.length ? `<aside class="clanek-bok clanek-pravy" aria-label="Další zprávy">
      <div class="cl-panel"><h2 class="cl-nadpis">Další zprávy</h2>
        <ul class="cl-dalsi">${dalsi.map((x) => `<li><a href="/clanek/${esc(enc(x.id))}">${malyObal(x)}<span><b data-nepreklad>${esc(x.nadpis)}</b>
          <small class="dim">${esc(x.vlastni ? "Herní puls" : x.zdroje?.[0]?.nazev || "")} · ${kdy(datum(x))}</small></span></a></li>`).join("")}</ul>
        <a class="link cl-vse" href="/novinky">Všechny novinky →</a>
      </div>
    </aside>` : ""}
    </div>`;
    const poz = app.querySelector(".clanek-pozadi img");
    if (poz) poz.addEventListener("error", () => poz.parentElement.remove(), { once: true });
    app.querySelectorAll(".cl-dalsi img").forEach((img) => img.addEventListener("error", () => img.remove(), { once: true }));
    const sd = document.getElementById("cl-sdilet");
    if (sd) sd.onclick = async () => {
      const url = location.origin + location.pathname;
      try { if (navigator.share) await navigator.share({ title: c.nadpis, url }); else { await navigator.clipboard.writeText(url); sd.textContent = "Odkaz zkopírován"; } } catch { /* zrušeno */ }
    };
  }

  // Nová videa streamerů z YouTube (dřív na Domů) – načtou se jednou, pak se jen vykreslují.
  function videaStreameru() {
    if (state.obsah === undefined) {
      state.obsah = null;
      nacti("obsah").then((o) => { state.obsah = o || {}; if (location.pathname.replace(/\/+$/, "") === "/zive") { strankaZive(); obarvi(app); } }).catch(() => { state.obsah = {}; });
    }
    const v = state.obsah?.videa || [];
    return v.length ? `<div class="section-title">Nová videa streamerů</div><div class="regal">${v.map((x) => kartaVidea(x)).join("")}</div>
      <p class="source-note">Nejnovější videa z YouTube kanálů českých streamerů (kanály hledáme v jejich popisech na Twitchi a Kicku).</p>` : "";
  }
  function strankaZive() {
    nastavTitulek("Právě živě");
    const { streamy, hry, cas } = state.zive;
    const q = normal(state.hledatS);
    const udalosti = najdiUdalosti(streamy);
    const list = streamy.filter((s) => (!state.hraZive || s.hra === state.hraZive)
      && (!state.kategorie || kategorieHry(s.hra) === state.kategorie)
      && (!state.mali || (s.divaci || 0) <= 50)
      && (!state.udalost || normal(s.titulek).includes(state.udalost))
      && (!state.platforma || s.platforma === state.platforma)
      && (!q || normal(s.jmeno).includes(q) || normal(s.login).includes(q)));
    const katChips = [["", "Všechno"], ...KATEGORIE.map(([k, n]) => [k, n]), ["ostatni", "Ostatní"]]
      .filter(([k]) => !k || streamy.some((s) => kategorieHry(s.hra) === k));
    app.innerHTML = `${hubHlava("zive")}
      ${udalosti.length ? `<div class="udalosti">${udalosti.map((u) => `<button type="button" class="udalost${state.udalost === u.slovo ? " on" : ""}" data-u="${esc(u.slovo)}" data-uh="${esc(u.hra)}">
          <span class="u-zive">Teď se děje</span><b>${esc(u.hra)}: ${esc(u.slovo)}</b><span class="dim">${pl(u.streamy.length, "český stream", "české streamy", "českých streamů")}</span></button>`).join("")}</div>` : ""}
      ${ovladani()}
      <div class="chips">${katChips.map(([k, n]) => `<button class="chip${k === state.kategorie ? " on" : ""}" data-k="${k}">${n}</button>`).join("")}
        <button class="chip${state.mali ? " on" : ""}" data-mali="1">Malí streameři (do 50 diváků)</button></div>
      ${hry.length ? `<div class="chips"><button class="chip${state.hraZive ? "" : " on"}" data-h="">Všechny hry</button>${hry.filter((h) => !state.kategorie || kategorieHry(h.hra) === state.kategorie).map((h) =>
        `<button class="chip${state.hraZive === h.hra ? " on" : ""}" data-h="${esc(h.hra)}">${esc(h.hra)}<span class="cnt">${h.streamu}</span></button>`).join("")}</div>` : ""}
      ${state.hraZive ? `<p><a class="link" href="/hra/${esc(slug(state.hraZive))}">Vše o hře ${esc(state.hraZive)} →</a></p>` : ""}
      ${list.length ? `<div class="live-grid">${list.map(kartaZive).join("")}</div>`
        : `<p class="empty">${streamy.length ? `Nikdo takový teď nevysílá. Zkus <a href="/streameri">Žebříček</a>, kde jsou i streameři offline.` : "Teď nikdo z českých streamerů nevysílá (nebo se seznam teprve načítá)."}</p>`}
      ${videaStreameru()}
      <p class="source-note">Data z oficiálních API Twitche a Kicku${cas ? `, naposledy ${esc(kdy(new Date(cas)))}` : ""}. Obnovují se každých 15 minut a zahrnují streamy s jazykem nastaveným na češtinu.</p>`;
    app.querySelectorAll("[data-h]").forEach((b) => b.onclick = () => { state.hraZive = b.dataset.h; strankaZive(); obarvi(app); });
    app.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => { state.kategorie = b.dataset.k; state.hraZive = ""; strankaZive(); obarvi(app); });
    app.querySelector("[data-mali]").onclick = () => { state.mali = !state.mali; strankaZive(); obarvi(app); };
    app.querySelectorAll("[data-u]").forEach((b) => b.onclick = () => {
      const zap = state.udalost !== b.dataset.u;
      state.udalost = zap ? b.dataset.u : null; state.hraZive = zap ? b.dataset.uh : "";
      strankaZive(); obarvi(app);
    });
    napojOvladani(() => { strankaZive(); obarvi(app); }, 120);
  }

  async function strankaStreameri() {
    nastavTitulek("Čeští streameři");
    const klic = `${state.razeni}|${state.platforma}|${state.hledatS}`;
    if (!state.adresar[klic]) {
      app.innerHTML = `${hubHlava("zebricek")}${kostra(6)}`;
      try { state.adresar[klic] = await nacti(`streameri?razeni=${enc(state.razeni)}&platforma=${enc(state.platforma)}&q=${enc(state.hledatS)}`); }
      catch { app.innerHTML = `<p class="empty">Seznam se nepodařilo načíst.</p>`; return; }
    }
    if (location.pathname.replace(/\/+$/, "") !== "/streameri") return;
    const list = state.adresar[klic];
    app.innerHTML = `${hubHlava("zebricek")}
      ${ovladani()}
      <div class="chips">${Object.entries(RAZENI).map(([k, v]) => `<button class="chip${k === state.razeni ? " on" : ""}" data-r="${k}">${v}</button>`).join("")}</div>
      ${list.length ? `<div class="slist">${list.map((s, i) => radekStreamera(s, i, state.razeni)).join("")}</div>`
        : `<p class="empty">${state.hledatS ? "Nikoho takového jsme nenašli." : "Seznam se právě plní. Streameři se objeví, jakmile je zachytíme živě (do 15 minut)."}</p>`}
      <p class="source-note">Údaje z oficiálních API Twitche a Kicku. Počty sledujících (jen Twitch) se obnovují denně. Růst a odvysílané hodiny počítáme z vlastních denních záznamů.</p>`;
    app.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => { state.razeni = b.dataset.r; strankaStreameri().then(() => obarvi(app)); });
    napojOvladani(() => strankaStreameri().then(() => obarvi(app)), 350);
  }

  // Náhled profilu: vlastní banner kanálu → když streamer žádný nenastavil, živý záběr ze streamu → jinak rozostřená
  // profilovka v barvě platformy s EKG křivkou. (Banner si na Twitchi/Kicku nastavuje každý sám; mnoho kanálů ho nemá.)
  function bannerStreamera(s) {
    const pl = s.platforma === "kick" ? "kick" : "twitch";
    if (https(s.banner)) return `<div class="banner"><img src="${esc(s.banner)}" alt="" referrerpolicy="no-referrer" data-zaloha></div>`;
    const zivy = s.zive && https(s.nahled) ? s.nahled.replace("{width}", "1280").replace("{height}", "720") : "";
    if (zivy) return `<div class="banner banner-zive"><img src="${esc(zivy)}" alt="" referrerpolicy="no-referrer" data-zaloha><span class="banner-stitek">Živý záběr ze streamu</span></div>`;
    return `<div class="banner banner-nahrada banner-${pl}">${https(s.profilovka) ? `<img src="${esc(s.profilovka)}" alt="" referrerpolicy="no-referrer" data-zaloha>` : ""}
      <svg class="banner-ekg" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70h170l18-40 22 76 20-58 14 22h96l16-34 20 62 18-44 12 16h194"/></svg></div>`;
  }
  async function strankaStreamer(platforma, login) {
    app.innerHTML = `<div class="profile"><div class="kostra kostra-banner"></div>${kostra(3)}</div>`;
    let s;
    try { s = await nacti(`streamer/${enc(platforma)}/${enc(login)}`); }
    catch { nastavTitulek("Streamer nenalezen"); app.innerHTML = `<p class="empty">Streamer nenalezen. <a href="/streameri">Zpět na seznam</a></p>`; return; }
    nastavTitulek(`${s.jmeno} – ${PLAT[s.platforma] || "Twitch"} streamer`);
    const body = (s.snimky || []).filter((x) => x.sledujici != null).map((x) => ({ v: x.sledujici, d: new Date(x.den).toLocaleDateString(LOC, { day: "numeric", month: "numeric" }) }));
    const maxHra = Math.max(1, ...(s.hry || []).map((h) => h.minut));
    const datumCz = (d) => d ? new Date(d).toLocaleDateString(LOC) : "–";
    app.innerHTML = `<div class="profile">
      <a class="back" href="/streameri">← Všichni streameři</a>
      ${bannerStreamera(s)}
      <div class="profile-head">${av(s, true)}
        <div class="ph-text"><h1 class="m0">${esc(s.jmeno)}${partner(s)}</h1>
          <div class="dim">${platBadge(s)} ${s.platforma === "kick" ? "kick.com" : "twitch.tv"}/${esc(s.login)}${s.ucet_od ? ` · účet od ${esc(new Date(s.ucet_od).getFullYear())}` : ""}</div></div></div>
      <a class="btn-twitch${s.platforma === "kick" ? " btn-kick" : ""}" href="${esc(kanalUrl(s))}" target="_blank" rel="noopener noreferrer">${s.zive ? "Sledovat živě" : "Kanál"} na ${esc(PLAT[s.platforma] || "Twitch")}u →</a>
      <div class="profil-akce">
        <button type="button" class="pa-b${jeOblibeny(s) ? " on" : ""}" id="b-obl">${jeOblibeny(s) ? "★ Oblíbený" : "☆ Přidat do oblíbených"}</button>
        <button type="button" class="pa-b" id="b-upoz">${pushZapnuto() && jeOblibeny(s) ? "Upozornění zapnutá" : "Upozornit, až začne vysílat"}</button>
        <a class="pa-b" href="/porovnat?a=${esc(enc(s.platforma || "twitch"))}/${esc(enc(s.login))}">Porovnat</a>
        <button type="button" class="pa-b" id="b-obr">Sdílet jako obrázek</button>
      </div>
      <p class="pa-zprava" id="pa-zprava" role="status" aria-live="polite"></p>
      ${odkazySit(s.odkazy)}
      ${s.zive ? `<div class="section-title">Právě vysílá · tep ${tepZDivaku(s.divaci)}/min</div>${ekg(s.divaci, true, s.platforma === "kick" ? "kick" : "twitch")}${kartaZive(s)}` : ""}
      <div class="stats">
        ${s.platforma === "kick"
          ? `<div class="stat"><b>–</b><span>sledujících<small>Kick je ve svém oficiálním API nezveřejňuje</small></span></div>`
          : `<div class="stat"><b data-count="${s.sledujici ?? ""}">${s.sledujici == null ? "–" : num(s.sledujici)}</b><span>sledujících${s.sledujici == null ? "<small>doplní se do 24 h</small>" : ""}</span></div>`}
        <div class="stat"><b data-count="${s.max_divaku || 0}">${num(s.max_divaku || 0)}</b><span>nejvíc diváků najednou${merenoOd(s) ? `<small>od ${esc(merenoOd(s))}, kdy měříme</small>` : ""}</span></div>
        <div class="stat" id="stat-hodiny"><b data-count="${s.hodin30 || 0}" data-suffix=" h">${s.hodin30 || 0} h</b><span>${merenoOd(s) ? `odvysíláno od ${esc(merenoOd(s))}<small>od té doby ho měříme my</small>` : "odvysíláno za 30 dní"}</span></div>
      </div>
      ${s.hitparada ? `<div class="hp-odznak"><div class="hp-odznak-c">#${esc(String(s.hitparada.poradi))}</div>
        <div><b>${s.hitparada.probiha ? "Průběžně" : "Minulý týden"} #${esc(String(s.hitparada.poradi))} ${esc(DRUH_HP[s.hitparada.druh] || DRUH_HP.streameri)}</b>
          <span>${esc(tydenText(s.hitparada.tyden))} · ${s.hitparada.druh && s.hitparada.druh !== "streameri" ? `${esc(num(s.hitparada.prumer || 0))} diváků v průměru` : `${esc(num(s.hitparada.divaci))} diváků najednou`} · ${esc(pl(s.hitparada.tydnu, "týden", "týdny", "týdnů"))} v hitparádě, nejlépe #${esc(String(s.hitparada.nejlepsi))}</span>
          <div class="hp-odznak-a"><button type="button" class="btn-maly" id="b-odznak">Stáhnout odznak pro kanál</button><a href="/hitparada/${esc(s.hitparada.probiha ? "aktualni" : s.hitparada.tyden)}">Hitparáda</a></div></div></div>` : ""}
      ${s.popis ? `<p class="popis">${esc(s.popis)}</p>` : ""}
      <div id="extra"></div>
      ${body.length >= 2 ? `<div class="section-title">Vývoj sledujících</div><div class="graf" id="graf"></div>` : ""}
      ${(s.hry || []).length ? `<div class="section-title">Nejčastěji hrané hry</div><div class="hry">${s.hry.map((h) =>
        `<a class="hra" href="${h.igdb_slug ? `/databaze/${esc(h.igdb_slug)}` : `/hra/${esc(h.slug || slug(h.hra))}`}"><div class="hra-t"><span>${esc(h.hra)}</span><span class="dim">${Math.round(h.minut / 60)} h</span></div>
         <div class="bar"><i data-w="${Math.round((h.minut / maxHra) * 100)}"></i></div></a>`).join("")}</div>` : ""}
      <p class="source-note">Údaje z oficiálního API ${s.platforma === "kick" ? "Kicku" : "Twitche"}. Na Herním pulsu sledujeme od ${esc(datumCz(s.prvni_videno))} ·
        profil aktualizován ${esc(datumCz(s.aktualizovano?.profil))}${s.platforma === "kick" ? "" : ` · sledující ${esc(datumCz(s.aktualizovano?.sledujici))}`}.
        Odvysílané hodiny a hry počítáme jen od chvíle, kdy kanál sledujeme.
        <a href="/soukromi#streameri">Jsi to ty? Úprava nebo odstranění profilu</a></p>
    </div>`;
    const g = document.getElementById("graf");
    if (g) graf(g, body);
    if (s.platforma !== "kick") nactiExtra(s);
    const bOdz = document.getElementById("b-odznak");
    if (bOdz) bOdz.onclick = () => stahniOdznak({ poradi: s.hitparada.poradi, jmeno: s.jmeno, tyden: `${tydenText(s.hitparada.tyden)}${s.hitparada.probiha ? " (průběžně)" : ""}`,
      kategorie: s.hitparada.druh === "mali" ? "Malí streameři (do 50 diváků)" : s.hitparada.druh === "stredni" ? "Střední streameři (51–300 diváků)" : "Česká herní hitparáda",
      popis: `${s.hitparada.druh && s.hitparada.druh !== "streameri" ? `${num(s.hitparada.prumer || 0)} diváků v průměru` : `${num(s.hitparada.divaci)} diváků najednou`} · ${PLAT[s.platforma] || "Twitch"}` });
    const zpr = (t) => { document.getElementById("pa-zprava").textContent = t; };
    document.getElementById("b-obr").onclick = () => sdilejObrazek({ stitek: `${PLAT[s.platforma] || "Twitch"} streamer`, nadpis: s.jmeno,
      odkaz: `/streamer/${s.platforma || "twitch"}/${s.login}`,
      radky: [s.sledujici != null && [num(s.sledujici), "sledujících"], [num(s.max_divaku || 0), "rekord diváků najednou"],
        [`${s.hodin30 || 0} h`, "odvysíláno za 30 dní"], (s.hry || [])[0] && [s.hry[0].hra.slice(0, 26), "nejhranější hra"]].filter(Boolean) });
    const bObl = document.getElementById("b-obl"), bUp = document.getElementById("b-upoz");
    bObl.onclick = () => {
      const pridan = prepniOblibeny(s);
      bObl.classList.toggle("on", pridan);
      bObl.textContent = pridan ? "★ Oblíbený" : "☆ Přidat do oblíbených";
      zpr(pridan ? `${s.jmeno} je v oblíbených. Najdeš ho nahoře v sekci Streameři.` : "Odebráno z oblíbených.");
      if (pridan) achievement(oblibeni().length === 1 ? "Achievement: První oblíbený!" : "Nový oblíbený streamer", s.jmeno);
    };
    bUp.onclick = async () => {
      bUp.disabled = true;
      try {
        if (!jeOblibeny(s)) { prepniOblibeny(s); bObl.classList.add("on"); bObl.textContent = "★ Oblíbený"; }
        await zapniUpozorneni();
        bUp.textContent = "Upozornění zapnutá";
        achievement("Achievement: Vždy ve hře", `Dáme vědět, až ${s.jmeno} začne vysílat`);
        zpr(`Hotovo. Dáme ti vědět, až ${s.jmeno} začne vysílat (do 15 minut od začátku streamu).`);
      } catch (e) { zpr(e.message || "Upozornění se nepodařilo zapnout."); }
      bUp.disabled = false;
    };
  }

  // Naše měření tohoto streamera začalo později než před 30 dny → číslo „za 30 dní“ by bylo zavádějící, ukážeme „od data“.
  function merenoOd(s) {
    if (!s.mereno_od) return "";
    const od = new Date(s.mereno_od + "T00:00:00");
    return Date.now() - od < 30 * 864e5 ? od.toLocaleDateString(LOC, { day: "numeric", month: "numeric" }) : "";
  }
  const UCHOVANI = { partner: 60, affiliate: 14 };

  // Rozvrh, klipy a záznamy vysílání (Twitch) – načítají se zvlášť, aby profil nečekal.
  async function nactiExtra(s) {
    let x;
    try { x = await nacti(`streamer-extra/${enc(s.platforma || "twitch")}/${enc(s.login)}`); } catch { return; }
    const el = document.getElementById("extra");
    if (!el) return;
    const den = (d) => new Date(d).toLocaleString(LOC, { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
    const v = x.vysilani;
    // Záznamy na Twitchi pokrývají i dobu před naším měřením → když dávají víc, ukážeme je (s uvedením zdroje).
    const dniZaznamu = Math.min(30, UCHOVANI[s.typ] || 7);
    if (v && v.pocet && v.hodin >= (s.hodin30 || 0)) {
      const st = document.getElementById("stat-hodiny");
      if (st) st.innerHTML = `<b>${esc(String(v.hodin))} h</b><span>odvysíláno za ${dniZaznamu < 30 ? `posledních ${dniZaznamu}` : "30"} dní<small>podle záznamů na Twitchi (${pl(v.pocet, "vysílání", "vysílání", "vysílání")})</small></span>`;
    }
    el.innerHTML = `
      ${v && (v.posledni || []).length ? `<div class="section-title">Poslední vysílání</div><div class="slist">${v.posledni.map((z) =>
        `<a class="srow" href="${esc(bezpecnaUrl(z.url))}" target="_blank" rel="noopener noreferrer"><div class="info"><h3>${esc(z.nazev || "Vysílání")}</h3>
          <div class="sub">${esc(den(z.zacatek))} · ${esc(String(Math.floor(z.minut / 60)))} h ${esc(String(z.minut % 60).padStart(2, "0"))} min</div></div>
          <div class="num"><b>${esc(num(z.zhlednuti))}</b>zhlédnutí</div></a>`).join("")}</div>
        <p class="source-note">Ze záznamů vysílání na Twitchi. Twitch je drží jen omezeně (partneři 60 dní, affiliate 14 dní, ostatní 7 dní) a jen když je má streamer zapnuté – starší vysílání tu proto chybí.</p>` : ""}
      ${v && !v.pocet && s.platforma !== "kick" ? `<p class="source-note">Tenhle streamer nemá na Twitchi uložené záznamy vysílání, takže historii před začátkem našeho měření neznáme.</p>` : ""}
      ${(x.rozvrh || []).length ? `<div class="section-title">Rozvrh streamů</div><div class="rozvrh">${x.rozvrh.slice(0, 7).map((r) =>
        `<div class="termin"><b>${esc(den(r.zacatek))}</b><span>${esc(r.nazev || r.hra || "Stream")}</span>${r.hra ? `<span class="dim">${esc(r.hra)}</span>` : ""}</div>`).join("")}</div>` : ""}
      ${(x.klipy || []).length ? `<div class="section-title">Nejlepší klipy za 30 dní</div><div class="klipy">${x.klipy.map((k) =>
        `<a class="klip" href="${esc(bezpecnaUrl(k.url))}" target="_blank" rel="noopener noreferrer">
          <div class="klip-thumb">${https(k.nahled) ? `<img src="${esc(k.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<span class="live-time">${Math.round(Number(k.delka) || 0)}s</span></div>
          <div class="klip-t">${esc(k.nazev)}</div><div class="sub">${num(k.zhlednuti)} zhlédnutí</div></a>`).join("")}</div>` : ""}`;
  }

  const BARVY_HER = [["#7c5cff", "#1b1440"], ["#ff7a3d", "#3a1406"], ["#3fbf7f", "#0a2a1a"], ["#2fa8ff", "#06182e"], ["#ff4d9a", "#2a0618"], ["#f2b631", "#2e2104"]];
  const barvaHry = (s) => BARVY_HER[[...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 0) % BARVY_HER.length];

  // ---------- Co hraje Česko ----------
  const datumCz = (d) => new Date(d + (String(d).length === 10 ? "T12:00:00" : "")).toLocaleDateString(LOC, { day: "numeric", month: "numeric", year: "numeric" });
  function zmenaStitek(h) {
    if (h.novinka) return `<span class="zm zm-nove">nové</span>`;
    if (h.zmena == null) return "";
    if (h.zmena >= 5) return `<span class="zm zm-nahoru">▲ ${h.zmena} %</span>`;
    if (h.zmena <= -5) return `<span class="zm zm-dolu">▼ ${Math.abs(h.zmena)} %</span>`;
    return `<span class="zm">≈ stejně</span>`;
  }
  function poznamkaDat(od) {
    if (!od) return `<p class="info-box">Statistiky her se začaly sbírat právě teď – první čísla uvidíš do 15 minut.</p>`;
    const dni = Math.floor((Date.now() - new Date(od + "T00:00:00")) / 864e5) + 1;
    return dni < 14 ? `<p class="info-box">Statistiky her sbíráme od ${esc(datumCz(od))} (${pl(dni, "den", "dny", "dní")}). Srovnání s předchozím týdnem bude úplné po 14 dnech.</p>` : "";
  }
  const radekHryCesko = (h, max) => `<a class="srow" href="/hra/${esc(h.slug)}">
      <span class="rank">${Number(h.poradi) || ""}</span>
      <div class="info"><h3>${esc(h.hra)} ${zmenaStitek(h)}</h3>
        <div class="sub">${h.streameru ? `${pl(h.streameru, "streamer", "streameři", "streamerů")} · ` : ""}špička ${esc(num(h.spicka))} diváků${h.kick_podil ? ` · Kick ${h.kick_podil} %` : ""}</div>
        <div class="bar"><i data-w="${Math.round((h.hodin / Math.max(1, max)) * 100)}"></i></div></div>
      <div class="num"><b>${esc(num(h.hodin))}</b>hodin</div></a>`;

  async function strankaHry() {
    nastavTitulek("Co hraje Česko – nejsledovanější hry českých streamů");
    if (!state.cesko) {
      app.innerHTML = `${hubHlava("hry")}${kostra(6)}`;
      const [c, h] = await Promise.allSettled([nacti("cesko"), nacti("hry")]);
      state.cesko = c.status === "fulfilled" ? c.value : { hry: [] };
      state.hry = h.status === "fulfilled" ? h.value : [];
    }
    if (location.pathname.replace(/\/+$/, "") !== "/hry") return;
    const c = state.cesko || {};
    if (!Array.isArray(c.hry)) c.hry = []; // neúplná odpověď nesmí shodit celou stránku
    const max = c.hry[0]?.hodin || 1;
    const ted = (state.hry || []).filter((h) => h.zive).slice(0, 12);
    app.innerHTML = `${hubHlava("hry")}
      <div class="cesko-head"><h2>Co hraje Česko</h2>
        <p>Nejsledovanější hry na českých streamech za posledních 7 dní (${esc(datumCz(c.od || new Date()))} – ${esc(datumCz(c.do || new Date()))}).
        ${c.celkem?.hodin ? `Celkem <b>${esc(num(c.celkem.hodin))} hodin</b> sledování${c.celkem.zmena != null && c.celkem.hodin_pred ? `, ${c.celkem.zmena >= 0 ? "+" : ""}${c.celkem.zmena} % proti předchozímu týdnu` : ""}.` : ""}</p>
        <a class="btn-maly" href="/report">Report týdne</a></div>
      ${poznamkaDat(c.data_od)}
      ${(c.nahoru || []).length || (c.novinky || []).length ? `<div class="cesko-boxy">
        ${(c.nahoru || []).length ? `<div class="cbox"><b>Rostou</b>${c.nahoru.map((h) => `<a href="/hra/${esc(h.slug)}">${esc(h.hra)} <span class="zm zm-nahoru">▲ ${h.zmena} %</span></a>`).join("")}</div>` : ""}
        ${(c.novinky || []).length ? `<div class="cbox"><b>Nově se hraje</b>${c.novinky.map((h) => `<a href="/hra/${esc(h.slug)}">${esc(h.hra)} <span class="dim">${esc(num(h.hodin))} h</span></a>`).join("")}</div>` : ""}
      </div>` : ""}
      ${c.hry.length ? `<div class="slist">${c.hry.map((h) => radekHryCesko(h, max)).join("")}</div>` : `<p class="empty">Žebříček se plní – první čísla budou do 15 minut.</p>`}
      ${ted.length ? `<div class="section-title">Právě se hraje</div><div class="slist">${ted.map((h) => { const [a, b] = barvaHry(h.slug); return `<a class="srow" href="/hra/${esc(h.slug)}">
          <div class="hra-ikona" data-a="${esc(a)}" data-b="${esc(b)}">${esc(h.nazev[0] || "?")}</div>
          <div class="info"><h3>${esc(h.nazev)}</h3><div class="sub"><span class="dot-live"></span>${pl(h.zive, "stream", "streamy", "streamů")} živě · ${num(h.divaci)} diváků</div></div>
          <div class="num"><b>${h.streameru}</b>streamerů</div></a>`; }).join("")}</div>` : ""}
      <p class="source-note">Hodiny sledování = součet diváků ze všech českých streamů na Twitchi a Kicku, měřený každých 15 minut z jejich oficiálních API. <a href="/o-webu#data">Jak počítáme</a></p>`;
  }

  // ---------- Týdenní report ----------
  async function strankaReport(id) {
    app.innerHTML = `${hubHlava("report")}${kostra(5)}`;
    let r;
    try { r = await nacti("report" + (id ? `?tyden=${enc(id)}` : "")); }
    catch { app.innerHTML = `${hubHlava("report")}<p class="empty">Report se nepodařilo načíst.</p>`; return; }
    if (!location.pathname.startsWith("/report")) return;
    const s = r.souhrn;
    nastavTitulek(`Týden na české herní scéně ${datumCz(r.od)} – ${datumCz(r.do)}`);
    const strList = (list, jednotka) => list.length ? `<div class="slist">${list.map((x, i) => `<a class="srow" href="${esc(profilUrl(x))}"><span class="rank">${i + 1}</span>${av(x)}
        <div class="info"><h3>${esc(x.jmeno)} ${platBadge(x)}</h3></div><div class="num"><b>${jednotka === "+" ? "+" : ""}${esc(num(x.hodnota))}</b>${jednotka === "+" ? "sledujících" : jednotka}</div></a>`).join("")}</div>` : `<p class="dim">Zatím bez dat.</p>`;
    const max = r.hry[0]?.hodin || 1;
    app.innerHTML = `${hubHlava("report")}
      <article class="report">
        <header class="rep-head"><span class="ht-stitek">Report týdne ${esc(r.tyden.replace("-W", " · týden "))}</span>
          <h2>Týden na české scéně</h2>
          <p class="dim">${esc(datumCz(r.od))} – ${esc(datumCz(r.do))}${r.probiha ? " · týden ještě běží, čísla se průběžně mění" : ""}</p>
          ${r.tydny.length > 1 ? `<div class="rep-tydny">${r.tydny.slice(0, 8).map((t) => `<a class="ms-b${t.id === r.tyden ? " on" : ""}" href="/report/${esc(t.probiha ? "aktualni" : t.id)}">${t.probiha ? "Tento týden" : esc(datumCz(t.od).replace(/\s?\d{4}$/, ""))}</a>`).join("")}</div>` : ""}
        </header>
        ${s.pokryti < 90 ? `<p class="info-box">Za tento týden máme ${Number(s.pokryti) || 0} % měření${r.data_od ? ` – statistiky sbíráme od ${esc(datumCz(r.data_od))}` : ""}. Čísla jsou proto nižší, než by byla za celý týden.</p>` : ""}
        ${r.vety.length ? `<p class="rep-vety">${r.vety.map(esc).join(" ")}</p>` : `<p class="dim">Za tento týden zatím nemáme dost dat.</p>`}
        <div class="rep-dlazdice">
          <div><b>${esc(num(s.hodin))}</b><span>hodin sledování${s.zmena != null && s.hodin_pred ? ` <i class="${s.zmena >= 0 ? "zm-nahoru" : "zm-dolu"}">${s.zmena >= 0 ? "+" : ""}${s.zmena} %</i>` : ""}</span></div>
          <div><b>${esc(num(s.prumer_divaku))}</b><span>diváků v průměru</span></div>
          <div><b>${esc(num(s.spicka?.divaci || 0))}</b><span>diváků ve špičce${s.spicka ? ` (${esc(new Date(s.spicka.cas).toLocaleString(LOC, { weekday: "short", hour: "2-digit", minute: "2-digit" }))})` : ""}</span></div>
          <div><b>${esc(num(s.kanalu))}</b><span>aktivních kanálů</span></div>
        </div>
        ${s.hodin ? `<p class="rep-platformy"><span class="pbadge pb-twitch">Twitch</span> ${esc(num(s.hodin_twitch))} h · <span class="pbadge pb-kick">Kick</span> ${esc(num(s.hodin_kick))} h</p>` : ""}
        <div class="section-title">Nejsledovanější hry</div>
        ${r.hry.length ? `<div class="slist">${r.hry.slice(0, 10).map((h) => radekHryCesko(h, max)).join("")}</div>` : `<p class="dim">Zatím bez dat.</p>`}
        <div class="rep-sloupce">
          <section><div class="section-title">Nejvíc diváků najednou</div>${strList(r.streameri.divaci, "diváků")}</section>
          <section><div class="section-title">Nejdéle vysílali</div>${strList(r.streameri.hodiny, "hodin")}</section>
          <section><div class="section-title">Nejvíc nových sledujících</div>${strList(r.streameri.rust, "+")}</section>
          ${(r.streameri.novacci || []).length ? `<section><div class="section-title">Nově zachycené kanály</div>${strList(r.streameri.novacci, "diváků max.")}
            <p class="source-note">Poprvé jsme je viděli vysílat česky právě tento týden.</p></section>` : ""}
        </div>
        ${(r.klipy || []).length ? `<div class="section-title">Klipy týdne</div>
          <div class="regal">${r.klipy.map((k) => kartaVidea({ ...k, streamer: { jmeno: k.jmeno, login: k.login, platforma: k.platforma, profilovka: k.profilovka } }, true)).join("")}</div>` : ""}
        ${r.udalosti.length ? `<div class="section-title">Rekordy a milníky</div><div class="slist">${r.udalosti.map((u) => `<a class="srow" href="${esc(profilUrl(u))}">${av(u)}
            <div class="info"><h3>${esc(u.jmeno)}</h3><div class="sub">${u.typ === "milnik" ? `překonal(a) ${esc(num(u.hodnota))} sledujících` : `nový rekord: ${esc(num(u.hodnota))} diváků`} · ${esc(kdy(new Date(u.cas)))}</div></div></a>`).join("")}</div>` : ""}
        <div class="rep-sdilet"><button type="button" class="btn-maly" id="sdilet">Sdílet odkaz</button> ${tlacitkoObrazek("sdilet-obr")}</div>
        <p class="source-note">Všechna čísla jsou z vlastních měření oficiálních API Twitche a Kicku každých 15 minut. Aktivní kanál = vysílal aspoň chvíli s 3 a více diváky. <a href="/o-webu#data">Jak počítáme</a></p>
      </article>`;
    const bo = document.getElementById("sdilet-obr");
    if (bo) bo.onclick = () => sdilejObrazek({ stitek: `Report týdne · ${datumCz(r.od).replace(/\s?\d{4}$/, "")}–${datumCz(r.do)}`, nadpis: "Týden na české herní scéně", odkaz: `/report/${r.probiha ? "aktualni" : r.tyden}`,
      radky: [[`${num(s.hodin)} h`, `sledování${s.zmena != null && s.hodin_pred ? ` (${s.zmena >= 0 ? "+" : ""}${s.zmena} % proti minulému týdnu)` : ""}`],
        r.hry[0] && [r.hry[0].hra.slice(0, 26), `nejsledovanější hra · ${num(r.hry[0].hodin)} h`],
        r.streameri.divaci[0] && [r.streameri.divaci[0].jmeno.slice(0, 24), `nejvíc diváků najednou · ${num(r.streameri.divaci[0].hodnota)}`],
        s.spicka && [num(s.spicka.divaci), "diváků českých streamů ve špičce"]].filter(Boolean) });
    const b = document.getElementById("sdilet");
    if (b) b.onclick = async () => {
      const url = `${location.origin}/report/${r.probiha ? "aktualni" : r.tyden}`;
      try { if (navigator.share) await navigator.share({ title: document.title, text: r.vety[0] || "", url }); else { await navigator.clipboard.writeText(url); b.textContent = "Odkaz zkopírován"; } } catch { /* zrušeno */ }
    };
  }

  // ---------- Historie hry v Česku: hodiny sledování po týdnech od začátku měření + hitparáda + aktualizace a slevy ----------
  function historieCesko(hist, { patche = [], ceny = [] } = {}) {
    if (!hist?.tydny?.length || hist.tydny.length < 2) return "";
    const max = Math.max(1, ...hist.tydny.map((t) => t.hodin));
    const tydenOd = (d) => { const x = new Date(String(d).slice(0, 10) + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
    const patchTydny = new Set(patche.map((p) => tydenOd(p.datum)));
    const slevaTydny = new Set();
    for (let i = 1; i < ceny.length; i++) if ((ceny[i].sleva || 0) > 0 && !((ceny[i - 1].sleva || 0) > 0)) slevaTydny.add(tydenOd(ceny[i].den));
    const nejlepsi = hist.tydny.reduce((a, t) => (t.hodin > (a?.hodin || 0) ? t : a), null);
    return `<div class="section-title">Historie v Česku</div>
      <div class="hcz-cipy"><span>měříme od ${esc(datumKr(hist.od))}</span>${hist.nejlepsi ? `<span>v hitparádě ${esc(pl(hist.tydnu_v_hitparade || 0, "týden", "týdny", "týdnů"))}, nejlépe <b>#${esc(String(hist.nejlepsi))}</b></span>` : `<span>zatím mimo hitparádu (top 20)</span>`}
        ${nejlepsi ? `<span>nejsilnější týden ${esc(datumKr(nejlepsi.od))}: ${esc(num(nejlepsi.hodin))} h</span>` : ""}</div>
      <div class="hcz" role="img" aria-label="Hodiny sledování po týdnech">${hist.tydny.map((t) => `<div class="hcz-t" title="${esc(`týden od ${datumKr(t.od)}: ${t.hodin} h${t.poradi ? ` · hitparáda #${t.poradi}` : ""}`)}">
          <span class="hcz-poz">${t.poradi ? `#${t.poradi}` : ""}</span><i data-h="${Math.round((t.hodin / max) * 100)}"></i>
          <span class="hcz-zn">${patchTydny.has(t.od) ? `<em class="hcz-p" title="aktualizace">A</em>` : ""}${slevaTydny.has(t.od) ? `<em class="hcz-s" title="začala sleva">%</em>` : ""}</span></div>`).join("")}</div>
      <p class="source-note">Sloupce = hodiny sledování na českých streamech po týdnech, nad nimi pozice v hitparádě. <em class="hcz-p">A</em> = týden s oficiální aktualizací, <em class="hcz-s">%</em> = týden, kdy začala sleva na Steamu (jen z období, které měříme). ${puvod("mereno", "Twitch + Kick")}</p>`;
  }

  // ---------- Česká herní hitparáda (týdenní žebříček s archivem) ----------
  const POSUN_HP = { nahoru: ["▲", "hp-nahoru"], dolu: ["▼", "hp-dolu"], stejne: ["=", "hp-stejne"], nova: ["NOVÉ", "hp-nova"], navrat: ["NÁVRAT", "hp-navrat"] };
  function posunHp(x) {
    const p = POSUN_HP[x.stav];
    if (!p) return `<span class="hp-posun hp-prazdny" aria-hidden="true"></span>`;
    const o = x.stav === "nahoru" || x.stav === "dolu" ? Math.abs((x.poradi_pred || 0) - x.poradi) : "";
    return `<span class="hp-posun ${p[1]}" title="${x.poradi_pred ? `minulý týden #${x.poradi_pred}` : ""}">${p[0]}${o ? ` ${o}` : ""}</span>`;
  }
  const HP_VELIKOSTI = [["vsichni", "Všichni", "Nejvíc diváků najednou během týdne."],
    ["stredni", "Střední (51–300)", "Kanály se špičkou 51–300 diváků. Pořadí podle průměru denních špiček – aspoň 3 h a 2 dny vysílání."],
    ["mali", "Malí (do 50)", "Kanály se špičkou nejvýš 50 diváků. Pořadí podle průměru denních špiček – aspoň 3 h a 2 dny vysílání."]];
  let hpVelikost = "vsichni";
  const DRUH_HP = { streameri: "v české hitparádě streamerů", stredni: "mezi středními streamery (51–300 diváků)", mali: "mezi malými streamery (do 50 diváků)" };
  const tydenText = (t) => t.replace(/^(\d{4})-W0?(\d+)$/, "týden $2/$1");
  // Obal hry v hitparádě (oficiální obrázek kategorie z Twitche); bez něj první písmeno názvu.
  // Bez obrázku: barevná dlaždice s iniciálami (barva podle názvu, ať se hry liší).
  const hashBarvy = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;
  const inicialy = (t) => String(t || "?").replace(/\([^)]*\)/g, "").split(/[\s:–-]+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  const obalHp = (h, cls = "hp-obal") => https(h.obrazek) ? `<img class="${cls}" src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="${cls} hp-obal-bez hp-g${hashBarvy(h.hra)}" aria-hidden="true">${esc(inicialy(h.hra))}</span>`;
  // Hitparáda na Domů: 5 plakátů vedle sebe (na mobilu posuvný pás), pod nimi řádek „Mimo hry“.
  const plakatHp = (h) => `<a class="hp-plakat" href="${esc(h.igdb_slug ? `/databaze/${enc(h.igdb_slug)}` : `/hra/${enc(h.slug)}`)}">
      <span class="hp-pl-obr">${obalHp(h, "hp-pl-img")}</span>
      <span class="hp-pl-txt"><span class="hp-pl-hlava"><span class="hp-pl-rank hp-top${h.poradi}">${h.poradi}</span>${POSUN_HP[h.stav] ? posunHp(h) : ""}</span>
        <b>${esc(h.hra)}</b><span class="dim">${esc(num(h.hodin))} h sledování</span>${kdoStr(h.hra)}</span></a>`;
  const mimoHp = (m) => m?.length ? `<p class="hp-mimo dim">Mimo hry: ${m.slice(0, 4).map((x) => `${esc(x.hra)} ${esc(num(x.hodin))} h`).join(" · ")}</p>` : "";
  async function strankaHitparada(id) {
    app.innerHTML = `${hubHlava("hitparada")}${kostra(6)}`;
    let r;
    try { r = await nacti("hitparada" + (id ? `?tyden=${enc(id)}` : "")); }
    catch { app.innerHTML = `${hubHlava("hitparada")}<p class="empty">Hitparádu se nepodařilo načíst.</p>`; return; }
    if (!location.pathname.startsWith("/hitparada")) return;
    if (!r.tyden) { app.innerHTML = `${hubHlava("hitparada")}<p class="info-box">První hitparáda se právě sestavuje – zkus to za pár hodin.</p>`; return; }
    nastavTitulek(`Česká herní hitparáda – ${tydenText(r.tyden)}${r.probiha ? " (průběžně)" : ""}`);
    const maxH = Math.max(1, ...r.hry.map((h) => h.hodin));
    const odkazTydne = (t) => `/hitparada/${t.probiha ? "aktualni" : t.id}`;
    const radekHry = (h) => `<a class="srow hp-r" href="${esc(h.igdb_slug ? `/databaze/${enc(h.igdb_slug)}` : `/hra/${enc(h.slug)}`)}">
        <span class="rank hp-rank${h.poradi <= 3 ? ` hp-top${h.poradi}` : ""}">${h.poradi}</span>${posunHp(h)}${obalHp(h)}
        <div class="info"><h3>${esc(h.hra)}</h3>
          <div class="sub">${esc(pl(h.tydnu, "týden", "týdny", "týdnů"))} v hitparádě · nejlépe #${esc(String(h.nejlepsi))}${h.kick_podil ? ` · Kick ${h.kick_podil} %` : ""}</div>
          <div class="bar"><i data-w="${Math.round((h.hodin / maxH) * 100)}"></i></div></div>
        <div class="num"><b>${esc(num(h.hodin))}</b>hodin</div></a>`;
    const radekStr = (x) => `<a class="srow hp-r" href="${esc(profilUrl(x))}">
        <span class="rank hp-rank${x.poradi <= 3 ? ` hp-top${x.poradi}` : ""}">${x.poradi}</span>${posunHp(x)}${av(x)}
        <div class="info"><h3>${esc(x.jmeno)} ${platBadge(x)}</h3><div class="sub">${esc(pl(x.tydnu, "týden", "týdny", "týdnů"))} v hitparádě · nejlépe #${esc(String(x.nejlepsi))} · ${esc(num(x.hodin))} h vysílání</div></div>
        ${hpVelikost !== "vsichni" ? `<div class="num"><b>${esc(num(x.prumer || 0))}</b>diváků v průměru</div>` : `<div class="num"><b>${esc(num(x.divaci))}</b>diváků max.</div>`}</a>`;
    app.innerHTML = `${hubHlava("hitparada")}
      <article class="report hitparada">
        <header class="rep-head"><span class="ht-stitek">Česká herní hitparáda · ${esc(tydenText(r.tyden))}</span>
          <h2>Co Česko hraje a sleduje</h2>
          <p class="dim">${esc(datumCz(r.od))} – ${esc(datumCz(r.do))}${r.probiha ? " · týden ještě běží, pořadí je průběžné" : " · uzavřený týden"}</p>
          ${r.tydny.length > 1 ? `<div class="rep-tydny">${r.tydny.slice(0, 12).map((t) => `<a class="ms-b${t.id === r.tyden ? " on" : ""}" href="${esc(odkazTydne(t))}">${t.probiha ? "Tento týden" : esc(datumCz(t.od).replace(/\s?\d{4}$/, ""))}</a>`).join("")}</div>` : ""}
          ${r.tydny.length > 12 ? `<details class="hp-archiv"><summary>Celý archiv (${esc(pl(r.tydny.length, "týden", "týdny", "týdnů"))})</summary><div class="rep-tydny">${r.tydny.slice(12).map((t) => `<a class="ms-b" href="${esc(odkazTydne(t))}">${esc(datumCz(t.od))}</a>`).join("")}</div></details>` : ""}
        </header>
        ${r.neuplny ? `<p class="info-box">V tomto týdnu jsme teprve začali měřit – čísla nejsou za celý týden.</p>` : ""}
        <div class="hp-sloupce">
          <section><div class="section-title">Hry · hodiny sledování</div>
            ${r.hry.length ? `<div class="slist">${r.hry.map(radekHry).join("")}</div>` : `<p class="dim">Zatím bez dat.</p>`}
            ${mimoHp(r.mimo)}</section>
          <section><div class="section-title">Streameři</div>
            <div class="mini-seg hp-velikost" role="group" aria-label="Velikost kanálu">${HP_VELIKOSTI.map(([k, t]) => `<button type="button" class="ms-b${k === hpVelikost ? " on" : ""}" data-hpv="${k}">${t}</button>`).join("")}</div>
            <div id="hp-str"></div>
            <p class="source-note">Jsi v hitparádě? Na svém profilu si stáhneš odznak pro svůj kanál.</p></section>
        </div>
        <div class="rep-sdilet"><button type="button" class="btn-maly" id="sdilet">Sdílet odkaz</button> ${tlacitkoObrazek("sdilet-obr")}</div>
        <p class="source-note">Hry: součet hodin sledování na českých streamech Twitche a Kicku za týden (pondělí–neděle). Streameři: nejvíc diváků najednou během týdne.
          ▲▼ = posun proti minulému týdnu, NOVÉ = poprvé v hitparádě, NÁVRAT = vrací se po vypadnutí. Každý uzavřený týden se uloží do archivu a už se nemění.
          ${puvod("mereno", "Twitch + Kick", r.cas)}</p>
      </article>`;
    // Přepínač velikosti kanálu: všichni (nejvíc diváků najednou) / střední 51–300 / malí do 50 (průměr denních špiček).
    const vykresliStr = () => {
      const list = (hpVelikost === "mali" ? r.mali : hpVelikost === "stredni" ? r.stredni : r.streameri) || [];
      const el = document.getElementById("hp-str");
      if (!el) return;
      el.innerHTML = `<p class="hp-vel-popis dim">${esc(HP_VELIKOSTI.find(([k]) => k === hpVelikost)[2])}</p>`
        + (list.length ? `<div class="slist">${list.map(radekStr).join("")}</div>` : `<p class="dim">${r.mali ? "Zatím bez dat." : "Tento týden vznikl dřív, než jsme začali žebříček podle velikosti počítat."}</p>`);
      el.querySelectorAll("[data-barva]").forEach((x) => x.style.setProperty("--sk", barva(x.dataset.barva, "#ffc04d")));
    };
    vykresliStr();
    app.querySelectorAll("[data-hpv]").forEach((b) => b.onclick = () => {
      hpVelikost = b.dataset.hpv;
      app.querySelectorAll("[data-hpv]").forEach((x) => x.classList.toggle("on", x === b));
      vykresliStr();
    });
    const odkaz = `/hitparada/${r.probiha ? "aktualni" : r.tyden}`;
    const bo = document.getElementById("sdilet-obr");
    if (bo) bo.onclick = () => sdilejObrazek({ stitek: `Hitparáda · ${tydenText(r.tyden)}`, nadpis: "Co Česko hraje a sleduje", odkaz,
      radky: r.hry.slice(0, 4).map((h) => [`#${h.poradi} ${h.hra.slice(0, 22)}`, `${num(h.hodin)} h sledování${h.stav === "nova" ? " · nově" : ""}`]) });
    const b = document.getElementById("sdilet");
    if (b) b.onclick = async () => {
      const url = location.origin + odkaz;
      try { if (navigator.share) await navigator.share({ title: document.title, url }); else { await navigator.clipboard.writeText(url); b.textContent = "Odkaz zkopírován"; } } catch { /* zrušeno */ }
    };
  }

  // ---------- Měsíční zpráva o české scéně ----------
  async function strankaZprava(id) {
    app.innerHTML = `${hubHlava("zprava")}${kostra(6)}`;
    let r;
    try { r = await nacti("zprava" + (id ? `?mesic=${enc(id)}` : "")); }
    catch { app.innerHTML = `${hubHlava("zprava")}<p class="empty">Zprávu se nepodařilo načíst.</p>`; return; }
    if (!location.pathname.startsWith("/zprava")) return;
    if (!r.mesic) { app.innerHTML = `${hubHlava("zprava")}<p class="info-box">Zatím nemáme data.</p>`; return; }
    const s = r.souhrn;
    nastavTitulek(`Měsíční zpráva o české scéně – ${r.nazev}`);
    const maxH = Math.max(1, ...r.hry.map((h) => h.hodin));
    app.innerHTML = `${hubHlava("zprava")}
      <article class="report zprava">
        <header class="rep-head"><span class="ht-stitek">Měsíční zpráva · ${esc(r.nazev)}</span>
          <h2>Česká streamovací scéna v číslech</h2>
          <p class="dim">${esc(datumCz(r.od))} – ${esc(datumCz(r.do))}${r.probiha ? " · měsíc ještě běží, čísla se průběžně mění" : ""}</p>
          ${r.mesice.length > 1 ? `<div class="rep-tydny">${r.mesice.map((m) => `<a class="ms-b${m.id === r.mesic ? " on" : ""}" href="/zprava/${esc(m.id)}">${esc(m.nazev)}</a>`).join("")}</div>` : ""}
        </header>
        ${r.neuplny ? `<p class="info-box">Statistiky sbíráme od ${esc(datumCz(r.data_od))} – za tento měsíc nemáme všechny dny.</p>` : r.pokryti < 90 ? `<p class="info-box">Za tento měsíc máme ${Number(r.pokryti) || 0} % měření, čísla jsou proto o něco nižší.</p>` : ""}
        ${r.vety.length ? `<p class="rep-vety">${r.vety.map(esc).join(" ")}</p>` : `<p class="dim">Za tento měsíc zatím nemáme dost dat.</p>`}
        <div class="rep-dlazdice">
          <div><b>${esc(num(s.hodin))}</b><span>hodin sledování${s.zmena != null ? ` <i class="${s.zmena >= 0 ? "zm-nahoru" : "zm-dolu"}">${s.zmena >= 0 ? "+" : ""}${s.zmena} %</i>` : ""}</span></div>
          <div><b>${esc(String(s.podil_kick))} %</b><span>podíl Kicku${s.podil_kick_pred != null ? ` (minule ${esc(String(s.podil_kick_pred))} %)` : ""}</span></div>
          <div><b>${esc(num(s.kanalu_twitch + s.kanalu_kick))}</b><span>aktivních kanálů</span></div>
          <div><b>${esc(num(s.spicka?.divaci || 0))}</b><span>diváků ve špičce${s.spicka ? ` (${esc(new Date(s.spicka.cas).toLocaleString(LOC, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }))})` : ""}</span></div>
        </div>
        <div class="zp-platformy" aria-label="Twitch proti Kicku">
          <div class="zp-pruh"><i class="zp-tw" data-w="${100 - s.podil_kick}"></i><i class="zp-ki" data-w="${s.podil_kick}"></i></div>
          <p><span class="pbadge pb-twitch">Twitch</span> ${esc(num(s.hodin_twitch))} h · ${esc(num(s.kanalu_twitch))} kanálů &nbsp; <span class="pbadge pb-kick">Kick</span> ${esc(num(s.hodin_kick))} h · ${esc(num(s.kanalu_kick))} kanálů</p>
        </div>
        <div class="section-title">Nejsledovanější hry měsíce</div>
        ${r.hry.length ? `<div class="slist">${r.hry.map((h) => `<a class="srow" href="/hra/${esc(h.slug)}"><span class="rank">${h.poradi}</span>
          <div class="info"><h3>${esc(h.hra)} ${h.nova ? `<span class="hp-posun hp-nova">NOVÉ</span>` : h.zmena != null ? `<span class="hp-posun ${h.zmena >= 0 ? "hp-nahoru" : "hp-dolu"}">${h.zmena >= 0 ? "+" : ""}${h.zmena} %</span>` : ""}</h3>
            <div class="sub">${h.poradi_pred ? `minulý měsíc #${h.poradi_pred}` : ""}${h.kick_podil ? `${h.poradi_pred ? " · " : ""}Kick ${h.kick_podil} %` : ""}</div>
            <div class="bar"><i data-w="${Math.round((h.hodin / maxH) * 100)}"></i></div></div>
          <div class="num"><b>${esc(num(h.hodin))}</b>hodin</div></a>`).join("")}</div>` : `<p class="dim">Zatím bez dat.</p>`}
        <div class="rep-sloupce">
          ${r.skokani.length ? `<section><div class="section-title">Největší skokani</div><div class="slist">${r.skokani.map((h) => `<a class="srow" href="/hra/${esc(h.slug)}"><div class="info"><h3>${esc(h.hra)}</h3></div><div class="num"><b class="zm-nahoru">+${esc(String(h.zmena))} %</b>${esc(num(h.hodin))} h</div></a>`).join("")}</div></section>` : ""}
          <section><div class="section-title">Nejvíc diváků najednou</div>${r.streameri.length ? `<div class="slist">${r.streameri.map((x, i) => `<a class="srow" href="${esc(profilUrl(x))}"><span class="rank">${i + 1}</span>${av(x)}
            <div class="info"><h3>${esc(x.jmeno)} ${platBadge(x)}</h3></div><div class="num"><b>${esc(num(x.divaci))}</b>diváků</div></a>`).join("")}</div>` : `<p class="dim">Zatím bez dat.</p>`}</section>
        </div>
        <div class="rep-sdilet"><button type="button" class="btn-maly" id="sdilet">Sdílet odkaz</button> ${tlacitkoObrazek("sdilet-obr")}</div>
        <p class="source-note"><span>Všechna čísla jsou z vlastních měření oficiálních API Twitche a Kicku každých 15 minut, bez AI a bez odhadů. Aktivní kanál = vysílal aspoň chvíli s 3 a více diváky.</span>
          ${r.probiha ? "<span>Srovnání s minulým měsícem bere stejný počet dní.</span> " : ""}<span>Srovnáváme jen s měsícem, který máme změřený celý.</span> ${puvod("mereno", "Twitch + Kick", r.cas)}</p>
      </article>`;
    app.querySelectorAll(".zp-pruh i[data-w]").forEach((el) => { el.style.width = `${Math.max(0, Math.min(100, Number(el.dataset.w) || 0))}%`; });
    const odkaz = `/zprava/${r.mesic}`;
    const bo = document.getElementById("sdilet-obr");
    if (bo) bo.onclick = () => sdilejObrazek({ stitek: `Měsíční zpráva · ${r.nazev}`, nadpis: "Česká streamovací scéna v číslech", odkaz,
      radky: [[`${num(s.hodin)} h`, `sledování${s.zmena != null ? ` (${s.zmena >= 0 ? "+" : ""}${s.zmena} %)` : ""}`], [`${s.podil_kick} %`, "hodin připadlo na Kick"],
        r.hry[0] && [r.hry[0].hra.slice(0, 26), `nejsledovanější hra · ${num(r.hry[0].hodin)} h`], r.streameri[0] && [r.streameri[0].jmeno.slice(0, 24), `nejvíc diváků · ${num(r.streameri[0].divaci)}`]].filter(Boolean) });
    const b = document.getElementById("sdilet");
    if (b) b.onclick = async () => {
      const url = location.origin + odkaz;
      try { if (navigator.share) await navigator.share({ title: document.title, text: r.vety[0] || "", url }); else { await navigator.clipboard.writeText(url); b.textContent = "Odkaz zkopírován"; } } catch { /* zrušeno */ }
    };
  }

  async function strankaHra(sl, steamId = "") {
    app.innerHTML = `<div class="profile"><div class="kostra kostra-banner"></div>${kostra(4)}</div>`;
    let h;
    try { h = await nacti(steamId ? "hra-steam/" + enc(steamId) : "hra/" + enc(sl)); }
    catch { nastavTitulek("Hra nenalezena"); app.innerHTML = `<p class="empty">Hru jsme nenašli. <a href="/hry">Co hraje Česko</a></p>`; return; }
    // Jedna stránka hry (2026-12-04): když hru známe v databázi her, ukážeme její stránku tam (adresa se přepíše, zpět funguje).
    if (h.igdb_slug && /^[a-z0-9-]{1,100}$/.test(h.igdb_slug)) {
      if (!location.pathname.startsWith("/hra/")) return;
      history.replaceState(history.state, "", `/databaze/${h.igdb_slug}${location.search}`);
      return strankaHraDatabaze(h.igdb_slug);
    }
    nastavTitulek(`${h.nazev} – cena, čeština, hodnocení a čeští streameři`);
    const [a, b] = barvaHry(h.slug || slug(h.nazev));
    const st = h.info?.steam, gog = h.info?.gog, ep = h.info?.epic, stat = h.statistiky || { dny: [] }, pas = h.pas || {};
    const hist = pas.ceny?.historie || [];
    const cz = st?.cestina;
    const maxDen = Math.max(1, ...stat.dny.map((d) => d.hodin));
    const obchod = (nazev, cls, url, radek) => `<a class="obchod-r ${cls}" href="${esc(bezpecnaUrl(url))}" target="_blank" rel="noopener noreferrer"><b>${nazev}</b><span>${radek}</span></a>`;
    const cenaTxt = (o) => o.zdarma || o.cena === 0 ? "Zdarma" : o.cena == null ? "Cena neuvedena"
      : `${o.sleva ? `<s>${esc(cena(o.puvodni, o.mena))}</s> <em>−${Number(o.sleva) || 0} %</em> ` : ""}<strong>${esc(cena(o.cena, o.mena))}</strong>`;
    const obchody = [
      st && obchod("Steam", "ob-steam", st.url, cenaTxt(st) + (st.min90 != null && st.cena > 0 ? `<br><small>${st.cena <= st.min90 ? "nejnižší cena za 90 dní" : `nejníž za 90 dní ${esc(cena(st.min90, st.mena))}`}</small>` : "")),
      gog && obchod("GOG", "ob-gog", gog.url, cenaTxt(gog)),
      ep && obchod("Epic Games", "ob-epic", ep.url, ep.zdarma_ted ? `<strong>Zdarma</strong> ${ep.do ? esc(zbyva(ep.do)) : ""}` : `zdarma od ${esc(new Date(ep.od).toLocaleDateString(LOC))}`),
    ].filter(Boolean);
    const fakta = [
      cz && ["Čeština", `${cz.dabing ? "✓ dabing i texty" : cz.rozhrani ? "✓ texty" : "✗ bez češtiny"} ${puvod("oficialni", "Steam")}`], // stejně jako /databaze (2026-12-04)
      st?.hodnoceni && ["Hodnocení hráčů", `${hodnoceniHry(st)} <span class="dim">Steam</span>`],
      gog?.hodnoceni && ["Hodnocení GOG", `${gog.hodnoceni.toLocaleString(LOC)} / 5`],
      st?.metacritic && ["Metacritic", String(st.metacritic)],
      st?.hraci_ted != null && ["Hraje právě teď", `${esc(num(st.hraci_ted))} hráčů na Steamu (celý svět)`],
      radekProton(st), radekGamePass(h.info?.gamepass),
      st?.vydani && [st.chysta_se ? "Vyjde" : "Vydáno", esc(st.vydani)],
      st?.zanry?.length && ["Žánr", esc(st.zanry.join(", "))],
      st?.vyvojari?.length && ["Vývojář", esc(st.vyvojari.join(", "))],
    ].filter(Boolean);
    // Pozadí hry = oficiální pozadí ze Steamu přes celou šířku (ztmavené). Na počítači dva sloupce: vpravo nákup a pulsometr.
    const pozadi = https(st?.pozadi);
    app.innerHTML = `${pozadi ? `<div class="hra-pozadi" aria-hidden="true"><img src="${esc(pozadi)}" alt="" referrerpolicy="no-referrer"></div>` : ""}<div class="profile hra-stranka">
      <a class="back" href="${h.slug ? "/hry" : "/vydani"}">${h.slug ? "← Co hraje Česko" : "← Hry"}</a>
      <div class="hra-hero${https(st?.obrazek) ? " s-obr" : ""}" data-a="${esc(a)}" data-b="${esc(b)}">
        ${https(st?.obrazek) ? `<img class="hra-hero-img" src="${esc(st.obrazek)}" alt="" referrerpolicy="no-referrer">` : ""}
        <div class="hra-hero-t"><h1>${esc(h.nazev)}</h1>
        <p>${h.zive.length ? `${pl(h.zive.length, "český stream", "české streamy", "českých streamů")} právě živě · ${num(h.zive.reduce((x, s) => x + (s.divaci || 0), 0))} diváků` : "Teď nikdo z českých streamerů nevysílá"}</p></div></div>
      ${st?.popis ? `<p class="hra-popis">${esc(st.popis)}</p>` : ""}
      <div class="hra-mriz">
      <aside class="hra-bok" aria-label="Cena a pulsometr">
      ${pulsBlok(pas.puls)}
      ${obchody.length ? `<div class="section-title">Kde koupit</div><div class="obchody">${obchody.join("")}</div>${cenovyText(pas.ceny?.rozbor, st)}${poradceBlok(pas.ceny?.rozbor, st)}` : ""}
      ${csMisto(st?.id, st?.sleva)}
      ${st && !st.zdarma ? `<div class="hra-hlidat">${tlacitkoHlidat({ id: st.id, nazev: st.nazev })}${tlacitkoObrazek("hra-obr")}<span class="dim">Pošleme upozornění, až bude ve slevě. <a href="/hlidac">Hlídač cen</a></span></div>` : ""}
      ${fakta.length ? `<dl class="fakta">${fakta.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""}
      ${h.igdb_slug ? `<div class="hra-hlidat">${tlacitkoSledovat({ slug: h.igdb_slug, nazev: h.nazev, steam_id: st?.id || h.steam_id })}</div><p class="pas-srov"><a class="btn-sek btn-db" href="/databaze/${esc(h.igdb_slug)}">Celý profil hry v databázi</a></p>` : ""}
      ${h.steam_id ? `<p class="pas-srov"><a class="btn-sek" href="/porovnat-hry?ids=${esc(enc(h.steam_id))}">Porovnat s jinou hrou</a></p>` : ""}
      </aside>
      <div class="hra-hlavni">
      ${galerieHry(st)}
      ${hist.length >= 2 ? `<div class="section-title">Vývoj ceny na Steamu</div><div class="graf" id="graf-cena"></div>
        <p class="source-note">Nejnižší cena každého dne od ${esc(datumKr(hist[0].den))}, kdy cenu sledujeme (nejvýš 400 dní), v Kč. ${puvod("mereno", "Steam")}</p>` : ""}
      ${blokHracu(pas.hraci)}${blokAchievementu(pas.achievementy)}
      ${dnaBlok(pas.dna)}
      ${(pas.patche || []).length ? `<div class="section-title">Poslední aktualizace · <a href="/aktualizace?hra=${esc(enc(h.steam_id || ""))}">všechny</a></div>
        <ul class="pas-patche">${pas.patche.map((x) => `<li><span class="rr-typ" data-barva="${(TYP_PATCHE[x.typ] || TYP_PATCHE.aktualizace)[1]}">${(TYP_PATCHE[x.typ] || TYP_PATCHE.aktualizace)[0]}</span>
          <a href="${esc(bezpecnaUrl(x.url))}" target="_blank" rel="noopener noreferrer"><b>${esc(x.nadpis)}</b></a><small class="dim">${esc(datumKr(x.datum))}</small>
          ${x.shrnuti ? `<p>${esc(x.shrnuti)} ${puvod("ai", "podle oznámení na Steamu")}</p>` : ""}</li>`).join("")}</ul>
        <p class="source-note">${puvod("oficialni", "Steam")} Originální poznámky vývojářů jsou v odkazu.</p>` : ""}
      ${serieBlok(pas.igdb)}
      ${st?.pozadavky && (st.pozadavky.min.length || st.pozadavky.dop.length) ? `<details class="pozadavky"><summary>Systémové požadavky (PC)</summary>
        <div class="poz-sloupce">${st.pozadavky.min.length ? `<div><b>Minimální</b><ul>${st.pozadavky.min.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
        ${st.pozadavky.dop.length ? `<div><b>Doporučené</b><ul>${st.pozadavky.dop.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}</div>
        <p class="source-note">Podle stránky hry na Steamu.</p></details>
        <div class="hw-na-hre" id="hw-hra"><b>Rozjede se mi to?</b> <a href="/rozjede-se?hra=${esc(st.id)}">Porovnat s mým počítačem</a></div>` : ""}
      ${!h.info ? `<p class="dim">Údaje z obchodů se načítají – zkus stránku obnovit za chvíli.</p>` : !st && !gog && !ep ? `<p class="dim">Tuhle hru jsme v obchodech Steam, GOG ani Epic pod stejným názvem nenašli – může jít o hru jen pro konzole (PlayStation, Xbox, Nintendo) nebo o kategorii jako „Just Chatting“.</p>` : ""}

      <div class="section-title">Na českých streamech</div>
      ${!h.slug ? `<p class="dim">Tuhle hru zatím nikdo z českých streamerů nevysílal (od začátku našeho měření). Jakmile ji někdo začne hrát, objeví se tu statistiky.</p>` : ""}
      <div class="rep-dlazdice"><div><b>${esc(num(stat.hodin7 || 0))}</b><span>hodin sledování ${(() => { const od = stat.dny.map((d) => d.den).filter(Boolean).sort()[0]; const dni = od ? Math.round((Date.now() - Date.parse(od + "T12:00:00Z")) / 864e5) : 7; return od && dni < 6 ? `od ${esc(new Date(od + "T12:00:00Z").toLocaleDateString(LOC, { day: "numeric", month: "numeric" }))} (od té doby měříme)` : "za 7 dní"; })()}</span></div><div><b>${esc(num(stat.spicka7 || 0))}</b><span>diváků ve špičce</span></div></div>
      ${stat.dny.length > 1 ? `<div class="sloupce" role="img" aria-label="Hodiny sledování po dnech">${stat.dny.map((d) => `<i data-h="${Math.round((d.hodin / maxDen) * 100)}" title="${esc(datumCz(d.den))}: ${d.hodin} h"></i>`).join("")}</div>
        <p class="source-note">Hodiny sledování po dnech za posledních 30 dní (od začátku měření).</p>` : ""}
      ${h.zive.length ? `<div class="section-title">Právě živě</div><div class="live-grid">${h.zive.map(kartaZive).join("")}</div>` : ""}
      ${(h.klipy || []).length ? `<div class="section-title">Nejlepší klipy</div><div class="regal">${h.klipy.map((v) => kartaVidea(v, true)).join("")}</div>` : ""}
      ${historieCesko(h.historie, { patche: pas.patche || [], ceny: hist })}
      ${h.nejvic.length ? `<div class="section-title">Kdo hraje nejvíc</div><div class="slist">${h.nejvic.map((s, i) => radekStreamera(s, i, "hra")).join("")}</div>` : ""}
      ${h.clanky.length ? `<div class="section-title">Novinky a recenze</div><div class="grid">${h.clanky.map((c) => kartaClanku(c, 1)).join("")}</div>` : ""}
      <p class="source-note">Ceny, čeština, hodnocení a počet hráčů jsou přímo z obchodů Steam a GOG${h.info?.cas ? ` (stav ${esc(kdy(new Date(h.info.cas)))})` : ""}; vždy platí cena v obchodě. Hodiny na streamech měříme sami z API Twitche a Kicku. <a href="/o-webu#data">Jak počítáme</a></p>

      </div></div>
    </div>`;
    const gc = document.getElementById("graf-cena");
    if (gc) graf(gc, hist.map((x) => ({ v: x.cena, d: new Date(x.den + "T12:00:00").toLocaleDateString(LOC, { day: "numeric", month: "numeric" }) })), "Vývoj ceny na Steamu");
    kresliHrace(pas.hraci); kresliAchievementy();
    pripojGalerii(app, st);
    doplnCenyObchodu(app);
    const poz = app.querySelector(".hra-pozadi img");
    if (poz) poz.addEventListener("error", () => poz.parentElement.remove(), { once: true });
    barvyHry();
    app.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
    // Rozjede se mi to? – když má návštěvník uložený počítač, výsledek se ukáže rovnou.
    const hwEl = document.getElementById("hw-hra"), pc = mujPc();
    if (hwEl && st?.pozadavky && (pc.gpu || pc.cpu || pc.ram)) nactiHw().then((H) => {
      if (document.getElementById("hw-hra") !== hwEl) return;
      hwEl.innerHTML = `<b>Rozjede se mi to?</b> <span class="dim">(tvůj uložený počítač · <a href="/rozjede-se?hra=${esc(st.id)}">změnit</a>)</span>${vyhodnotHw(H, pc, st.pozadavky)}`;
    }).catch(() => {});
    const ho = document.getElementById("hra-obr");
    if (ho) ho.onclick = () => sdilejObrazek({ stitek: "Hra", nadpis: h.nazev, odkaz: location.pathname,
      radky: [st?.cena != null && [st.zdarma || st.cena === 0 ? "Zdarma" : cena(st.cena, st.mena), st.sleva ? `na Steamu, sleva −${Number(st.sleva) || 0} %` : "na Steamu"],
        cz && [cz.dabing ? "CZ dabing" : cz.rozhrani ? "CZ texty" : "Bez češtiny", "čeština podle Steamu"],
        st?.hodnoceni && [`${st.hodnoceni.kladne} %`, `kladných recenzí z ${num(st.hodnoceni.recenzi)}`],
        stat.hodin7 && [`${num(stat.hodin7)} h`, "sledování na českých streamech za 7 dní"]].filter(Boolean) });
  }

  const SITE = { web: "Web", youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok", x: "X", discord: "Discord" };
  function odkazySit(o) {
    const list = Object.entries(o || {}).filter(([k, v]) => SITE[k] && https(v));
    return list.length ? `<div class="site">${list.map(([k, v]) => `<a class="sit sit-${esc(k)}" href="${esc(v)}" target="_blank" rel="noopener noreferrer nofollow">${SITE[k]}</a>`).join("")}</div>` : "";
  }

  // ---------- Přehled scény ----------
  function grafSceny(el, body) {
    const W = el.clientWidth || 320, H = 190, P = 10;
    const max = Math.max(1, ...body.map((b) => b.divaci));
    const x = (i) => P + (i / Math.max(body.length - 1, 1)) * (W - 2 * P);
    const y = (v) => H - 24 - (v / max) * (H - 48);
    const cara = body.map((b, i) => `${x(i).toFixed(1)},${y(b.divaci).toFixed(1)}`).join(" ");
    const dny = [];
    body.forEach((b, i) => { const d = new Date(b.cas); if (d.getHours() === 0) dny.push([i, d.toLocaleDateString(LOC, { weekday: "short" })]); });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Počet diváků českých streamů za 7 dní">
      ${dny.map(([i]) => `<line class="g-grid" x1="${x(i)}" x2="${x(i)}" y1="12" y2="${H - 24}"></line>`).join("")}
      <polygon class="g-area" points="${x(0)},${H - 24} ${cara} ${x(body.length - 1)},${H - 24}"></polygon>
      <polyline class="g-line" points="${cara}"></polyline>
      ${dny.filter((_, k) => W > 420 || k % 2 === 0).map(([i, t]) => `<text class="g-txt" x="${x(i) + 3}" y="${H - 8}">${esc(t)}</text>`).join("")}
      <text class="g-txt" x="${W - P}" y="12" text-anchor="end">max. ${esc(num(max))} diváků</text></svg>`;
  }
  async function strankaPrehled() {
    nastavTitulek("Přehled české scény");
    if (!state.prehled) {
      app.innerHTML = `${hubHlava("prehled")}<div class="kostra kostra-graf"></div>${kostra(4)}`;
      try { state.prehled = await nacti("prehled"); } catch { app.innerHTML = `${hubHlava("prehled")}<p class="empty">Přehled se nepodařilo načíst.</p>`; return; }
    }
    if (location.pathname.replace(/\/+$/, "") !== "/prehled") return;
    const d = state.prehled, t = d.tyden;
    const mini = (list, f) => list.length ? `<div class="slist">${list.map((s, i) => `<a class="srow" href="${esc(profilUrl(s))}"><span class="rank">${i + 1}</span>${av(s)}
        <div class="info"><h3>${esc(s.jmeno)} ${platBadge(s)}</h3></div><div class="num"><b>${esc(f(s))}</b></div></a>`).join("")}</div>` : `<p class="dim">Zatím málo dat – vrať se za pár dní.</p>`;
    const den = (iso) => new Date(iso).toLocaleString(LOC, { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
    app.innerHTML = `${hubHlava("prehled")}
      <div class="section-title">Diváci českých streamů za 7 dní</div>
      ${d.graf.length >= 2 ? `<div class="graf" id="graf-scena"></div>` : `<p class="dim">Graf se začne plnit s každým během sběru (každých 15 minut).</p>`}
      <div class="prehled-grid">
        <section><div class="section-title">Nejvíc vyrostli</div>${mini(t.rust, (s) => "+" + num(s.hodnota))}</section>
        <section><div class="section-title">Rekord diváků týdne</div>${mini(t.divaci, (s) => num(s.hodnota))}</section>
        <section><div class="section-title">Nejvíc odvysílali</div>${mini(t.hodiny, (s) => s.hodnota + " h")}</section>
        <section><div class="section-title">Nejhranější hry</div>${t.hry.length ? `<div class="slist">${t.hry.map((h, i) => `<a class="srow" href="/hra/${esc(slug(h.hra))}"><span class="rank">${i + 1}</span>
          <div class="info"><h3>${esc(h.hra)}</h3><div class="sub">${pl(h.streameru, "streamer", "streameři", "streamerů")}</div></div><div class="num"><b>${h.hodin} h</b></div></a>`).join("")}</div>` : `<p class="dim">Zatím málo dat.</p>`}</section>
      </div>
      <div class="section-title">Milníky a rekordy</div>
      ${d.milniky.length ? `<div class="milniky">${d.milniky.map((m) => `<a class="milnik" href="${esc(profilUrl(m.streamer))}">${av(m.streamer)}
          <div><b>${esc(m.streamer.jmeno)}</b> ${m.typ === "milnik" ? `překonal ${esc(num(m.hodnota))} sledujících` : `má nový rekord: ${esc(num(m.hodnota))} diváků`}
          <div class="sub">${esc(kdy(new Date(m.cas)))}</div></div></a>`).join("")}</div>` : `<p class="dim">Až někdo překoná rekord nebo milník sledujících, uvidíš to tady.</p>`}
      <div class="section-title">Kalendář: dnes a zítra</div>
      ${d.kalendar.length ? `<div class="rozvrh">${d.kalendar.map((k) => `<a class="termin" href="${esc(profilUrl(k.streamer))}"><b>${esc(den(k.zacatek))}</b>
          <span>${esc(k.streamer.jmeno)} – ${esc(k.nazev || k.hra || "stream")}</span>${k.hra ? `<span class="dim">${esc(k.hra)}</span>` : ""}</a>`).join("")}</div>`
        : `<p class="dim">Kalendář bere rozvrhy, které si streameři nastavili na Twitchi. Plní se postupně.</p>`}
      <p class="source-note">Přehled počítáme z vlastních záznamů od začátku provozu webu. Čím déle web běží, tím přesnější je.</p>`;
    const g = document.getElementById("graf-scena");
    if (g) grafSceny(g, d.graf);
  }

  // ---------- Porovnání dvou streamerů ----------
  async function strankaPorovnat() {
    nastavTitulek("Porovnat streamery");
    const par = new URLSearchParams(location.search);
    const strany = await Promise.all(["a", "b"].map(async (k) => {
      const v = par.get(k);
      if (!v || !/^(twitch|kick)\/[a-z0-9_-]{1,30}$/i.test(v)) return null;
      try { return await nacti("streamer/" + v.split("/").map(enc).join("/")); } catch { return null; }
    }));
    const slot = (s, k) => s
      ? `<div class="por-slot">${av(s, true)}<b>${esc(s.jmeno)}</b>${platBadge(s)}<a class="link" href="${esc(profilUrl(s))}">Profil</a>
          <button type="button" class="chip" data-zmenit="${k}">Změnit</button></div>`
      : `<div class="por-slot por-prazdny"><input class="search" data-hledat="${k}" type="search" placeholder="Najdi streamera" autocomplete="off"><div class="por-vysledky" id="vys-${k}"></div></div>`;
    const [a, b] = strany;
    const radky = a && b ? [
      ["Sledující", a.sledujici, b.sledujici, (v) => v == null ? "–" : num(v)],
      ["Rekord diváků", a.max_divaku, b.max_divaku, num],
      ["Odvysíláno (naše měření, max. 30 dní)", a.hodin30, b.hodin30, (v) => (v || 0) + " h"],
      ["Streamů od začátku sledování", a.streamu, b.streamu, (v) => v || 0],
      ["Právě", a.zive ? 1 : 0, b.zive ? 1 : 0, (v) => v ? "živě" : "offline"],
    ] : [];
    app.innerHTML = `${hubHlava("")}
      <div class="live-head"><h1>Porovnat streamery</h1><p>Vyber dva streamery a porovnej je vedle sebe.</p></div>
      <div class="por">${slot(a, "a")}<div class="por-vs">vs</div>${slot(b, "b")}</div>
      ${radky.length ? `<table class="por-tab"><tbody>${radky.map(([n, x, y, f]) => {
          const vx = x ?? -1, vy = y ?? -1;
          return `<tr><td class="${vx > vy ? "vyhra" : ""}">${esc(f(x))}</td><th>${n}</th><td class="${vy > vx ? "vyhra" : ""}">${esc(f(y))}</td></tr>`; }).join("")}
        <tr><td>${esc(a.hry?.[0]?.hra || "–")}</td><th>Nejhranější hra</th><td>${esc(b.hry?.[0]?.hra || "–")}</td></tr></tbody></table>` : ""}`;
    const nastav = (k, v) => { const q = new URLSearchParams(location.search); v ? q.set(k, v) : q.delete(k); jdi("/porovnat?" + q.toString()); };
    app.querySelectorAll("[data-zmenit]").forEach((btn) => btn.onclick = () => nastav(btn.dataset.zmenit, ""));
    app.querySelectorAll("[data-hledat]").forEach((inp) => {
      let t;
      inp.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
        const q = inp.value.trim();
        const el = document.getElementById("vys-" + inp.dataset.hledat);
        if (q.length < 2) { el.innerHTML = ""; return; }
        let list = [];
        try { list = await nacti("streameri?q=" + enc(q)); } catch {}
        el.innerHTML = list.slice(0, 6).map((s) => `<button type="button" class="por-vyber" data-v="${esc(s.platforma)}/${esc(s.login)}">${av(s)} ${esc(s.jmeno)} ${platBadge(s)}</button>`).join("") || `<p class="dim">Nikoho jsme nenašli.</p>`;
        el.querySelectorAll("[data-v]").forEach((b2) => b2.onclick = () => nastav(inp.dataset.hledat, b2.dataset.v));
      }, 300); };
    });
  }

  // ---------- Domů: herní katalog (Steam, Epic, GOG) ----------
  const OBCHOD = { steam: "Steam", epic: "Epic Games", gog: "GOG" };
  function cena(c, mena) {
    if (c == null) return "";
    if (c === 0) return "Zdarma";
    try { return new Intl.NumberFormat(LOC, { style: "currency", currency: mena || "CZK", maximumFractionDigits: c % 1 ? 2 : 0 }).format(c); }
    catch { return `${c} ${mena || ""}`; }
  }
  function zbyva(iso) {
    const ms = new Date(iso) - Date.now();
    if (!(ms > 0)) return "";
    const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
    return d ? `ještě ${d} d ${h} h` : `ještě ${h} h ${Math.floor((ms % 36e5) / 6e4)} min`;
  }
  const obchodStitek = (o) => `<span class="obchod ob-${esc(o)}">${esc(OBCHOD[o] || o)}</span>`;
  function kartaHry(h, { velka = false, odpocet = null, poradi = null } = {}) {
    return `<a class="hk${velka ? " hk-velka" : ""}" ${odkazHry(h)}>
      <div class="hk-obr">${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        ${obchodStitek(h.obchod)}${h.sleva > 0 ? `<span class="hk-sleva">−${Number(h.sleva) || 0} %</span>` : ""}${poradi ? `<span class="hk-poradi">${poradi}</span>` : ""}</div>
      <div class="hk-t"><b>${esc(h.nazev)}</b>${czStitek(h)}
        ${odpocet ? `<span class="hk-odpocet">${esc(odpocet)}</span>` : ""}
        ${h.cena != null ? `<span class="hk-cena">${h.puvodni && h.puvodni > h.cena ? `<s>${esc(cena(h.puvodni, h.mena))}</s> ` : ""}<b>${esc(cena(h.cena, h.mena))}</b></span>` : ""}
        ${h.hracu ? `<span class="hk-hraci" title="Nejvíc hráčů najednou za posledních 24 h (Steam)">${esc(num(h.hracu))} hráčů ve špičce</span>` : ""}${hodnoceniHry(h)}</div></a>`;
  }
  // Hodnocení hráčů ze Steamu – jen skutečná čísla ze Steamu, nic dopočítaného navíc.
  const hodnoceniHry = (h) => h.hodnoceni ? `<span class="hk-hod${h.hodnoceni.kladne >= 80 ? " hod-dobre" : h.hodnoceni.kladne < 50 ? " hod-spatne" : ""}">👍 ${h.hodnoceni.kladne} % z ${esc(num(h.hodnoceni.recenzi))} recenzí</span>` : "";
  const normNazev = (s) => String(s || "").toLowerCase().replace(/[™®©]/g, "").replace(/[^a-z0-9á-ž]+/g, " ").trim();
  function kartaVidea(v, klip = false) {
    return `<a class="hk vk" href="${esc(bezpecnaUrl(v.url))}" target="_blank" rel="noopener noreferrer">
      <div class="hk-obr vk-obr">${https(v.nahled) ? `<img src="${esc(v.nahled)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
        <span class="obchod ${klip ? "ob-twitch" : "ob-yt"}">${klip ? "Klip" : "YouTube"}</span>${klip && v.delka ? `<span class="hk-sleva vk-delka">${Math.round(Number(v.delka) || 0)} s</span>` : ""}</div>
      <div class="hk-t"><b>${esc(v.nazev)}</b>
        <span class="vk-autor">${av(v.streamer)}${esc(v.streamer.jmeno)}</span>
        <span class="hk-hraci">${klip ? `${esc(num(v.zhlednuti || 0))} zhlédnutí · ` : ""}${esc(kdy(new Date(v.cas)))}</span></div></a>`;
  }
  const vyberHruTydne = (k) => (k.epic_zdarma || [])[0] || (k.steam_zdarma || [])[0] || (k.steam_slevy || [])[0] || null;
  function hraTydne(k, h, dalsi) {
    if (!h) return "";
    const n = normNazev(h.nazev);
    const vsechnyHry = [...(k.steam_top || []), ...(k.steam_hrane || []), ...(k.steam_slevy || [])];
    const hod = h.hodnoceni || vsechnyHry.find((x) => x.hodnoceni && normNazev(x.nazev) === n)?.hodnoceni;
    const hrajou = n.length > 3 ? state.zive.streamy.filter((s) => s.hra && normNazev(s.hra) === n) : [];
    const pise = n.length > 3 ? state.clanky.filter((c) => normNazev(c.nadpis).includes(n)).slice(0, 3) : [];
    const proc = h.cena === 0 || h.do ? `Zdarma na ${OBCHOD[h.obchod] || h.obchod}${h.do ? ` – ${zbyva(h.do)}` : ""}` : `Sleva −${Number(h.sleva) || 0} % na ${OBCHOD[h.obchod] || h.obchod}`;
    return `<section id="hra-tydne" class="sekce hra-tydne">
      <a class="ht-obr" ${odkazHry(h)}>${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" referrerpolicy="no-referrer">` : ""}</a>
      <div class="ht-t"><span class="ht-stitek">Hra týdne</span>
        <h2><a ${odkazHry(h)}>${esc(h.nazev)}</a></h2>
        <p class="ht-proc">${esc(proc)}</p>
        ${hod ? `<p>${hodnoceniHry({ hodnoceni: hod })} <span class="dim">(Steam)</span></p>` : ""}
        <p>${hrajou.length ? `Právě ji hraje: ${hrajou.slice(0, 4).map((s) => `<a href="${esc(profilUrl(s))}">${esc(s.jmeno)}</a>`).join(", ")}` : `<span class="dim">Teď ji nikdo z českých streamerů nehraje.</span>`}</p>
        ${dalsi ? `<p class="ht-pise">${dalsi}</p>` : ""}
        ${pise.length ? `<p class="ht-pise">Píše se o ní: ${pise.map((c) => `<a href="/clanek/${esc(enc(c.id))}">${esc(c.nadpis)}</a>`).join(" · ")}</p>` : ""}
      </div></section>`;
  }
  const regal = (list, opt) => list.length ? `<div class="regal">${list.map((h, i) => kartaHry(h, typeof opt === "function" ? opt(h, i) : opt)).join("")}</div>` : `<p class="dim">Teď tu nic není – obchody se načítají, zkus to za chvíli.</p>`;
  const prepinac = (id, volby, akt) => `<div class="mini-seg" role="group">${volby.map(([k, v]) => `<button type="button" class="ms-b${k === akt ? " on" : ""}" data-${id}="${k}">${v}</button>`).join("")}</div>`;

  // ---------- Domů: rozcestník – co je nového dnes, kdo je živě, nástroje. Obchody jsou na /obchody. ----------
  const IKONY = {
    hrat: '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="12" rx="4"/><path d="M7 13h4M9 11v4M15.5 12.5h.01M17.5 14.5h.01"/></svg>',
    pc: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    vn: '<svg viewBox="0 0 24 24"><path d="M12 4v16M6 10l6-6 6 6M6 14l6 6 6-6"/></svg>',
    cz: '<svg viewBox="0 0 24 24"><path d="M4 21V9l8-5 8 5v12M9 21v-6h6v6"/></svg>',
    radar: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/><circle cx="12" cy="12" r="1"/></svg>',
    trendy: '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
    srovnani: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/></svg>',
    jazyk: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8"/></svg>',
    slevy: '<svg viewBox="0 0 24 24"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/></svg>',
    hlidac: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
    kalendar: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    aktualizace: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14-5l-2 2M4 13a8 8 0 0 0 14 5l2-2"/><path d="M4 4v4h4M20 20v-4h-4"/></svg>',
    akce: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg>',
    studia: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 6l2 4M12 6l2 4M17 6l2 4"/></svg>',
    noviny: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    slunce: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    zive: '<svg viewBox="0 0 24 24"><path d="M2 13h4l2-5 3 10 3-7 2 2h6"/></svg>',
    zebricek: '<svg viewBox="0 0 24 24"><path d="M6 20V10M12 20V4M18 20v-7"/></svg>',
    report: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/></svg>',
    servery: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01"/></svg>',
    darek: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8c-2-4-6-4-6-1s6 1 6 1c2-4 6-4 6-1s-6 1-6 1"/></svg>',
    stopky: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 13l3-3M10 2h4M12 2v3M19 6l1.5-1.5"/></svg>',
    pohar: '<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6"/></svg>',
    databaze: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
  };
  // Ikona každé stránky v rozcestníku Hry a v hlavičce stránky.
  const IKONA_STRANKY = { radar: "radar", trendy: "trendy", "porovnat-hry": "srovnani", "co-hrat": "hrat", "rozjede-se": "pc", cestina: "jazyk",
    obchody: "slevy", hlidac: "hlidac", vydani: "kalendar", aktualizace: "aktualizace", akce: "akce", "ceska-scena": "cz", studia: "studia", "vyssi-nizsi": "vn", databaze: "databaze", hitparada: "trendy", speedrun: "stopky", esport: "pohar", servery: "servery" };
  // Hlavní karty lišty a jejich menu (2026-12-04, varianta A). Rozcestník /pruvodce a skupiny SKUPINY_HER zůstávají.
  const MENU_KARET = {
    novinky: { barva: "#5cc8ff", polozky: [
      ["noviny", "/novinky", "Zprávy", "Herní novinky z českých i světových webů"],
      ["slunce", "/ranni", "Ranní přehled", "To nejdůležitější za 24 hodin"],
      ["aktualizace", "/aktualizace", "Aktualizace her", "Co přinesly nové patche"],
      ["cz", "/ceska-scena", "Česká herní scéna", "Warhorse, Bohemia, Amanita…"],
      ["studia", "/studia", "Studia a platformy", "Oficiální novinky a trailery"]] },
    hry: { barva: "#ffc04d", vse: ["/pruvodce", "Všechno o hrách", "Rozcestník se všemi stránkami"], polozky: [
      ["databaze", "/databaze", "Databáze her", ""], ["hrat", "/co-hrat", "Co dnes hrát?", ""], ["jazyk", "/cestina", "Má to češtinu?", ""],
      ["pc", "/rozjede-se", "Rozjede se mi to?", ""], ["srovnani", "/porovnat-hry", "Srovnávač her", ""], ["radar", "/radar", "Herní radar", ""],
      ["trendy", "/trendy", "Rostoucí a upadající hry", ""], ["kalendar", "/vydani", "Kalendář vydání", ""], ["servery", "/servery", "Stav serverů", ""]] },
    slevy: { barva: "#4fd88f", polozky: [
      ["slevy", "/obchody", "Slevy a hry zdarma", "Epic, Steam, GOG a další obchody"],
      ["hlidac", "/hlidac", "Hlídač cen", "Upozorníme tě, až bude hra ve slevě"],
      ["akce", "/akce", "Akce a odpočty", "Výprodeje, přenosy a veletrhy"]] },
    streameri: { barva: "#ff3d7f", polozky: [
      ["zive", "/zive", "Živě", "Kdo z Česka a Slovenska teď vysílá"], ["zebricek", "/streameri", "Žebříček", ""],
      ["zive", "/zacinajici", "Začínající streameři", "Malé kanály, které rostou"],
      ["hrat", "/hry", "Co hraje Česko", ""], ["trendy", "/hitparada", "Hitparáda", ""], ["report", "/report", "Týden na scéně", ""],
      ["noviny", "/zprava", "Měsíční zpráva", ""], ["srovnani", "/prehled", "Přehled", ""]] },
    souteze: { barva: "#b47cff", polozky: [
      ["pohar", "/esport", "České esportové týmy", "Zápasy, výsledky a české přenosy"],
      ["stopky", "/speedrun", "Čeští speedrunneři", "Rekordy hráčů z Česka a Slovenska"],
      ["vn", "/vyssi-nizsi", "Vyšší, nebo nižší?", "Denní minihra se skutečnými čísly"]] },
  };
  const KARTA_SEKCE = { "": "domu", stav: "domu",
    novinky: "novinky", clanek: "novinky", ranni: "novinky", aktualizace: "novinky", "ceska-scena": "novinky", studia: "novinky", studio: "novinky",
    pruvodce: "hry", databaze: "hry", "co-hrat": "hry", cestina: "hry", "rozjede-se": "hry", "porovnat-hry": "hry", radar: "hry", trendy: "hry", vydani: "hry", servery: "hry", hra: "hry",
    obchody: "slevy", hlidac: "slevy", akce: "slevy",
    zive: "streameri", streameri: "streameri", zacinajici: "streameri", streamer: "streameri", hry: "streameri", hitparada: "streameri", report: "streameri", zprava: "streameri", prehled: "streameri", porovnat: "streameri",
    esport: "souteze", speedrun: "souteze", "vyssi-nizsi": "souteze" };
  const NASTROJE_DOMU = [
    ["/co-hrat", "Co dnes hrát?", "Pár ťuknutí a máš tip na hru.", "#ffc04d", "hrat"],
    ["/rozjede-se", "Rozjede se mi to?", "Porovnej svůj počítač s hrou.", "#39d5ff", "pc"],
    ["/vyssi-nizsi", "Vyšší, nebo nižší?", "Denní minihra se skutečnými čísly.", "#8b5cff", "vn"],
    ["/ceska-scena", "Česká herní scéna", "Co je nového u českých studií.", "#ff3d7f", "cz"],
  ];
  // ---------- Dlaždice na Domů (2026-12-04, varianta C): nejdůležitější stránky s živým číslem ----------
  function dlazdiceDomu({ zdarma, maxSleva, brzy, patchu24, vypadky }) {
    const tyden = (brzy || []).filter((h) => h.presne && Date.parse(h.datum) - Date.now() < 7 * 864e5).length;
    const zive = state.zive?.nacteno ? (state.zive.streamy || []).length : null;
    const d = (h, ik, barvaD, nazev, text, id = "", pozor = false) => `<a href="${h}" data-barva="${barvaD}"${pozor ? ' class="dl-pozor"' : ""}><span class="mh-ik" aria-hidden="true">${IKONY[ik]}</span>
      <span class="dl-t"><b>${esc(nazev)}</b><span${id ? ` id="${id}"` : ""}>${esc(text)}</span></span></a>`;
    return [
      d("/obchody", "darek", "#4fd88f", "Hry zdarma", zdarma ? pl(zdarma, "hra právě teď", "hry právě teď", "her právě teď") : "Epic, Steam, GOG"),
      d("/obchody", "slevy", "#4fd88f", "Slevy", maxSleva ? `až −${maxSleva} % dnes` : "největší slevy"),
      d("/zive", "zive", "#ff3d7f", "Kdo je živě", zive != null ? pl(zive, "český stream", "české streamy", "českých streamů") : "české streamy", "dl-zive"),
      d("/vydani", "kalendar", "#ffc04d", "Vychází", tyden ? `${pl(tyden, "hra", "hry", "her")} do týdne` : "kalendář vydání"),
      d("/aktualizace", "aktualizace", "#5cc8ff", "Aktualizace her", patchu24 ? `${pl(patchu24, "nová", "nové", "nových")} za 24 h` : "co přinesly patche"),
      d("/servery", "servery", "#ffc04d", "Stav serverů", vypadky.length ? `problém: ${vypadky.map((x) => x.nazev.replace(/\s*\(.*\)$/, "")).slice(0, 2).join(", ")}` : "vše běží", "", vypadky.length > 0),
      d("/esport", "pohar", "#b47cff", "Esport", "české týmy", "dl-esport"),
      d("/speedrun", "stopky", "#b47cff", "Speedrun", "české rekordy", "dl-speedrun"),
      // Dřív samostatná sekce „Vyzkoušej“ (NASTROJE_DOMU) – teď součást dlaždic (2026-12-04, návrh 3).
      ...NASTROJE_DOMU.map(([h, t, p, b, ik]) => d(h, ik, b, t, p)),
    ];
  }
  async function doplnDlazdice() {
    const nastav = (id, t) => { const e = document.getElementById(id); if (e && t) e.textContent = t; };
    const [es, sr] = await Promise.allSettled([nacti("esport"), nacti("speedrun")]);
    if (es.status === "fulfilled") {
      const z = es.value;
      if (z?.zive?.length) nastav("dl-esport", "právě se hraje");
      else if (z?.pristi?.[0]?.zacatek) nastav("dl-esport", `další zápas ${new Date(z.pristi[0].zacatek).toLocaleString(LOC, { weekday: "short", hour: "2-digit", minute: "2-digit" })}`);
    }
    if (sr.status === "fulfilled") {
      const wr = (sr.value?.zaznamy || []).filter((x) => x.misto === 1).length;
      const hraci = new Set((sr.value?.zaznamy || []).map((x) => x.hrac_url)).size;
      if (wr) nastav("dl-speedrun", pl(wr, "světový rekord", "světové rekordy", "světových rekordů"));
      else if (hraci) nastav("dl-speedrun", pl(hraci, "hráč v žebříčcích", "hráči v žebříčcích", "hráčů v žebříčcích"));
    }
  }

  async function strankaDomu() {
    nastavTitulek("");
    if (!state.domu) {
      app.innerHTML = `<section class="uvod"><h1>Hry mají tep.<br>My ho <em>měříme.</em></h1></section>${kostra(3)}`;
      const [ra, vd, vy, ak, pa, , rd, hp, of, sv] = await Promise.allSettled([nacti("ranni"), nacti("vydani?limit=10"), nacti("vyroci"), state.akce ? state.akce : nacti("akce"), nacti("aktualizace"), nactiKatalog(), nacti("radar"), nacti("hitparada"), nacti("oficialni"), nacti("servery")]);
      const ok = (x) => (x.status === "fulfilled" ? x.value : null);
      (ok(ra)?.body || []).forEach((b) => dulezite.add(String(b.clanek)));
      state.domu = { ranni: ok(ra), vydani: ok(vd), vyroci: ok(vy), aktualizace: ok(pa), hitparada: ok(hp), oficialni: ok(of), servery: ok(sv) };
      if (ok(rd)) { state.radar = rd.value; state.radarCas = Date.now(); }
      if (ak.status === "fulfilled") state.akce = ak.value;
    }
    if (location.pathname !== "/" && location.pathname !== "") return;
    const { ranni, vydani, vyroci, aktualizace, hitparada, oficialni, servery } = state.domu;
    const vypadky = (servery?.sluzby || []).filter((x) => x.stav === "vypadek" || x.stav === "potize");
    const ofiZive = (oficialni?.zive || []).filter((z) => !z.esport)[0];
    const k = state.katalog || {};
    const tydne = vyberHruTydne(k);
    // Stejný počet jako na stránce „Zdarma teď“: Epic + Steam + další rozdávačky (GamerPower) bez duplicit (oprava 2026-12-06).
    const zdarmaVse = (() => { const o = [...(k.epic_zdarma || []), ...(k.steam_zdarma || [])]; const u = new Set(o.map((h) => normNazev(h.nazev)));
      return [...o, ...(k.darky_hry || []).filter((h) => !u.has(normNazev(h.nazev)) && u.add(normNazev(h.nazev)))]; })();
    const maxSleva = Math.max(0, ...(k.steam_slevy || []).map((h) => h.sleva || 0), ...(k.gog_slevy || []).map((h) => h.sleva || 0));
    const prednost = (c) => (vJazyku(c) && Date.now() - datum(c) < 2 * 864e5 ? 1 : 0); // čerstvé zprávy v jazyce návštěvníka první
    const zpravy = [...state.clanky].sort((a, b) => (prednost(b) - prednost(a)) || (datum(b) - datum(a))).slice(0, 4);
    const dnesRanni = ranni?.body?.length && ranni.den === new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
    const akce = (state.akce?.akce || [])[0];
    const zpravDnes = state.clanky.filter((c) => Date.now() - datum(c) < 864e5).length;
    const brzy = (vydani?.hry || []).slice(0, 10);
    const patchu24 = (aktualizace?.polozky || []).filter((p) => Date.now() - Date.parse(p.datum) < 864e5).length;
    // Nejdřív aktualizace se shrnutím, nejpopulárnější hry první; jedna hra jen jednou.
    const patche = (() => { const vid = new Set(); return [...(aktualizace?.polozky || [])].filter((p) => Date.now() - Date.parse(p.datum) < 7 * 864e5)
      .sort((a, b) => (b.stav === "hotovo") - (a.stav === "hotovo") || (a.poradi || 9999) - (b.poradi || 9999)).filter((p) => !vid.has(p.hra) && vid.add(p.hra)).slice(0, 4); })();
    // Radar na Domů: 5 nejčerstvějších událostí kromě aktualizací (ty mají vlastní blok níž), z každého druhu nejvýš 2.
    const radarDomu = (() => { const n = {}; return (state.radar?.udalosti || []).filter((u) => u.typ !== "aktualizace" && (n[u.typ] = (n[u.typ] || 0) + 1) <= 2).slice(0, 5); })();
    app.innerHTML = `
      <section class="uvod">
        <div class="uvod-text">
          <h1>Hry mají tep.<br>My ho <em>měříme.</em></h1>
          <p class="uvod-perex">Herní novinky, slevy, aktualizace a vydání – každý den, česky a s čísly, která se dají ověřit.</p>
        </div>
        <div class="uvod-monitor">
          ${ekg(zpravDnes, true)}
          <p class="uvod-veta"><span class="zivy-bod" aria-hidden="true"></span>Tep herního světa <b>${tepZDivaku(zpravDnes)}/min</b> · <a href="/novinky"><b>${esc(num(zpravDnes))}</b> zpráv za 24 h</a>${brzy[0] ? ` · příští velké vydání: <a href="${brzy[0].steam_id ? `/hra/steam/${esc(brzy[0].steam_id)}` : "/vydani"}"><b>${esc(brzy[0].nazev)}</b></a>` : ""}</p>
        </div>
      </section>
      ${akce ? `<a class="pristi-akce" href="/akce"><span class="akce-typ">${esc(TYP_AKCE[akce.typ] || "")}</span>
        <b>${esc(akce.nazev)}</b><span>${akce.bezi ? "probíhá · končí za" : "za"} <b data-odpocet="${esc(akce.bezi ? akce.do : akce.od)}"></b></span></a>` : ""}
      ${ofiZive ? `<a class="pristi-akce ofi-pruh" href="/akce#zive"><span class="akce-typ"><span class="zivy-bod" aria-hidden="true"></span>Živě</span>
        <b>${esc(ofiZive.jmeno)}</b><span>${esc(ofiZive.titulek)}${oficialni.zive.filter((z) => !z.esport).length > 1 ? ` · a další ${esc(pl(oficialni.zive.filter((z) => !z.esport).length - 1, "kanál", "kanály", "kanálů"))}` : ""}</span></a>` : ""}

      <nav class="dlazdice" aria-label="Rychlé odkazy">${dlazdiceDomu({ zdarma: zdarmaVse.length, maxSleva, brzy, patchu24, vypadky }).join("")}</nav>
      <div class="mozaika">
        <section class="blok m12 domu-moje" id="moje-hry" hidden></section>
        ${ranni?.body?.length ? `<section class="ranni-karta ${tydne ? "m7" : "m12"}">
            <header><span class="ai-stitek">Sestavila AI</span><h2><a href="/ranni">${dnesRanni ? "Ranní přehled" : "Poslední ranní přehled"}</a></h2><span class="dim">${esc(denCz(ranni.den))}</span></header>
            ${bodyRanni(ranni, 5)}
            <a class="dalsi-odkaz" href="/novinky">Všechny novinky</a>
          </section>` : ""}

        ${tydne ? `<a class="hra-velka ${ranni?.body?.length ? "m5" : "m12"}" ${odkazHry(tydne)}>${https(tydne.obrazek) ? `<img src="${esc(tydne.obrazek)}" alt="" referrerpolicy="no-referrer">` : ""}
          <div class="hv-t"><span class="hv-pill">${tydne.cena === 0 || tydne.do ? `Zdarma na ${esc(OBCHOD[tydne.obchod] || tydne.obchod)}${tydne.do ? ` · ${esc(zbyva(tydne.do))}` : ""}` : `Sleva −${Number(tydne.sleva) || 0} % na ${esc(OBCHOD[tydne.obchod] || tydne.obchod)}`}</span>
            <h2>${esc(tydne.nazev)}</h2>
            <p>Hra týdne${zdarmaVse.length > 1 ? ` · další ${pl(zdarmaVse.length - 1, "hra", "hry", "her")} zdarma` : ""}${maxSleva ? ` · slevy až −${maxSleva} %` : ""}</p></div></a>` : ""}

        ${radarDomu.length ? `<section class="blok m12 domu-radar">
          <div class="section-title">Na radaru · <a href="/radar">všechno, co se děje</a></div>
          <div class="radar-l radar-kratky">${radarDomu.map(radekRadaru).join("")}</div>
        </section>` : ""}

        ${hitparada?.hry?.length ? `<section class="blok m12 domu-hp">
          <div class="section-title">Česká hitparáda · ${esc(tydenText(hitparada.tyden))}${hitparada.probiha ? " (průběžně)" : ""} · <a href="/hitparada">celý žebříček</a></div>
          <div class="hp-plakaty">${hitparada.hry.slice(0, 5).map(plakatHp).join("")}</div>
          ${mimoHp(hitparada.mimo)}
          <p class="source-note">Hodiny sledování her na českých streamech Twitche a Kicku za týden. ${puvod("mereno", "Twitch + Kick")}</p>
        </section>` : ""}

        ${k.cs_slevy?.length ? `<section class="blok m12 domu-cs">
          <div class="section-title">Slevy napříč obchody · <a href="/obchody#napric">další</a></div>
          <div class="slist">${k.cs_slevy.slice(0, 4).map((h) => radekCs(h, mapaSlevSteam(k), csBezCen(csInfo(k).zeme))).join("")}</div>
          <p class="source-note">${csBezCen(csInfo(k).zeme) ? "Slevy z desítek obchodů podle CheapShark (bez cen – zná jen ceny pro USA)." : "Slevy z desítek obchodů s cenami pro Česko podle IsThereAnyDeal."} ${tecka("oficialni", csInfo(k).zdroj)}</p>
        </section>` : ""}

        ${patche.length ? `<section class="blok m12 domu-patche">
          <div class="section-title">Co je nového ve hrách · <a href="/aktualizace">všechny aktualizace</a></div>
          <div class="patche-mrizka">${patche.map((p) => kartaPatche(p, true)).join("")}</div>
          <p class="source-note">Oficiální poznámky vývojářů ze Steamu, česky vysvětlené AI. Klikni na hru pro detail.</p>
        </section>` : ""}

        ${brzy.length ? `<section class="blok m12">
          <div class="section-title">Brzy vyjde · <a href="/vydani">celý kalendář</a></div>
          <div class="police police-mriz rada">${brzy.slice(0, 8).map((h) => `<a class="obal" ${h.steam_id ? `href="/hra/steam/${esc(h.steam_id)}"` : `href="${esc(dbOdkaz(h.igdb) || "/vydani")}"`}>
              ${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="obal-bez">${esc(h.nazev[0])}</span>`}
              ${h.presne ? `<span class="obal-cip">${esc(dnyDoVydani(h.datum).replace("vychází ", ""))}</span>` : ""}
              <b>${esc(h.nazev)}</b><small>${h.presne ? esc(datumVydani(h.datum)) : esc(h.human)}${h.cestina > 0 ? ` · <span class="cz">${h.cestina === 2 ? "CZ dabing" : "CZ texty"}</span>` : ""}</small></a>`).join("")}</div>
        </section>` : ""}

        <section class="blok m12">
          <div class="section-title">Nejnovější zprávy · <a href="/novinky">všechny</a></div>
          ${zpravy.length ? `<div class="rec-list">${zpravy.map((c) => `<a class="rec" href="/clanek/${esc(enc(c.id))}">
              ${https(c.obrazek) ? `<img src="${esc(c.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="rec-bez"></div>`}
              <div><b>${esc(c.nadpis)}</b><span class="dim">${esc(c.zdroje?.[0]?.nazev || "Herní puls")} · ${esc(kdy(datum(c)))}</span>${kdoStr((c.hry || []).map((h) => h.nazev), c.nadpis)}</div></a>`).join("")}</div>`
            : `<p class="dim">Zprávy se načítají.</p>`}
        </section>


        <section class="blok m12 anketa" id="anketa" hidden></section>

        ${vyroci?.hry?.length ? `<section class="blok m12">
          <div class="section-title">Dnes před lety vyšlo</div>
          <div class="police police-mriz rada">${vyroci.hry.slice(0, 8).map((h) => `<a class="obal" ${h.steam ? `href="/hra/steam/${esc(h.steam)}"` : dbOdkaz(h.igdb) ? `href="${esc(dbOdkaz(h.igdb))}"` : `href="${esc(bezpecnaUrl(h.igdb))}" target="_blank" rel="noopener noreferrer"`}>
              ${https(h.obrazek) ? `<img src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="obal-bez">${esc(h.nazev[0])}</span>`}
              <span class="obal-cip">před ${pl(Number(h.pred) || 0, "rokem", "lety", "lety")}</span><b>${esc(h.nazev)}</b><small>${Number(h.rok) || ""}</small></a>`).join("")}</div>
        </section>` : ""}
      </div>

      <a class="ai-stav" href="/stav" role="status"><span class="ai-jadro" aria-hidden="true"></span>
        <div><b>AI správce webu</b>
        <span>${(() => { const n = new Set(state.clanky.map((c) => c.zdroje?.[0]?.nazev).filter(Boolean)).size; return n ? `čtu zprávy z ${pl(n, "webu", "webů", "webů")}` : "čtu herní weby"; })()}
        ${k.cas ? ` · obchody zkontrolovány v ${esc(hhmm(k.cas))}` : ""} · <u>deník AI</u></span></div></a>`;
    app.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
    blokMojeHry(app.querySelector("#moje-hry"));
    doplnDlazdice();
    blokAnketa(app.querySelector("#anketa"));
    spustOdpocty();
  }

  // ---------- Týdenní anketa (bez účtů: 1 hlas na zařízení) ----------
  const idZarizeni = () => {
    try {
      let id = localStorage.getItem("hp_zarizeni");
      if (!id) { id = crypto.randomUUID(); localStorage.setItem("hp_zarizeni", id); }
      return id;
    } catch { return crypto.randomUUID(); }
  };
  async function blokAnketa(el) {
    if (!el) return;
    let a;
    try { a = await nacti("anketa"); } catch { return; }
    if (!a?.otazka || !el.isConnected) return;
    const klic = `hp_anketa_${a.tyden}`;
    const moje = (() => { try { return localStorage.getItem(klic); } catch { return null; } })();
    const vykresli = (d, hlas) => {
      el.hidden = false;
      const vysledky = hlas != null;
      el.innerHTML = `<div class="section-title">Anketa týdne</div><h3 class="anketa-q">${esc(d.otazka)}</h3>
        <div class="anketa-moz">${d.moznosti.map((m, i) => vysledky
          ? `<div class="anketa-v${String(i) === String(hlas) ? " moje" : ""}"><span class="anketa-pruh" data-pct="${d.celkem ? Math.round((d.hlasy[i] / d.celkem) * 100) : 0}"></span>
              <b>${esc(m)}</b><span>${d.celkem ? Math.round((d.hlasy[i] / d.celkem) * 100) : 0} %</span></div>`
          : `<button type="button" class="anketa-b" data-i="${i}">${esc(m)}</button>`).join("")}</div>
        <p class="source-note">${vysledky ? `Hlasovalo ${esc(pl(d.celkem, "zařízení", "zařízení", "zařízení"))}. ` : ""}Anketa návštěvníků webu, ne průzkum – jeden hlas na zařízení, bez registrace.</p>`;
      el.querySelectorAll(".anketa-pruh").forEach((p) => { p.style.width = `${Math.max(0, Math.min(100, Number(p.dataset.pct) || 0))}%`; });
      el.querySelectorAll(".anketa-b").forEach((b) => b.onclick = async () => {
        el.querySelectorAll(".anketa-b").forEach((x) => (x.disabled = true));
        try {
          const r = await fetch("/api/anketa", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tyden: d.tyden, volba: Number(b.dataset.i), zarizeni: idZarizeni() }) });
          const v = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(v.chyba || "Hlas se nepodařilo uložit.");
          try { localStorage.setItem(klic, b.dataset.i); } catch {}
          vykresli(v, b.dataset.i);
        } catch (err) { achievement("Hlasování se nepovedlo", err.message); el.querySelectorAll(".anketa-b").forEach((x) => (x.disabled = false)); }
      });
    };
    vykresli(a, moje);
  }

  // Slevy a hry zdarma: všechno z obchodů Steam, Epic a GOG na jedné stránce (dřív na Domů).
  async function nactiKatalog() {
    if (state.katalog) return;
    const [k, cz] = await Promise.allSettled([nacti("katalog"), nacti("cestina?filtr=sleva")]);
    state.czSlevy = cz.status === "fulfilled" ? cz.value.hry || [] : [];
    state.katalog = k.status === "fulfilled" ? k.value : {};
  }
  // Kdo z českých streamerů hru právě hraje (podle živých streamů Twitch + Kick, shoda názvu hry).
  function ziveHry() {
    const m = new Map();
    for (const s of state.zive?.streamy || []) {
      const n = normNazev(s.hra);
      if (n.length < 3) continue;
      if (!m.has(n)) m.set(n, []);
      m.get(n).push(s);
    }
    for (const l of m.values()) l.sort((a, b) => (b.divaci || 0) - (a.divaci || 0));
    return m;
  }
  // Malá kolečka streamerů pod kartou hry (odkaz na profil, tooltip se jménem a diváky).
  function koleckaStreameru(l) {
    if (!l?.length) return "";
    const divaku = l.reduce((a, s) => a + (s.divaci || 0), 0);
    return `<div class="sk-zive"><span class="sk-kolecka">${l.slice(0, 5).map((s) => `<a href="${esc(profilUrl(s))}" title="${esc(`${s.jmeno} · ${num(s.divaci || 0)} diváků · ${PLAT[s.platforma] || "Twitch"}`)}" class="sk-k sk-${esc(s.platforma || "twitch")}">
        ${https(s.profilovka) ? `<img src="${esc(s.profilovka)}" alt="${esc(s.jmeno)}" loading="lazy" referrerpolicy="no-referrer">` : `<span>${esc(String(s.jmeno || "?")[0])}</span>`}</a>`).join("")}
      ${l.length > 5 ? `<span class="sk-vic">+${l.length - 5}</span>` : ""}</span>
      <span class="sk-txt"><i class="sk-tecka" aria-hidden="true"></i>${l.length === 1 ? `hraje ${esc(l[0].jmeno)}` : `hraje ${esc(pl(l.length, "streamer", "streameři", "streamerů"))}`} · ${esc(num(divaku))} diváků</span></div>`;
  }
  // ---------- Kolečka streamerů u karet napříč webem (29. 11.) ----------
  // U karet novinek, aktualizací, radaru, vydání, plakátů, výsledků databáze apod. se ukáže, kdo z českých streamerů
  // tu hru PRÁVĚ hraje. Jen živá data z API Twitche/Kicku – žádné odhady. Karta nese jen zástupný prvek
  // <span class="kdo-str" data-hry="Hra1|Hra2" data-text="nadpis">, kolečka doplní doplnStreamery() po vykreslení
  // i po každém obnovení živých dat. Uvnitř karty, která je celá odkazem, jsou kolečka „odkazy“ přes data-profil.
  const NE_HRY = new Set(["just chatting", "irl", "music", "slots", "special events", "art", "asmr", "sports", "travel outdoors",
    "talk shows podcasts", "pools hot tubs and beaches", "virtual casino", "food drink", "science technology", "fitness health",
    "software and game development", "makers crafting", "games demos", "games and demos"]);
  function kdoHraje(hry, text) {
    const m = ziveHry();
    if (!m.size) return [];
    const out = new Map(), pridej = (l) => l.forEach((s) => out.set(`${s.platforma}:${s.login || s.jmeno}`, s));
    for (const h of hry) { const l = m.get(normNazev(h)); if (l) pridej(l); }
    if (text) {
      const t = ` ${normNazev(text)} `;
      for (const [n, l] of m) if (n.length >= 4 && !NE_HRY.has(n) && t.includes(` ${n} `)) pridej(l);
    }
    return [...out.values()].sort((a, b) => (b.divaci || 0) - (a.divaci || 0));
  }
  const kdoStr = (hry, text = "") => `<span class="kdo-str" data-hry="${esc((Array.isArray(hry) ? hry : [hry]).filter(Boolean).join("|"))}"${text ? ` data-text="${esc(text)}"` : ""}></span>`;
  function koleckaVKarte(l) {
    const divaku = l.reduce((a, s) => a + (s.divaci || 0), 0);
    return `<span class="sk-zive kdo-zive"><span class="sk-kolecka">${l.slice(0, 5).map((s) => `<span role="link" tabindex="0" data-profil="${esc(profilUrl(s))}" title="${esc(`${s.jmeno} · ${num(s.divaci || 0)} diváků · ${PLAT[s.platforma] || "Twitch"}`)}" class="sk-k sk-${esc(s.platforma || "twitch")}">
        ${https(s.profilovka) ? `<img src="${esc(s.profilovka)}" alt="${esc(s.jmeno)}" loading="lazy" referrerpolicy="no-referrer">` : `<span>${esc(String(s.jmeno || "?")[0])}</span>`}</span>`).join("")}
      ${l.length > 5 ? `<span class="sk-vic">+${l.length - 5}</span>` : ""}</span>
      <span class="sk-txt"><i class="sk-tecka" aria-hidden="true"></i>${l.length === 1 ? `streamuje ${esc(l[0].jmeno)}` : `streamují ${esc(pl(l.length, "streamer", "streameři", "streamerů"))}`} · ${esc(num(divaku))} diváků</span></span>`;
  }
  function doplnStreamery(root, znovu = false) {
    if (!state.zive?.nacteno) return; // ještě nemáme živá data – doplní se po načtení
    root.querySelectorAll(znovu ? ".kdo-str" : ".kdo-str:not([data-ok])").forEach((el) => {
      el.dataset.ok = "1";
      const l = kdoHraje((el.dataset.hry || "").split("|").filter(Boolean), el.dataset.text);
      el.innerHTML = !l.length ? "" : el.closest("a") ? koleckaVKarte(l) : koleckaStreameru(l);
    });
  }
  // Klik na kolečko uvnitř karty-odkazu otevře profil streamera (ne kartu).
  document.addEventListener("click", (e) => {
    const k = e.target.closest?.("[data-profil]");
    if (!k) return;
    e.preventDefault(); e.stopPropagation();
    jdi(k.dataset.profil);
  }, true);
  document.addEventListener("keydown", (e) => {
    const k = e.target.closest?.("[data-profil]");
    if (!k || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault(); e.stopPropagation();
    jdi(k.dataset.profil);
  }, true);

  // Karta hry ve slevě do mřížky: karta (odkaz do obchodu/na hru) + pod ní kdo ji teď streamuje.
  const kartaSlevy = (h, zive, opt = {}) => `<div class="sk-karta">${kartaHry(h, opt)}${koleckaStreameru(zive.get(normNazev(h.nazev)))}</div>`;
  // Mřížka s prvními N kartami a tlačítkem „Zobrazit všechny“ (bez vodorovného posuvníku).
  const mrizkaSlev = (list, zive, id, n = 12, opt) => !list.length ? `<p class="dim">Teď tu nic není – obchody se načítají, zkus to za chvíli.</p>`
    : `<div class="sk-mriz${list.length > n ? " omezit" : ""}" id="${id}">${list.map((h, i) => kartaSlevy(h, zive, typeof opt === "function" ? opt(h, i) : opt)).join("")}</div>
      ${list.length > n ? `<button type="button" class="btn-sek sk-vse" data-rozbal="${id}">Zobrazit všech ${list.length}</button>` : ""}`;

  async function strankaObchody() {
    nastavTitulek("Slevy a hry zdarma – Steam, Epic, GOG");
    if (!state.katalog || !state.studia) {
      app.innerHTML = `${hubHry("obchody", "Slevy a hry zdarma", "")}${kostra(3)}`;
      const [, stu] = await Promise.allSettled([nactiKatalog(), state.studia ? state.studia : nacti("studia"), state.zive?.streamy?.length ? null : nactiZive()]);
      if (stu.status === "fulfilled") state.studia = stu.value;
    }
    if (location.pathname.replace(/\/+$/, "") !== "/obchody") return;
    const zive = ziveHry();
    const k = state.katalog;
    // Hry zdarma: Epic a Steam z obchodů + další rozdávačky z GamerPower (GOG, Prime Gaming, itch.io…), bez duplicit.
    const zdarmaObchody = [...(k.epic_zdarma || []), ...(k.steam_zdarma || [])];
    const uzZdarma = new Set(zdarmaObchody.map((h) => normNazev(h.nazev)));
    const zdarmaVse = [...zdarmaObchody, ...(k.darky_hry || []).filter((h) => !uzZdarma.has(normNazev(h.nazev)) && uzZdarma.add(normNazev(h.nazev)))];
    const tydne = vyberHruTydne(k);
    // Hra týdne se v sekci „Hry zdarma“ neopakuje; když jiná hra zdarma není, sekce se skryje.
    const zdarma = zdarmaVse.filter((h) => h !== tydne);
    const pristi = (k.epic_brzy || []).length ? `Příští týden zdarma na Epicu: ${k.epic_brzy.map((h) => `<b>${esc(h.nazev)}</b>`).join(", ")}` : "";
    const slevy = state.slevyObchod === "gog" ? (k.gog_slevy || []) : (k.steam_slevy || []);
    const top = state.topObchod === "gog" ? (k.gog_trend || []) : (k.steam_top || []);
    const noveBrzy = state.noveBrzy === "brzy" ? (k.steam_brzy || []) : (k.steam_nove || []);
    const hrane = k.steam_hrane || [];
    const maxSleva = Math.max(0, ...(k.steam_slevy || []).map((h) => h.sleva), ...(k.gog_slevy || []).map((h) => h.sleva));
    app.innerHTML = `
      ${hubHry("obchody", "Slevy a hry zdarma", "Hry zdarma na Epicu a Steamu, největší slevy na Steamu a GOGu a co se právě hraje. Ceny bereme přímo z obchodů.")}
      <p class="home-shrnuti">${zdarmaVse.length ? `<a href="#zdarma"><b>${pl(zdarmaVse.length, "hra", "hry", "her")} zdarma</b></a>` : ""}
        ${maxSleva ? `<a href="#slevy">slevy až <b>−${maxSleva} %</b></a>` : ""}
        ${hrane[0] ? `<a href="#hrane">nejhranější: <b>${esc(hrane[0].nazev)}</b></a>` : ""}</p>

      ${zdarmaVse.length ? `<section id="zdarma" class="sekce sekce-zdarma">
        <div class="section-title">Zdarma teď ${aiCip("Epic · Steam", k.cas)}</div>
        ${mrizkaSlev(zdarmaVse, zive, "m-zdarma", 8, (h) => ({ odpocet: `${h.predplatne ? `s předplatným ${h.predplatne} · ` : ""}${h.zdroj_url ? (h.do ? `do ${datumKr(h.do)}` : "do vyčerpání") : h.do ? zbyva(h.do) : "trvale"}` }))}
        ${pristi ? `<p class="dalsi-zdarma">${pristi}</p>` : ""}
        ${(k.darky_hry || []).length ? `<p class="source-note">Epic a Steam přímo z obchodů. Další rozdávačky (GOG, Prime Gaming, itch.io a jiné) podle <a href="https://www.gamerpower.com" target="_blank" rel="noopener noreferrer">GamerPower</a> – vede na oficiální stránku nabídky; některé chtějí přihlášení u obchodu nebo pořadatele. Hry z Amazonu (Prime Gaming, dnes součást Amazon Luna) jsou jen pro předplatitele Amazon Prime.</p>` : ""}
      </section>` : ""}

      ${(() => {
        // Hry ve slevě, které právě hrají čeští streameři – podle diváků.
        const videno = new Set(), l = [];
        for (const h of [...(k.steam_slevy || []), ...(k.gog_slevy || []), ...(state.czSlevy || []), ...(k.steam_top || []), ...(k.steam_hrane || []), ...(k.gog_trend || [])]) {
          const n = normNazev(h.nazev);
          if (!(h.sleva > 0) || videno.has(n) || !zive.has(n)) continue;
          videno.add(n); l.push(h);
        }
        l.sort((x, y) => zive.get(normNazev(y.nazev)).reduce((a, s) => a + (s.divaci || 0), 0) - zive.get(normNazev(x.nazev)).reduce((a, s) => a + (s.divaci || 0), 0));
        return l.length ? `<section id="slevy-zive" class="sekce">
          <div class="section-title">Ve slevě a právě se streamuje ${aiCip("Steam · GOG · Twitch · Kick", k.cas)}</div>
          ${mrizkaSlev(l, zive, "m-slevy-zive", 8)}
          <p class="source-note">Hry, které jsou teď ve slevě a zároveň je hraje někdo z českých streamerů (podle živých streamů na Twitchi a Kicku).</p>
        </section>` : "";
      })()}

      <section id="slevy" class="sekce">
        <div class="section-title">Největší slevy ${aiCip(state.slevyObchod === "gog" ? "GOG" : "Steam", k.cas)} ${prepinac("so", [["steam", "Steam"], ["gog", "GOG"]], state.slevyObchod)}</div>
        ${mrizkaSlev(slevy, zive, "m-slevy", 12)}
      </section>

      ${(k.cs_slevy || []).length ? `<section id="napric" class="sekce">
        <div class="section-title">Slevy napříč obchody</div>
        <div class="slist cs-slist">${k.cs_slevy.slice(0, 10).map((h) => radekCs(h, mapaSlevSteam(k), csBezCen(csInfo(k).zeme))).join("")}</div>
        <p class="source-note">${csBezCen(csInfo(k).zeme)
          ? `Slevy z desítek obchodů (Steam, GOG, Humble, Fanatical, GreenManGaming a další) podle ${csZdrojOdkaz("CheapShark")}. Ceny neukazujeme – tento zdroj zná jen ceny pro USA.`
          : `Slevy z desítek obchodů (Steam, GOG, Humble, Fanatical, GreenManGaming a další) s cenami pro Česko podle ${csZdrojOdkaz("IsThereAnyDeal")}.`}
          „Ověřeno ve 2 zdrojích“ = stejnou slevu na Steamu naměřil i Herní puls. ${tecka("oficialni", csInfo(k).zdroj)}</p>
      </section>` : ""}

      ${(state.czSlevy || []).length ? `<section class="sekce">
        <div class="section-title">Ve slevě a česky · <a href="/cestina">Má to češtinu?</a></div>
        ${mrizkaSlev(state.czSlevy.slice(0, 24), zive, "m-cz", 8)}
        <p class="source-note">Hry s českým textem nebo dabingem (podle údajů na Steamu), které jsou právě ve slevě. Chceš upozornit na slevu konkrétní hry? <a href="/hlidac">Hlídač cen</a></p>
      </section>` : ""}

      ${(k.darky_ostatni || []).length ? (() => {
        const typy = [["vse", "Vše"], ["predmet", "DLC, klíče a předměty"], ["beta", "Bety a předběžný přístup"]];
        return `<section id="darky" class="sekce">
        <div class="section-title">Klíče, DLC a bety zdarma <span class="dim">· ${esc(pl(k.darky_ostatni.length, "nabídka", "nabídky", "nabídek"))}</span></div>
        <div class="mini-seg" role="group" aria-label="Druh nabídky">${typy.map(([t, n]) => `<button type="button" class="ms-b${t === (state.darkyTyp || "vse") ? " on" : ""}" data-darky="${t}">${n}</button>`).join("")}</div>
        <div class="sk-mriz omezit" id="m-darky">${k.darky_ostatni.filter((d) => !state.darkyTyp || state.darkyTyp === "vse" || d.typ === state.darkyTyp).map((d) => `<a class="sk-karta dr-karta" href="${esc(bezpecnaUrl(d.url))}" target="_blank" rel="noopener noreferrer">
            <div class="hk-obr">${https(d.obrazek) ? `<img src="${esc(d.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<span class="obchod">${esc(d.typ === "beta" ? "Beta" : "DLC / předmět")}</span></div>
            <div class="hk-t"><b>${esc(d.titulek || d.nazev)}</b><span class="dr-plat">${esc(d.platformy)}</span>
              ${d.predplatne ? `<span class="dr-plat">potřebuje předplatné ${esc(d.predplatne)}</span>` : ""}
              <span class="hk-odpocet">${d.do ? `do ${esc(datumKr(d.do))}` : "do vyčerpání"}</span>${d.hodnota ? `<span class="hk-hraci">v hodnotě ${esc(d.hodnota)}</span>` : ""}</div></a>`).join("")}</div>
        ${k.darky_ostatni.length > 12 ? `<button type="button" class="btn-sek sk-vse" data-rozbal="m-darky">Zobrazit všechny</button>` : ""}
        <p class="source-note">Rozdávačky vydavatelů a obchodů podle <a href="https://www.gamerpower.com" target="_blank" rel="noopener noreferrer">GamerPower</a> (sleduje jen oficiální nabídky). Klíče bývají omezené a některé nabídky chtějí registraci u pořadatele. Popisy jsou v originále.</p>
      </section>`; })() : ""}

      ${hraTydne(k, tydne, "")}

      <section id="hrane" class="sekce">
        <div class="section-title">Nejhranější na Steamu ${aiCip("Steam API", k.cas)}</div>
        ${hrane.length ? `<div class="slist">${hrane.slice(0, 10).map((h, i) => `<a class="srow" ${odkazHry(h)}>
            <span class="rank">${i + 1}</span>${https(h.obrazek) ? `<img class="hra-cap" src="${esc(h.obrazek)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="hra-cap"></div>`}
            <div class="info"><h3>${esc(h.nazev)}</h3>${hodnoceniHry(h)}<div class="bar"><i data-w="${Math.round((h.hracu || 0) / Math.max(1, hrane[0].hracu || 1) * 100)}"></i></div></div>
            <div class="num"><b>${esc(num(h.hracu || 0))}</b>hráčů</div></a>`).join("")}</div>
          <p class="source-note">Denní špička: nejvíc hráčů najednou za posledních 24 hodin podle Steamu (ne aktuální počet).</p>` : `<p class="dim">Žebříček se načítá.</p>`}
      </section>

      <section class="sekce">
        <div class="section-title">${state.topObchod === "gog" ? "Trendy na GOGu" : "Nejprodávanější na Steamu"} ${prepinac("to", [["steam", "Steam"], ["gog", "GOG"]], state.topObchod)}</div>
        ${regal(top, (h, i) => ({ poradi: i + 1 }))}
      </section>

      <section class="sekce">
        <div class="section-title">${state.noveBrzy === "brzy" ? "Brzy vyjde" : "Nově vydané"} ${prepinac("nb", [["nove", "Nové"], ["brzy", "Brzy"]], state.noveBrzy)}</div>
        ${regal(noveBrzy, {})}
      </section>

      ${(() => { const v = (state.studia?.videa || []); const t = v.filter((x) => /trailer|teaser|reveal|gameplay|launch|announce/i.test(x.nazev)); const l = (t.length >= 4 ? t : v).slice(0, 15);
        return l.length ? `<section class="sekce"><div class="section-title">Nové trailery · <a href="/studia">studia a platformy</a></div>
          <div class="regal">${l.map(kartaTraileru).join("")}</div><p class="source-note">Z oficiálních YouTube kanálů platforem a studií.</p></section>` : ""; })()}

      <p class="source-note">Ceny a nabídky jsou z veřejných stránek obchodů Steam, Epic Games Store a GOG${k.cas ? `, aktualizováno ${esc(kdy(new Date(k.cas)))}` : ""}. Ceny se můžou lišit – vždy platí cena v obchodě. Kliknutím přejdeš do obchodu.</p>`;
    spustOdpocty();
    const prekresli = () => { strankaObchody().then(() => obarvi(app)); };
    app.querySelectorAll("[data-darky]").forEach((b) => b.onclick = () => { state.darkyTyp = b.dataset.darky; prekresli(); });
    app.querySelectorAll("[data-rozbal]").forEach((b) => b.onclick = () => { document.getElementById(b.dataset.rozbal)?.classList.remove("omezit"); b.remove(); });
    app.querySelectorAll("[data-so]").forEach((b) => b.onclick = () => { state.slevyObchod = b.dataset.so; prekresli(); });
    app.querySelectorAll("[data-to]").forEach((b) => b.onclick = () => { state.topObchod = b.dataset.to; prekresli(); });
    app.querySelectorAll("[data-nb]").forEach((b) => b.onclick = () => { state.noveBrzy = b.dataset.nb; prekresli(); });
  }

  // ---------- Navigace (skutečné adresy, bez # v URL) ----------
  function route() {
    const casti = location.pathname.replace(/\/+$/, "").split("/").map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    const sekce = casti[1] || "";
    // Sekce, které mají vlastní položku v liště (Radar, Slevy, Kalendář, Aktualizace), se rozsvítí samy; ostatní herní stránky pod „Hry“.
    // Hlavní karty (2026-12-04, varianta A): každá stránka patří pod jednu kartu lišty.
    const tab = sekce in KARTA_SEKCE ? KARTA_SEKCE[sekce] : "";
    document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
    let p;
    if (sekce === "clanek") p = strankaClanek(casti[2] || "");
    else if (sekce === "zive") strankaZive();
    else if (sekce === "streameri") p = strankaStreameri();
    else if (sekce === "streamer") p = casti.length > 3 ? strankaStreamer(casti[2], casti[3]) : strankaStreamer("twitch", casti[2] || "");
    else if (sekce === "hry") p = strankaHry();
    else if (sekce === "hra") p = casti[2] === "steam" ? strankaHra("", casti[3] || "") : strankaHra(casti[2] || "");
    else if (sekce === "prehled") p = strankaPrehled();
    else if (sekce === "report") p = strankaReport(casti[2] || "");
    else if (sekce === "hitparada") p = strankaHitparada(casti[2] || "");
    else if (sekce === "zacinajici") p = strankaZacinajici();
    else if (sekce === "zprava") p = strankaZprava(casti[2] || "");
    else if (sekce === "servery") p = strankaServery();
    else if (sekce === "speedrun") p = strankaSpeedrun();
    else if (sekce === "esport") p = strankaEsport();
    else if (sekce === "porovnat") p = strankaPorovnat();
    else if (sekce === "novinky") strankaNovinky();
    else if (sekce === "cestina") p = strankaCestina();
    else if (sekce === "hlidac") p = strankaHlidac();
    else if (sekce === "stav") p = strankaStav();
    else if (sekce === "vydani") p = strankaVydani();
    else if (sekce === "akce") p = strankaAkce();
    else if (sekce === "studia") p = strankaStudia();
    else if (sekce === "studio") p = strankaStudio(casti[2] || "");
    else if (sekce === "pruvodce") strankaPruvodce();
    else if (sekce === "obchody") p = strankaObchody();
    else if (sekce === "ranni") p = strankaRanni();
    else if (sekce === "aktualizace") p = strankaAktualizace();
    else if (sekce === "ceska-scena") p = strankaCeskaScena();
    else if (sekce === "co-hrat") p = strankaCoHrat();
    else if (sekce === "rozjede-se") p = strankaRozjede();
    else if (sekce === "vyssi-nizsi") p = strankaVyssiNizsi();
    else if (sekce === "radar") p = strankaRadar();
    else if (sekce === "databaze") p = casti[2] ? strankaHraDatabaze(casti[2]) : strankaDatabaze();
    else if (sekce === "trendy") p = strankaTrendy();
    else if (sekce === "porovnat-hry") p = strankaSrovnani();
    else if (sekce === "") p = strankaDomu();
    else stranka404();
    Promise.resolve(p).then(() => obarvi(app));
  }
  // Hloubka procházení v rámci webu (history.state.n) – tlačítka „← Zpět“ pak vrací na opravdu předchozí stránku.
  function jdi(href) {
    history.pushState({ n: (history.state?.n || 0) + 1 }, "", href);
    route();
    scrollTo(0, 0);
  }
  // Rozbalovací nabídky hlavních karet (2026-12-04, varianta A – dřív jedna velká nabídka „Hry“ s 19 položkami).
  // Klik na kartu otevře její malé menu; Ctrl/⌘+klik otevře hlavní stránku karty. Na mobilu menu vyjede nad spodní lištou.
  function zavriMenuHry() {
    document.getElementById("menu-hry")?.remove();
    document.querySelectorAll(".tabs a.ma-menu").forEach((t) => t.setAttribute("aria-expanded", "false"));
  }
  function otevriMenuKarty(tab) {
    const def = MENU_KARET[tab.dataset.tab];
    const m = document.createElement("div");
    m.id = "menu-hry"; m.className = "menu-hry menu-karty"; m.setAttribute("role", "menu"); m.dataset.karta = tab.dataset.tab;
    m.innerHTML = `${def.vse ? `<a class="mh-vse" role="menuitem" href="${esc(def.vse[0])}"><span class="mh-ik" aria-hidden="true">${IKONY.hrat}</span><b>${esc(def.vse[1])}</b><span>${esc(def.vse[2])}</span></a>` : ""}
      <div class="mh-sk" data-barva="${esc(def.barva)}">${def.polozky.map(([ik, h, t, popis]) => `<a role="menuitem" href="${esc(h)}"${location.pathname === h ? ' class="on"' : ""}>
        <span class="mh-ik" aria-hidden="true">${IKONY[ik] || IKONY.hrat}</span><span class="mh-t"><b>${esc(t)}</b>${popis ? `<small>${esc(popis)}</small>` : ""}</span></a>`).join("")}</div>`;
    document.body.appendChild(m);
    m.querySelectorAll("[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#ffc04d")));
    if (!matchMedia("(max-width:760px)").matches) {
      const r = tab.getBoundingClientRect();
      m.style.top = `${Math.round(r.bottom + 8)}px`;
      m.style.left = `${Math.round(Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)))}px`;
    }
    tab.setAttribute("aria-expanded", "true");
    m.querySelector("a")?.focus({ preventScroll: true });
  }
  document.querySelectorAll(".tabs a[data-tab]").forEach((tab) => {
    if (!MENU_KARET[tab.dataset.tab]) return;
    tab.setAttribute("aria-haspopup", "true");
    tab.setAttribute("aria-expanded", "false");
    tab.classList.add("ma-menu");
    tab.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const otevrene = document.getElementById("menu-hry")?.dataset.karta;
      zavriMenuHry();
      if (otevrene !== tab.dataset.tab) otevriMenuKarty(tab);
    });
  });
  document.addEventListener("click", (e) => {
    const m = document.getElementById("menu-hry");
    if (!m) return;
    if (e.target.closest("#menu-hry a")) { setTimeout(zavriMenuHry, 0); return; }
    if (!m.contains(e.target)) zavriMenuHry();
  });
  addEventListener("keydown", (e) => {
    const m = document.getElementById("menu-hry");
    if (e.key === "Escape" && m) { const k = m.dataset.karta; zavriMenuHry(); document.querySelector(`.tabs a[data-tab="${k}"]`)?.focus(); }
  });
  addEventListener("resize", zavriMenuHry);
  addEventListener("popstate", zavriMenuHry);

  // Odkazy v rámci webu se otevírají bez načítání celé stránky.
  document.addEventListener("click", (e) => {
    // Zpětná tlačítka: když návštěvník přišel z jiné stránky webu, vrátí ho přesně tam (i se stavem filtrů a posunem).
    const zpet = e.target.closest("a.back, a.zpet-hub");
    if (zpet && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0 && (history.state?.n || 0) > 0) { e.preventDefault(); history.back(); return; }
    const a = e.target.closest("a[href]");
    if (!a || a.target || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || /^\/(api|admin|o-webu|soukromi)(\/|$|\.)/.test(url.pathname) || /\.[a-z0-9]+$/i.test(url.pathname)) return;
    if (url.hash && url.pathname === location.pathname) return; // kotva na stejné stránce
    e.preventDefault();
    if (url.pathname + url.search !== location.pathname + location.search) jdi(url.pathname + url.search);
  });
  addEventListener("popstate", route);

  // ---------- Pruh „Právě teď“ (2026-12-03) ----------
  // Tenký běžící pruh pod hlavičkou na každé stránce: kdo je teď živě a co se děje ve hrách (z herního radaru).
  // Nic nevymýšlí – bere jen data, která web už má (/api/zive a /api/radar). Bez zápisů do databáze.
  // Pruh jde zastavit (WCAG 2.2.2), při najetí myší nebo fokusu stojí a při „omezit pohyb“ se neposouvá vůbec.
  let pruhKlic = "", pruhRadarPokus = 0;
  async function pruhRadar() {
    if (state.radar && Date.now() - (state.radarCas || 0) < 6e5) return;
    if (Date.now() - pruhRadarPokus < 6e5) return; // po chybě to znovu zkusíme až za 10 min
    pruhRadarPokus = Date.now();
    try {
      // Bez „no-store“: prohlížeč smí použít svou 10min mezipaměť, takže pruh na každé stránce nezatěžuje Worker.
      const r = await fetch(`${C.api || "/api"}/radar`, { signal: AbortSignal.timeout ? AbortSignal.timeout(LIMIT_API_MS) : undefined });
      if (r.ok) { const d = await r.json(); if (Array.isArray(d?.udalosti)) { state.radar = d; state.radarCas = Date.now(); } }
    } catch {}
  }
  const IKONA_PRUHU = { rekord: "🏆", zdarma: "🎁", cena: "💸", vydani: "🚀", trend: "🔥", aktualizace: "🛠️", vyroci: "🎂" };
  function polozkyPruhu() {
    const ted = Date.now(), zive = (state.zive?.streamy || []).filter((s) => s.hra);
    const nove = zive.filter((s) => s.zacatek && ted - Date.parse(s.zacatek) < 20 * 60e3).slice(0, 3);
    const live = [
      ...nove.map((s) => ({ ikona: "🔴", foto: s.profilovka, stitek: "Nově živě", jmeno: s.jmeno, text: `hraje ${s.hra} · ${num(s.divaci)} diváků`, odkaz: profilUrl(s), zivy: true })),
      ...zive.filter((s) => !nove.includes(s)).slice(0, 4).map((s) => ({ ikona: "📺", foto: s.profilovka, jmeno: s.jmeno, text: `hraje ${s.hra} · ${num(s.divaci)} diváků`, odkaz: profilUrl(s) })),
    ];
    const n = {};
    const radar = (state.radar?.udalosti || []).filter((u) => IKONA_PRUHU[u.typ] && ted - Date.parse(u.cas) < 48 * 3600e3
      && (n[u.typ] = (n[u.typ] || 0) + 1) <= (u.typ === "aktualizace" ? 2 : 3)).slice(0, 7).map((u) => {
      const venku = /^https?:/i.test(u.odkaz || "");
      return { ikona: IKONA_PRUHU[u.typ], foto: u.streamer?.profilovka, text: textRadaru(u)[0], odkaz: venku ? bezpecnaUrl(u.odkaz) : vnitrni(u.odkaz, "/radar"), venku };
    });
    // Střídavě živé streamy a dění ve hrách, ať pruh není jednotvárný.
    const vse = [];
    for (let i = 0; i < Math.max(live.length, radar.length); i++) { if (live[i]) vse.push(live[i]); if (radar[i]) vse.push(radar[i]); }
    return vse.slice(0, 14);
  }
  function vykresliPruh() {
    const el = document.getElementById("pruh");
    if (!el) return;
    const pol = polozkyPruhu(), klic = pol.map((p) => p.text + p.jmeno).join("|");
    if (klic === pruhKlic) return; // stejný obsah → animace běží dál bez trhnutí
    pruhKlic = klic;
    if (pol.length < 2) { el.hidden = true; el.textContent = ""; return; }
    const html = (kopie) => pol.map((p) => `<a class="pruh-p${p.zivy ? " pruh-novy" : ""}" href="${esc(p.odkaz)}"${p.venku ? ` target="_blank" rel="noopener noreferrer"` : ""}${kopie ? ` tabindex="-1"` : ""}>
      ${https(p.foto) ? `<img class="pruh-av${p.zivy || p.ikona === "📺" ? " pruh-av-live" : ""}" src="${esc(p.foto)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="22" height="22">` : `<span class="pruh-ik" aria-hidden="true">${p.ikona}</span>`}${p.stitek ? `<span class="pruh-st">${esc(p.stitek)}</span>` : ""}${p.jmeno ? `<b>${esc(p.jmeno)}</b>` : ""}<span>${esc(p.text)}</span></a>`).join("");
    let stoji = false;
    try { stoji = localStorage.getItem("hp_pruh_stop") === "1"; } catch {}
    el.innerHTML = `<span class="pruh-stitek"><span class="zivy-bod" aria-hidden="true"></span><span class="pruh-stitek-t">Právě teď</span></span>
      <div class="pruh-okno"><div class="pruh-pas">${html(false)}<span class="pruh-kopie" aria-hidden="true">${html(true)}</span></div></div>
      <button type="button" class="pruh-stop" aria-pressed="${stoji}" aria-label="${stoji ? "Spustit pruh" : "Zastavit pruh"}" title="${stoji ? "Spustit pruh" : "Zastavit pruh"}">${stoji ? "▶" : "❚❚"}</button>`;
    el.classList.toggle("stoji", stoji);
    el.hidden = false;
    // Rychlost ~45 px/s bez ohledu na délku obsahu (CSSOM – CSP nepovoluje inline styly v HTML).
    const pas = el.querySelector(".pruh-pas");
    requestAnimationFrame(() => { pas.style.animationDuration = `${Math.max(20, Math.round(pas.scrollWidth / 2 / 45))}s`; });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".pruh-stop");
    if (!b) return;
    const el = document.getElementById("pruh"), stoji = !el.classList.contains("stoji");
    el.classList.toggle("stoji", stoji);
    b.setAttribute("aria-pressed", String(stoji));
    b.setAttribute("aria-label", stoji ? "Spustit pruh" : "Zastavit pruh");
    b.title = stoji ? "Spustit pruh" : "Zastavit pruh";
    b.textContent = stoji ? "▶" : "❚❚";
    try { localStorage.setItem("hp_pruh_stop", stoji ? "1" : "0"); } catch {}
  });

  // ---------- Barvy podle hry (2026-12-03) ----------
  // Stránka hry si vezme barvu z obrázku hry (zvýraznění, tlačítka, nadpisy) a pozadí se pomalu pohybuje.
  // Hra bez oficiálního pozadí dostane rozmazaný obrázek hry; když obrázek barvu nedá (CORS), použije se barva hry z názvu.
  function barvyHry() {
    const str = app.querySelector(".hra-stranka");
    if (!str) return;
    let poz = app.querySelector(".hra-pozadi");
    const zaloha = app.querySelector(".hra-hero-img, img.db-obal");
    if (!poz && https(zaloha?.getAttribute("src"))) {
      poz = document.createElement("div");
      poz.className = "hra-pozadi hra-pozadi-obal"; poz.setAttribute("aria-hidden", "true");
      const i = document.createElement("img"); i.alt = ""; i.referrerPolicy = "no-referrer"; i.src = zaloha.getAttribute("src");
      poz.append(i); app.prepend(poz);
    }
    poz?.classList.add("hra-pozadi-pohyb");
    const nastav = (r, g, b) => {
      // Převod do HSL a úprava, aby barva byla dost sytá a světlá na tmavém pozadí (čitelnost).
      const [h, s0] = (() => { const x = r / 255, y = g / 255, z = b / 255, mx = Math.max(x, y, z), mn = Math.min(x, y, z), d = mx - mn;
        if (!d) return [0, 0]; const h = mx === x ? ((y - z) / d) % 6 : mx === y ? (z - x) / d + 2 : (x - y) / d + 4;
        return [Math.round((h * 60 + 360) % 360), d / (1 - Math.abs(mx + mn - 1))]; })();
      if (s0 < 0.12) return false; // šedivý obrázek – barvu radši nebrat
      const s = Math.round(Math.min(90, Math.max(60, s0 * 100)));
      str.style.setProperty("--accent", `hsl(${h} ${s}% 66%)`);
      str.style.setProperty("--accent-ink", `hsl(${h} 60% 12%)`);
      str.style.setProperty("--accent2", `hsl(${h} ${s}% 58%)`);
      str.classList.add("hra-barvy");
      return true;
    };
    const zNazvu = () => { const a = app.querySelector(".hra-hero[data-a], .hra-ikona[data-a]")?.dataset.a; const m = /^#([0-9a-f]{6})$/i.exec(a || "");
      if (m) { const n = parseInt(m[1], 16); nastav(n >> 16, (n >> 8) & 255, n & 255); } };
    const src = poz?.querySelector("img")?.getAttribute("src");
    if (!https(src)) { zNazvu(); return; }
    const img = new Image();
    img.crossOrigin = "anonymous"; img.referrerPolicy = "no-referrer";
    img.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = c.height = 24;
        const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data;
        // Průměr nejsytějších pixelů (ne celkový průměr – ten bývá hnědošedý).
        const px = [];
        for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx > 40) px.push([mx - mn, r, g, b]); }
        px.sort((a, b) => b[0] - a[0]);
        const top = px.slice(0, Math.max(8, px.length / 6 | 0));
        if (!top.length) return zNazvu();
        const sum = top.reduce((a, p) => [a[0] + p[1], a[1] + p[2], a[2] + p[3]], [0, 0, 0]);
        if (!nastav(...sum.map((v) => v / top.length))) zNazvu();
      } catch { zNazvu(); } // obrázek bez CORS nejde přečíst
    };
    img.onerror = zNazvu;
    img.src = src;
  }

  async function nactiZive() {
    try { const z = await nacti("zive"); if (z && Array.isArray(z.streamy)) { state.zive = z; state.zive.nacteno = true; doplnStreamery(app, true); } } catch {}
    document.getElementById("live-count").textContent = state.zive.streamy.length || "";
    const dz = document.getElementById("dl-zive");
    if (dz && state.zive.nacteno) dz.textContent = pl(state.zive.streamy.length, "český stream", "české streamy", "českých streamů");
    vykresliPruh();
  }

  // Uvítání při první návštěvě: web otevřeně říká, že ho dělá AI.
  function uvitani() {
    const el = document.getElementById("uvitani");
    if (!el) return;
    let videno = false;
    try { videno = localStorage.getItem("hp_uvitani") === "1"; } catch {}
    if (videno) return;
    el.innerHTML = `<section class="welcome" aria-labelledby="welcome-t">
      <div class="welcome-bot" aria-hidden="true"><span></span><span></span></div>
      <div class="welcome-text">
        <h2 id="welcome-t">Ahoj! Všechno o hrách máš tady pohromadě.</h2>
        <p>Slevy na Steamu, hry zadarmo, novinky z desítek webů a kdo ze streamerů je zrovna živě. Normálně bys to hledal na deseti místech, tady to máš na jednom.</p>
        <ul class="welcome-stitky">
          <li>Slevy a hry zdarma</li><li>Novinky ze světa her</li><li>Kdo je teď živě</li>
        </ul>
        <p class="welcome-pozn">Řeknu to na rovinu: tenhle web postavila a každý den provozuje umělá inteligence. Nápad a dohled má na starosti člověk. Čísla bereme jen z oficiálních zdrojů, ale AI není neomylná – když uvidíš chybu, napiš nám a opravíme ji.</p>
        <div class="welcome-akce">
          <button type="button" class="welcome-ok">Jdu na to</button>
          <a href="/o-webu" class="welcome-vice">Jak to celé funguje</a>
        </div>
      </div></section>`;
    el.querySelector(".welcome-ok").addEventListener("click", () => {
      try { localStorage.setItem("hp_uvitani", "1"); } catch {}
      el.innerHTML = "";
    });
  }

  async function start() {
    uvitani();
    if (C.nazev) {
      document.getElementById("site-name").textContent = C.nazev;
      document.querySelectorAll(".site-name-foot").forEach((e) => (e.textContent = C.nazev));
    }
    document.getElementById("year").textContent = new Date().getFullYear();
    // Staré odkazy typu /#/streamer/… převedeme na nové adresy.
    if (location.hash.startsWith("#/")) {
      let h = location.hash.slice(1);
      if (/^\/streamer\/[^/]+$/.test(h)) h = h.replace("/streamer/", "/streamer/twitch/");
      history.replaceState(null, "", h || "/");
    }
    // Start nečeká víc než 6 s: když API odpovídá pomalu, stránka se vykreslí hned a data se doplní, až dorazí.
    const uvodni = Promise.allSettled([nacti("clanky?limit=100"), nactiZive()]);
    const vcas = await Promise.race([uvodni, new Promise((ok) => setTimeout(() => ok(null), 6000))]);
    if (vcas?.[0]?.status === "fulfilled" && Array.isArray(vcas[0].value)) state.clanky = vcas[0].value;
    route();
    // Pruh „Právě teď“: radar se dotáhne až po vykreslení stránky, ať nezdržuje start.
    setTimeout(async () => { await pruhRadar(); vykresliPruh(); }, 2500);
    setInterval(async () => { if (document.hidden) return; await pruhRadar(); vykresliPruh(); }, 6e5);
    if (!vcas) uvodni.then(([c]) => {
      if (c.status === "fulfilled" && Array.isArray(c.value) && !state.clanky.length) { state.clanky = c.value; route(); }
    });
    // Pokud ještě nejsou data o streamerech, zkus to znovu za 25 s (web je mezitím stáhne).
    if (!state.zive.streamy.length) setTimeout(async () => {
      await nactiZive();
      state.adresar = {}; state.hry = null;
      if (/^\/(zive|streameri|hry)/.test(location.pathname)) route();
    }, 25000);
    // Živé streamy se obnovují každé 2 minuty (jen pokud je stránka vidět).
    let obnovaZive = false;
    // Návrat do karty po delší době (2026-12-09): karta otevřená přes noc ukazovala včerejší živé streamy (794 místo 171),
    // protože na pozadí se neobnovuje. Po návratu se data načtou hned a stránky sekce Streameři se překreslí.
    let skrytoOd = 0;
    document.addEventListener("visibilitychange", async () => {
      if (document.hidden) { skrytoOd = Date.now(); return; }
      if (!skrytoOd || Date.now() - skrytoOd < 120000 || obnovaZive) return;
      obnovaZive = true;
      try { await nactiZive(); } finally { obnovaZive = false; }
      if (/^\/(zive|streameri|zacinajici|hry|report|hitparada)(\/|$)/.test(location.pathname)) route();
    });
    setInterval(async () => {
      if (document.hidden || obnovaZive) return;
      obnovaZive = true;
      try { await nactiZive(); } finally { obnovaZive = false; }
      if (location.pathname.replace(/\/+$/, "") === "/zive") { strankaZive(); obarvi(app); }
    }, 120000);
    // Novinky se obnovují každých 5 minut (překreslí se jen, když uživatel zrovna nehledá).
    setInterval(async () => {
      if (document.hidden) return;
      try {
        const c = await nacti("clanky?limit=100");
        // Nové zprávy přidat, načtený archiv (starší zprávy) ponechat.
        if (Array.isArray(c)) { const ids = new Set(c.map((x) => x.id)); state.clanky = [...c, ...state.clanky.filter((x) => !ids.has(x.id) && datum(x) < Math.min(...c.map(datum)))]; }
      } catch { return; }
      if (location.pathname.replace(/\/+$/, "") === "/novinky" && document.activeElement?.id !== "q") { strankaNovinky(); obarvi(app); }
    }, 300000);
  }
  start();
})();
