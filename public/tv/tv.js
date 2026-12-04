// Herní puls TV – overlay pro OBS (2026-12-04). Jen čte veřejná data webu (/api/...), nic nezapisuje.
// Bloky se střídají: zprávy dne → zdarma → slevy → vychází → aktualizace → esport. Pulsík u každé karty „mluví“ (bublina).
// Text z API se vkládá jen přes textContent (žádné innerHTML), obrázky jen https.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const https = (u) => (/^https:\/\//.test(String(u || "")) ? String(u) : "");
  const params = new URLSearchParams(location.search);
  if (params.get("pruhledne") === "1") document.body.classList.add("pruhledne");
  const KARTA_MS = Math.max(6, Math.min(30, Number(params.get("karta")) || 12)) * 1000;

  // Plátno 1920×1080 se zmenší/zvětší na velikost okna (OBS i prohlížeč).
  const platno = $("platno");
  const meritko = () => { const s = Math.min(innerWidth / 1920, innerHeight / 1080); platno.style.transform = `scale(${s})`; };
  addEventListener("resize", meritko); meritko();

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const obr = (url, cls) => { const u = https(url); if (!u) return el("div", cls ? `${cls} fk-bez` : "bez", ""); const i = el("img", cls); i.src = u; i.alt = ""; i.referrerPolicy = "no-referrer"; i.addEventListener("error", () => i.remove(), { once: true }); return i; };
  const kc = (n) => `${Math.round(Number(n) || 0).toLocaleString("cs-CZ")} Kč`;
  const pl = (n, a, b, c) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;
  const zbyva = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ""; const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24; return d ? `ještě ${d} d ${h} h` : `ještě ${h} h`; };
  const dny = (iso) => { const d = Math.round((Date.parse(iso) - Date.now()) / 864e5); return d <= 0 ? "dnes" : d === 1 ? "zítra" : `za ${pl(d, "den", "dny", "dní")}`; };
  const casCz = (iso) => new Date(iso).toLocaleString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const api = async (cesta) => { try { const r = await fetch(`/api/${cesta}`); return r.ok ? r.json() : null; } catch { return null; } };

  // ---------- Data → bloky karet ----------
  async function sestavBloky() {
    const [ranni, katalog, vydani, akt, esport, clanky] = await Promise.all([api("ranni"), api("katalog"), api("vydani?limit=12"), api("aktualizace"), api("esport"), api("clanky")]);
    const bloky = [];
    const zpravy = (ranni?.body || []).slice(0, 5).map((b, i, a) => ({ stitek: `Zpráva ${i + 1} z ${a.length} · sestavila AI`, druh: "ai", nadpis: b.nadpis, text: b.text,
      meta: [b.zdroj && `Zdroj: ${b.zdroj}`], rec: `${b.nadpis}. ${b.text}`, fronta: { nazev: b.nadpis, info: b.zdroj || "" } }));
    if (zpravy.length) bloky.push({ nazev: "Zprávy dne", uvod: "Dobrý den, tady Pulsík. Tohle jsou herní zprávy dne.", karty: zpravy });
    const zdarma = [...(katalog?.epic_zdarma || []), ...(katalog?.steam_zdarma || [])].slice(0, 5).map((h) => ({ stitek: "Zdarma teď", druh: "zdarma", nadpis: h.nazev,
      obrazek: h.obrazek, velke: "Zdarma", meta: [h.obchod === "steam" ? "Steam" : "Epic Games Store", h.do && zbyva(h.do)], rec: `${h.nazev} je teď zdarma${h.do ? `, ${zbyva(h.do)}` : ""}.`,
      nalada: "radost", fronta: { nazev: h.nazev, info: "zdarma", obrazek: h.obrazek, druh: "zdarma" } }));
    if (zdarma.length) bloky.push({ nazev: "Hry zdarma", uvod: "A teď to nejlepší: hry, které si můžete vzít úplně zadarmo.", karty: zdarma });
    const slevy = (katalog?.steam_slevy || []).filter((h) => h.sleva >= 50).slice(0, 5).map((h) => ({ stitek: `Sleva −${h.sleva} %`, druh: "sleva", nadpis: h.nazev, obrazek: h.obrazek,
      velke: kc(h.cena), puvodni: h.puvodni ? kc(h.puvodni) : "", meta: ["Steam", h.cestina?.rozhrani && "CZ texty"], rec: `${h.nazev} je ve slevě ${h.sleva} procent, teď za ${kc(h.cena)}.`,
      nalada: "radost", fronta: { nazev: h.nazev, info: `−${h.sleva} % · ${kc(h.cena)}`, obrazek: h.obrazek, druh: "sleva" } }));
    if (slevy.length) bloky.push({ nazev: "Největší slevy", uvod: "Mrkneme na největší slevy na Steamu.", karty: slevy });
    const brzy = (vydani?.hry || []).filter((h) => h.presne && Date.parse(h.datum) > Date.now() - 864e5).slice(0, 5).map((h) => ({ stitek: "Brzy vyjde", druh: "ai", nadpis: h.nazev,
      obrazek: h.obrazek, velke: dny(h.datum), meta: [new Date(h.datum).toLocaleDateString("cs-CZ"), ...(h.platformy || []).slice(0, 3), h.cestina > 0 && (h.cestina === 2 ? "CZ dabing" : "CZ texty")],
      rec: `${h.nazev} vychází ${dny(h.datum)}.`, fronta: { nazev: h.nazev, info: dny(h.datum), obrazek: h.obrazek } }));
    if (brzy.length) bloky.push({ nazev: "Brzy vyjde", uvod: "Na co se můžete brzy těšit?", karty: brzy });
    const patche = (akt?.polozky || []).filter((p) => p.stav === "hotovo" && p.shrnuti).slice(0, 4).map((p) => ({ stitek: "Aktualizace · shrnula AI", druh: "ai", nadpis: `${p.hra}: ${p.nadpis}`,
      obrazek: p.obrazek, text: p.shrnuti, meta: ["Podle oficiálního oznámení na Steamu"], rec: `${p.hra}. ${p.shrnuti}`, fronta: { nazev: p.hra, info: "nová aktualizace", obrazek: p.obrazek } }));
    if (patche.length) bloky.push({ nazev: "Co přinesly aktualizace", uvod: "Co nového přinesly aktualizace her?", karty: patche });
    const zapasy = [...(esport?.zive || []), ...(esport?.pristi || []), ...(esport?.vysledky || []).slice(0, 3)].slice(0, 4).map((z) => {
      const t = z.tymy || [], jm = `${t[0]?.nazev || "?"} vs. ${t[1]?.nazev || "?"}`;
      const skore = z.stav === "not_started" ? "" : `${t[0]?.skore ?? "–"} : ${t[1]?.skore ?? "–"}`;
      return { stitek: z.stav === "running" ? "Esport · právě se hraje" : z.stav === "finished" ? "Esport · výsledek" : "Esport · příští zápas", druh: "ai", nadpis: jm,
        obrazek: t.find((x) => x.nas)?.logo, velke: skore || (z.zacatek ? casCz(z.zacatek) : ""), meta: [z.hra, z.liga], rec: `${z.hra}: ${jm}${skore ? `, skóre ${skore}` : ""}.`,
        fronta: { nazev: jm, info: skore || (z.zacatek ? casCz(z.zacatek) : z.hra), obrazek: t.find((x) => x.nas)?.logo } };
    });
    if (zapasy.length) bloky.push({ nazev: "České týmy v esportu", uvod: "Jak si vedou české a slovenské týmy?", karty: zapasy });
    const titulky = (Array.isArray(clanky) ? clanky : clanky?.clanky || []).slice(0, 14).map((c) => c.nadpis).filter(Boolean);
    return { bloky, titulky };
  }

  // ---------- Pulsík ----------
  const pulsik = $("pulsik"), bublina = $("bublina-text");
  let psani = null;
  function rekni(text, nalada = "") {
    pulsik.classList.remove("radost", "premysli", "ukazuje");
    if (nalada) pulsik.classList.add(nalada);
    pulsik.classList.add("mluvi");
    clearInterval(psani);
    const cele = String(text || ""); let i = 0;
    bublina.textContent = "";
    psani = setInterval(() => {
      i = Math.min(cele.length, i + 2); bublina.textContent = cele.slice(0, i);
      if (i >= cele.length) { clearInterval(psani); setTimeout(() => pulsik.classList.remove("mluvi"), 600); }
    }, 38);
  }

  // ---------- Vykreslení ----------
  const hlavni = $("hlavni"), fronta = $("fronta");
  function kartaEl(k) {
    if (k.uvodni) {
      const u = el("article", "karta sklo uvodni");
      u.append(el("span", "uvodni-cislo", k.cislo), el("h2", "", k.nadpis), el("p", "", k.text));
      return u;
    }
    const c = el("article", "karta sklo");
    const o = el("div", "karta-obr");
    if (https(k.obrazek)) o.append(obr(k.obrazek)); else o.append(el("div", "bez", (k.nadpis || "?").trim()[0] || "?"));
    o.append(el("span", `karta-stitek ${k.druh || ""}`, k.stitek));
    const t = el("div", "karta-t");
    t.append(el("h2", "", k.nadpis));
    if (k.velke) { const v = el("div", "velke"); if (k.puvodni) v.append(el("s", "", k.puvodni)); v.append(document.createTextNode(k.velke)); t.append(v); }
    if (k.text) t.append(el("p", "", k.text));
    const m = el("div", "karta-meta");
    for (const x of (k.meta || []).filter(Boolean)) m.append(el("span", /^CZ /.test(x) ? "cip cz" : "cip", x));
    t.append(m); c.append(o, t);
    return c;
  }
  function vykresliFrontu(karty, od) {
    fronta.replaceChildren(...karty.slice(od + 1, od + 6).map((k, i) => {
      const f = k.fronta || { nazev: k.nadpis };
      const d = el("div", `fk sklo ${f.druh || ""}${i > 2 ? " dalsi" : ""}`);
      d.append(obr(f.obrazek, "fk-obr"));
      const t = el("div", ""); t.append(el("b", "", f.nazev), el("span", "", f.info || "")); d.append(t);
      return d;
    }));
  }
  function ukazKartu(k) {
    const stara = hlavni.firstElementChild;
    if (stara) { stara.classList.add("odjezd"); setTimeout(() => stara.remove(), 600); }
    hlavni.append(kartaEl(k));
  }
  function bodyBloku(n, ted) {
    $("body").replaceChildren(...Array.from({ length: n }, (_, i) => { const b = el("i", i < ted ? "hotovo" : i === ted ? "ted" : ""); return b; }));
  }

  // ---------- Smyčka ----------
  const cekej = (ms) => new Promise((r) => setTimeout(r, ms));
  async function smycka() {
    for (;;) {
      const { bloky, titulky } = await sestavBloky();
      if (titulky.length) {
        const pas = $("lista"); pas.replaceChildren(...[...titulky, ...titulky].map((t) => el("span", "", t)));
        pas.style.setProperty("--pas", `${Math.max(40, titulky.length * 9)}s`);
      }
      if (!bloky.length) { $("blok-nazev").textContent = "Data se načítají…"; rekni("Chvilku strpení, sbírám data z webu…", "premysli"); await cekej(30000); continue; }
      for (const [bi, b] of bloky.entries()) {
        $("blok-nazev").textContent = b.nazev;
        bodyBloku(bloky.length, bi);
        document.querySelector(".body i.ted")?.style.setProperty("--delka", `${(b.karty.length * KARTA_MS + 3500) / 1000}s`);
        ukazKartu({ uvodni: true, cislo: `${bi + 1} / ${bloky.length}`, nadpis: b.nazev, text: pl(b.karty.length, "položka", "položky", "položek") });
        vykresliFrontu(b.karty, -1);
        rekni(b.uvod, "premysli");
        await cekej(4000);
        for (const [ki, k] of b.karty.entries()) {
          ukazKartu(k); vykresliFrontu(b.karty.concat(bloky[(bi + 1) % bloky.length].karty), ki);
          rekni(k.rec, k.nalada || "ukazuje");
          await cekej(KARTA_MS);
        }
      }
    }
  }

  // Hodiny a adresa webu
  const hodiny = () => { $("cas").textContent = new Date().toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }); };
  hodiny(); setInterval(hodiny, 10000);
  document.querySelector(".adresa").textContent = location.host.replace(/^www\./, "");
  smycka();
})();
