import { useRef } from 'react';
import { api, type AppState } from '../api';
import { formatDate, Pill } from '../components/atoms';
import { Empty } from '../components/molecules';
import { LearningCurve, WhatWorks } from '../components/organisms/LearningCurve';

export function Analytics({ state, query, run, offline }: { state: AppState; query: string; run: (t: () => Promise<unknown>, d?: string) => Promise<boolean>; offline: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const q = query.trim().toLowerCase();
  const top = state.top.filter((t) => !q || `${t.title} ${t.topic}`.toLowerCase().includes(q));
  const best = state.top[0]?.impressions;
  const written = state.posts.filter((p) => p.status === 'posted').slice(0, 12);
  const { insights, rules, curve } = state.learning;

  return (
    <>
      <div className="hero-label">Best post <Pill tone="warn">Last export</Pill></div>
      <div className="hero">{best?.toLocaleString('en-US') ?? '—'}</div>
      <p className="sub">Impressions on your strongest imported post</p>
      <div className="actions">
        <button className="btn primary" disabled={offline} onClick={() => file.current?.click()}>Import analytics</button>
        <a className="btn" href="https://www.linkedin.com/analytics/creator/content/?timeRange=past_365_days" target="_blank" rel="noreferrer">Open LinkedIn analytics</a>
        <input ref={file} type="file" accept=".xlsx" hidden onChange={async (e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) await run(async () => api('/analytics', 'POST', await picked.arrayBuffer()), 'Analytics imported');
        }} />
      </div>
      <div className="cols">
        <div className="stack">
          <h2 className="label">Topics, last 300 days</h2>
          <p className="sub">Ranked by top-50 impressions per post written.</p>
          <section className="card summary">
            {state.topics.map((t, i) => (
              <div className="row" key={t.topic}>
                <span className="icon-dot">{i + 1}</span>
                <span className="grow">{t.topic} <span className="sub">{t.hits} of {t.posts} in top 50</span>
                  <span className="sub" style={{ display: 'block' }}>{t.medianImpressions === null ? 'No measured posts yet' : `Median ${Math.round(t.medianImpressions).toLocaleString('en-US')} impressions when it lands`}</span>
                </span>
              </div>
            ))}
            {!state.topics.length && <Empty>Import your history to rank topics.</Empty>}
          </section>
          <h2 className="label">Learning curve</h2>
          <p className="sub">Impressions per post written, by month. Months without numbers show a dash.</p>
          {curve.length ? <LearningCurve curve={curve} /> : <section className="card"><Empty>Import your history to see the curve.</Empty></section>}
          <h2 className="label">What the best posts have in common</h2>
          <p className="sub">Each line is a feature of the post and how much further those posts reached than the average.</p>
          {insights.length ? <WhatWorks insights={insights} /> : <section className="card"><Empty>Needs a few more posts with numbers.</Empty></section>}
          <h2 className="label">Top posts</h2>
          <section className="card rows">
            {top.map((t) => (
              <a key={t.url} className="row" href={t.url} target="_blank" rel="noreferrer">
                <span className="grow"><span className="title">{t.title}</span>{formatDate(t.publishedOn)} · {t.topic}</span>
                <span>{t.impressions.toLocaleString('en-US')}</span>
              </a>
            ))}
            {!top.length && <Empty>Nothing to show.</Empty>}
          </section>
        </div>
        <div className="stack">
          <h2 className="label">What the writer follows</h2>
          <section className="card summary">
            {rules.map((r) => <p className="sub" key={r} style={{ margin: '0 0 10px' }}>{r}</p>)}
            {!rules.length && <Empty>No clear winner yet. The writer keeps to the proven topics.</Empty>}
          </section>
          <h2 className="label">Written by the app</h2>
          <section className="card rows">
            {written.map((p) => (
              <a key={p.id} className="row" href={p.postUrl ?? '#'} target="_blank" rel="noreferrer">
                <span className="grow"><span className="title">{p.hook}</span>{formatDate(p.localDate)} · {p.topic} · {p.format}</span>
                <span>{p.impressions === null ? 'No numbers yet' : p.impressions.toLocaleString('en-US')}</span>
              </a>
            ))}
            {!written.length && <Empty>Nothing posted by the app yet.</Empty>}
          </section>
          <h2 className="label">Data coverage</h2>
          <section className="card stats label" style={{ margin: 0 }}>
            <div>Posts<strong>{state.coverage.posts}</strong></div>
            <div>With numbers<strong>{state.coverage.measured}</strong></div>
          </section>
          <p className="note">LinkedIn exports numbers for your top 50 posts only. The others count as unknown, never as zero.</p>
        </div>
      </div>
    </>
  );
}
