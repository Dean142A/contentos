import { localDate, localMinutes, isDue } from '../shared/post';
import { getLinkedin, getSettings, type Db } from './db';
import type { Notify } from './push';

/** Things worth interrupting Dean for. Each is sent at most once a day. */
export async function remind({ db, notify, now = new Date() }: { db: Db; notify: Notify; now?: Date }) {
  const settings = await getSettings(db);
  const today = localDate(settings.timezone, now);
  const minutes = localMinutes(settings.timezone, now);
  const account = await getLinkedin(db);
  const { rows } = await db.execute({ sql: 'SELECT status, publish_error FROM posts WHERE local_date = ?', args: [today] });
  const status = rows[0] ? String(rows[0].status) : null;

  if (status === 'posted' && account?.autoSince) await notify({ key: `posted-${today}`, title: 'Posted to LinkedIn', body: 'Today’s post is live. Have a look.' });
  if (status === 'unknown') await notify({ key: `unknown-${today}`, title: 'Check LinkedIn', body: 'It is unclear whether today’s post went out.' });
  if (status === 'ready' && rows[0].publish_error) await notify({ key: `failed-${today}`, title: 'Posting failed', body: String(rows[0].publish_error).slice(0, 120) });
  if (status === 'held' && isDue(today, settings.timezone, now)) await notify({ key: `held-${today}`, title: 'Approve today’s post', body: 'It is held and will not go out unless you approve it before 6:30 PM.' });
  if (!status && minutes >= 16 * 60) await notify({ key: `nodraft-${today}`, title: 'No draft for today', body: 'The writer has not delivered. Check the scheduled task or your Claude limit.' });
  if (account && Date.parse(account.expiresAt) - now.getTime() < 7 * 864e5 && minutes >= 9 * 60) {
    await notify({ key: `expiry-${today}`, title: 'Reconnect LinkedIn', body: 'LinkedIn access ends soon. Reconnect in Settings to keep auto-posting.' });
  }
}
