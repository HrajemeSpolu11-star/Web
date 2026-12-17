// Samostatná dávková synchronizace; závislosti předává app.js (lze testovat bez DOM).
export async function synchronizujDavku({ l, sub, otisk, storage, aktualni, zapnuto, fetcher, now = Date.now }) {
    const st = JSON.parse(storage.getItem("hp_sled_sync_v2") || "null");
  const hotove = new Set(st?.otisk === otisk && now() - st.cas < 864e5 && Array.isArray(st.hotove) ? st.hotove.filter(slug => l.some(h => h.slug === slug)) : []);
  let retry = false, pocet = 0;
  const uloz = () => storage.setItem("hp_sled_sync_v2", JSON.stringify({ otisk, cas: st?.otisk === otisk && now() - st.cas < 864e5 ? st.cas : now(), hotove: [...hotove] }));
  for (const h of l.slice(0, 100)) {
    if (hotove.has(h.slug) || !aktualni().some(x => x.slug === h.slug)) continue;
    if (!zapnuto()) return false;
    if (pocet++ >= 10) { retry = true; break; }
    const r = await fetcher("/api/push/sledovat", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint, slug: h.slug, nazev: h.nazev, steam_id: h.steam_id }) });
    if (!r.ok) { retry = r.status === 429 || r.status >= 500; break; }
    hotove.add(h.slug); uloz();
  }
  return retry;
}
