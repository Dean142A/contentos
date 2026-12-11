import { useState } from 'react';
import type { Settings as S } from '../../shared/post';
import { api, type AppState } from '../api';
import { ConfirmSheet } from '../components/molecules';
import { InstallApp } from '../components/organisms/InstallApp';
import { Notifications } from '../components/organisms/Notifications';

const FOOTERS = [
  ['Short', 'Sign-off only', "I'm Dean Ogude, until next time."],
  ['Services', 'With your pitch', "I'm Dean Ogude. I create websites and creative brand designs to help your next web project make 10x more sales, as well as deliver a better experience for your brand. I also offer a free 20-minute consultation for both brand owners and beginners in tech to help get clarity on their brand and direction. Until next time."],
] as const;

/** Square-crops and shrinks a photo so it fits comfortably in the settings row. */
async function toAvatar(file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 400 });
  const side = Math.min(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 400, 400);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export function Settings({ initial, latest, linkedin, run, offline, signOut, toast }:
  { initial: S; latest: number | undefined; linkedin: AppState['linkedin']; run: (t: () => Promise<unknown>, d?: string) => Promise<boolean>; offline: boolean; signOut: () => void; toast: (m: string) => void }) {
  const [s, setS] = useState(initial);
  const set = <K extends keyof S>(key: K, value: S[K]) => setS((p) => ({ ...p, [key]: value }));

  return (
    <>
      <h1 className="page-title">Settings</h1>
      <form className="card" style={{ maxWidth: 665 }} onSubmit={(e) => { e.preventDefault(); void run(() => api('/settings', 'PUT', s), 'Settings saved'); }}>
        <h2>Brand</h2>
        <p className="sub">Used on every image and caption.</p>
        <div className="step-body">
          <span>Footer</span>
          <div className="segmented">
            {FOOTERS.map(([name, hint, text]) => (
              <button key={name} type="button" aria-pressed={s.footer === text} onClick={() => set('footer', text)}>{name}<small>{hint}</small></button>
            ))}
          </div>
          <textarea className="input" rows={5} aria-label="Footer text" value={s.footer} onChange={(e) => set('footer', e.target.value)} />
          <label className="field">Handle (optional, shown under your name)<input className="input" value={s.handle} onChange={(e) => set('handle', e.target.value)} placeholder="Leave empty to hide" /></label>
          <label className="field">Profile photo
            <input className="input" type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => {
              const picked = e.target.files?.[0];
              if (picked) set('avatar', await toAvatar(picked).catch(() => { toast('Could not read that image.'); return s.avatar; }));
            }} />
          </label>
          {s.avatar && <button type="button" className="btn" onClick={() => set('avatar', '')}>Remove photo</button>}
          <label className="field">Timezone<input className="input" value={s.timezone} onChange={(e) => set('timezone', e.target.value)} /></label>
          <button className="btn block primary" disabled={offline}>Save settings</button>
        </div>
      </form>
      <LinkedinCard latest={latest} linkedin={linkedin} run={run} offline={offline} />
      <InstallApp toast={toast} />
      <Notifications offline={offline} toast={toast} />
      <button className="btn" style={{ marginTop: 15 }} onClick={signOut}>Sign out</button>
    </>
  );
}

function LinkedinCard({ linkedin, latest, run, offline }: { latest: number | undefined; linkedin: AppState['linkedin']; run: (t: () => Promise<unknown>, d?: string) => Promise<boolean>; offline: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const days = linkedin.expiresAt ? Math.floor((Date.parse(linkedin.expiresAt) - Date.now()) / 864e5) : 0;
  const query = new URLSearchParams(location.search);
  const result = query.get('linkedin');
  const reason = query.get('reason');
  const auto = (on: boolean) => run(() => api('/linkedin/auto', 'PUT', { on }), on ? 'Auto-posting starts tomorrow' : 'Auto-posting is off');

  return (
    <section className="card" style={{ maxWidth: 665, marginTop: 15 }}>
      <h2>LinkedIn</h2>
      <p className="sub">Posts the image and caption for you between 4:30 and 6:00 PM.</p>
      <div className="step-body">
        {result === 'failed' && <p className="note warn">LinkedIn was not connected. {reason ?? 'Please try again.'}</p>}
        {!linkedin.available && <p className="note">Add your LinkedIn app keys first: run scripts/connect-linkedin.sh.</p>}
        {linkedin.name && <div className="kv"><span>Connected as</span><span>{linkedin.name}</span></div>}
        {linkedin.name && <div className="kv"><span>Access</span><span>{days > 0 ? `${days} days left` : 'Expired'}</span></div>}
        {linkedin.name && days <= 7 && <p className="note warn">LinkedIn access lasts 60 days. Reconnect to keep auto-posting.</p>}
        {linkedin.name && (
          <div className="segmented">
            <button type="button" aria-pressed={!linkedin.autoSince} disabled={offline} onClick={() => void auto(false)}>Manual<small>You post it</small></button>
            <button type="button" aria-pressed={!!linkedin.autoSince} disabled={offline || days <= 0} onClick={() => !linkedin.autoSince && setConfirm(true)}>Automatic<small>Posts without asking</small></button>
          </div>
        )}
        {latest !== undefined && <a className="btn" href={`/api/posts/${latest}/server-image`} target="_blank" rel="noreferrer">Check the server-drawn image</a>}
        {linkedin.available && <a className="btn block" href="/api/linkedin/connect">{linkedin.name ? 'Reconnect LinkedIn' : 'Connect LinkedIn'}</a>}
        {linkedin.name && <button type="button" className="btn" disabled={offline} onClick={() => run(() => api('/linkedin', 'DELETE'), 'Disconnected')}>Disconnect</button>}
      </div>
      <ConfirmSheet open={confirm} title="Post automatically?" text="From tomorrow, each ready post goes to your public profile without asking. Skip or edit it before its time to stop it."
        keep="Keep manual" confirm="Turn on" onClose={() => setConfirm(false)} onConfirm={() => { setConfirm(false); void auto(true); }} />
    </section>
  );
}
