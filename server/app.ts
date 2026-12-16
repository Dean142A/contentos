import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { insightReport } from '../shared/insights';
import { addDays, DAYS_AHEAD, draftSchema, editSchema, fullCaption, LAST_POSTING_MINUTE, localDate, localMinutes, metricsSchema, postedSchema, settingsSchema } from '../shared/post';
import { overlap } from '../shared/classify';
import { parseAnalytics, shareIdOf } from '../shared/linkedin';
import { learningRows } from '../shared/learning';
import { pickTopic, suggestFormat, topicStats } from '../shared/strategy';
import { getLinkedin, getSettings, historyRows, importAnalytics, saveSettings, toPost, type Db } from './db';
import { authorizeUrl, exchangeCode, type Fetch } from './linkedin';
import { seal } from './vault';
import type { Render } from './publisher';
import { isPushEndpoint, vapidKeys, type Notify } from './push';
import { createSession, safeEqual, SESSION_DAYS, validSession } from './auth';

export interface Env { APP_PASSCODE: string; SESSION_SECRET: string; INGEST_TOKEN: string }
export interface LinkedinApp { clientId: string; clientSecret: string }
export interface Deps { db: Db; env: Env; now?: () => Date; linkedin?: LinkedinApp; fetcher?: Fetch; render?: Render; notify?: Notify }

const MAX_OVERLAP = 0.35;

