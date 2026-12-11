const enc = new TextEncoder();

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)))));
}

/** Constant-time comparison via fixed-length digests. */
export async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all([hmac('cmp', a), hmac('cmp', b)]);
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

export const SESSION_DAYS = 90;

export async function createSession(secret: string, now = Date.now()) {
  const expires = String(now + SESSION_DAYS * 864e5);
  return `${expires}.${await hmac(secret, expires)}`;
}

export async function validSession(secret: string, token: string | undefined, now = Date.now()) {
  const [expires, signature] = token?.split('.') ?? [];
  if (!expires || !signature || Number(expires) < now) return false;
  return safeEqual(signature, await hmac(secret, expires));
}
