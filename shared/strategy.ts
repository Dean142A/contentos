import type { Format, Topic } from './post';

export interface HistoryRow { topic: Topic; format: Format; publishedOn: string; impressions: number | null; engagements: number | null }
export interface TopicStat { topic: Topic; posts: number; hits: number; hitRate: number; medianImpressions: number | null; score: number }

const median = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * LinkedIn only exports numbers for the top 50 posts, so every other post is "unknown", not zero.
 * Score = impressions earned by top-50 posts per post written, shrunk toward the overall rate
 * so a topic with two lucky posts does not outrank one with sixty.
 */
export function topicStats(history: HistoryRow[], today: string, windowDays = 300, prior = 8): TopicStat[] {
  const from = new Date(Date.parse(today) - windowDays * 864e5).toISOString().slice(0, 10);
  const rows = history.filter((r) => r.publishedOn >= from && r.publishedOn <= today);
  const baseline = rows.reduce((n, r) => n + (r.impressions ?? 0), 0) / (rows.length || 1);
  const byTopic = new Map<Topic, HistoryRow[]>();
  for (const r of rows) byTopic.set(r.topic, [...(byTopic.get(r.topic) ?? []), r]);

  return [...byTopic].map(([topic, list]) => {
    const known = list.flatMap((r) => (r.impressions === null ? [] : [r.impressions]));
    const total = known.reduce((a, b) => a + b, 0);
    return { topic, posts: list.length, hits: known.length, hitRate: known.length / list.length,
      medianImpressions: median(known), score: (total + prior * baseline) / (list.length + prior) };
  }).sort((a, b) => b.score - a.score);
}

export type Lane = 'proven' | 'variation' | 'experiment';

/** 70 / 20 / 10 over every block of ten days. */
export function laneFor(date: string): Lane {
  const slot = Math.floor(Date.parse(date) / 864e5) % 10;
  return slot === 9 ? 'experiment' : slot === 3 || slot === 6 ? 'variation' : 'proven';
}

export function pickTopic(stats: TopicStat[], recent: Topic[], date: string): { topic: Topic; lane: Lane; reason: string } {
  const lane = laneFor(date);
  const technical = stats.filter((s) => s.topic !== 'Other' && s.topic !== 'Design & Brand');
  const day = Math.floor(Date.parse(date) / 864e5);
  const fresh = technical.filter((s) => s.topic !== recent[0]);
  const proven = fresh.slice(0, 3);
  const rest = fresh.slice(3);
  const pool = lane === 'experiment' && rest.length ? rest : proven;
  const chosen = pool.length ? pool[day % pool.length] : undefined;
  if (!chosen) return { topic: 'Backend & System Design', lane, reason: 'No usable history yet.' };
  return {
    topic: chosen.topic, lane,
    reason: `${lane}: ${chosen.hits} of ${chosen.posts} ${chosen.topic} posts reached your top 50 in the last 300 days.`,
  };
}

const ROTATION: Format[] = ['code', 'scenario', 'quiz', 'scenario', 'code', 'explainer', 'quiz'];

/** Mixes code cards and quizzes with text cards, never the same format twice running. */
export function suggestFormat(date: string, previous: Format | undefined): Format {
  const i = Math.floor(Date.parse(date) / 864e5) % ROTATION.length;
  return ROTATION[i] === previous ? ROTATION[(i + 1) % ROTATION.length] : ROTATION[i];
}
