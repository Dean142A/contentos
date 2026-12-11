import { createClient } from '@libsql/client';
import { zipSync, strToU8 } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { migrate } from '../server/db';
import { parseAnalytics, parseShares } from '../shared/linkedin';
import { laneFor, topicStats } from '../shared/strategy';
import { suggestedTime } from '../shared/post';

const env = { APP_PASSCODE: 'test-passcode-123', SESSION_SECRET: 'test-session-secret-123', INGEST_TOKEN: 'test-ingest-token-123' };
const NOW = new Date('2026-12-11T06:00:00Z');
let app: ReturnType<typeof createApp>;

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
