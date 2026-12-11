import type { AppState } from '../api';
import { formatDate, StatusPill } from '../components/atoms';
import { Empty } from '../components/molecules';

export function History({ state, query, open }: { state: AppState; query: string; open: (id: number) => void }) {
  const q = query.trim().toLowerCase();
  const posts = state.posts.filter((p) => !q || `${p.hook} ${p.topic} ${p.body}`.toLowerCase().includes(q));
  return (
    <>
      <h1 className="page-title">History</h1>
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
