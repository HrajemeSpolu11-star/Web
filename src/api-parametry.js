// Jeden zdroj normalizace pro API i cache (audit 2026-12-17).
const POVOLENE = ["limit", "platforma", "q", "jazyk", "razeni", "hra", "tyden", "filtr", "ids", "den", "s", "cz", "cena", "zanr", "pred", "steam", "n", "mesic", "rezim", "tema", "od", "do", "hodnoceni", "dotaz", "druh"];
export function kanonickeParametry(params) {
  const pary = [];
  for (const k of POVOLENE) {
    let v = params.get(k);
    if (v == null) continue;
    if (k === "q" || k === "dotaz") v = v.trim().toLowerCase().replace(/\s+/g, " ");
    const max = k === "ids" || k === "s" ? 4100 : 200;
    if (v.length > max) return null;
    pary.push([k, v]);
  }
  return pary;
}
