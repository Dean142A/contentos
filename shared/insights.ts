import type { LearningRow } from './learning';

/**
 * What the posts have in common when they do well. Like the topic score, every post counts, measured or not:
 * a feature's score is the impressions its measured posts earned per post written, shrunk toward the overall
 * rate, so two lucky posts never outrank sixty ordinary ones. LinkedIn only exports numbers for the top posts,
 * so a post without numbers adds to the count and nothing to the reach.
 */
export interface Insight { feature: string; value: string; posts: number; measured: number; lift: number; medianImpressions: number | null }
export interface CurvePoint { month: string; posts: number; measured: number; perPost: number | null }
export interface InsightReport { insights: Insight[]; rules: string[]; curve: CurvePoint[] }

const median = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The features of one post that can be seen from its text and date. */
export function featuresOf(row: Pick<LearningRow, 'text' | 'publishedOn' | 'format'>): Record<string, string> {
  const text = row.text.trim(), first = text.split('\n')[0].trim(), lines = text.split('\n').filter((l) => l.trim());
  const length = text.length < 600 ? 'Under 600 characters' : text.length < 1000 ? '600 to 1,000 characters' : text.length < 1500 ? '1,000 to 1,500 characters' : 'Over 1,500 characters';
  const hook = /\?\s*$/.test(first) ? 'Opens with a question' : /^\d/.test(first) ? 'Opens with a number' : /^(i|i'm|i’m|my|we)\b/i.test(first) ? 'Opens with a personal line' : first.length <= 70 ? 'Opens with a short statement' : 'Opens with a long sentence';
  const list = lines.filter((l) => /^\s*(\d+[.)]|[-•*])\s/.test(l)).length >= 3;
  const code = /```|^ {4}\S/m.test(text) || row.format === 'code';
  const day = DAYS[new Date(`${row.publishedOn}T12:00:00Z`).getUTCDay()];
  return { 'Format': row.format, 'Length': length, 'Opening': hook, 'Layout': list ? 'Numbered or bulleted list' : 'Plain paragraphs', 'Code in the post': code ? 'With code' : 'No code', 'Day posted': day };
}

// only these can be acted on by the writer. The format is chosen by the brief for variety, and the day, layout and code are decided by the schedule and the house style, so they are shown on the page but never sent as rules
const WRITABLE = new Set(['Length', 'Opening']);

export function insightReport(rows: LearningRow[], prior = 6, minPosts = 5): InsightReport {
  const baseline = rows.reduce((n, r) => n + (r.impressions ?? 0), 0) / (rows.length || 1);
  const groups = new Map<string, { feature: string; value: string; rows: LearningRow[] }>();
  for (const r of rows) {
    for (const [feature, value] of Object.entries(featuresOf(r))) {
      const g = groups.get(`${feature}|${value}`) ?? { feature, value, rows: [] };
      g.rows.push(r); groups.set(`${feature}|${value}`, g);
    }
  }
  const insights: Insight[] = [...groups.values()].map(({ feature, value, rows: list }) => {
    const known = list.flatMap((r) => (r.impressions === null ? [] : [r.impressions]));
    const score = (known.reduce((a, b) => a + b, 0) + prior * baseline) / (list.length + prior);
    return { feature, value, posts: list.length, measured: known.length, lift: baseline ? score / baseline : 1, medianImpressions: median(known) };
  }).filter((i) => i.posts >= minPosts).sort((a, b) => b.lift - a.lift);

  // the rules the writer is given: the clearest winners, and the clearest losers to avoid. One per feature.
  const seen = new Set<string>(), rules: string[] = [];
  for (const i of insights.filter((x) => WRITABLE.has(x.feature) && x.lift >= 1.15)) if (!seen.has(i.feature) && seen.size < 4) { seen.add(i.feature); rules.push(`${i.feature}: "${i.value}" earns about ${i.lift.toFixed(1)}x the usual reach (${i.measured} of ${i.posts} posts measured). Favour it.`); }
  for (const i of [...insights].reverse().filter((x) => WRITABLE.has(x.feature) && x.lift <= 0.85)) if (!seen.has(i.feature) && rules.length < 6) { seen.add(i.feature); rules.push(`${i.feature}: "${i.value}" earns about ${i.lift.toFixed(1)}x the usual reach (${i.measured} of ${i.posts} posts measured). Avoid it.`); }

  // the learning curve: reach per post written, month by month
  const months = new Map<string, LearningRow[]>();
  for (const r of rows) months.set(r.publishedOn.slice(0, 7), [...(months.get(r.publishedOn.slice(0, 7)) ?? []), r]);
  const curve: CurvePoint[] = [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, list]) => {
    const known = list.flatMap((r) => (r.impressions === null ? [] : [r.impressions]));
    return { month, posts: list.length, measured: known.length, perPost: known.length ? known.reduce((a, b) => a + b, 0) / list.length : null };
  });
  return { insights, rules, curve };
}
