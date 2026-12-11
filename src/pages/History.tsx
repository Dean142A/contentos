import { addDays, DAYS_AHEAD, suggestedTime } from '../../shared/post';
import type { AppState } from '../api';
import { formatDate, StatusPill } from '../components/atoms';
import { Empty } from '../components/molecules';

export function History({ state, query, open }: { state: AppState; query: string; open: (id: number) => void }) {
  const q = query.trim().toLowerCase();
  const posts = state.posts.filter((p) => !q || `${p.hook} ${p.topic} ${p.body}`.toLowerCase().includes(q));
  return (
    <>
      <h1 className="page-title">History</h1>
      {!q && (
        <>
          <h2 className="label" style={{ marginBottom: 8 }}>Coming up</h2>
          <section className="card rows" style={{ maxWidth: 665, marginBottom: 24 }}>
            {Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(state.today, i)).map((date) => {
              const post = state.posts.find((p) => p.localDate === date);
              return (
                <button key={date} className="row" disabled={!post} onClick={() => post && open(post.id)}>
                  <span className="grow"><span className="title">{post?.hook ?? 'Not written yet'}</span>{formatDate(date)} · {suggestedTime(date)}</span>
                  {post && <StatusPill status={post.status} />}
                </button>
              );
            })}
          </section>
          <h2 className="label" style={{ marginBottom: 8 }}>All posts</h2>
        </>
      )}
      <section className="card rows" style={{ maxWidth: 665 }}>
        {posts.map((p) => (
          <button key={p.id} className="row" onClick={() => open(p.id)}>
            <span className="grow"><span className="title">{p.hook}</span>{formatDate(p.localDate)} · {p.topic}</span>
            <StatusPill status={p.status} />
          </button>
        ))}
        {!posts.length && <Empty>{q ? 'No posts match your search.' : 'Your drafts will appear here.'}</Empty>}
      </section>
    </>
  );
}
