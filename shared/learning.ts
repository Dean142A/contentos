import { fullCaption, type Post } from './post';
import { shareIdOf } from './linkedin';
import type { HistoryRow } from './strategy';

export type LearningRow = HistoryRow & { text: string; url: string };

/**
 * Imported history plus what this app has published. A published post with no numbers only counts
 * once an export covers its date: before that its reach is unknown, not poor.
 */
export function learningRows(history: LearningRow[], posts: Post[]) {
  const all = history.map((h) => ({ ...h }));
  const byId = new Map(all.flatMap((h) => (shareIdOf(h.url) ? [[shareIdOf(h.url), h] as const] : [])));
  const measuredTo = history.reduce((d, h) => (h.impressions !== null && h.publishedOn > d ? h.publishedOn : d), '');
  const pending = new Set<LearningRow>();

  for (const p of posts.filter((x) => x.status === 'posted')) {
    const known = byId.get(shareIdOf(p.postUrl ?? ''));
    const row: LearningRow = {
      topic: p.topic, format: p.format, publishedOn: p.localDate, text: fullCaption(p), url: p.postUrl ?? '',
      impressions: p.impressions ?? known?.impressions ?? null, engagements: p.engagements ?? known?.engagements ?? null,
    };
    if (known) Object.assign(known, row, { publishedOn: known.publishedOn });
    else {
      all.push(row);
      if (row.impressions === null && row.publishedOn > measuredTo) pending.add(row);
    }
  }
  return { all, scored: all.filter((r) => !pending.has(r)) };
}
