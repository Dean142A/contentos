import { suggestedTime, type Post } from '../../shared/post';
import { api } from '../api';
import type { AppState } from '../api';
import { formatDate, StatusPill } from '../components/atoms';
import { Empty } from '../components/molecules';
import { PostView } from '../components/organisms/PostView';

type Props = { state: AppState; post: Post | undefined; open: (id: number) => void; run: (t: () => Promise<unknown>, d?: string) => Promise<boolean>; toast: (m: string) => void; offline: boolean };

export function Today({ state, post, open, run, toast, offline }: Props) {
  const isToday = post?.localDate === state.today;
  const held = state.posts.filter((p) => p.status === 'held').sort((a, b) => a.localDate.localeCompare(b.localDate));
  return (
    <>
      <h1 className="page-title">{!post || isToday ? 'Today' : 'Post'} · {formatDate(post?.localDate ?? state.today)}</h1>
      {held.length > 0 && (
        <section className="card review" aria-label="Posts that need your approval">
          <h2>Needs your approval <span className="count">{held.length}</span></h2>
          <p className="sub">The writer could not confirm a claim in {held.length === 1 ? 'this post' : 'these posts'}. A held post is never sent until you approve it.</p>
          {held.slice(0, 5).map((p) => (
            <div key={p.id} className="row-line">
              <button className="row" onClick={() => open(p.id)}>
                <span className="grow"><span className="title">{p.hook}</span>{formatDate(p.localDate)} · {p.topic}</span>
              </button>
              <button className="btn" disabled={offline} aria-label={`Approve: ${p.hook}`} onClick={() => void run(() => api(`/posts/${p.id}/approve`, 'POST'), 'Approved')}>Approve</button>
            </div>
          ))}
        </section>
      )}
      <div className="cols">
        <div className="stack">
          {post
            ? <PostView key={`${post.id}:${post.revision}:${post.status}`} post={post} settings={state.settings} run={run} toast={toast} offline={offline} />
            : <div className="card"><Empty>No post for today yet.<br />The writer adds one every morning.</Empty></div>}
        </div>
        <div className="stack">
          {post && (
            <section className="card">
              <h2>Details</h2>
              <div className="kv"><span>Status</span><span><StatusPill status={post.status} /></span></div>
              <div className="kv"><span>Topic</span><span>{post.topic}</span></div>
              <div className="kv"><span>Format</span><span>{post.format}</span></div>
              <div className="kv"><span>Date</span><span>{formatDate(post.localDate)}</span></div>
              <div className="kv"><span>Post at</span><span>{suggestedTime(post.localDate)}</span></div>
              {post.rationale && <p className="note" style={{ marginTop: 12 }}>{post.rationale}</p>}
              <p className="sub" style={{ marginTop: 12 }}>Check before posting: {post.verification}</p>
            </section>
          )}
          <section className="card">
            <h2>Recent posts</h2>
            <p className="sub">Latest drafts created.</p>
            {state.posts.slice(0, 5).map((p) => (
              <button key={p.id} className="row" onClick={() => open(p.id)}>
                <span className="grow"><span className="title">{p.hook}</span><span className="sub">{formatDate(p.localDate)} · {p.topic}</span></span>
                <StatusPill status={p.status} />
              </button>
            ))}
            {!state.posts.length && <Empty>No posts yet.</Empty>}
          </section>
        </div>
      </div>
    </>
  );
}
