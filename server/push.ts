import type { Db } from './db';
import { open, seal } from './vault';
import type { Fetch } from './linkedin';

const enc = new TextEncoder();
const b64u = (data: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Only real browser push services, so a stored endpoint cannot aim the server elsewhere. */
export const isPushEndpoint = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
};

/** The signing key is made on first use and stored encrypted; nobody has to set it up. */
export async function vapidKeys(db: Db, secret: string) {
  const read = async () => (await db.execute('SELECT public_key, private_key FROM vapid WHERE id = 1')).rows[0];
  let row = await read();
  if (!row) {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const publicKey = b64u((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
    const privateKey = await seal(secret, JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)));
    await db.execute({ sql: 'INSERT OR IGNORE INTO vapid (id, public_key, private_key) VALUES (1,?,?)', args: [publicKey, privateKey] });
    row = await read();
  }
  return { publicKey: String(row.public_key), privateKey: String(row.private_key) };
}

async function authorization(db: Db, secret: string, endpoint: string, subject: string) {
  const keys = await vapidKeys(db, secret);
  const key = await crypto.subtle.importKey('jwk', JSON.parse(await open(secret, keys.privateKey)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o: object) => b64u(enc.encode(JSON.stringify(o)));
  const data = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(data));
  return `vapid t=${data}.${b64u(signature)}, k=${keys.publicKey}`;
}

export interface Notice { key: string; title: string; body: string }
export type Notify = (notice: Notice) => Promise<void>;

/**
 * Records the notice once per key, then wakes each device with an empty push.
 * The service worker fetches the text itself, so nothing is sent through the push service.
 */
export const notifier = (db: Db, secret: string, fetcher: Fetch, subject: string): Notify => async ({ key, title, body }) => {
  const added = await db.execute({ sql: 'INSERT OR IGNORE INTO notices (key, title, body, created_at) VALUES (?,?,?,?)', args: [key, title, body, new Date().toISOString()] });
  if (!added.rowsAffected) return;
  const { rows } = await db.execute('SELECT endpoint FROM push_subs');
  for (const r of rows) {
    const endpoint = String(r.endpoint);
    try {
      const res = await fetcher(endpoint, { method: 'POST', headers: { authorization: await authorization(db, secret, endpoint, subject), TTL: '86400', Urgency: 'high' } });
      if (res.status === 404 || res.status === 410) await db.execute({ sql: 'DELETE FROM push_subs WHERE endpoint = ?', args: [endpoint] });
      else if (!res.ok) console.error('push failed', res.status);
    } catch (e) {
      console.error('push failed', (e as Error).message);
    }
  }
};
