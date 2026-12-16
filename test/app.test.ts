import { createClient } from '@libsql/client';
import { zipSync, strToU8 } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { migrate } from '../server/db';
import { escapeCommentary } from '../server/linkedin';
import { publishDue } from '../server/publisher';
import { isPushEndpoint, notifier, vapidKeys } from '../server/push';
import { remind } from '../server/reminders';
import { learningRows } from '../shared/learning';
import { addDays, DAYS_AHEAD } from '../shared/post';
import { seal } from '../server/vault';
import { parseAnalytics, parseShares } from '../shared/linkedin';
import { laneFor, pickTopic, topicStats } from '../shared/strategy';
import { suggestedTime } from '../shared/post';

const env = { APP_PASSCODE: 'test-passcode-123', SESSION_SECRET: 'test-session-secret-123', INGEST_TOKEN: 'test-ingest-token-123' };
const NOW = new Date('2026-12-11T06:00:00Z');
let app: ReturnType<typeof createApp>;
let testDb: ReturnType<typeof createClient>;

const draft = {
  localDate: '2026-12-11', topic: 'DevOps & Cloud', format: 'scenario',
  hook: 'Your container restarts every six hours and the logs are empty.',
  body: 'Your container restarts every six hours and the logs are empty. '.concat('Check the exit code first because it narrows the search quickly. '.repeat(8)),
  image: { text: ['Your container restarts every six hours. The logs are empty. Why?'], code: null, options: [] },
  answer: 'It is being killed for memory.', altText: 'A card asking why a container restarts.', verification: 'Exit code 137 means SIGKILL.', rationale: '',
};

