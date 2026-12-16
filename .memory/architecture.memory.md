---
title: "Architecture decisions"
description: "Date, decision, why, alternatives."
date: "2026-12-11"
category: "reference"
status: "approved"
tags: ["memory", "architecture"]
---

# Decisions (2026-12-11, chosen with Dean)

| Decision | Why | Alternatives |
| --- | --- | --- |
| Writer is a Claude scheduled task | Dean will not pay for a model API | Claude API, OpenAI |
| Cloudflare Worker + Bunny Database (`db_01M9J9N3RQETSJ7K2WQPNPEJE9`, DE only) | Dean asked for Cloudflare and bunny.net | Vercel + Supabase |
| Vite + React + Hono instead of Next.js | static PWA plus a small API fits a Worker | Next.js via adapter |
| PNG drawn on the device with canvas | no server renderer or image storage | Playwright, satori |
| Topic score from top-50 hit rate | LinkedIn exports numbers for 50 posts only | treating others as zero (rejected) |
| Auto-post via official member API (`w_member_social`), opt-in, starts next day | Dean asked for it; no browser automation | manual only |
| Server image drawn by Cloudflare Browser Rendering | same renderer as the phone | satori |

| 2026-12-11 | Drafts 3 days ahead, approval hold for unverified claims, learning from published posts, payload-less web push | Dean asked for all proposed improvements | encrypted push payloads |
| 2026-12-16 | Drafts up to 30 days ahead (about 10 a run); feature insights (format, length, opening, code, layout, day) scored like topics and fed to the writer as rules; learning curve by month; writer on Sonnet 5.5 on the main plan | Dean wants a month of posts written at once and a smarter loop, without burning Opus limits; the Duet credit cannot reach the Worker | Duet bridge (deferred), Opus writer |
