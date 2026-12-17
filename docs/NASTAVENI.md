# Nastavení a klíče

## Kde co je
- **Veřejné nastavení** – `wrangler.jsonc` → `vars` (mění se commitem): `PUBLIKOVAT`, `CLANKU_DENNE`, `HODINY`,
  `GROQ_MODEL`, `CF_MODEL`, `TWITCH_CLIENT_ID`, `KICK_CLIENT_ID`, `SITE_URL`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`,
  od 4. 12. 2026 i `D1_DENNI_LIMIT` (denní rozpočet zápisů D1: 1500000 na Workers Paid, 100000 na Free) a `CF_AI_DENNE`
  (strop volání zálohy Workers AI denně, 40). Volitelně `GROQ_TPM` (limit tokenů za minutu u Groq, výchozí 8000).
- `compatibility_flags: ["nodejs_als"]` – AsyncLocalStorage pro rozpis zápisů D1 podle úloh (`src/mereni.js`).
- **Tajné klíče** – Cloudflare → Workers & Pages → **web** → Settings → **Runtime variables and secrets** → Add variable → typ **Secret**.
  ⚠️ Ne do sekce *Build → Variables and secrets* (ty Worker nevidí).
  ⚠️ Stejný název nesmí být zároveň ve `vars` i jako Secret (nasazení by selhalo).

| Secret | K čemu | Stav |
|---|---|---|
| `TWITCH_CLIENT_SECRET` | Twitch API | nastaveno |
| `KICK_CLIENT_SECRET` | Kick API | nastaveno |
| `GROQ_API_KEY` | AI psaní (Groq, GPT OSS 120B) – hlavní AI | nastaveno (4. 12. 2026) |
| `DISCORD_WEBHOOK_URL` | Oznámení nových článků na Discord | nenastaveno (nepovinné) |
| `ADMIN_EMAIL` | Dodatečná kontrola e-mailu v adminu | nepovinné |
| `ADMIN_HESLO` | Přihlášení do adminu heslem, dokud není Cloudflare Access (aspoň 16 znaků) | nastaveno (3. 12. 2026) |
| `STEAM_API_KEY` | Knihovna her ve wishlistu + **názvy a popisy achievementů** na stránce hry (od 4. 12. 2026; bez něj jen počet a rozložení) | ✅ nastaveno 4. 12. |
| `PANDASCORE_TOKEN` | **Esport** – zápasy českých a slovenských týmů (`/esport`, od 4. 12. 2026); bez něj se sekce nenačítá | ✅ nastaveno 4. 12. |
| `AZURE_SPEECH_KEY` | Hlas maskota Puls v Herní puls TV (Azure AI Speech, tarif Free F0). Oblast je `AZURE_SPEECH_REGION` ve `wrangler.jsonc` (westeurope) | čeká na Michala |
| `ANKETA_SUL` | Tajná sůl pro otisk IP v anketě | nepovinné – bez něj se sůl vygeneruje sama a uloží do D1 |

## Twitch aplikace
dev.twitch.tv/console → Aplikace „Herniplus“ → Client ID ve `wrangler.jsonc`, nové heslo = `TWITCH_CLIENT_SECRET`.
Redirect URL: `https://web.hernipuls.workers.dev` (nepoužívá se, přihlašuje se přes client credentials).

## Kick aplikace
https://kick.com/settings/developer → Client ID ve `wrangler.jsonc`, Client Secret = `KICK_CLIENT_SECRET`.

## Discord oznámení
Server → Nastavení kanálu → Integrace → Webhooky → Nový webhook → zkopírovat adresu → Secret `DISCORD_WEBHOOK_URL`.

## Admin heslem (funguje hned, bez domény – od 29. 11. 2026)
1. Vymysli dlouhé heslo (aspoň 16 znaků, nejlépe náhodné ze správce hesel).
2. Cloudflare → Workers & Pages → `web` → **Settings** → **Variables and Secrets** → **Add** → Type **Secret**,
   Name `ADMIN_HESLO`, Value = heslo → **Deploy**. (Pozor: ne do sekce Build.)
3. Otevři `/admin` → prohlížeč ukáže okno: jméno **admin**, heslo = tvoje heslo.
- Špatná hesla: po 20 pokusech za minutu z jedné IP web odpovídá „zkus to za minutu“.
- Až bude nastavený Cloudflare Access (níže), heslo se přestane používat.

## Admin přes Cloudflare Access (až bude vlastní doména)
1. Doména převedená na Cloudflare, Worker na ní (Settings → Domains & Routes → Custom domain).
2. Zero Trust → Access → Applications → Self-hosted: cesty `/admin*` a `/api/admin/*`, politika „Allow“ jen pro tvůj e-mail.
3. Z aplikace zkopírovat **Application Audience (AUD) tag** → `ACCESS_AUD`, týmovou doménu (`něco.cloudflareaccess.com`) → `ACCESS_TEAM_DOMAIN` ve `wrangler.jsonc`.
4. `SITE_URL` přepsat na novou doménu.

## Přejmenování webu
Název je v `public/js/config.js` (`nazev`), v `src/seo.js` (`NAZEV`), v `public/index.html`, `o-webu.html`, `soukromi.html` a admin.