const call = (path: string, init: RequestInit = {}) => app.request(`/api${path}`, init);
const json = (body: unknown, headers: Record<string, string> = {}, method = 'POST') => ({ method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const bearer = { authorization: `Bearer ${env.INGEST_TOKEN}` };
async function login() {
  const res = await call('/login', json({ passcode: env.APP_PASSCODE }));
  return { cookie: res.headers.get('set-cookie')!.split(';')[0], 'x-contentos': '1' };
}

beforeEach(async () => {
  const db = createClient({ url: ':memory:' });
  // In-memory libsql gives each batch transaction its own database, so run the schema statement by statement.
  await migrate({ execute: db.execute.bind(db), batch: async (s) => { const out = []; for (const q of s) out.push(await db.execute(q as string)); return out; } });
  testDb = db;
  app = createApp(() => ({ db, env, now: () => NOW }));
});

describe('access control', () => {
  it('rejects callers without a session or token', async () => {
    expect((await call('/state')).status).toBe(401);
    expect((await call('/writer/brief')).status).toBe(401);
    expect((await call('/writer/drafts', json(draft))).status).toBe(401);
    expect((await call('/login', json({ passcode: 'wrong' }))).status).toBe(401);
    expect((await call('/state', { headers: { cookie: 'session=9999999999999.forged' } })).status).toBe(401);
  });
  it('requires the app header on writes, and the writer token cannot read the app', async () => {
    const { cookie } = await login();
    expect((await call('/posts/1/skip', { method: 'POST', headers: { cookie } })).status).toBe(403);
    expect((await call('/state', { headers: bearer })).status).toBe(401);
  });
  it('throttles repeated wrong passcodes', async () => {
    for (let i = 0; i < 5; i++) await call('/login', json({ passcode: 'nope' }));
    expect((await call('/login', json({ passcode: env.APP_PASSCODE }))).status).toBe(429);
  });
});

describe('drafts', () => {
  it('stores one per day, applies the chosen footer and records manual posting', async () => {
    expect((await call('/writer/drafts', json(draft, bearer))).status).toBe(201);
    expect((await call('/writer/drafts', json({ ...draft, hook: 'A different hook about DNS caching today.', body: 'Completely different words about DNS resolution. '.repeat(10) }, bearer))).status).toBe(409);
    const headers = await login();
    await call('/settings', json({ footer: 'New footer.' }, headers, 'PUT'));
    let state = await (await call('/state', { headers })).json();
    expect(state.posts[0]).toMatchObject({ status: 'ready', footer: 'New footer.' });
    const id = state.posts[0].id;
    expect((await call(`/posts/${id}/posted`, json({ url: 'javascript:alert(1)', postedAt: NOW.toISOString() }, headers))).status).toBe(400);
    expect((await call(`/posts/${id}/posted`, json({ url: null, postedAt: NOW.toISOString() }, headers))).status).toBe(200);
    expect((await call(`/posts/${id}/skip`, { method: 'POST', headers })).status).toBe(409);
    state = await (await call('/state', { headers })).json();
    expect(state.posts[0]).toMatchObject({ status: 'posted', impressions: null });
  });
  it('rejects oversized cards, past dates and repeats', async () => {
    const wide = { ...draft, image: { ...draft.image, code: { language: 'sql', source: 'x'.repeat(80) } } };
    expect((await call('/writer/drafts', json(wide, bearer))).status).toBe(400);
    expect((await call('/writer/drafts', json({ ...draft, localDate: '2026-12-10' }, bearer))).status).toBe(400);
    await call('/writer/drafts', json(draft, bearer));
    expect((await call('/writer/drafts', json({ ...draft, localDate: '2026-12-12' }, bearer))).status).toBe(409);
    expect((await call('/writer/drafts', json({ ...draft, localDate: '2027-02-01' }, bearer))).status).toBe(400); // past the 30 days ahead
    expect((await call('/writer/drafts', json({ ...draft, localDate: '2026-12-13', format: 'quiz' }, bearer))).status).toBe(400);
  });
});

describe('imports and strategy', () => {
  it('suggests a varying time between 4:30 and 6:00 PM', () => {
    const times = Array.from({ length: 91 }, (_, i) => suggestedTime(new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10)));
    expect(new Set(times).size).toBe(91);
    for (const t of times) expect(t).toMatch(/^(4:[3-5]\d|5:\d\d|6:00) PM$/);
  });
  it('keeps missing metrics as null', () => {
    const cell = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
    const url = 'https://www.linkedin.com/posts/x_a-b-share-7496614309083615233-Z9hp';
    const xlsx = zipSync({
      'xl/workbook.xml': strToU8('<sheets><sheet name="TOP POSTS" sheetId="1"/></sheets>'),
      'xl/worksheets/sheet1.xml': strToU8(`<row r="4">${cell('A4', url)}${cell('B4', '8/21/2026')}${cell('C4', '1440')}</row>`),
    });
    expect(parseAnalytics(xlsx)).toEqual([{ url, shareId: '7496614309083615233', publishedOn: '2026-08-21', engagements: 1440, impressions: null }]);
  });
  it('restores caption line breaks from the LinkedIn CSV', () => {
    const csv = 'Date,ShareLink,ShareCommentary\n2026-01-02 10:00:00,https://x/urn%3Ali%3Ashare%3A7522680481440669696,"One""\n""""\n""Two, ""quoted"""\n';
    expect(parseShares(csv)[0].text).toBe('One\n\nTwo, "quoted"');
  });
  it('ignores posts outside the 300 day window and splits lanes 70/20/10', () => {
    const row = { topic: 'AI', format: 'scenario', impressions: 10, engagements: 1 } as const;
    expect(topicStats([{ ...row, publishedOn: '2025-01-01' }], '2026-12-11')).toEqual([]);
    const lanes = Array.from({ length: 10 }, (_, i) => laneFor(`2026-12-${String(i + 1).padStart(2, '0')}`));
    expect([lanes.filter((l) => l === 'proven').length, lanes.filter((l) => l === 'variation').length]).toEqual([7, 2]);
  });
});

describe('auto-posting', () => {
  const DUE = new Date('2026-12-11T16:30:00Z'); // 5:30 PM in Lagos, after the 5:00 PM slot
  const render = async () => new Uint8Array([137, 80, 78, 71]);
  const linkedin = (post: () => Response | Promise<Response>) => {
    const calls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('initializeUpload')) return Response.json({ value: { uploadUrl: 'https://upload.test/x', image: 'urn:li:image:1' } });
      if (url.startsWith('https://upload.test')) return new Response(null, { status: 201 });
      return post();
    }) as typeof fetch;
    return { calls, fetcher };
  };
  const ok = () => new Response(null, { status: 201, headers: { 'x-restli-id': 'urn:li:share:1' } });
  async function connect(autoSince: string | null) {
    await call('/writer/drafts', json(draft, bearer));
    await testDb.execute({ sql: 'INSERT INTO linkedin VALUES (1,?,?,?,?,?)', args: [await seal(env.SESSION_SECRET, 'tok'), 'abc', 'Dean', '2027-01-01T00:00:00Z', autoSince] });
  }
  const run = (fetcher: typeof fetch, now = DUE) => publishDue({ db: testDb, secret: env.SESSION_SECRET, render, fetcher, now });
  const status = async () => String((await testDb.execute('SELECT status FROM posts')).rows[0].status);

  it('publishes once, only when switched on before today and after the slot', async () => {
    const li = linkedin(ok);
    await connect('2026-12-11');
    expect(await run(li.fetcher)).toBe('idle');
    await testDb.execute("UPDATE linkedin SET auto_since = '2026-12-10'");
    expect(await run(li.fetcher, new Date('2026-12-11T15:00:00Z'))).toBe('idle');
    expect(await run(li.fetcher, new Date('2026-12-11T20:00:00Z'))).toBe('idle');
    expect(li.calls).toEqual([]);
    expect(await Promise.all([run(li.fetcher), run(li.fetcher)])).toContain('posted');
    expect(await run(li.fetcher)).toBe('idle');
    expect(li.calls.filter((u) => u.endsWith('/rest/posts'))).toHaveLength(1);
    expect(await status()).toBe('posted');
  });
  it('never retries when the outcome is unknown', async () => {
    const li = linkedin(() => new Response(null, { status: 502 }));
    await connect('2026-12-10');
    expect(await run(li.fetcher)).toBe('unknown');
    expect(await run(li.fetcher)).toBe('idle');
    expect(await status()).toBe('unknown');
  });
  it('stops after a rejection and escapes reserved characters', async () => {
    const li = linkedin(() => new Response('bad', { status: 422 }));
    await connect('2026-12-10');
    expect(await run(li.fetcher)).toBe('rejected');
    expect(await run(li.fetcher)).toBe('idle');
    expect(await status()).toBe('ready');
    expect(escapeCommentary('COUNT(*) on customer_id #1')).toBe('COUNT\\(\\*\\) on customer\\_id \\#1');
  });
});

