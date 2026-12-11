import type { Client, Row } from '@libsql/client/web';
import { draftSchema, settingsSchema, type Post, type Settings } from '../shared/post';
import { classifyFormat, classifyTopic } from '../shared/classify';
import type { SharedPost, TopPost } from '../shared/linkedin';
import type { HistoryRow } from '../shared/strategy';

export type Db = Pick<Client, 'execute' | 'batch'>;

export async function migrate(db: Db) {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY, local_date TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'ready',
      draft TEXT NOT NULL, footer TEXT NOT NULL, post_url TEXT, posted_at TEXT,
      impressions INTEGER, engagements INTEGER, revision INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS history (
      share_id TEXT PRIMARY KEY, url TEXT NOT NULL, published_on TEXT NOT NULL, text TEXT NOT NULL,
      topic TEXT NOT NULL, format TEXT NOT NULL, impressions INTEGER, engagements INTEGER)`,
    `CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS linkedin (
      id INTEGER PRIMARY KEY CHECK (id = 1), token TEXT NOT NULL, person_id TEXT NOT NULL, name TEXT NOT NULL,
      expires_at TEXT NOT NULL, auto_since TEXT)`,
    `CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS vapid (id INTEGER PRIMARY KEY CHECK (id = 1), public_key TEXT NOT NULL, private_key TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS notices (key TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL)`,
  ], 'write');
  // Columns added after the first release.
  for (const column of ['attempts INTEGER NOT NULL DEFAULT 0', 'publish_error TEXT']) {
    await db.execute(`ALTER TABLE posts ADD COLUMN ${column}`).catch((e: Error) => {
      if (!/duplicate column/i.test(e.message)) throw e;
    });
  }
}

export async function getLinkedin(db: Db) {
  const { rows } = await db.execute('SELECT * FROM linkedin WHERE id = 1');
  const r = rows[0];
  return r ? { token: String(r.token), personId: String(r.person_id), name: String(r.name), expiresAt: String(r.expires_at), autoSince: r.auto_since === null ? null : String(r.auto_since) } : null;
}

export async function getSettings(db: Db): Promise<Settings> {
  const { rows } = await db.execute('SELECT json FROM settings WHERE id = 1');
  return settingsSchema.parse(rows[0] ? JSON.parse(String(rows[0].json)) : {});
}

export async function saveSettings(db: Db, s: Settings) {
  await db.execute({ sql: 'INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json', args: [JSON.stringify(s)] });
}

const num = (v: Row[string]) => (v === null ? null : Number(v));
const str = (v: Row[string]) => (v === null ? null : String(v));

export function toPost(r: Row): Post {
  return {
    ...draftSchema.parse(JSON.parse(String(r.draft))),
    id: Number(r.id), status: String(r.status) as Post['status'], footer: String(r.footer),
    postUrl: str(r.post_url), postedAt: str(r.posted_at), impressions: num(r.impressions),
    engagements: num(r.engagements), revision: Number(r.revision), publishError: r.publish_error === undefined ? null : str(r.publish_error), createdAt: String(r.created_at),
  };
}

/** Adds post text. A post already known only by its analytics URL gets its real text. */
export async function importShares(db: Db, shares: SharedPost[]) {
  const statements = shares.map((s) => ({
    sql: `INSERT INTO history (share_id, url, published_on, text, topic, format) VALUES (?,?,?,?,?,?)
          ON CONFLICT(share_id) DO UPDATE SET text = excluded.text, topic = excluded.topic, format = excluded.format`,
    args: [s.shareId, s.url, s.publishedOn, s.text, classifyTopic(s.text), classifyFormat(s.text)],
  }));
  for (let i = 0; i < statements.length; i += 100) await db.batch(statements.slice(i, i + 100), 'write');
}

const slugText = (url: string) => url.match(/posts\/[^_]+_(.+?)-share-/)?.[1].replace(/-/g, ' ') ?? '';

export async function importAnalytics(db: Db, top: TopPost[]) {
  if (!top.length) return;
  await db.batch(top.map((p) => {
    const text = slugText(p.url);
    return {
      sql: `INSERT INTO history (share_id, url, published_on, text, topic, format, impressions, engagements) VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(share_id) DO UPDATE SET
              impressions = COALESCE(excluded.impressions, impressions), engagements = COALESCE(excluded.engagements, engagements)`,
      args: [p.shareId, p.url, p.publishedOn, text, classifyTopic(text), classifyFormat(text), p.impressions, p.engagements],
    };
  }), 'write');
}

export async function historyRows(db: Db): Promise<(HistoryRow & { text: string; url: string })[]> {
  const { rows } = await db.execute('SELECT topic, format, published_on, impressions, engagements, text, url FROM history');
  return rows.map((r) => ({
    topic: r.topic as HistoryRow['topic'], format: r.format as HistoryRow['format'], publishedOn: String(r.published_on),
    impressions: num(r.impressions), engagements: num(r.engagements), text: String(r.text), url: String(r.url),
  }));
}
