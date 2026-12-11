import { createClient } from '@libsql/client/web';
import { createApp, type Env } from './app';
import { migrate, type Db } from './db';

interface WorkerEnv extends Env { BUNNY_DATABASE_URL: string; BUNNY_DATABASE_AUTH_TOKEN: string }

let ready: Promise<Db> | undefined;

const app = createApp(async (c) => {
  const env = c.env as WorkerEnv;
  ready ??= (async () => {
    const db = createClient({ url: env.BUNNY_DATABASE_URL, authToken: env.BUNNY_DATABASE_AUTH_TOKEN });
    await migrate(db);
    return db;
  })().catch((e) => { ready = undefined; throw e; });
  return { db: await ready, env: { APP_PASSCODE: env.APP_PASSCODE, SESSION_SECRET: env.SESSION_SECRET, INGEST_TOKEN: env.INGEST_TOKEN } };
});

export default {
  fetch(request: Request, env: WorkerEnv, ctx: Parameters<typeof app.fetch>[2]) {
    if (!env.BUNNY_DATABASE_URL || !env.BUNNY_DATABASE_AUTH_TOKEN) {
      return Response.json({ error: 'Server secrets are not configured.' }, { status: 500 });
    }
    return app.fetch(request, env, ctx);
  },
};
