/** LinkedIn's official member APIs: OAuth, Images (/rest/images) and Posts (/rest/posts). */
export const LINKEDIN_VERSION = '202611';
export const SCOPES = 'openid profile w_member_social';
export const MAX_COMMENTARY = 3000;

export type Fetch = typeof fetch;

/** `commentary` uses LinkedIn's "little text" format: every reserved character must be escaped. */
export const escapeCommentary = (text: string) => text.replace(/[\\|{}@[\]()<>#*_~]/g, '\\$&');

export const authorizeUrl = (clientId: string, redirectUri: string, state: string) =>
  `https://www.linkedin.com/oauth/v2/authorization?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, state, scope: SCOPES })}`;

export async function exchangeCode(f: Fetch, p: { code: string; clientId: string; clientSecret: string; redirectUri: string }) {
  const res = await f('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: p.code, client_id: p.clientId, client_secret: p.clientSecret, redirect_uri: p.redirectUri }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string };
    throw new Error(`LinkedIn refused the sign-in (${res.status} ${body.error ?? ''}: ${body.error_description ?? ''}).`);
  }
  const token = (await res.json()) as { access_token: string; expires_in: number };
  const me = await f('https://api.linkedin.com/v2/userinfo', { headers: { authorization: `Bearer ${token.access_token}` } });
  if (!me.ok) throw new Error(`LinkedIn profile lookup failed (${me.status}).`);
  const profile = (await me.json()) as { sub: string; name?: string };
  return { accessToken: token.access_token, expiresIn: token.expires_in, personId: profile.sub, name: profile.name ?? 'LinkedIn member' };
}

/** `unknown` means the post may or may not exist, so it must never be retried automatically. */
export class PublishError extends Error {
  constructor(message: string, readonly kind: 'retry' | 'rejected' | 'unknown') { super(message); }
}

const apiHeaders = (token: string) => ({
  authorization: `Bearer ${token}`, 'Linkedin-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0', 'content-type': 'application/json',
});

const detail = async (res: Response) => `${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`;

export async function publishImagePost(f: Fetch, p: { token: string; personId: string; caption: string; png: Uint8Array; altText: string }) {
  const author = `urn:li:person:${p.personId}`;
  const commentary = escapeCommentary(p.caption);
  if (p.caption.length > MAX_COMMENTARY) throw new PublishError(`Caption is over ${MAX_COMMENTARY} characters.`, 'rejected');

  // Nothing is visible on LinkedIn until the final call, so failures up to there are safe to retry.
  let image: string;
  try {
    const init = await f('https://api.linkedin.com/rest/images?action=initializeUpload', {
      method: 'POST', headers: apiHeaders(p.token), body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
    });
    if (!init.ok) throw new PublishError(`Image upload was refused: ${await detail(init)}`, 'retry');
    const { value } = (await init.json()) as { value: { uploadUrl: string; image: string } };
    const put = await f(value.uploadUrl, { method: 'PUT', headers: { authorization: `Bearer ${p.token}` }, body: p.png as Uint8Array<ArrayBuffer> });
    if (!put.ok) throw new PublishError(`Image upload failed: ${await detail(put)}`, 'retry');
    image = value.image;
  } catch (e) {
    throw e instanceof PublishError ? e : new PublishError('Could not reach LinkedIn to upload the image.', 'retry');
  }

  let res: Response;
  try {
    res = await f('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: apiHeaders(p.token),
      body: JSON.stringify({
        author, commentary, visibility: 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        content: { media: { id: image, altText: p.altText } },
        lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
      }),
    });
  } catch {
    throw new PublishError('LinkedIn did not answer. Check your profile before doing anything else.', 'unknown');
  }
  if (res.status >= 500) throw new PublishError(`LinkedIn errored (${res.status}). Check your profile before doing anything else.`, 'unknown');
  if (!res.ok) throw new PublishError(`LinkedIn rejected the post: ${await detail(res)}`, 'rejected');
  const id = res.headers.get('x-restli-id');
  return { url: id ? `https://www.linkedin.com/feed/update/${id}/` : null };
}
