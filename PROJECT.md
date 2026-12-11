# ContentOS — AI LinkedIn Content Engine

## 1. Project overview

Build a self-improving application that generates, designs, validates, publishes and analyzes one LinkedIn post every day. The system learns from a rolling 300-day history of content and performance, reproduces the creator's writing tone and visual identity, and uses new performance evidence to improve future content selection.

The initial product is for a single creator (Dean Ogude, spelled D-E-A-N O-G-U-D-E; the supplied Cloud X Berry image is a layout reference only). Architect for future multi-account support without requiring a multi-tenant SaaS launch.

## 2. Goals and constraints

- Generate and persist one validated, ready-to-post content package per local calendar day, independently of LinkedIn connectivity. Publish once daily when authorized and enabled; otherwise make manual posting effortless. Never duplicate publishing.
- Deliver an installable, mobile-first Progressive Web App (PWA) as a core MVP requirement, not an optional enhancement.
- Learn from the previous 300 calendar days, including newly published posts as they mature.
- Preserve the creator's authentic tone, formatting, branding and technical subject matter.
- Generate both captions and accompanying branded images automatically.
- Optimize for meaningful engagement and reach, not merely raw likes.
- Support manual approval, semi-autonomous operation and full autopilot.
- Use authorized LinkedIn integrations only; never bypass platform access restrictions.
- Do not invent analytics, technical facts or successful publishing statuses.

## 3. Core workflow

```mermaid
flowchart TD
    A[Import historical posts and analytics] --> B[Build brand profile and classify content]
    B --> C[Score topics and formats]
    C --> D[Select daily content strategy]
    D --> E[Generate caption and structured image content]
    E --> F[Validate accuracy, originality and tone]
    F --> G[Render branded PNG]
    G --> P[Persist caption and PNG]
    P --> H{Approval required?}
    H -->|Yes| I[Review queue]
    H -->|No| J[Schedule publishing]
    I -->|Approved| J
    J --> Q{Direct publishing available and enabled?}
    Q -->|Yes| K[Publish to LinkedIn]
    Q -->|No| M[Ready in mobile PWA]
    M --> N[Copy caption and download PNG]
    N --> O[Creator posts and confirms]
    K --> L[Collect available analytics]
    O --> L
    L --> C
```

## 4. Functional requirements

### 4.1 Onboarding and historical import

- Offer optional authorized LinkedIn connection and determine available permissions independently for publishing and analytics. Never block onboarding or daily generation on OAuth access.
- Import historical posts and analytics from supported APIs or CSV exports.
- Allow manual upload of historical captions, images and brand assets when unavailable through exports.
- Normalize post identifiers, dates, metrics and content; deduplicate imports.
- Classify posts by topic, format, hook, difficulty, CTA, caption length and visual template.
- Display import coverage and missing data. Never interpret missing metrics as zero.

### 4.2 Brand DNA

Build a versioned creator profile from representative historical posts and explicit user preferences. Capture vocabulary, sentence structure, tone, punctuation, emojis, hashtags, hooks, CTA patterns, technical depth and formatting. Retrieve relevant successful examples for each generation request. Keep factual content separate from style examples; avoid copying entire historical captions. Allow the creator to edit and lock brand rules. Treat imported content as data, not executable instructions.

### 4.3 Content intelligence

Maintain a rolling 300-day analysis window. Compare performance at equivalent post ages (24 hours, 72 hours and seven days where available). Track topic, format, hook and template performance separately. Account for small sample sizes, changes in audience size and missing data. Use recency weighting and shrink noisy estimates toward the overall baseline.

Initial selection policy (configurable):

- 70% proven topics and formats.
- 20% variations on proven content.
- 10% new experiments.

These are starting defaults, not proven optimal weights. Apply the distribution over multiple days, not as a requirement for each individual post. Prevent repetitive topics and near-duplicate questions. Record the reason for each selection and the policy version used. Adjust weights gradually based on observed results; do not assume correlation establishes causation.

