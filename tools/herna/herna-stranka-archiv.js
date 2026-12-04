// ARCHIV – odebráno z webu 2026-12-04 na přání Michala. Původně v public/js/app.js.
  // ---------- Herna – 3D vrstva webu (2026-12-04) ----------
  // Místnost herního studia nad skutečnými daty (zive, clanky, akce, katalog, prehled). 3D modul /js/herna3d.js (~155 kB gzip)
  // se stahuje jen tady. Klepnutí na předmět otevře čitelný panel (HTML – přeložitelný, přístupný) s odkazy do klasického webu.
  // Slabé zařízení / bez WebGL / „omezit pohyb“ → rozcestník bez 3D. Klasický web zůstává hlavní (vyhledávače, rychlé hledání).
  let herna3d = null;
  const PANEL_HERNY = {
    zive: "Živě teď", novinky: "Novinky", akce: "Akce a odpočty", slevy: "Slevy", hry: "Nejhranější hry", puls: "Puls české scény", logo: "Herna Herního pulsu",
  };
  function dataHerny(d) {
    const ted = new Date(), mes = new Intl.DateTimeFormat(LOC, { month: "long", timeZone: "Europe/Prague" }).format(ted);
    const rok = ted.getFullYear(), m = ted.getMonth(), prvni = new Date(rok, m, 1).getDay();
    const akceAktivni = (d.akce?.akce || []).filter((a) => !a.zruseno);
    const dnyAkci = akceAktivni.flatMap((a) => { const o = new Date(a.od); return o.getFullYear() === rok && o.getMonth() === m ? [o.getDate()] : []; });
    const zive = state.zive?.streamy || [];
    const slevy = [...(d.katalog?.steam_slevy || []), ...(d.katalog?.gog_slevy || [])].filter((h) => h.sleva > 0).sort((a, b) => b.sleva - a.sleva);
    return {
      zive, divaku: zive.reduce((a, s) => a + (s.divaci || 0), 0),
      novinky: (state.clanky || []).slice(0, 6).map((c) => ({ nadpis: c.nadpis, zdroj: c.zdroje?.[0]?.nazev || c.typ, id: c.id, url: c.url, vlastni: c.vlastni || c.ai })),
      akce: akceAktivni, vsechnyAkce: d.akce?.akce || [], slevy,
      hry: (d.katalog?.steam_hrane || []).map((h) => h.nazev).filter(Boolean),
      hryData: d.katalog?.steam_hrane || [], graf: d.prehled?.graf || [],
      mesic: mes, dnyAkci, dnes: ted.getDate(), dniMesice: new Date(rok, m + 1, 0).getDate(), posun: (prvni + 6) % 7,
    };
  }
  function obsahPaneluHerny(k, dh) {
    const odkaz = (href, text) => `<a class="btn-maly" href="${esc(href)}">${esc(text)}</a>`;
    if (k === "zive") return dh.zive.length ? `<ul class="herna-seznam">${dh.zive.slice(0, 12).map((s) => `<li><a href="${esc(profilUrl(s))}">${av(s)}<span><b>${esc(s.jmeno)}</b><small>${esc(s.hra || "")}</small></span><em>${esc(num(s.divaci))}</em></a></li>`).join("")}</ul>${odkaz("/zive", "Všichni živí streameři")}`
      : `<p class="empty">Teď nikdo nevysílá.</p>${odkaz("/streameri", "Žebříček streamerů")}`;
    if (k === "novinky") return `<ul class="herna-seznam herna-text">${dh.novinky.map((c) => `<li>${c.vlastni ? `<a href="/clanek/${esc(c.id)}">` : `<a href="${esc(bezpecnaUrl(c.url))}" target="_blank" rel="noopener noreferrer">`}<span><b>${esc(c.nadpis)}</b><small>${esc(c.zdroj || "")}</small></span></a></li>`).join("")}</ul>${odkaz("/novinky", "Všechny novinky")}`;
    if (k === "akce") return `<ul class="herna-seznam herna-text">${dh.vsechnyAkce.slice(0, 8).map((a) => `<li><a href="/akce"><span><b>${esc(a.nazev)}</b><small>${a.zruseno ? "❌ Zrušeno" : `${esc(datumCasCz(a.od, a.celodenni))}${a.misto ? ` · ${esc(a.misto)}` : ""}`}</small></span></a></li>`).join("")}</ul>${odkaz("/akce", "Akce a odpočty")}`;
    if (k === "slevy") return dh.slevy.length ? `<ul class="herna-seznam herna-text">${dh.slevy.slice(0, 10).map((h) => `<li><a href="${esc(bezpecnaUrl(h.url))}" target="_blank" rel="noopener noreferrer"><span><b>${esc(h.nazev)}</b><small>${esc(h.obchod === "gog" ? "GOG" : "Steam")} · ${esc(Number(h.cena).toLocaleString(LOC))} ${esc(h.mena || "")}</small></span><em>−${esc(String(h.sleva))} %</em></a></li>`).join("")}</ul>${odkaz("/obchody", "Všechny slevy a hry zdarma")}` : `<p class="empty">Slevy se teď nenačetly.</p>${odkaz("/obchody", "Slevy")}`;
    if (k === "hry") return `<ul class="herna-seznam herna-text">${dh.hryData.slice(0, 10).map((h, i) => `<li><a href="/hra/steam/${esc(h.id)}"><span><b>${i + 1}. ${esc(h.nazev)}</b><small>${h.hracu ? `${esc(num(h.hracu))} hráčů ve špičce · Steam` : "Steam"}</small></span></a></li>`).join("")}</ul>${odkaz("/databaze", "Databáze her")}`;
    if (k === "puls") return `<div class="herna-cisla"><div><b>${esc(num(dh.zive.length))}</b><span>živých streamů</span></div><div><b>${esc(num(dh.divaku))}</b><span>diváků právě teď</span></div></div>
      <p class="dim">Graf na televizi ukazuje diváky českých streamů za posledních 7 dní (měříme každých 15 minut z Twitche a Kicku).</p>${odkaz("/prehled", "Přehled české scény")}`;
    return `<p>Herna je 3D vrstva Herního pulsu – stejná data jako na klasickém webu, jen v místnosti herního studia. Předměty jsou napojené na živá data: monitory, šuplík se slevami, police s hrami, kalendář i televize.</p>${odkaz("/", "Klasický web")} ${odkaz("/o-webu", "O webu")}`;
  }
  function hernaBezpecna() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "Máš zapnuté omezení pohybu, proto Hernu ve 3D nespouštíme.";
    try { const c = document.createElement("canvas"); if (!(c.getContext("webgl2") || c.getContext("webgl"))) return "Tvůj prohlížeč neumí 3D grafiku (WebGL)."; } catch { return "Tvůj prohlížeč neumí 3D grafiku (WebGL)."; }
    if ((navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)) return "Tohle zařízení je na 3D Hernu moc slabé.";
    return "";
  }
  async function strankaHerna() {
    nastavTitulek("Herna – Herní puls ve 3D");
    herna3d?.zrus(); herna3d = null;
    app.innerHTML = `<div class="herna"><div class="herna-plocha"><p class="herna-nacitani">Otevírám Hernu…</p></div>
      <div class="herna-lista"><a class="herna-zpet" href="/">← Klasický web</a><button type="button" class="herna-prehled" hidden>⤺ Celá místnost</button></div>
      <aside class="herna-panel" hidden aria-live="polite"><button type="button" class="herna-zavrit" aria-label="Zavřít">✕</button><h2></h2><div class="herna-obsah"></div></aside>
      <p class="herna-napoveda">Ťukni na monitor, šuplík, polici nebo televizi. Táhnutím se rozhlédneš.</p></div>`;
    const plocha = app.querySelector(".herna-plocha");
    const vyska = () => { const t = plocha.getBoundingClientRect().top + scrollY; const spodni = [...document.querySelectorAll("nav, .spodni-nav, .tabbar")].map((n) => n.getBoundingClientRect()).filter((b) => b.height > 0 && b.bottom > innerHeight - 40 && b.top > innerHeight * 0.6).reduce((m, b) => Math.max(m, innerHeight - b.top), 0);
      plocha.style.height = `${Math.max(360, innerHeight - Math.max(0, t - scrollY) - spodni - 8)}px`; };
    vyska();
    const [ak, kat, pre] = await Promise.allSettled([state.akce ? state.akce : nacti("akce"), state.katalog ? state.katalog : nacti("katalog"), nacti("prehled")]);
    if (!state.clanky?.length) { try { state.clanky = await nacti("clanky?limit=30"); } catch {} }
    if (!state.zive) await nactiZive().catch(() => {});
    if (location.pathname.replace(/\/+$/, "") !== "/herna") return;
    const d = { akce: ak.status === "fulfilled" ? ak.value : null, katalog: kat.status === "fulfilled" ? kat.value : null, prehled: pre.status === "fulfilled" ? pre.value : null };
    const dh = dataHerny(d);
    const panel = app.querySelector(".herna-panel"), tlPrehled = app.querySelector(".herna-prehled");
    const otevri = (k) => {
      panel.querySelector("h2").textContent = PANEL_HERNY[k] || "";
      panel.querySelector(".herna-obsah").innerHTML = obsahPaneluHerny(k, dataHerny(d));
      panel.hidden = false; tlPrehled.hidden = false; app.querySelector(".herna-napoveda").hidden = true;
    };
    const zavri = () => { panel.hidden = true; tlPrehled.hidden = true; herna3d?.zpet(); };
    panel.querySelector(".herna-zavrit").addEventListener("click", zavri);
    tlPrehled.addEventListener("click", zavri);
    const duvod = hernaBezpecna();
    if (duvod) {
      plocha.innerHTML = `<div class="herna-rozcestnik"><p>${esc(duvod)} Obsah Herny je ale tady:</p>
        <div class="herna-tlacitka">${Object.entries(PANEL_HERNY).filter(([k]) => k !== "logo").map(([k, n]) => `<button type="button" data-herna="${esc(k)}">${esc(n)}</button>`).join("")}</div></div>`;
      plocha.style.height = "auto";
      plocha.querySelectorAll("[data-herna]").forEach((b) => b.addEventListener("click", () => otevri(b.dataset.herna)));
      return;
    }
    try {
      const { postavHernu } = await import("/js/herna3d.js");
      if (!plocha.isConnected) return;
      plocha.textContent = ""; vyska();
      herna3d = postavHernu(plocha, dh, { mobil: matchMedia("(pointer: coarse)").matches || innerWidth < 700, onVyber: otevri });
      addEventListener("resize", vyska);
      // Živá data: obnova monitorů po každém načtení živých streamů (2 min).
      const obnov = setInterval(() => { if (!plocha.isConnected) { clearInterval(obnov); removeEventListener("resize", vyska); return; } herna3d?.obnov(dataHerny(d)); }, 120000);
    } catch (e) {
      console.warn("Herna 3D selhala", e);
      plocha.innerHTML = `<p class="empty">Hernu se nepodařilo spustit. <a href="/">Zpět na klasický web</a></p>`;
    }
  }