## Groq (AI psaní) – od 4. 12. 2026
1. console.groq.com → **Create API Key** → zkopírovat (ukáže se jen jednou).
2. Cloudflare → Workers & Pages → `web` → **Settings** → **Variables and Secrets** → **+ Add** → **Secret**, název `GROQ_API_KEY` → **Deploy**.
3. Admin nahoře ukáže „AI: Groq“; u článku model `groq:openai/gpt-oss-120b`.
- Free limity Groq (gpt-oss-120b): 30 požadavků/min, 1 000/den, 8 000 tokenů/min, 200 000 tokenů/den. Spotřeba: admin → „Spotřeba limitů dnes“.

## Tarif Cloudflare a útrata – od 4. 12. 2026 Workers Paid (5 $/měsíc)
- D1: 50 mil. zapsaných řádků/měsíc v ceně (pak 1 $/milion) → `D1_DENNI_LIMIT` 1 500 000 drží měsíc v ceně.
- Workers AI: i na Paid jen 10 000 neuronů/den zdarma, nad to 0,011 $/1 000 neuronů → web volá zálohu nejvýš `CF_AI_DENNE`× denně.
- **Spend limit** (Billing → Spend Management): nastaven pro Workers 1 $ – hlídá jen požadavky a CPU Workerů (ne D1, ne Workers AI).
  Durable Objects „No limit set“ nevadí – web je nepoužívá.
- Doporučeno: **Budget alert** (Billing → Billable Usage → Create budget alert) – e-mail při útratě nad částku, nic nevypíná.
- Návrat na Free: `D1_DENNI_LIMIT` = 100000 (pak platí 50 podrequestů, 10 ms CPU, 5 Cronů, sběr streamerů se sám vrátí k úspornému rytmu).

## Konektor Cloudflare v Claude (od 4. 12. 2026)
Michal připojil „Cloudflare Developer Platform“ – AI vidí Workery a může číst D1 (`herni-puls-db`). Zásada: jen čtení, změny jen se souhlasem.

## Steam API klíč a PandaScore (od 4. 12. 2026)
- **STEAM_API_KEY** (zdarma): https://steamcommunity.com/dev/apikey → přihlásit se Steamem → Domain Name: `web.hernipuls.workers.dev`
  (po koupi domény klidně ta nová) → zaškrtnout souhlas → **Register** → zkopírovat klíč → Cloudflare Secret `STEAM_API_KEY`.
- **PANDASCORE_TOKEN** (bezplatný tarif, bez karty): https://app.pandascore.co/signup → po registraci **Dashboard** → zkopírovat
  **API token** → Cloudflare Secret `PANDASCORE_TOKEN`. Bez klíče se Cron esportu vůbec nespouští.

## Adresa webu (od 5. 12. 2026)
- Podadresa účtu Cloudflare je `hernipuls.workers.dev` (dřív `hrajemespolu11.workers.dev`) → web `https://web.hernipuls.workers.dev`.
  Změna: Workers & Pages → Subdomain → Change. Stará adresa po změně nefunguje vůbec (bez přesměrování) a změna se týká všech Workerů účtu.
- Po změně adresy upravit: `SITE_URL` ve `wrangler.jsonc`, adresu v OBS (tajná adresa `…/tv/?klic=…` z adminu → Režie TV), Google Search Console (nová vlastnost), Steam API klíč
  (Domain Name je jen informativní – klíč funguje dál).
- Hlas pro maskota Puls (plán, neschváleno): Azure AI Speech, tarif Free F0 = 0,5 mil. znaků neuronového hlasu měsíčně; klíč by šel do Secretu.

## Hlas Pulse – Azure AI Speech (od 5. 12. 2026)
- Založení: portal.azure.com → **Create a resource** → **Speech** → Region **West Europe**, Pricing tier **Free F0** → Create →
  **Keys and Endpoint** → zkopírovat **KEY 1** → Cloudflare Secret `AZURE_SPEECH_KEY`. Jiná oblast než West Europe = změnit `AZURE_SPEECH_REGION`.
- Hlas `cs-CZ-AntoninNeural`. Mluví jen když kanál `TV_KANAL` na Twitchi vysílá, 1 věta za 1/2/5 min (Režie TV), stejná věta z mezipaměti,
  strop `HLAS_MESICNE` znaků za měsíc (počítadlo `nastaveni.hlas_<YYYY-MM>`). Náhled v adminu nemluví.

## 2026-12-17 – Opravy po auditu (větev audit/2026-12-17-opravy)

Wrangler observability.redact_query_string=true (ověřeno v aktuální dokumentaci Cloudflare); projeví se až po nasazení. Stávající OBS URL s klíčem zůstane vstupem, následně se přesměruje na čistou adresu s HttpOnly/Secure cookie. Historický klíč doporučeno po nasazení obnovit v administraci a novou adresu vložit do OBS. Audit nastavení Cloudflare 17.12.: AZURE_SPEECH_KEY mezi bindingy nebyl; hlas zůstává připravený, bez klíče bezpečně mlčí. Klíč musí dodat provozovatel existujícího Azure Speech účtu (nezakládat placený prostředek bez schválení). Cloudflare Access vyžaduje správné nastavení a doménu. Žádné produkční změny v rámci opravné větve.
