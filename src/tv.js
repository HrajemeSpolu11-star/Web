// Režie Herní puls TV (2026-12-05): Michal z adminu řídí, co overlay v OBS ukazuje.
// Stav je JEDEN řádek nastaveni.tv_rezie (JSON). Zapisuje se jen při kliknutí v adminu; overlay ho každých ~15 s jen čte.
// Overlay nemůže nic měnit – GET /api/tv je veřejný a jen pro čtení, změny jdou přes /api/admin/tv (heslo).

const KLIC = "tv_rezie";
const VYCHOZI = { pauza: false, dalsi: 0, vypnute: [], skryte: [], schvalovani: false, schvalene: [], rekni: null, pruh: "", pripnout: null, zmeneno: 0 };
const txt = (s, max) => String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const seznam = (a, max, delka = 140) => [...new Set((Array.isArray(a) ? a : []).map((x) => txt(x, delka)).filter(Boolean))].slice(0, max);

export async function nactiRezii(db) {
  try {
    const r = await db.prepare("SELECT hodnota FROM nastaveni WHERE klic = ?").bind(KLIC).first();
    return { ...VYCHOZI, ...(r ? JSON.parse(r.hodnota) : {}) };
  } catch { return { ...VYCHOZI }; }
}

// Veřejné čtení pro overlay.
export async function apiTv(env) {
  return nactiRezii(env.DB);
}

// Admin: jedna akce na požadavek. Vrací nový stav.
export async function adminTv(env, b) {
  const db = env.DB;
  const s = await nactiRezii(db);
  const a = String(b?.akce || "");
  const klic = txt(b?.klic, 140);
  if (a === "pauza") s.pauza = !!b.zapnout;
  else if (a === "dalsi") s.dalsi = (Number(s.dalsi) || 0) + 1;
  else if (a === "blok") s.vypnute = b.zapnout ? s.vypnute.filter((x) => x !== klic) : seznam([...s.vypnute, klic], 40);
  else if (a === "skryt") s.skryte = b.zapnout ? seznam([klic, ...s.skryte], 300) : s.skryte.filter((x) => x !== klic);
  else if (a === "schvalit") s.schvalene = b.zapnout ? seznam([klic, ...s.schvalene], 300) : s.schvalene.filter((x) => x !== klic);
  else if (a === "schvalovani") s.schvalovani = !!b.zapnout;
  else if (a === "rekni") { const t = txt(b.text, 300); s.rekni = t ? { id: Date.now(), text: t } : null; }
  else if (a === "pruh") s.pruh = txt(b.text, 200);
  else if (a === "pripnout") { const n = txt(b.nadpis, 90), t = txt(b.text, 200); s.pripnout = n ? { nadpis: n, text: t } : null; }
  else if (a === "vychozi") Object.assign(s, VYCHOZI, { dalsi: s.dalsi });
  else return { chyba: "Neznámá akce" };
  s.zmeneno = Date.now();
  await db.prepare(`INSERT INTO nastaveni (klic, hodnota, plati_do) VALUES (?, ?, NULL)
    ON CONFLICT(klic) DO UPDATE SET hodnota = excluded.hodnota`).bind(KLIC, JSON.stringify(s)).run();
  return s;
}