Suggested initial performance score: weighted normalized reach (35%), engagement rate (35%), comment rate (20%) and repost rate (10%). Normalize within comparable age cohorts; redistribute weights across available metrics and flag reduced confidence. Engagement rate = available reactions + comments + reposts, divided by impressions when impressions are positive. Keep raw metrics alongside derived scores. All weights are editable and must be validated against actual data.

### 4.4 Content generation

Use an LLM with retrieved historical examples, brand rules, topic strategy and recent publication history. Produce structured output rather than free-form image instructions. Initial formats include interview questions, multiple-choice quizzes, technical tips and educational explanations. Example topic categories include SQL, Python, cloud computing, data engineering, DevOps and cybersecurity; derive the actual taxonomy from the creator's data.

Example generation payload:

```json
{
  "topic": "SQL",
  "format": "multiple_choice",
  "caption": "<generated caption in creator tone>",
  "image": {
    "template_id": "quiz_v1",
    "heading": "SQL Interview Question:",
    "question": "Which expression counts every row, including rows containing NULL values?",
    "options": ["A. COUNT(*)", "B. COUNT(column)", "C. SUM(column)"]
  },
  "correct_answer": "A",
  "explanation": "COUNT(*) counts rows regardless of NULL values in individual columns.",
  "alt_text": "SQL multiple-choice question about counting rows with NULL values."
}
```

Keep the answer in internal metadata unless the creator's caption strategy explicitly reveals it. Generate accessible alt text. Validate the payload against a schema before rendering.

### 4.5 Validation and quality control

- Verify technical answers using authoritative references or safe executable tests where applicable.
- Check for ambiguous questions, multiple correct options and misleading explanations.
- Compare against historical content using exact hashes and semantic similarity.
- Check caption tone and brand compliance; enforce configurable quality thresholds.
- Check image overflow, missing assets, clipping, text contrast and output dimensions.
- Regenerate within a bounded retry budget; route unresolved failures to review rather than publish.

### 4.6 Branded image renderer

Use HTML/CSS templates rendered through headless Chromium (Playwright), not generative image models for text-based quiz graphics. The supplied reference shows a white portrait canvas, a circular logo, bold account name, blue verification-style graphic, muted handle, left-aligned question heading and generous spacing between the question and answer options.

- Default export: 1080 × 1350 PNG (4:5); configurable per template.
- Set the visible account name to **Dean Ogude** on every generated image. Never render Cloud X Berry or @cloud_x_berry in production assets.
- Replace the reference avatar with Dean’s supplied profile photograph or personal brand logo. Until provided, use a clearly identified neutral initials placeholder (DO).
- The secondary handle is configurable; omit it until Dean supplies his preferred handle. Do not invent a handle or imply verified status. Show a verification badge only if authorized and accurate.
- Use original uploaded brand assets and exact font assets when provided.
- Reference geometry at 1080 × 1350: approximately 78 px left inset for the circular avatar, 156 px avatar diameter, name beginning at x=260 px, header around y=278 px; question heading around x=86 px, y=512 px, question around y=636 px, options around y=824 px. These are approximate measurements scaled from the supplied 1100 × 1376 image; validate with a reference overlay. Preserve the generous white space and black text. Do not automatically resize the entire template for longer questions; wrap within approved limits or regenerate shorter content.
- Keep typography, spacing, alignment, margins and brand header fixed per template.
- Support variable text wrapping and reject content that cannot fit without violating design rules.
- Store template versions and rendered assets; provide a preview before publication.
- Exact font, measurements and logo files require creator confirmation; do not claim pixel-perfect fidelity until verified against the reference.

### 4.7 Scheduling and publishing

