import { useState } from 'react';
import { addDays, DAYS_AHEAD, suggestedTime, type Status } from '../../shared/post';
import { api, type AppState } from '../api';
import { formatDate, StatusPill } from '../components/atoms';
import { Empty } from '../components/molecules';
import { MonthCalendar } from '../components/organisms/MonthCalendar';

type Run = (t: () => Promise<unknown>, d?: string) => Promise<boolean>;
const FILTERS: [string, string, (s: Status) => boolean][] = [
  ['all', 'All', () => true], ['held', 'Needs approval', (s) => s === 'held'], ['ready', 'Ready', (s) => s === 'ready'],
  ['posted', 'Posted', (s) => s === 'posted'], ['skipped', 'Skipped', (s) => s === 'skipped'],
];

export function History({ state, query, open, run, offline }: { state: AppState; query: string; open: (id: number) => void; run: Run; offline: boolean }) {
  const [view, setView] = useState<'list' | 'calendar'>(() => (localStorage.getItem('history-view') === 'calendar' ? 'calendar' : 'list'));
  const [filter, setFilter] = useState('all');
  const q = query.trim().toLowerCase();
  const keep = FILTERS.find(([k]) => k === filter)?.[2] ?? (() => true);
  const posts = state.posts.filter((p) => keep(p.status) && (!q || `${p.hook} ${p.topic} ${p.body}`.toLowerCase().includes(q)));
  const choose = (v: 'list' | 'calendar') => { setView(v); localStorage.setItem('history-view', v); };
  const approve = (id: number) => run(() => api(`/posts/${id}/approve`, 'POST'), 'Approved');
  return (
    <>
      <h1 className="page-title">History</h1>
      <div className="toolbar" role="group" aria-label="View and filter">
        <div className="seg" role="group" aria-label="View">
          <button className="btn" aria-pressed={view === 'list'} onClick={() => choose('list')}>List</button>
          <button className="btn" aria-pressed={view === 'calendar'} onClick={() => choose('calendar')}>Calendar</button>
        </div>
        {FILTERS.map(([k, label, test]) => {
          const n = state.posts.filter((p) => test(p.status)).length;
          return n || k === 'all' ? <button key={k} className="btn chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} <span className="count">{n}</span></button> : null;
        })}
      </div>
      {view === 'calendar' && !q && <MonthCalendar posts={posts} today={state.today} open={open} />}
      {view === 'list' && !q && filter === 'all' && (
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
      {(view === 'list' || q) && (
      <section className="card rows" style={{ maxWidth: 665 }}>
        {posts.map((p) => (
          <div key={p.id} className="row-line">
            <button className="row" onClick={() => open(p.id)}>
              <span className="grow"><span className="title">{p.hook}</span>{formatDate(p.localDate)} · {p.topic}</span>
              <StatusPill status={p.status} />
            </button>
            {p.status === 'held' && <button className="btn" disabled={offline} aria-label={`Approve: ${p.hook}`} onClick={() => void approve(p.id)}>Approve</button>}
          </div>
        ))}
        {!posts.length && <Empty>{q ? 'No posts match your search.' : filter === 'all' ? 'Your drafts will appear here.' : 'No posts with this status.'}</Empty>}
      </section>
      )}
    </>
  );
}
