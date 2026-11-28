// Živé herní přenosy na YouTube (YouTube Data API v3, zdarma s klíčem). Secret YOUTUBE_KEY ve Workeru; bez něj se nic nevolá.
// Denní kvóta zdarma: 10 000 jednotek. Hledání = 100 jednotek, detail videí = 1 jednotka.
//  • Česko teď (kategorie Gaming, region CZ, jazyk cs): sdílená mezipaměť 20 min → 72 × 101 ≈ 7 300 jednotek/den.
//  • Nonstop 24/7 herní kanály (hledání „24/7“ v kategorii Gaming): mezipaměť 3 h → 8 × 101 ≈ 800 jednotek/den.
// Celkem ≈ 8 100 z 10 000. Počty diváků jsou z YouTube (liveStreamingDetails.concurrentViewers), nic se nedopočítává.
import { zMezipameti } from "./mezipamet.js";

const API = "https://www.googleapis.com/youtube/v3";
const txt = (s, max = 140) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const https = (u) => /^https:\/\//.test(String(u || "")) ? String(u) : "";

async function yt(env, cesta) {
  const r = await fetch(`${API}${cesta}&key=${encodeURIComponent(env.YOUTUBE_KEY)}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} youtube`);
  return r.json();
}

async function hledej(env, parametry, max) {
  const s = await yt(env, `/search?part=snippet&eventType=live&type=video&videoCategoryId=20&maxResults=${max}&${parametry}`);
  const ids = (s.items || []).map((i) => i.id?.videoId).filter((id) => /^[A-Za-z0-9_-]{11}$/.test(String(id || "")));
  if (!ids.length) return [];
  const v = await yt(env, `/videos?part=liveStreamingDetails,snippet&id=${ids.join(",")}`);
  return (v.items || []).filter((x) => x.snippet?.liveBroadcastContent === "live").map((x) => ({
    id: x.id, titulek: txt(x.snippet.title), kanal: txt(x.snippet.channelTitle, 60), kanal_id: /^UC[A-Za-z0-9_-]{22}$/.test(x.snippet.channelId || "") ? x.snippet.channelId : null,
    nahled: https(x.snippet.thumbnails?.medium?.url || x.snippet.thumbnails?.high?.url), divaci: Number(x.liveStreamingDetails?.concurrentViewers) || 0,
    od: x.liveStreamingDetails?.actualStartTime || null,
  })).sort((a, b) => b.divaci - a.divaci);
}

// YouTube region CZ a jazyk cs jen „preferuje“ – vrací i Indii, Brazílii, Japonsko… Česky/slovensky mluvící přenos poznáme
// podle znaků s diakritikou (ě š č ř ž ů ť ď ň ľ ĺ ŕ) nebo běžných slov a značek (CZ, SK, hraju, hrajeme…).
const CZ_SK = /[ěščřžůťďňľĺŕ]|\b(cz|sk|cz\/sk|sk\/cz|česky|cesky|slovensky|hraju|hrajem|hrajeme|dneska|jdeme|pojďme|poďme|s vámi|s vami|pokec|stream s|nový|nová|dnes)\b/i;
// Nonstop „burzy“ a bot kanály (Roblox stock alerts, predikce…) nejsou herní televize.
const SPAM = /\bstock\b|predictions?|alerts?|tracker|restock|giveaway bot/i;

export async function apiYoutubeZive(env) {
  if (!env.YOUTUBE_KEY) return { bez_klice: true, cesko: [], nonstop: [] };
  const [cesko, nonstop] = await Promise.all([
    zMezipameti(env.DB, "yt_zive_cz2", 20 * 60e3, async () => (await hledej(env, "regionCode=CZ&relevanceLanguage=cs&order=viewCount", 50))
      .filter((x) => CZ_SK.test(`${x.titulek} ${x.kanal}`))).catch(() => []),
    // Nonstop = vysílá déle než 24 h bez přestávky (nebo to má v názvu) – pozná se podle začátku vysílání.
    zMezipameti(env.DB, "yt_zive_247b", 3 * 3600e3, async () => (await hledej(env, "q=%2224%2F7%22&order=viewCount", 50))
      .filter((x) => !SPAM.test(x.titulek) && (/24\s*\/\s*7|nonstop|24h/i.test(x.titulek) || (x.od && Date.now() - Date.parse(x.od) > 24 * 3600e3)))).catch(() => []),
  ]);
  return { cesko: cesko.slice(0, 12), nonstop: nonstop.slice(0, 12) };
}