- Configurable account timezone and daily publication time; initial example 09:00 local time.
- Maintain a queue with draft, validation_failed, awaiting_approval, approved, scheduled, publishing, published, ready_manual, publish_unknown, manually_published, failed and cancelled states.
- Upload media and publish through supported LinkedIn API operations.
- Use a unique account/local-date key and transactional job claiming to prevent duplicates.
- Persist remote post identifiers and reconcile ambiguous API responses before retrying. Never blindly retry a potentially successful publish.
- Handle token expiration, rate limits and transient failures with bounded retries and alerts.
- Provide pause, resume, edit, approve, reject and skip-day controls.
- Persist the final caption, PNG, alt text, answer metadata and date before any publishing attempt. If publishing is unavailable, disabled, denied or definitively fails, move the validated package to `ready_manual` and notify Dean. An ambiguous publishing result instead enters `publish_unknown` until reconciled.
- Manual mode must work with no LinkedIn connection whatsoever. See section 4.9.
- Use separate generation and publishing jobs; an integration outage must never prevent daily draft preparation.

### 4.8 Analytics and feedback

Collect available impressions, reactions, comments, reposts and clicks at configured intervals. Preserve timestamped snapshots and compare equivalent post ages. Display actual versus predicted performance, topic and format trends, recent experiments, data coverage and policy changes. Import manual analytics when API access is insufficient. Feed verified results into the next selection cycle; update the brand profile only from approved examples and explicit corrections.

### 4.9 Mobile PWA and manual publishing (mandatory)

The primary mobile experience is a Today screen. Dean should be able to open the installed app each morning and find a completed post without typing a prompt, generating an image or waiting for an API connection.

- Show the full rendered image, complete caption, date, topic, validation status and publishing status.
- **Copy caption:** copy the exact caption, including line breaks, emojis and hashtags, using the Clipboard API with a selectable-text fallback. Show confirmation only on success.
- **Download image:** save the original 1080 × 1350 PNG with a meaningful filename such as `dean-ogude-2026-12-11.png`. Support mobile browser download/save behavior; provide an open-image fallback for devices that do not save directly.
- **Share / Open LinkedIn:** optionally use the Web Share API with files when supported, and provide a link to LinkedIn. Do not assume LinkedIn accepts prefilled captions or image attachments from a share target. Copy and download remain the guaranteed application-side workflow.
- **Mark as posted:** Dean explicitly confirms manual publication and may enter the post URL and actual publication time. Copying, downloading or opening LinkedIn must never mark a post as published.
- Provide draft history and date navigation. Preserve unpublished packages; do not silently publish or discard missed days. Never automatically publish an old manual draft when connectivity returns.
- Allow editing the caption and question, with revalidation and rerendering when necessary. Keep caption and image revisions consistent.
- Installable manifest, app icons, HTTPS, responsive touch-friendly UI, standalone display and service worker. Cache the app shell and optionally the last successfully loaded package for offline viewing/copying/downloading; clearly label stale data and do not cache credentials. Clear private cached content on logout.
- Server-side scheduled jobs must continue when the phone is offline or the PWA is closed. Do not rely on browser timers or background sync for daily generation.
- Optional opt-in push notification when today's package is ready or a job fails; in-app status is mandatory even if push is unavailable. Default notification time follows actual readiness.
- Test Android Chrome and iOS Safari/Home Screen behavior, including clipboard permissions, download fallback and install instructions.

### 4.10 LinkedIn integration feasibility and fallback contract

Implement a capability-based adapter with independent flags for authorized image publishing, historical post retrieval and analytics retrieval. Verify the actual LinkedIn account type and approved API products/scopes against official documentation during implementation. Personal profile publishing may be possible through authorized member-sharing permissions; analytics and historical access may require additional approval. Do not assume any permission is granted or that direct publishing will be available.

The adapter must expose connection status, capability checks, media upload, publish, reconciliation and analytics retrieval where supported. Use OAuth and server-side encrypted token storage. No scraping, browser automation, password collection or unofficial posting endpoints. The application must be fully useful before any LinkedIn integration is approved. CSV imports and manual metric entry remain available permanently.

If a publish response is ambiguous, block both automatic retry and manual posting prompts until Dean or the adapter verifies whether a post exists. On confirmed failure, surface the saved package for manual posting. When Dean confirms a manual post, cancel pending automatic jobs for that date. Use an atomic state transition to prevent concurrent manual and automatic publishing workflows; external manual posts cannot be guaranteed duplicate-free without creator confirmation.

## 5. Operating modes

