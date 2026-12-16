import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, monthGrid, monthLabel, monthOf } from '../../../shared/calendar';
import type { Post, Status } from '../../../shared/post';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TONE: Record<Status, string> = { ready: 'lilac', held: 'warn', publishing: 'lilac', unknown: 'warn', posted: 'cyan', skipped: '' };
const LABEL: Record<Status, string> = { ready: 'Ready', held: 'Needs approval', publishing: 'Posting', unknown: 'Check LinkedIn', posted: 'Posted', skipped: 'Skipped' };

/** Every day of a month with the status of its post. A day with no post stays empty; it is never shown as a failure. */
export function MonthCalendar({ posts, today, open }: { posts: Post[]; today: string; open: (id: number) => void }) {
  const [month, setMonth] = useState(monthOf(today));
  const byDate = new Map(posts.map((p) => [p.localDate, p]));
  const last = [...byDate.keys()].sort().at(-1) ?? today;
  return (
    <section className="card" aria-label={`Calendar, ${monthLabel(month)}`} style={{ maxWidth: 665 }}>
      <div className="cal-head">
        <button className="btn icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
        <h2 aria-live="polite">{monthLabel(month)}</h2>
        <button className="btn icon" aria-label="Next month" disabled={month >= monthOf(last)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
      </div>
      <div className="calendar" role="grid">
        {WEEKDAYS.map((d) => <span key={d} className="cal-dow" role="columnheader">{d}</span>)}
        {monthGrid(month).flat().map((date, i) => {
          if (!date) return <span key={`blank-${i}`} className="cal-blank" />;
          const post = byDate.get(date), day = Number(date.slice(8));
          const label = `${new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}: ${post ? `${LABEL[post.status]}, ${post.topic}` : 'no post'}`;
          return post
            ? <button key={date} className={`cal-day has ${TONE[post.status]}`} aria-label={label} aria-current={date === today ? 'date' : undefined} onClick={() => open(post.id)}>
                <span className="n">{day}</span><span className="t">{post.format}</span>
              </button>
            : <span key={date} className="cal-day" role="gridcell" aria-label={label} aria-current={date === today ? 'date' : undefined}><span className="n">{day}</span></span>;
        })}
      </div>
      <p className="sub cal-key"><span className="dot cyan" /> Posted <span className="dot lilac" /> Ready <span className="dot warn" /> Needs approval</p>
    </section>
  );
}
