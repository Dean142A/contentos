// Usage: pnpm ingest <Shares.csv> <AggregateAnalytics.xlsx>
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { historyRows, importAnalytics, importShares, migrate } from '../server/db';
import { parseAnalytics, parseShares } from '../shared/linkedin';

const [sharesPath, analyticsPath] = process.argv.slice(2);
if (!sharesPath || !analyticsPath) throw new Error('Usage: pnpm ingest <Shares.csv> <analytics.xlsx>');

mkdirSync('data', { recursive: true });
const db = createClient({ url: process.env.BUNNY_DATABASE_URL || 'file:data/local.db', authToken: process.env.BUNNY_DATABASE_AUTH_TOKEN });
await migrate(db);
const shares = parseShares(readFileSync(sharesPath, 'utf8'));
await importShares(db, shares);
const top = parseAnalytics(readFileSync(analyticsPath));
await importAnalytics(db, top);

// First production setup: carry over drafts already made locally.
if (process.env.BUNNY_DATABASE_URL && existsSync('data/local.db')) {
  const local = createClient({ url: 'file:data/local.db' });
  const { rows } = await local.execute('SELECT local_date, status, draft, footer, post_url, posted_at, created_at FROM posts');
  for (const r of rows) {
    await db.execute({
      sql: 'INSERT OR IGNORE INTO posts (local_date, status, draft, footer, post_url, posted_at, created_at) VALUES (?,?,?,?,?,?,?)',
      args: [r.local_date, r.status, r.draft, r.footer, r.post_url, r.posted_at, r.created_at],
    });
  }
}

const rows = await historyRows(db);
console.log({ sharesRead: shares.length, topPostsRead: top.length, storedPosts: rows.length, withImpressions: rows.filter((r) => r.impressions !== null).length });