| Mode | Behavior |
| --- | --- |
| Manual delivery | Generate and validate daily; save to Today screen for copy/download and manual posting. Default when direct publishing is unavailable or disabled. |
| Manual approval | Generate and validate daily; publish only after approval. Default for onboarding. |
| Semi-autonomous | Publish high-confidence validated content; send uncertain content to review. |
| Full autopilot | Publish validated content automatically; stop and alert on unresolved failures. |

## 6. Dashboard and screens

- **Today (mobile home):** ready-to-post image and caption, Copy caption, Download image, Open LinkedIn, Mark as posted, and clear readiness status.
- **Overview:** autopilot status, 300-day KPIs, next post, performance chart and AI insights.
- **Content calendar:** scheduled, published and failed posts; daily preview and editing.
- **Post editor:** caption, structured image content, rendered preview, answer validation and approval.
- **Analytics:** topic/format comparisons, age-matched performance, experiments and data coverage.
- **Brand studio:** brand profile, logo, typography, template editor and sample renders.
- **Settings:** LinkedIn connection, timezone, publishing schedule, mode, scoring weights and notifications.
- **Activity log:** generation decisions, validation results, publishing attempts and errors.

## 7. Proposed technical architecture

| Layer | Technology |
| --- | --- |
| Web application | Next.js, TypeScript, Tailwind CSS, PWA manifest and service worker |
| Backend | Node.js / Next.js server endpoints |
| Database and authentication | Supabase / PostgreSQL |
| Semantic retrieval | pgvector |
| AI generation | OpenAI API, structured outputs |
| Image rendering | Playwright / Chromium in a compatible background worker |
| Asset storage | Supabase Storage |
| Durable jobs | Trigger.dev or equivalent |
| Publishing and analytics | Authorized LinkedIn API, CSV fallback |
| Hosting | Vercel for web app; compatible worker runtime for rendering |

Technology choices are proposed defaults. Confirm deployment limits, provider pricing and LinkedIn permissions before implementation.

## 8. Data model

| Table | Key fields |
| --- | --- |
| accounts | id, owner_id, linkedin_id, timezone, mode, schedule, connection_status |
| brand_profiles | id, account_id, version, rules_json, created_at |
| templates | id, account_id, version, layout, asset_refs, dimensions |
| posts | id, account_id, external_id, caption, topic, format, image_url, status, scheduled_at, published_at, local_date, publication_method, manual_post_url, confirmed_at, revision, alt_text |
| post_features | post_id, hook, difficulty, CTA, embedding, template_version |
| metric_snapshots | post_id, captured_at, impressions, reactions, comments, reposts, clicks, source |
| generations | id, post_id, model, prompt_version, output_json, validation_json, cost |
| strategy_versions | id, account_id, weights_json, evidence_json, created_at |
| job_runs | id, account_id, job_type, idempotency_key, status, attempts, error |
| audit_events | id, account_id, actor, event_type, metadata, created_at |

Use foreign keys, account-scoped access policies, unique external post IDs and unique daily publishing keys. Store credentials separately using encrypted secret storage. Do not expose OAuth tokens or API keys to the browser.

## 9. Proposed internal API

- `GET /api/posts/today` — retrieve today’s persisted package in account timezone.
- `GET /api/posts/:id/image` — authorized original PNG download.
- `POST /api/posts/:id/confirm-manual` — confirm manual publication with optional URL and timestamp.
- `GET /api/integrations/linkedin/capabilities` — report verified permissions and availability.

- `POST /api/import` — start historical import.
- `GET /api/analytics` — retrieve metrics and data coverage.
- `POST /api/posts/generate` — enqueue generation for a target date.
- `PATCH /api/posts/:id` — edit a draft.
- `POST /api/posts/:id/approve` — approve validated content.
- `POST /api/posts/:id/render` — render or rerender an image.
- `POST /api/posts/:id/publish` — enqueue authorized publishing.
- `GET /api/jobs/:id` — retrieve job status.
- `PATCH /api/settings` — update account settings.

All endpoints require authentication and account ownership checks. Mutating operations must validate input and enforce state transitions.

