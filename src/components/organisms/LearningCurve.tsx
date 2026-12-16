import type { CurvePoint, Insight } from '../../../shared/insights';

const reach = (n: number) => Math.round(n).toLocaleString('en-US');

/** Reach per post written, month by month. A month without measured posts is shown as unknown, never as zero. */
export function LearningCurve({ curve }: { curve: CurvePoint[] }) {
  const peak = Math.max(1, ...curve.map((c) => c.perPost ?? 0));
  const last = curve.slice(-12);
  return (
    <section className="card curve" aria-label="Reach per post, by month">
      {last.map((c) => (
        <div className="bar" key={c.month} title={`${c.month}: ${c.perPost === null ? 'no numbers yet' : `${reach(c.perPost)} impressions per post`}, ${c.measured} of ${c.posts} posts measured`}>
          <span className="value">{c.perPost === null ? '—' : reach(c.perPost)}</span>
          <i style={{ height: `${c.perPost === null ? 3 : Math.max(4, (c.perPost / peak) * 100)}%` }} className={c.perPost === null ? 'unknown' : ''} />
          <span className="month">{c.month.slice(2)}</span>
        </div>
      ))}
    </section>
  );
}

/** What the strongest and weakest posts have in common, with how many posts each finding rests on. */
export function WhatWorks({ insights }: { insights: Insight[] }) {
  if (!insights.length) return null;
  const shown = [...insights.filter((i) => i.lift >= 1.1).slice(0, 5), ...[...insights].reverse().filter((i) => i.lift <= 0.9).slice(0, 3)];
  return (
    <section className="card summary">
      {shown.map((i) => (
        <div className="row" key={`${i.feature}|${i.value}`}>
          <span className={`lift ${i.lift >= 1 ? 'up' : 'down'}`}>{i.lift.toFixed(1)}x</span>
          <span className="grow">{i.value}
            <span className="sub" style={{ display: 'block' }}>{i.feature} · {i.measured} of {i.posts} posts measured{i.medianImpressions === null ? '' : ` · median ${reach(i.medianImpressions)}`}</span>
          </span>
        </div>
      ))}
    </section>
  );
}
