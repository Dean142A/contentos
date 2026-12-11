import puppeteer, { type BrowserWorker } from '@cloudflare/puppeteer';
import { createClient } from '@libsql/client/web';
import { createApp, type Env } from './app';
import { migrate, type Db } from './db';
import { publishDue, type Render } from './publisher';
import { notifier } from './push';
import { remind } from './reminders';

interface WorkerEnv extends Env {
  BUNNY_DATABASE_URL: string; BUNNY_DATABASE_AUTH_TOKEN: string;
  LINKEDIN_CLIENT_ID?: string; LINKEDIN_CLIENT_SECRET?: string;
  APP_ORIGIN: string; BROWSER: BrowserWorker;
}

// Remember only that the schema is in place. A promise shared between requests can hang a Worker
// if the request that created it is cancelled.
let migrated = false;

async function database(env: WorkerEnv): Promise<Db> {
  const db = createClient({ url: env.BUNNY_DATABASE_URL, authToken: env.BUNNY_DATABASE_AUTH_TOKEN });
  if (!migrated) {
    await migrate(db);
    migrated = true;
  }
  return db;
}

const renderer = (env: WorkerEnv): Render => async (image, who) => {
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.goto(`${env.APP_ORIGIN}/render`, { waitUntil: 'networkidle0' });
    await page.waitForFunction('typeof window.renderCard === "function"');
    const base64 = (await page.evaluate(
      (i, w) => (window as unknown as { renderCard: (a: unknown, b: unknown) => Promise<string> }).renderCard(i, w),
      image, { displayName: who.displayName, handle: who.handle, avatar: who.avatar },
    )) as string;
    return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  } finally {
    await browser.close();
  }
};

const app = createApp(async (c) => {
  const env = c.env as WorkerEnv;
  const { LINKEDIN_CLIENT_ID: clientId, LINKEDIN_CLIENT_SECRET: clientSecret } = env;
  const db = await database(env);
  return {
    db,
    notify: notifier(db, env.SESSION_SECRET, (...args) => fetch(...args), env.APP_ORIGIN),
    env: { APP_PASSCODE: env.APP_PASSCODE, SESSION_SECRET: env.SESSION_SECRET, INGEST_TOKEN: env.INGEST_TOKEN },
    render: renderer(env),
    linkedin: clientId && clientSecret ? { clientId, clientSecret } : undefined,
  };
});

const configured = (env: WorkerEnv) => !!env.BUNNY_DATABASE_URL && !!env.BUNNY_DATABASE_AUTH_TOKEN;

export default {
  fetch(request: Request, env: WorkerEnv, ctx: Parameters<typeof app.fetch>[2]) {
    if (!configured(env)) return Response.json({ error: 'Server secrets are not configured.' }, { status: 500 });
    return app.fetch(request, env, ctx);
  },
  async scheduled(_event: unknown, env: WorkerEnv) {
    if (!configured(env) || !env.SESSION_SECRET) return;
    const db = await database(env);
    const fetcher: typeof fetch = (...args) => fetch(...args);
    const outcome = await publishDue({ db, secret: env.SESSION_SECRET, render: renderer(env), fetcher });
    if (outcome !== 'idle') console.log(`publish: ${outcome}`);
    // After publishing, so a notification problem can never delay a post.
    await remind({ db, notify: notifier(db, env.SESSION_SECRET, fetcher, env.APP_ORIGIN) }).catch((e: Error) => console.error('remind failed', e.message));
  },
};
