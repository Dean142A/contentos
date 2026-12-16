# ContentOS

A small installable web app that prepares one ready-to-post LinkedIn package a day (caption, 1080x1350 image, copy and download) and can publish it. It keeps a month of drafts ahead, learns from the numbers of past posts, and shows what is working.

```
Claude scheduled task ──brief/draft──▶ Cloudflare Worker (Hono + PWA) ──▶ libSQL (Bunny Database)
                                              ▲                │
                                     phone (draws the PNG)     └─▶ LinkedIn (official member API)
```

Live: https://post.deanogude.xyz

## What is in it

- **Worker API** (Hono, TypeScript): sessions, the writer's brief and draft endpoints, LinkedIn connect and publish, web push, a 5-minute cron for publishing and reminders.
- **PWA** (React, Vite): Today, History (list and month calendar, status filters, inline approve), Analytics (learning curve, what the best posts have in common), Settings. Keyboard shortcuts, offline copy of the last state.
- **Learning loop** (`shared/`): topics are scored by reach per post written and shrunk toward the overall rate, so a topic with two lucky posts never outranks one with sixty. Features such as opening, length and format are scored the same way and sent to the writer as rules. A post with no numbers counts as unknown, never as zero.
- **The image** is drawn with canvas on the phone and with Cloudflare Browser Rendering on the server, from the same template.

## Security decisions

- Sessions are HMAC-signed, HttpOnly, SameSite=Strict cookies. Every write needs a custom header, and the writer authenticates with its own bearer token.
- LinkedIn tokens are sealed with AES-GCM before they are stored. The OAuth state is signed with a separate key and expires after 30 minutes.
- Publishing claims a post atomically, so two runs can never post the same one. If LinkedIn's answer is unclear, the post is marked `unknown` and is never retried; the app asks you to check.
- Text is escaped for LinkedIn's "little text" format, and uploads are parsed with strict schemas (Zod).
- No secret is in the repository: `.env` and the data folder are ignored, and the setup scripts put tokens on the clipboard instead of printing them.

## Tests

`pnpm test` runs 27 tests: the API and publisher with a fake database, the learning and insight scoring, the calendar, and the LinkedIn parsers.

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
| Drafts ahead | today plus 30 days; the writer adds up to 10 per run |
| Formats | rotates code, quiz, scenario and explainer cards |
| Approval hold | a draft listing unverified claims waits for **Approve post** |
| Learning | published posts and their numbers feed topic ranking |
| Notifications | turn on per device in Settings (iPhone: Home Screen app) |

## Not built yet

Automatic metric collection from LinkedIn (24h/72h/7d); numbers come from the monthly export or manual entry.
