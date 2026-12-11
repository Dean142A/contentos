import { useCallback, useState } from 'react';
import { Copy } from 'lucide-react';
import { fullCaption, suggestedTime, type Post, type Settings } from '../../../shared/post';
import { api } from '../../api';
import { ConfirmSheet, Step } from '../molecules';
import { PostImage, type Rendered } from './PostImage';

type Run = (task: () => Promise<unknown>, done?: string) => Promise<boolean>;

const doneKey = (p: Post) => `contentos:done:${p.id}:${p.revision}`;

export function PostView({ post, settings, run, toast, offline }: { post: Post; settings: Settings; run: Run; toast: (m: string) => void; offline: boolean }) {
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [done, setDone] = useState<{ copied?: boolean; saved?: boolean }>(() => JSON.parse(sessionStorage.getItem(doneKey(post)) ?? '{}'));
  const [editing, setEditing] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [url, setUrl] = useState('');
  const [impressions, setImpressions] = useState(post.impressions?.toString() ?? '');
  const [engagements, setEngagements] = useState(post.engagements?.toString() ?? '');
  const onRender = useCallback((r: Rendered | null) => setRendered(r), []);

  const caption = fullCaption(post);
  const filename = `dean-ogude-${post.localDate}.png`;
  const blocked = !rendered || rendered.problems.length > 0;
  const mark = (patch: typeof done) => setDone((d) => {
    const next = { ...d, ...patch };
    sessionStorage.setItem(doneKey(post), JSON.stringify(next));
    return next;
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(caption);
      mark({ copied: true });
      toast('Caption copied');
    } catch {
      const node = document.getElementById('caption');
      if (node) window.getSelection()?.selectAllChildren(node);
      toast('Copy was blocked. The caption is selected; copy it manually.');
    }
  }

  function download() {
    if (!rendered) return;
    const href = URL.createObjectURL(rendered.blob);
    const a = Object.assign(document.createElement('a'), { href, download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
    mark({ saved: true });
  }

  const file = rendered ? new File([rendered.blob], filename, { type: 'image/png' }) : null;
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  async function share() {
    if (!file) return;
    try { await navigator.share({ files: [file] }); mark({ saved: true }); }
    catch (e) { if ((e as Error).name !== 'AbortError') toast('Sharing is not available. Use Download image.'); }
  }

  return (
    <article className="card">
      <h2>{{ posted: 'Posted', skipped: 'Skipped', publishing: 'Posting now', unknown: 'Check LinkedIn', ready: 'Ready to post', held: 'Held for your approval' }[post.status]}</h2>
      <p className="sub">{post.topic} · {post.hook}</p>
      {post.publishError && <p className="note warn" role="alert" style={{ marginTop: 12 }}>{post.publishError}</p>}

      {post.status === 'held' && (
        <div className="note warn" style={{ marginTop: 12 }}>
          <p>The writer could not confirm {post.unverified.length === 1 ? 'this claim' : 'these claims'}. Check, edit or approve.</p>
          {post.unverified.map((claim) => <p key={claim} style={{ marginTop: 6 }}>• {claim}</p>)}
          <button className="btn primary" style={{ marginTop: 12 }} disabled={offline} onClick={() => run(() => api(`/posts/${post.id}/approve`, 'POST'), 'Approved')}>Approve post</button>
        </div>
      )}

      <Step n={1} title="Image" hint="1080 × 1350 PNG, drawn on this device." done={done.saved || post.status === 'posted'}>
        <PostImage image={post.image} settings={settings} alt={post.altText} onRender={onRender} />
      </Step>

      <Step n={2} title="Caption" hint="Your footer is added at the end. Change it in Settings." done={done.copied || post.status === 'posted'}>
        {editing
          ? <Editor post={post} run={run} close={() => setEditing(false)} />
          : <>
              <div id="caption" className="input caption">{caption}</div>
              {(post.status === 'ready' || post.status === 'held') && <button className="btn" disabled={offline} onClick={() => setEditing(true)}>Edit post</button>}
            </>}
      </Step>

      <Step n={3} title="Post on LinkedIn" hint={`Suggested time ${suggestedTime(post.localDate)}. Copy the caption, save the image, then post it.`} done={post.status === 'posted'}>
        <button className="btn block primary" onClick={copy}><Copy size={16} /> Copy caption</button>
        <button className="btn block" disabled={blocked} onClick={download}>Download image</button>
        {canShare && <button className="btn block" disabled={blocked} onClick={share}>Share image</button>}
        <a className="btn block" href="https://www.linkedin.com/feed/" target="_blank" rel="noreferrer">Open LinkedIn</a>
        {(post.status === 'ready' || post.status === 'held') && <button className="btn" disabled={offline} onClick={() => setConfirmSkip(true)}>Skip this post</button>}
        {post.status === 'unknown' && <button className="btn" disabled={offline} onClick={() => run(() => api(`/posts/${post.id}/retry`, 'POST'), 'Back to ready')}>It is not on LinkedIn</button>}
        {post.status === 'skipped' && <button className="btn" disabled={offline} onClick={() => run(() => api(`/posts/${post.id}/restore`, 'POST'), 'Restored')}>Restore post</button>}
      </Step>

      <Step n={4} title={post.status === 'posted' ? 'Results' : 'Mark as posted'}
        hint={post.status === 'posted' ? 'Add the numbers later so topic selection can learn.' : 'Only after the post is live. Nothing is marked automatically.'}
        done={post.status === 'posted'}>
        {post.status === 'posted' ? (
          <form className="step-body" style={{ marginTop: 0 }} onSubmit={(e) => {
            e.preventDefault();
            const n = (v: string) => (v.trim() === '' ? null : Number(v));
            void run(() => api(`/posts/${post.id}/metrics`, 'PUT', { impressions: n(impressions), engagements: n(engagements) }), 'Saved');
          }}>
            {post.postUrl && <a className="link" href={post.postUrl} target="_blank" rel="noreferrer">View on LinkedIn</a>}
            <label className="field">Impressions<input className="input" inputMode="numeric" pattern="[0-9]*" value={impressions} onChange={(e) => setImpressions(e.target.value)} placeholder="Unknown" /></label>
            <label className="field">Engagements<input className="input" inputMode="numeric" pattern="[0-9]*" value={engagements} onChange={(e) => setEngagements(e.target.value)} placeholder="Unknown" /></label>
            <button className="btn block primary" disabled={offline}>Save results</button>
          </form>
        ) : (
          <form className="step-body" style={{ marginTop: 0 }} onSubmit={(e) => {
            e.preventDefault();
            void run(() => api(`/posts/${post.id}/posted`, 'POST', { url: url.trim() || null, postedAt: new Date().toISOString() }), 'Marked as posted');
          }}>
            <label className="field">Post link (optional)<input className="input" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.linkedin.com/posts/…" /></label>
            <button className="btn block" disabled={offline}>Mark as posted</button>
          </form>
        )}
      </Step>

      <ConfirmSheet open={confirmSkip} title="Skip this post?" text="It stays in History and you can restore it." keep="Keep post" confirm="Skip post"
        onClose={() => setConfirmSkip(false)}
        onConfirm={() => { setConfirmSkip(false); void run(() => api(`/posts/${post.id}/${post.status === 'held' ? 'skip-held' : 'skip'}`, 'POST'), 'Skipped'); }} />
    </article>
  );
}

function Editor({ post, run, close }: { post: Post; run: Run; close: () => void }) {
  const [body, setBody] = useState(post.body);
  const [text, setText] = useState(post.image.text.join('\n\n'));
  const [code, setCode] = useState(post.image.code?.source ?? '');
  const [options, setOptions] = useState(post.image.options.join('\n'));
  const lines = (s: string, sep: RegExp) => s.split(sep).map((x) => x.trim()).filter(Boolean);

  return (
    <form className="step-body" style={{ marginTop: 0 }} onSubmit={async (e) => {
      e.preventDefault();
      const image = { text: lines(text, /\n{2,}/), code: post.image.code ? { ...post.image.code, source: code } : null, options: lines(options, /\n/) };
      if (await run(() => api(`/posts/${post.id}`, 'PATCH', { body, image }), 'Saved')) close();
    }}>
      <label className="field">Caption (without footer)<textarea className="input" rows={12} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <label className="field">Image text (blank line between paragraphs)<textarea className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {post.image.code && <label className="field">Image code<textarea className="input mono" rows={8} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} /></label>}
      {!post.image.code && <label className="field">Image options (one per line)<textarea className="input" rows={4} value={options} onChange={(e) => setOptions(e.target.value)} /></label>}
      <button className="btn block primary">Save changes</button>
      <button type="button" className="btn block" onClick={close}>Discard</button>
    </form>
  );
}