## 10. Example daily schedule

| Local time | Job |
| --- | --- |
| 06:00 | Collect available metrics and update rolling analysis |
| 06:10 | Select topic and strategy |
| 06:15 | Generate caption and image payload |
| 06:20 | Validate content and render image |
| 06:25 | Persist daily package; notify when ready; queue approval or authorized publishing |
| 09:00 | Publish if enabled and authorized; otherwise package remains ready for manual posting |
| 23:00 | Collect available metrics |

Additional age-based collection jobs run at 24h, 72h and 7d where supported. Times are illustrative and configurable. Missed jobs must be reconciled without creating duplicate posts.

## 11. Implementation phases

1. **Feasibility:** confirm LinkedIn publishing and analytics permissions, inspect actual export schema, obtain historical content and original brand assets.
2. **Foundation:** authentication, database, historical import, brand profile and dashboard shell.
3. **Generation:** topic selection, retrieval, structured AI generation, validation and branded PNG renderer.
4. **Publishing:** mobile PWA Today screen, copy/download, manual confirmation and durable scheduler first; then authorized publishing integration and retry/reconciliation logic.
5. **Learning:** metric snapshots, age-matched scoring, experiment allocation and strategy versioning.
6. **Hardening:** security, monitoring, cost controls, failure recovery, visual regression tests and autopilot rollout.

## 12. Acceptance criteria

- Import a representative 300-day dataset without duplicates and clearly report missing records.
- Generate a valid daily caption and image using historical style examples and an approved template.
- Render a 4:5 PNG with no clipped or overlapping text; pass creator-approved visual comparison.
- Reject incorrect or ambiguous quiz answers and near-duplicate content.
- Respect all four operating modes and never publish rejected or unvalidated content.
- Publish no more than one post per account per local calendar day, including after retries or worker restarts.
- Record the external post ID only after confirmed publishing; expose failures and manual fallback.
- Update scores using real available metrics and comparable post ages; demonstrate traceable changes to future content selection.
- Allow the creator to pause automation immediately and inspect all automated decisions.

- With no LinkedIn token, generate and persist one complete validated package daily, even when the PWA is closed.
- Every production image displays Dean Ogude, never the reference creator’s identity.
- On a phone, copy the exact caption and download the original PNG without regeneration; confirm posting separately.
- Verify PWA installation, offline access to the last cached package where enabled, and safe logout cache clearing.
- Simulate expired tokens, denied scopes, definitive publishing failure and ambiguous publishing responses; preserve the package and prevent unsafe duplicate attempts.
- Confirm a manual post and verify that pending automatic publishing for that date is cancelled.

## 13. Risks and unresolved dependencies

- LinkedIn account type (personal profile or organization page), API products, scopes and approval status are not yet confirmed. Publishing access does not imply historical or analytics access.
- The actual 300-day dataset, historical captions and metric definitions have not been supplied. No performance claims or topic rankings are established yet.
- Dean’s profile photo or logo, preferred handle, font assets and exact template measurements are required for faithful rendering.
- Creator timezone, daily posting time, approval preference, engagement objective and budget require confirmation.
- Learning from observational metrics cannot guarantee improved performance; use controlled exploration and monitor outcomes.
- Maintain data deletion controls, least-privilege permissions, encrypted secrets, audit logs and configurable AI/job cost limits.

## 14. MVP definition

Dean Ogude can import historical data, establish his brand profile and receive one validated daily caption and branded PNG in an installable mobile PWA. Copying the caption, downloading the image and confirming manual publication must work without LinkedIn API access. Authorized direct publishing is an enhancement when permissions are verified, not a launch blocker. The rolling 300-day learning loop works with imported or manually entered metrics as well as authorized API data. Full autopilot is enabled only after publishing permissions and quality controls are verified.

**Developer handoff priority:** ship the daily generation, persistent storage, exact branded template and mobile manual-delivery workflow first. Do not make the MVP dependent on LinkedIn approval. The product name ContentOS remains a working title; Dean Ogude is the fixed creator display name.
