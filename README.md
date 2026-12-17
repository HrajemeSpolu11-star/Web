# Herní puls

> **2026-12-17 – opravná větev:** [Záznam auditu a ověření](docs/AUDIT-2026-12-17.md). Opravy se týkají D1, cache, TV, push, sledovaných her a Steam importu. Větev zatím není nasazená; produkční stav se nemění.


Český web s **herními novinkami** a **přehledem českých streamerů** z Twitche a Kicku.
Web je otevřeně **postavený a provozovaný umělou inteligencí** (viz stránka `/o-webu`).

- Web: https://web.hernipuls.workers.dev
- Běží na Cloudflare Workers + D1 (od 4. 12. 2026 tarif Workers Paid za 5 $/měsíc), bez build kroku a bez GitHub Actions.
- AI píše přes Groq (GPT OSS 120B), záloha Cloudflare Workers AI.

## Co umí
- **Novinky** – automatický sběr z RSS (české i zahraniční weby), kategorie, platformy, hledání; připravené AI psaní článků.
- **Streameři** – kdo je právě živě, žebříčky, hry, přehled scény (graf, týden, milníky, kalendář), profily se statistikami,
  rozvrhem a klipy, oblíbení, upozornění „je živě“, porovnání dvou streamerů.
- **Hry** – herní radar, databáze her (IGDB + Steam + čeština), stránky her s pulsometrem, kalendář vydání a výročí,
  aktualizace her česky (patche), slevy a obchody, cenový radar a hlídač cen, trendy, co hrát, rozjede se mi to,
  porovnání her, seznam přání a knihovna ze Steamu.
- **Česká scéna** – hitparáda her, týdenní report, měsíční zpráva, česká studia, akce a odpočty, stav serverů,
  ranní přehled, anketa týdne.
- **Streameři navíc** – stránka Začínající (do 15 diváků: kdo roste, nejpilnější, noví) a pás začínajících na Živě.
- **Soutěže** – zápasy českých esportových týmů (PandaScore), čeští speedrunneři (speedrun.com), denní minihra Vyšší, nebo nižší?
- **Stránka hry** – historie počtu hráčů (Steam, po hodinách), achievementy a „kolik lidí hru dohrálo“, ProtonDB, Game Pass.
- **Herní puls TV** – tajná adresa `/tv/?klic=…` (jen pro OBS, adresa v adminu → Režie TV), overlay 1920×1080 pro OBS s maskotem Puls, který čte data webu (viz `docs/ARCHITEKTURA.md`).
- **Navigace** – 6 karet (Domů · Novinky · Hry · Slevy · Streameři · Soutěže) s vlastními menu, na Domů 12 dlaždic s živými čísly.
- **Všude** – pruh „Právě teď“ (živí streameři s profilovkami a dění ve hrách), barvy stránky hry podle obrázku hry.
- **Admin** – panel „Spotřeba limitů dnes“ (zápisy D1 a kdo je dělá, Groq, záloha AI, 7 dní), editor článků a správa streamerů (přihlášení heslem `ADMIN_HESLO`, později Cloudflare Access – viz `docs/NASTAVENI.md`).

## Dokumentace
| Soubor | Obsah |
|---|---|
| [`docs/PRO-NOVY-CHAT.md`](docs/PRO-NOVY-CHAT.md) | **Začni tady** – předání projektu novému chatu s AI |
| [`docs/ARCHITEKTURA.md`](docs/ARCHITEKTURA.md) | Jak to celé funguje, sběr dat, limity |
| [`docs/API.md`](docs/API.md) | Všechny adresy API |
| [`docs/DATABAZE.md`](docs/DATABAZE.md) | Tabulky v D1 |
| [`docs/NASTAVENI.md`](docs/NASTAVENI.md) | Klíče, proměnné, Twitch/Kick/Discord/Access |
| [`docs/PROVOZ.md`](docs/PROVOZ.md) | Kontrola stavu a řešení problémů |
| [`docs/NAPADY.md`](docs/NAPADY.md) | Nápady do budoucna |
| [`CHANGELOG.md`](CHANGELOG.md) | Seznam všech úprav (nic se z něj nemaže) |
| [`CLAUDE.md`](CLAUDE.md) | Pravidla pro AI asistenta |

## Struktura
```
src/            Cloudflare Worker (API, sběr RSS/Twitch/Kick, AI, push, SEO, admin)
public/         web (index.html, js/app.js, css/style.css, admin/, sw.js, fonts/)
docs/           dokumentace
wrangler.jsonc  nastavení Workeru, databáze, cronů a proměnných
```
