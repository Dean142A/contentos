# ContentOS

One ready-to-post LinkedIn package a day for Dean Ogude: caption, 1080×1350 image, copy, download, mark as posted. Installable PWA.

```
Claude scheduled task ──brief/draft──▶ Cloudflare Worker (Hono + PWA) ──▶ Bunny Database
                                              ▲
                                     your phone (draws the PNG, copies the caption)
```

Live: https://post.deanogude.xyz

## Finish setup (once)

1. In Terminal, from this folder: `./scripts/setup-production.sh`. Choose your passcode. It sets the secrets, loads your history and copies the writer token to your clipboard.
2. At claude.ai/code, create a cloud environment named `contentos`:
   - Network access: Limited, allowed domain `post.deanogude.xyz`
   - Network secret: type Bearer, website the same domain, value = the token on your clipboard
   - Environment variable: `CONTENTOS_URL=https://post.deanogude.xyz`
3. Create a daily scheduled task (claude.ai/code/routines) in that environment, daily at 3:00 PM, with `generator/PROMPT.md` pasted in as the instructions.
4. On your phone, open the live link, sign in, then **Add to Home Screen**.

## Auto-posting (optional)

```
connect LinkedIn ─▶ Settings: Automatic ─▶ from the next day, posts at that day's slot (4:30–6:00 PM)
```

1. At https://www.linkedin.com/developers/apps create an app (it asks for a LinkedIn Page).
2. Products tab: add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**.
3. Auth tab: add the redirect URL `https://post.deanogude.xyz/api/linkedin/callback`.
4. In Terminal: `./scripts/connect-linkedin.sh`, then **Connect LinkedIn** in Settings.

LinkedIn access expires every 60 days; reconnect from Settings. A post whose outcome is unclear is never retried; the app asks you to check LinkedIn.

## Local development

```
cp .env.example .env     # fill three values, 12+ characters
pnpm install
pnpm ingest <Shares.csv> <AggregateAnalytics.xlsx>
pnpm build && pnpm start # http://localhost:8787
pnpm test
pnpm run deploy
```

## Monthly upkeep

Export content analytics from LinkedIn and upload it on the Analytics screen. To refresh post texts, request a new data export and run `./scripts/setup-production.sh <new Shares.csv>` (this also sets a new passcode and writer token).

## Daily behaviour

| Feature | Rule |
| --- | --- |
| Drafts ahead | today plus 3 days; the writer adds at most 2 per run |
| Formats | rotates code, quiz, scenario and explainer cards |
| Approval hold | a draft listing unverified claims waits for **Approve post** |
| Learning | published posts and their numbers feed topic ranking |
| Notifications | turn on per device in Settings (iPhone: Home Screen app) |

## Not built yet

Automatic metric collection from LinkedIn (24h/72h/7d); numbers come from the monthly export or manual entry.
