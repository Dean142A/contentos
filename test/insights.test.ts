import { describe, expect, it } from 'vitest';
import { featuresOf, insightReport } from '../shared/insights';
import type { LearningRow } from '../shared/learning';

const row = (text: string, publishedOn: string, impressions: number | null, format: LearningRow['format'] = 'quiz'): LearningRow =>
  ({ topic: 'Backend & System Design', format, publishedOn, impressions, engagements: null, text, url: '' });

describe('post features', () => {
  it('reads the opening, layout, length and day from the text and date', () => {
    const f = featuresOf(row('Why do indexes slow writes?\n1. a\n2. b\n3. c', '2026-12-16', null));
    expect(f['Opening']).toBe('Opens with a question');
    expect(f['Layout']).toBe('Numbered or bulleted list');
    expect(f['Length']).toBe('Under 600 characters');
    expect(f['Day posted']).toBe('Wednesday');
  });
});

describe('insight report', () => {
  const rows = [
    ...Array.from({ length: 8 }, (_, i) => row(`Why do indexes slow writes ${i}?\nbody`, `2026-10-0${i + 1}`, 4000)),
    ...Array.from({ length: 8 }, (_, i) => row(`I shipped a thing ${i}\nbody`, `2026-11-0${i + 1}`, null)),
  ];
  it('favours the feature whose posts reached further, counting unmeasured posts as posts', () => {
    const { insights, rules } = insightReport(rows);
    const q = insights.find((i) => i.value === 'Opens with a question')!, p = insights.find((i) => i.value === 'Opens with a personal line')!;
    expect(q.lift).toBeGreaterThan(1.15);
    expect(p.lift).toBeLessThan(0.85);
    expect(rules.some((r) => r.includes('Opens with a question') && r.endsWith('Favour it.'))).toBe(true);
  });
  it('ignores a feature with too few posts, and builds a month by month curve', () => {
    const { insights, curve } = insightReport([...rows, row('One-off?\nx', '2026-12-01', 99999)]);
    expect(insights.every((i) => i.posts >= 5)).toBe(true);
    expect(curve.map((c) => c.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(curve[0].perPost).toBe(4000);
    expect(curve[1].perPost).toBeNull();
  });
});
