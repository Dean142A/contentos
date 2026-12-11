import { fullCaption, isDue, localDate, type CardImage, type Settings } from '../shared/post';
import { getLinkedin, getSettings, toPost, type Db } from './db';
import { publishImagePost, PublishError, type Fetch } from './linkedin';
import { open } from './vault';

export type Render = (image: CardImage, who: Pick<Settings, 'displayName' | 'handle' | 'avatar'>) => Promise<Uint8Array>;
const MAX_ATTEMPTS = 3;

/** Called on a timer. Publishes today's post once, if auto-posting is on and its time has come. */
export async function publishDue({ db, secret, render, fetcher, now = new Date() }:
  { db: Db; secret: string; render: Render; fetcher: Fetch; now?: Date }) {
  const settings = await getSettings(db);
  const account = await getLinkedin(db);
  const today = localDate(settings.timezone, now);
  if (!account?.autoSince || today <= account.autoSince || account.expiresAt <= now.toISOString()) return 'idle';
  if (!isDue(today, settings.timezone, now)) return 'idle';

  // Claim atomically: only one run can move the post out of "ready".
  const claim = await db.execute({
    sql: "UPDATE posts SET status = 'publishing', attempts = attempts + 1 WHERE local_date = ? AND status = 'ready' AND attempts < ? RETURNING *",
    args: [today, MAX_ATTEMPTS],
  });
  if (!claim.rows[0]) return 'idle';
  const post = toPost(claim.rows[0]);
  const finish = (sql: string, ...args: (string | number | null)[]) => db.execute({ sql: `UPDATE posts SET ${sql} WHERE id = ?`, args: [...args, post.id] });

  try {
    let png: Uint8Array;
    let token: string;
    try {
      png = await render(post.image, settings);
      token = await open(secret, account.token);
    } catch (e) {
      throw new PublishError(`Could not prepare the post: ${(e as Error).message}`, 'retry');
    }
    const { url } = await publishImagePost(fetcher, { token, personId: account.personId, caption: fullCaption(post), png, altText: post.altText });
    await finish("status = 'posted', post_url = ?, posted_at = ?, publish_error = NULL", url, now.toISOString());
    return 'posted';
  } catch (e) {
    const error = e instanceof PublishError ? e : new PublishError('Unexpected publishing error. Check your profile.', 'unknown');
    if (error.kind === 'unknown') await finish("status = 'unknown', publish_error = ?", error.message);
    else if (error.kind === 'rejected') await finish("status = 'ready', attempts = ?, publish_error = ?", MAX_ATTEMPTS, error.message);
    else await finish("status = 'ready', publish_error = ?", error.message);
    return error.kind;
  }
}