export function createApp(resolve: (c: Context) => Promise<Deps> | Deps) {
  const app = new Hono<{ Variables: { deps: Deps } }>().basePath('/api');
  // Per-isolate throttle; the passcode must still be long, because isolates do not share this.
  const failures = new Map<string, { n: number; until: number }>();

  app.use('*', bodyLimit({ maxSize: 2_000_000 }));
  app.use('*', async (c, next) => {
    const deps = await resolve(c);
    if (Object.values(deps.env).some((v) => !v || v.length < 12)) return c.json({ error: 'Server secrets are not configured.' }, 500);
    c.set('deps', deps);
    c.header('Cache-Control', 'no-store');
    await next();
  });

  app.post('/login', async (c) => {
    const ip = c.req.header('cf-connecting-ip') ?? 'local';
    const f = failures.get(ip);
    if (f && f.n >= 5 && f.until > Date.now()) return c.json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    const body: unknown = await c.req.json().catch(() => null);
    const passcode = typeof body === 'object' && body && 'passcode' in body ? String(body.passcode) : '';
    const { env } = c.var.deps;
    if (!(await safeEqual(passcode, env.APP_PASSCODE))) {
      failures.set(ip, { n: f && f.until > Date.now() ? f.n + 1 : 1, until: Date.now() + 9e5 });
      return c.json({ error: 'Wrong passcode.' }, 401);
    }
    failures.delete(ip);
    setCookie(c, 'session', await createSession(env.SESSION_SECRET), {
      httpOnly: true, sameSite: 'Strict', secure: new URL(c.req.url).protocol === 'https:', path: '/', maxAge: SESSION_DAYS * 86400,
    });
    return c.json({ ok: true });
  });

  app.post('/logout', (c) => { deleteCookie(c, 'session', { path: '/' }); return c.json({ ok: true }); });

  app.get('/linkedin/callback', async (c) => {
    const { db, env, linkedin, fetcher = fetch, now = () => new Date() } = c.var.deps;
    const state = getCookie(c, 'li_state');
    deleteCookie(c, 'li_state', { path: '/api/linkedin' });
    const code = c.req.query('code');
    // The reason is shown in Settings. It never contains the code, the token or the secret.
    const failed = (reason: string) => {
      console.error('linkedin connect failed:', reason);
      return c.redirect(`/settings?${new URLSearchParams({ linkedin: 'failed', reason: reason.slice(0, 200) })}`);
    };
    const denied = c.req.query('error');
    if (denied) return failed(`${denied}: ${c.req.query('error_description') ?? ''}`);
    if (!linkedin) return failed('The LinkedIn app keys are not set.');
    if (!code || !state || state !== c.req.query('state') || !(await validSession(`oauth:${env.SESSION_SECRET}`, state))) {
      return failed('The sign-in expired or was started elsewhere. Press Connect again.');
    }
    try {
      const redirectUri = `${new URL(c.req.url).origin}/api/linkedin/callback`;
      const account = await exchangeCode(fetcher, { code, redirectUri, ...linkedin });
      await db.execute({
        sql: `INSERT INTO linkedin (id, token, person_id, name, expires_at) VALUES (1,?,?,?,?)
              ON CONFLICT(id) DO UPDATE SET token = excluded.token, person_id = excluded.person_id, name = excluded.name, expires_at = excluded.expires_at`,
        args: [await seal(env.SESSION_SECRET, account.accessToken), account.personId, account.name, new Date(now().getTime() + account.expiresIn * 1000).toISOString()],
      });
      return c.redirect('/settings?linkedin=connected');
    } catch (e) {
      return failed((e as Error).message);
    }
  });

  // ── Writer endpoints (the scheduled Claude task), bearer token ──
  const writer = new Hono<{ Variables: { deps: Deps } }>();
  writer.use('*', async (c, next) => {
    const token = c.req.header('authorization')?.replace(/^Bearer /, '') ?? '';
    if (!(await safeEqual(token, c.var.deps.env.INGEST_TOKEN))) {
      // Describes only what the caller sent, so a misconfigured secret can be diagnosed.
      const received = token ? `a ${token.length}-character token that does not match` : 'no token';
      return c.json({ error: 'Unauthorized', received }, 401);
    }
    await next();
  });

  writer.get('/brief', async (c) => {
    const { db, now = () => new Date() } = c.var.deps;
    const settings = await getSettings(db);
    const today = localDate(settings.timezone, now());
    const [history, { rows }] = await Promise.all([
      historyRows(db), db.execute('SELECT * FROM posts ORDER BY local_date DESC LIMIT 400'),
    ]);
    const posts = rows.map(toPost);
    const { all, scored } = learningRows(history, posts);
    // Today first (unless its posting window has closed), then the days ahead.
    const first = localMinutes(settings.timezone, now()) > LAST_POSTING_MINUTE ? 1 : 0;
    const missing = Array.from({ length: DAYS_AHEAD + 1 - first }, (_, i) => addDays(today, i + first))
      .filter((d) => !posts.some((p) => p.localDate === d));
    const date = missing[0] ?? today;
    const stats = topicStats(scored, today);
    // What goes out just before the date being written, whether drafted here or imported. Newest first.
    const before = [...posts.map((p) => ({ on: p.localDate, topic: p.topic, format: p.format })), ...history.map((h) => ({ on: h.publishedOn, topic: h.topic, format: h.format }))]
      .filter((p) => p.on <= date).sort((a, b) => b.on.localeCompare(a.on));
    const choice = pickTopic(stats, before.map((p) => p.topic), date);
    const byReach = all.filter((h) => h.impressions !== null && h.text.length > 400).sort((a, b) => b.impressions! - a.impressions!);
    const examples = [...byReach.filter((h) => h.topic === choice.topic), ...byReach.filter((h) => h.topic !== choice.topic)].slice(0, 4);
    return c.json({
      date, alreadyDone: !missing.length, remaining: missing.length, insights: insightReport(scored).rules, choice, format: suggestFormat(date, before[0]?.format), footer: settings.footer,
      examples: examples.map((e) => ({ topic: e.topic, impressions: e.impressions, text: e.text })),
      doNotRepeat: [
        ...posts.slice(0, 30).map((p) => p.hook),
        ...[...all].sort((a, b) => b.publishedOn.localeCompare(a.publishedOn)).slice(0, 80).map((h) => h.text.slice(0, 140)),
        ...byReach.slice(0, 20).map((h) => h.text.slice(0, 140)),
      ],
    });
  });

  writer.post('/drafts', async (c) => {
    const { db, now = () => new Date() } = c.var.deps;
    const parsed = draftSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid draft', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }, 400);
    const draft = parsed.data;
    const settings = await getSettings(db);
    const today = localDate(settings.timezone, now());
    if (draft.localDate < today) return c.json({ error: 'localDate is in the past.' }, 400);
    if (draft.localDate > addDays(today, DAYS_AHEAD)) return c.json({ error: `localDate is more than ${DAYS_AHEAD} days ahead.` }, 400);
    if (draft.format === 'code' && !draft.image.code) return c.json({ error: 'A code post needs image.code.' }, 400);
    if (draft.format === 'quiz' && draft.image.options.length < 2) return c.json({ error: 'A quiz post needs image.options.' }, 400);
    const status = draft.unverified.length ? 'held' : 'ready';

    const past = await historyRows(db);
    const { rows } = await db.execute('SELECT * FROM posts');
    const texts = [...past.map((h) => h.text), ...rows.map((r) => fullCaption(toPost(r)))];
    // Compare without the footer, which is meant to repeat.
    const worst = texts.reduce((m, t) => Math.max(m, overlap(draft.body, t), overlap(draft.hook, t) >= 0.7 ? 1 : 0), 0);
    if (worst > MAX_OVERLAP) return c.json({ error: 'Too similar to an earlier post. Pick a different scenario.' }, 409);

    const result = await db.execute({
      sql: 'INSERT INTO posts (local_date, status, draft, footer, created_at) VALUES (?,?,?,?,?) ON CONFLICT(local_date) DO NOTHING',
      args: [draft.localDate, status, JSON.stringify(draft), settings.footer, now().toISOString()],
    });
    if (!result.rowsAffected) return c.json({ error: `A post for ${draft.localDate} already exists.` }, 409);
    await c.var.deps.notify?.({
      key: `draft-${draft.localDate}`,
      title: status === 'held' ? 'A draft needs your approval' : 'New draft ready',
      body: `${draft.localDate}: ${draft.hook}`.slice(0, 140),
    }).catch((e: Error) => console.error('notify failed', e.message));
    return c.json({ ok: true, status }, 201);
  });
  app.route('/writer', writer);

  // ── App endpoints, session cookie ──
  const own = new Hono<{ Variables: { deps: Deps } }>();
  own.use('*', async (c, next) => {
    if (!(await validSession(c.var.deps.env.SESSION_SECRET, getCookie(c, 'session')))) return c.json({ error: 'Signed out' }, 401);
    // SameSite=Strict blocks cross-site cookies; this also blocks sibling-subdomain forgeries.
    if (c.req.method !== 'GET' && c.req.header('x-contentos') !== '1') return c.json({ error: 'Forbidden' }, 403);
    await next();
  });

  own.get('/state', async (c) => {
    const { db, now = () => new Date() } = c.var.deps;
    const settings = await getSettings(db);
    const today = localDate(settings.timezone, now());
    const [{ rows }, history] = await Promise.all([db.execute('SELECT * FROM posts ORDER BY local_date DESC LIMIT 400'), historyRows(db)]);
    const { all, scored } = learningRows(history, rows.map(toPost));
    const top = all.filter((h) => h.impressions !== null).sort((a, b) => b.impressions! - a.impressions!).slice(0, 10);
    const account = await getLinkedin(db);
    return c.json({
      linkedin: { available: !!c.var.deps.linkedin, name: account?.name ?? null, expiresAt: account?.expiresAt ?? null, autoSince: account?.autoSince ?? null },
      today, settings, posts: rows.map(toPost), topics: topicStats(scored, today), learning: insightReport(scored),
      top: top.map((t) => ({ title: t.text.split('\n')[0].slice(0, 110), url: t.url, topic: t.topic, publishedOn: t.publishedOn, impressions: t.impressions, engagements: t.engagements })),
      coverage: { posts: all.length, measured: all.filter((h) => h.impressions !== null).length },
    });
  });

  const idOf = (c: Context) => Number(c.req.param('id'));
  const changed = (n: number) => (n ? { ok: true as const } : { error: 'Post not found, or it can no longer be changed.' });

  own.patch('/posts/:id', async (c) => {
    const { db } = c.var.deps;
    const edit = editSchema.safeParse(await c.req.json().catch(() => null));
    if (!edit.success) return c.json({ error: edit.error.issues[0].message }, 400);
    const { rows } = await db.execute({ sql: "SELECT * FROM posts WHERE id = ? AND status IN ('ready', 'held')", args: [idOf(c)] });
    if (!rows[0]) return c.json(changed(0), 409);
    const draft = { ...JSON.parse(String(rows[0].draft)), ...edit.data };
    await db.execute({ sql: 'UPDATE posts SET draft = ?, revision = revision + 1 WHERE id = ?', args: [JSON.stringify(draft), idOf(c)] });
    return c.json({ ok: true });
  });

  own.post('/posts/:id/posted', async (c) => {
    const parsed = postedSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Enter a valid https link, or leave it empty.' }, 400);
    const r = await c.var.deps.db.execute({
      sql: "UPDATE posts SET status = 'posted', post_url = ?, posted_at = ? WHERE id = ? AND status NOT IN ('posted', 'publishing')",
      args: [parsed.data.url, parsed.data.postedAt, idOf(c)],
    });
    return c.json(changed(r.rowsAffected), r.rowsAffected ? 200 : 409);
  });

  // "restore" also covers an unknown outcome, once Dean has confirmed nothing appeared on LinkedIn.
  for (const [path, from, to] of [['skip', 'ready', 'skipped'], ['skip-held', 'held', 'skipped'], ['approve', 'held', 'ready'], ['restore', 'skipped', 'ready'], ['retry', 'unknown', 'ready']] as const) {
    own.post(`/posts/:id/${path}`, async (c) => {
      const r = await c.var.deps.db.execute({ sql: 'UPDATE posts SET status = ?, attempts = 0, publish_error = NULL WHERE id = ? AND status = ?', args: [to, idOf(c), from] });
      return c.json(changed(r.rowsAffected), r.rowsAffected ? 200 : 409);
    });
  }

  own.put('/posts/:id/metrics', async (c) => {
    const parsed = metricsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Use whole numbers, or leave a field empty.' }, 400);
    const r = await c.var.deps.db.execute({
      sql: "UPDATE posts SET impressions = ?, engagements = ? WHERE id = ? AND status = 'posted'",
      args: [parsed.data.impressions, parsed.data.engagements, idOf(c)],
    });
    return c.json(changed(r.rowsAffected), r.rowsAffected ? 200 : 409);
  });

  // Draws a post exactly as auto-posting would, so it can be checked before switching that on.
  own.get('/posts/:id/server-image', async (c) => {
    const { db, render } = c.var.deps;
    const { rows } = await db.execute({ sql: 'SELECT * FROM posts WHERE id = ?', args: [idOf(c)] });
    if (!rows[0] || !render) return c.json({ error: 'Server rendering is not available here.' }, 404);
    try {
      const png = await render(toPost(rows[0]).image, await getSettings(db));
      return c.body(png as Uint8Array<ArrayBuffer>, 200, { 'content-type': 'image/png' });
    } catch (e) {
      console.error('render failed', (e as Error).message);
      return c.json({ error: 'The server could not draw the image.' }, 502);
    }
  });

  own.get('/push/key', async (c) => c.json({ publicKey: (await vapidKeys(c.var.deps.db, c.var.deps.env.SESSION_SECRET)).publicKey }));
  own.post('/push/subscribe', async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const endpoint = typeof body === 'object' && body !== null && 'endpoint' in body ? String(body.endpoint) : '';
    if (!isPushEndpoint(endpoint) || endpoint.length > 1000) return c.json({ error: 'That is not a browser push address.' }, 400);
    await c.var.deps.db.execute({ sql: 'INSERT OR IGNORE INTO push_subs (endpoint, created_at) VALUES (?,?)', args: [endpoint, new Date().toISOString()] });
    return c.json({ ok: true });
  });
  own.post('/push/test', async (c) => {
    await c.var.deps.notify?.({ key: `test-${Date.now()}`, title: 'ContentOS', body: 'Notifications are working.' });
    return c.json({ ok: true });
  });
  own.get('/notice', async (c) => {
    const { rows } = await c.var.deps.db.execute('SELECT title, body FROM notices ORDER BY created_at DESC LIMIT 1');
    return c.json(rows[0] ? { title: String(rows[0].title), body: String(rows[0].body) } : { title: 'ContentOS', body: 'Open the app for an update.' });
  });

  own.get('/linkedin/connect', async (c) => {
    const { env, linkedin } = c.var.deps;
    if (!linkedin) return c.redirect('/settings?linkedin=failed');
    // Signed with a different key from the login session, because this value travels through URLs. Valid 30 minutes.
    const state = await createSession(`oauth:${env.SESSION_SECRET}`, Date.now() - SESSION_DAYS * 864e5 + 18e5);
    const url = new URL(c.req.url);
    setCookie(c, 'li_state', state, { httpOnly: true, sameSite: 'Lax', secure: url.protocol === 'https:', path: '/api/linkedin', maxAge: 1800 });
    return c.redirect(authorizeUrl(linkedin.clientId, `${url.origin}/api/linkedin/callback`, state));
  });

  own.put('/linkedin/auto', async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const on = typeof body === 'object' && body !== null && 'on' in body && body.on === true;
    const { db, now = () => new Date() } = c.var.deps;
    // Starts from tomorrow, so a post already shared by hand today can never be sent twice.
    const since = on ? localDate((await getSettings(db)).timezone, now()) : null;
    const r = await db.execute({ sql: 'UPDATE linkedin SET auto_since = ? WHERE id = 1', args: [since] });
    return c.json(r.rowsAffected ? { ok: true } : { error: 'Connect LinkedIn first.' }, r.rowsAffected ? 200 : 409);
  });

  own.delete('/linkedin', async (c) => { await c.var.deps.db.execute('DELETE FROM linkedin'); return c.json({ ok: true }); });

  own.put('/settings', async (c) => {
    const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0].message }, 400);
    const { db } = c.var.deps;
    await saveSettings(db, parsed.data);
    // A footer change applies to every post not yet published.
    await db.execute({ sql: "UPDATE posts SET footer = ?, revision = revision + 1 WHERE status IN ('ready', 'held') AND footer != ?", args: [parsed.data.footer, parsed.data.footer] });
    return c.json({ ok: true });
  });

  own.post('/analytics', async (c) => {
    try {
      const top = parseAnalytics(new Uint8Array(await c.req.arrayBuffer()));
      await importAnalytics(c.var.deps.db, top);
      // Copy the numbers onto posts this app published.
      const { rows } = await c.var.deps.db.execute("SELECT id, post_url FROM posts WHERE post_url IS NOT NULL");
      for (const r of rows) {
        const match = top.find((t) => t.shareId === shareIdOf(String(r.post_url)));
        if (match) await c.var.deps.db.execute({ sql: 'UPDATE posts SET impressions = COALESCE(?, impressions), engagements = COALESCE(?, engagements) WHERE id = ?', args: [match.impressions, match.engagements, Number(r.id)] });
      }
      return c.json({ ok: true, imported: top.length });
    } catch {
      return c.json({ error: 'Could not read that file. Upload the .xlsx from LinkedIn content analytics.' }, 400);
    }
  });

  app.route('/', own);
  return app;
}
