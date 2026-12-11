import { mkdirSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createClient } from '@libsql/client';
import { Hono } from 'hono';
import { createApp } from './app';
import { migrate } from './db';

mkdirSync('data', { recursive: true });
const db = createClient({ url: process.env.BUNNY_DATABASE_URL || 'file:data/local.db', authToken: process.env.BUNNY_DATABASE_AUTH_TOKEN });
await migrate(db);

const api = createApp(() => ({
  db,
  env: { APP_PASSCODE: process.env.APP_PASSCODE ?? '', SESSION_SECRET: process.env.SESSION_SECRET ?? '', INGEST_TOKEN: process.env.INGEST_TOKEN ?? '' },
}));

const server = new Hono();
server.route('/', api);
server.use('*', serveStatic({ root: './dist' }));
server.get('*', serveStatic({ path: './dist/index.html' }));

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: server.fetch, port, hostname: '127.0.0.1' });
console.log(`ContentOS on http://localhost:${port}`);
