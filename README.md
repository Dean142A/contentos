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
3. Put this project in a private GitHub repository, then create a daily scheduled task (claude.ai/code/routines) on that repo and environment with the prompt:
   `Follow generator/PROMPT.md. The Authorization header is added by the environment, so omit it from curl.`
4. On your phone, open the live link, sign in, then **Add to Home Screen**.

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

## Not built yet

Direct publishing through LinkedIn's API, push notifications, a content calendar and automatic age-matched scoring (24h/72h/7d) from `PROJECT.md`.
