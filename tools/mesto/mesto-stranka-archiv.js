// ARCHIV (odebráno z webu 2026-12-04 na přání Michala – vrátí se, až bude propracované).
// Původně v public/js/app.js (funkce strankaMesto, dataMesta, mesto2D…). Napojení: route „mesto“, záložka v hubHlava,
// src/seo.js (jeStranka, OG, meta, sitemap), wrangler.jsonc run_worker_first "/mesto". Viz tools/mesto/README.md.
  // ---------- Město české scény (2026-12-03) ----------
  // Čtvrť = hra, dům = streamer (výška podle sledujících), svítící okna a maják = právě vysílá.
  // Data: /api/zive (kdo je živě) + /api/streameri (300 největších podle sledujících). Žádné zápisy do D1.
  // 3D (Three.js, public/js/mesto3d.js, ~150 kB) se stahuje jen tady; slabé zařízení, chybějící WebGL nebo
  // „omezit pohyb“ → 2D obrázek. Nic se nedomýšlí: čtvrť nevysílajícího streamera = jeho poslední hra.
  const BARVY_MESTA = ["#ff3d7f", "#4fd88f", "#ffc04d", "#39d5ff", "#b47cff", "#ff7a45", "#5cf2d0", "#ff5ad8", "#c6ff4d"];
  let mesto3d = null;
  function vyskaDomu(sledujici) { const l = Math.log10(Math.max(10, Number(sledujici) || 10)) - 1; return 1.2 + Math.pow(l, 1.6) * 1.6; }
  function dataMesta(adresar) {
    const vse = new Map();
    for (const s of adresar || []) if (s?.login) vse.set(klicS(s), { ...s, zive: false });
    for (const s of state.zive?.streamy || []) vse.set(klicS(s), { ...(vse.get(klicS(s)) || {}), ...s, zive: true });
    const lide = [...vse.values()].map((s) => ({ jmeno: s.jmeno || s.login, odkaz: profilUrl(s), zivy: !!s.zive, divaci: s.zive ? s.divaci || 0 : 0,
      sledujici: s.sledujici, hra: (s.zive ? s.hra : s.posledni_hra) || "", vyska: vyskaDomu(s.sledujici) }));
    const skore = new Map();
    for (const l of lide) if (l.hra) skore.set(l.hra, (skore.get(l.hra) || 0) + 1 + (l.zivy ? 4 + l.divaci / 200 : 0));
    const hlavni = [...skore].filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h]) => h);
    const ctvrti = hlavni.map((h, i) => ({ nazev: h, barva: BARVY_MESTA[i], odkaz: `/hra/${enc(slug(h))}`, domy: [] }));
    const ostatni = { nazev: "Ostatní hry", barva: "#8e83d6", odkaz: "/hry", domy: [] };
    for (const l of lide) (ctvrti.find((c) => c.nazev === l.hra) || ostatni).domy.push(l);
    if (ostatni.domy.length) ctvrti.push(ostatni);
    for (const c of ctvrti) c.domy.sort((a, b) => (b.zivy - a.zivy) || (b.vyska - a.vyska)).splice(49);
    const hodina = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Prague" }).format(new Date())) || 0;
    return { ctvrti: ctvrti.filter((c) => c.domy.length), hodina };
  }
  // 2D náhradní verze (izometrický obrázek jako SVG) – pro slabá zařízení a bez WebGL.
  function mesto2D(data) {
    const S = 7.2, CX = 190, CY = 150, sloupcu = 2, kusu = Math.min(4, data.ctvrti.length);
    const P = (x, y, z) => [CX + (x - y) * S * 0.866, CY + (x + y) * S * 0.5 - z * S];
    const poly = (pts, f, o = 1) => `<polygon points="${pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ")}" fill="${f}" opacity="${o}"/>`;
    const quad = (x, y, z, w, d) => [P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)];
    let out = "", stitky = "";
    const polozky = [];
    data.ctvrti.slice(0, kusu).forEach((c, i) => {
      const dx = (i % sloupcu) * 11, dy = Math.floor(i / sloupcu) * 11;
      out += poly(quad(dx, dy, 0.02, 8, 8), "#1d1840") + `<polygon points="${quad(dx, dy, 0.03, 8, 8).map((p) => p.join(",")).join(" ")}" fill="none" stroke="${c.barva}" stroke-width="1.1"/>`;
      c.domy.slice(0, 9).forEach((d, j) => polozky.push({ x: dx + 0.5 + (j % 3) * 2.6, y: dy + 0.5 + Math.floor(j / 3) * 2.6, h: Math.min(15, d.vyska * 0.7), d, c }));
      const p = P(dx + 4, dy + 8, 0);
      stitky += `<text x="${p[0].toFixed(0)}" y="${(p[1] + 16).toFixed(0)}" fill="${c.barva}" font-size="11" text-anchor="middle">${esc(c.nazev)}</text>`;
    });
    polozky.sort((a, b) => (a.x + a.y) - (b.x + b.y));
    for (const { x, y, h, d, c } of polozky) {
      const w = 1.7, z0 = 0, base = d.zivy;
      out += `<a href="${esc(d.odkaz)}"><title>${esc(d.jmeno)}</title>`;
      out += poly([P(x, y + w, z0), P(x + w, y + w, z0), P(x + w, y + w, h), P(x, y + w, h)], base ? "#3a2f78" : "#231d4a");
      out += poly([P(x + w, y, z0), P(x + w, y + w, z0), P(x + w, y + w, h), P(x + w, y, h)], base ? "#2c2460" : "#1a1538");
      out += poly(quad(x, y, h, w, w), base ? "#5a4bb0" : "#2e2760");
      for (let zz = 0.5; zz < h - 0.35; zz += 0.8) for (let k = 0.25; k < w - 0.25; k += 0.5) {
        const on = base ? ((x * 7 + y * 3 + zz * 5 + k * 11) % 3) > 0.7 : ((x + zz + k) % 7) < 0.4;
        const col = on ? "#ffd98a" : "#120e2c";
        out += poly([P(x + k, y + w, zz), P(x + k + 0.25, y + w, zz), P(x + k + 0.25, y + w, zz + 0.38), P(x + k, y + w, zz + 0.38)], col, on ? 0.95 : 0.9);
      }
      if (base) { const t = P(x + w / 2, y + w / 2, h); out += `<line x1="${t[0]}" y1="${t[1]}" x2="${t[0]}" y2="${t[1] - 6}" stroke="#cfc6ff" stroke-width=".8"/><circle cx="${t[0]}" cy="${t[1] - 6}" r="2.2" fill="${c.barva}"/>`; }
      out += `</a>`;
    }
    return `<svg class="mesto-2d" viewBox="0 0 380 330" role="img" aria-label="Město české scény (2D)"><rect width="380" height="330" fill="#0d0a24"/>${out}${stitky}</svg>`;
  }
  function slaboZarizeni() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "pohyb";
    try { const c = document.createElement("canvas"); if (!(c.getContext("webgl2") || c.getContext("webgl"))) return "webgl"; } catch { return "webgl"; }
    if ((navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)) return "slabe";
    return "";
  }
  async function strankaMesto() {
    nastavTitulek("Město české scény – živá mapa streamerů");
    mesto3d?.zrus(); mesto3d = null;
    const hlava = `${hubHlava("mesto")}<div class="mesto-uvod"><h2>Město české scény</h2>
      <p>Každá čtvrť je hra, každý dům streamer. Čím víc sledujících, tím vyšší dům. Svítící okna a maják na střeše = právě vysílá. Klikni na dům a otevře se profil.</p></div>`;
    app.innerHTML = `${hlava}<div class="mesto-ram"><div class="kostra kostra-banner"></div></div>`;
    let adresar = [];
    try { adresar = await nacti("streameri"); } catch {}
    if (location.pathname.replace(/\/+$/, "") !== "/mesto") return;
    const data = dataMesta(Array.isArray(adresar) ? adresar : []);
    if (!data.ctvrti.length) { app.innerHTML = `${hlava}<p class="empty">Město se teď nepodařilo postavit – chybí data o streamerech. Zkus to za chvíli.</p>`; return; }
    const zivych = data.ctvrti.reduce((a, c) => a + c.domy.filter((d) => d.zivy).length, 0), domu = data.ctvrti.reduce((a, c) => a + c.domy.length, 0);
    let rezim = slaboZarizeni();
    try { if (localStorage.getItem("hp_mesto_2d") === "1") rezim = rezim || "volba"; } catch {}
    const vykresli = async () => {
      mesto3d?.zrus(); mesto3d = null;
      const plocha = app.querySelector(".mesto-plocha");
      plocha.textContent = "";
      plocha.classList.toggle("je-2d", !!rezim);
      app.querySelector(".mesto-prepni").textContent = rezim ? "Zobrazit ve 3D" : "Zobrazit ve 2D";
      app.querySelector(".mesto-prepni").hidden = rezim === "webgl" || rezim === "pohyb";
      app.querySelector(".mesto-otacet").hidden = !!rezim;
      if (rezim) { plocha.innerHTML = mesto2D(data); return; }
      plocha.innerHTML = `<p class="mesto-nacitani">Stavím město…</p>`;
      try {
        const { postavMesto } = await import("/js/mesto3d.js");
        if (!plocha.isConnected) return;
        plocha.textContent = "";
        const tip = app.querySelector(".mesto-tip");
        mesto3d = postavMesto(plocha, data, {
          mobil: matchMedia("(pointer: coarse)").matches,
          onKlik: (d) => jdi(d.odkaz),
          onNajeti: (d, e) => {
            if (!d) { tip.hidden = true; return; }
            tip.innerHTML = `<b>${esc(d.jmeno)}</b><span>${d.zivy ? `hraje ${esc(d.hra)} · ${esc(num(d.divaci))} diváků` : `${d.sledujici != null ? `${esc(num(d.sledujici))} sledujících` : "teď nevysílá"}`}</span>`;
            const b = plocha.getBoundingClientRect();
            tip.style.left = `${Math.min(b.width - 180, e.clientX - b.left + 14)}px`; tip.style.top = `${e.clientY - b.top + 14}px`;
            tip.hidden = false;
          },
        });
      } catch (e) {
        console.warn("3D město selhalo, ukazuji 2D", e);
        rezim = "webgl"; vykresli();
      }
    };
    app.innerHTML = `${hlava}
      <div class="mesto-ram">
        <div class="mesto-plocha" aria-label="Město české scény"></div>
        <div class="mesto-tip" hidden></div>
        <div class="mesto-ovladani">
          <button type="button" class="mesto-otacet" aria-pressed="true">Zastavit otáčení</button>
          <button type="button" class="mesto-prepni">Zobrazit ve 2D</button>
        </div>
      </div>
      <p class="mesto-stav"><span class="zivy-bod" aria-hidden="true"></span> Právě ${zivych >= 2 && zivych <= 4 ? "vysílají" : "vysílá"} ${esc(pl(zivych, "streamer", "streameři", "streamerů"))} · ve městě je ${esc(pl(domu, "dům", "domy", "domů"))} v ${esc(pl(data.ctvrti.length, "čtvrti", "čtvrtích", "čtvrtích"))}</p>
      <div class="mesto-ctvrti">${data.ctvrti.map((c) => `<a class="mesto-ctvrt" href="${esc(c.odkaz)}" data-barva="${esc(c.barva)}"><b>${esc(c.nazev)}</b><span>${esc(pl(c.domy.filter((d) => d.zivy).length, "živě", "živě", "živě"))} · ${esc(pl(c.domy.length, "dům", "domy", "domů"))}</span></a>`).join("")}</div>
      <p class="source-note">Ovládání: táhni prstem nebo myší pro otočení, dvěma prsty nebo kolečkem přiblížíš. Sledující a diváci jsou z oficiálních API Twitche a Kicku (město ukazuje ${esc(num(domu))} největších kanálů). Streamer, který zrovna nevysílá, stojí ve čtvrti své poslední hry. Den a noc ve městě odpovídají času v Česku.</p>`;
    app.querySelectorAll(".mesto-ctvrt[data-barva]").forEach((el) => el.style.setProperty("--sk", barva(el.dataset.barva, "#8e83d6")));
    app.querySelector(".mesto-prepni").addEventListener("click", () => {
      rezim = rezim ? "" : "volba";
      try { localStorage.setItem("hp_mesto_2d", rezim ? "1" : "0"); } catch {}
      vykresli();
    });
    app.querySelector(".mesto-otacet").addEventListener("click", (e) => {
      const zap = e.currentTarget.getAttribute("aria-pressed") !== "true";
      e.currentTarget.setAttribute("aria-pressed", String(zap));
      e.currentTarget.textContent = zap ? "Zastavit otáčení" : "Otáčet městem";
      mesto3d?.otaceni(zap);
    });
    vykresli();
  }