it('never picks the topic that went out last', () => {
  const stat = (topic: 'AI' | 'Security' | 'Python') => ({ topic, posts: 1, hits: 1, hitRate: 1, medianImpressions: 1, score: 1 });
  const stats = [stat('AI'), stat('Security'), stat('Python')];
  for (let d = 1; d <= 10; d++) expect(pickTopic(stats, ['Security'], `2026-12-${String(d).padStart(2, '0')}`).topic).not.toBe('Security');
});

it('does not accept the OAuth state as a login session', async () => {
  app = createApp(() => ({ db: testDb, env, linkedin: { clientId: 'id', clientSecret: 'secret' } }));
  const headers = await login();
  const res = await call('/linkedin/connect', { headers });
  const state = new URL(res.headers.get('location')!).searchParams.get('state');
  expect((await call('/state', { headers: { cookie: `session=${state}` } })).status).toBe(401);
});

describe('drafts ahead, approval and learning', () => {
  const brief = async () => (await call('/writer/brief', { headers: bearer })).json() as Promise<{ date: string; alreadyDone: boolean; remaining: number; format: string }>;
  const words = ['alpha', 'bravo', 'carbon', 'delta'];
  const varied = (i: number) => ({ ...draft, localDate: `2026-12-${11 + i}`, hook: `A ${words[i]} failure nobody expected here.`, body: `The ${words[i]} case ${words[i]} shows ${words[i]} behaviour. `.repeat(12) });

  it('asks for the next missing day, up to a month ahead', async () => {
    for (let i = 0; i < 4; i++) {
      expect(await brief()).toMatchObject({ date: `2026-12-${11 + i}`, alreadyDone: false, remaining: DAYS_AHEAD + 1 - i });
      expect((await call('/writer/drafts', json(varied(i), bearer))).status).toBe(201);
    }
    expect(await brief()).toMatchObject({ date: '2026-12-15', alreadyDone: false, remaining: DAYS_AHEAD - 3 });
  });

  it('accepts a draft for the last day the brief looks ahead, and refuses one past it', async () => {
    const last = addDays('2026-12-11', DAYS_AHEAD);
    expect((await call('/writer/drafts', json({ ...varied(0), localDate: last }, bearer))).status).toBe(201);
    const past = await call('/writer/drafts', json({ ...varied(1), localDate: addDays(last, 1) }, bearer));
    expect(past.status).toBe(400);
    expect(await past.json()).toMatchObject({ error: `localDate is more than ${DAYS_AHEAD} days ahead.` });
  });

  it('holds a draft with unverified claims until it is approved', async () => {
    const res = await call('/writer/drafts', json({ ...draft, unverified: ['MySQL behaves the same way.'] }, bearer));
    expect(await res.json()).toMatchObject({ status: 'held' });
    await testDb.execute({ sql: 'INSERT INTO linkedin VALUES (1,?,?,?,?,?)', args: [await seal(env.SESSION_SECRET, 'tok'), 'abc', 'Dean', '2027-01-01T00:00:00Z', '2026-12-10'] });
    const never = (async () => { throw new Error('must not be called'); }) as unknown as typeof fetch;
    expect(await publishDue({ db: testDb, secret: env.SESSION_SECRET, render: async () => new Uint8Array(), fetcher: never, now: new Date('2026-12-11T16:30:00Z') })).toBe('idle');
    const headers = await login();
    expect((await call('/posts/1/approve', { method: 'POST', headers })).status).toBe(200);
    expect(String((await testDb.execute('SELECT status FROM posts')).rows[0].status)).toBe('ready');
  });

  it('counts published posts, but not as misses before an export covers them', () => {
    const old = { topic: 'AI', format: 'scenario', publishedOn: '2026-11-01', impressions: 9000, engagements: 10, text: 'old', url: 'https://x/share-7496614309083615233' } as const;
    const post = { ...draft, topic: 'Security', status: 'posted', localDate: '2026-12-11', footer: '', postUrl: null, impressions: null, engagements: null } as never;
    expect(learningRows([old], [post]).scored).toHaveLength(1);
    expect(learningRows([old], [post]).all).toHaveLength(2);
    expect(learningRows([old], [{ ...(post as object), impressions: 500 } as never]).scored).toHaveLength(2);
  });
});

