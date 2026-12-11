import { useState } from 'react';
import type { Settings as S } from '../../shared/post';
import { api } from '../api';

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

export function Settings({ initial, run, offline, signOut, toast }:
  { initial: S; run: (t: () => Promise<unknown>, d?: string) => Promise<boolean>; offline: boolean; signOut: () => void; toast: (m: string) => void }) {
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
      <button className="btn" style={{ marginTop: 15 }} onClick={signOut}>Sign out</button>
    </>
  );
}
