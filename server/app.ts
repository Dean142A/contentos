import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { draftSchema, editSchema, fullCaption, localDate, metricsSchema, postedSchema, settingsSchema } from '../shared/post';
import { overlap } from '../shared/classify';
import { parseAnalytics } from '../shared/linkedin';
import { pickTopic, topicStats } from '../shared/strategy';
import { getSettings, historyRows, importAnalytics, saveSettings, toPost, type Db } from './db';
import { createSession, safeEqual, SESSION_DAYS, validSession } from './auth';

export interface Env { APP_PASSCODE: string; SESSION_SECRET: string; INGEST_TOKEN: string }
export interface Deps { db: Db; env: Env; now?: () => Date }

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
    const date = localDate(settings.timezone, now());
    const [history, { rows }] = await Promise.all([
      historyRows(db), db.execute('SELECT * FROM posts ORDER BY local_date DESC LIMIT 30'),
    ]);
    const recent = rows.map(toPost);
    const stats = topicStats(history, date);
    const choice = pickTopic(stats, recent.map((p) => p.topic), date);
    const byReach = history.filter((h) => h.impressions !== null && h.text.length > 400).sort((a, b) => b.impressions! - a.impressions!);
    const examples = [...byReach.filter((h) => h.topic === choice.topic), ...byReach.filter((h) => h.topic !== choice.topic)].slice(0, 4);
    return c.json({
      date, alreadyDone: recent.some((p) => p.localDate === date), choice, footer: settings.footer,
      examples: examples.map((e) => ({ topic: e.topic, impressions: e.impressions, text: e.text })),
      doNotRepeat: [
        ...recent.map((p) => p.hook),
        ...[...history].sort((a, b) => b.publishedOn.localeCompare(a.publishedOn)).slice(0, 80).map((h) => h.text.slice(0, 140)),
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
    if (draft.localDate < localDate(settings.timezone, now())) return c.json({ error: 'localDate is in the past.' }, 400);

    const past = await historyRows(db);
    const { rows } = await db.execute('SELECT * FROM posts');
    const texts = [...past.map((h) => h.text), ...rows.map((r) => fullCaption(toPost(r)))];
    // Compare without the footer, which is meant to repeat.
    const worst = texts.reduce((m, t) => Math.max(m, overlap(draft.body, t), overlap(draft.hook, t) >= 0.7 ? 1 : 0), 0);
    if (worst > MAX_OVERLAP) return c.json({ error: 'Too similar to an earlier post. Pick a different scenario.' }, 409);

    const result = await db.execute({
      sql: 'INSERT INTO posts (local_date, draft, footer, created_at) VALUES (?,?,?,?) ON CONFLICT(local_date) DO NOTHING',
      args: [draft.localDate, JSON.stringify(draft), settings.footer, now().toISOString()],
    });
    if (!result.rowsAffected) return c.json({ error: `A post for ${draft.localDate} already exists.` }, 409);
    return c.json({ ok: true }, 201);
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
    const [{ rows }, history] = await Promise.all([db.execute('SELECT * FROM posts ORDER BY local_date DESC LIMIT 120'), historyRows(db)]);
    const top = history.filter((h) => h.impressions !== null).sort((a, b) => b.impressions! - a.impressions!).slice(0, 10);
    return c.json({
      today, settings, posts: rows.map(toPost), topics: topicStats(history, today),
      top: top.map((t) => ({ title: t.text.split('\n')[0].slice(0, 110), url: t.url, topic: t.topic, publishedOn: t.publishedOn, impressions: t.impressions, engagements: t.engagements })),
      coverage: { posts: history.length, measured: history.filter((h) => h.impressions !== null).length },
    });
  });

  const idOf = (c: Context) => Number(c.req.param('id'));
  const changed = (n: number) => (n ? { ok: true as const } : { error: 'Post not found, or it can no longer be changed.' });

  own.patch('/posts/:id', async (c) => {
    const { db } = c.var.deps;
    const edit = editSchema.safeParse(await c.req.json().catch(() => null));
    if (!edit.success) return c.json({ error: edit.error.issues[0].message }, 400);
    const { rows } = await db.execute({ sql: "SELECT * FROM posts WHERE id = ? AND status = 'ready'", args: [idOf(c)] });
    if (!rows[0]) return c.json(changed(0), 409);
    const draft = { ...JSON.parse(String(rows[0].draft)), ...edit.data };
    await db.execute({ sql: 'UPDATE posts SET draft = ?, revision = revision + 1 WHERE id = ?', args: [JSON.stringify(draft), idOf(c)] });
    return c.json({ ok: true });
  });

  own.post('/posts/:id/posted', async (c) => {
    const parsed = postedSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Enter a valid https link, or leave it empty.' }, 400);
    const r = await c.var.deps.db.execute({
      sql: "UPDATE posts SET status = 'posted', post_url = ?, posted_at = ? WHERE id = ? AND status != 'posted'",
      args: [parsed.data.url, parsed.data.postedAt, idOf(c)],
    });
    return c.json(changed(r.rowsAffected), r.rowsAffected ? 200 : 409);
  });

  for (const [path, from, to] of [['skip', 'ready', 'skipped'], ['restore', 'skipped', 'ready']] as const) {
    own.post(`/posts/:id/${path}`, async (c) => {
      const r = await c.var.deps.db.execute({ sql: 'UPDATE posts SET status = ? WHERE id = ? AND status = ?', args: [to, idOf(c), from] });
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

  own.put('/settings', async (c) => {
    const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: parsed.error.issues[0].message }, 400);
    const { db } = c.var.deps;
    await saveSettings(db, parsed.data);
    // A footer change applies to every post not yet published.
    await db.execute({ sql: "UPDATE posts SET footer = ?, revision = revision + 1 WHERE status = 'ready' AND footer != ?", args: [parsed.data.footer, parsed.data.footer] });
    return c.json({ ok: true });
  });

  own.post('/analytics', async (c) => {
    try {
      const top = parseAnalytics(new Uint8Array(await c.req.arrayBuffer()));
      await importAnalytics(c.var.deps.db, top);
      return c.json({ ok: true, imported: top.length });
    } catch {
      return c.json({ error: 'Could not read that file. Upload the .xlsx from LinkedIn content analytics.' }, 400);
    }
  });

  app.route('/', own);
  return app;
}