describe('notifications', () => {
  it('accepts only browser push services', () => {
    expect(isPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isPushEndpoint('https://evil.example/push.apple.com')).toBe(false);
    expect(isPushEndpoint('http://web.push.apple.com/abc')).toBe(false);
  });

  it('sends each notice once with a valid signature and drops dead devices', async () => {
    const seen: string[] = [];
    let status = 201;
    const fetcher = (async (_: unknown, init: RequestInit) => { seen.push(new Headers(init.headers).get('authorization')!); return new Response(null, { status }); }) as typeof fetch;
    await testDb.execute("INSERT INTO push_subs VALUES ('https://web.push.apple.com/abc', 'now')");
    const notify = notifier(testDb, env.SESSION_SECRET, fetcher, 'https://example.test');
    await notify({ key: 'a', title: 't', body: 'b' });
    await notify({ key: 'a', title: 't', body: 'b' });
    expect(seen).toHaveLength(1);
    const [, jwt, k] = seen[0].match(/^vapid t=(.+), k=(.+)$/)!;
    expect(k).toBe((await vapidKeys(testDb, env.SESSION_SECRET)).publicKey);
    const [head, body, signature] = jwt.split('.');
    const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', bytes(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(signature), new TextEncoder().encode(`${head}.${body}`))).toBe(true);
    status = 410;
    await notify({ key: 'b', title: 't', body: 'b' });
    expect((await testDb.execute('SELECT * FROM push_subs')).rows).toHaveLength(0);
  });

  it('warns when no draft has arrived by 4 PM', async () => {
    const keys: string[] = [];
    const notify = async (n: { key: string }) => { keys.push(n.key); };
    await remind({ db: testDb, notify, now: new Date('2026-12-11T14:00:00Z') });
    await remind({ db: testDb, notify, now: new Date('2026-12-11T15:00:00Z') });
    expect(keys).toEqual(['nodraft-2026-12-11']);
  });
});
