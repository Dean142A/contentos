import type { Format, Topic } from './post';

const TOPIC_RULES: [Topic, RegExp][] = [
  ['Design & Brand', /\b(brand\w*|logo|designer|figma|typography|ui\/ux)\b/gi],
  ['SQL & Databases', /\b(sql|select|query|queries|database|postgres\w*|mysql|index(es)?|table|rows?)\b/gi],
  ['Security', /\b(security|password|hack\w*|attack\w*|token|encrypt\w*|breach\w*|otp|auth\w*|uuid)\b/gi],
  ['Python', /\b(python|pip|django|flask)\b/gi],
  ['DevOps & Cloud', /\b(aws|cloud|docker|kubernetes|linux|deploy\w*|cpu|devops|bash|cron|git\w*|ci\/cd)\b/gi],
  ['Web & Frontend', /\b(css|javascript|react|browser|html|frontend|cdn|website)\b/gi],
  ['AI', /\b(ai|llm|machine learning|chatgpt|claude)\b/gi],
  ['Backend & System Design', /\b(api|server|request|cache|redis|queue|scal\w+|upload\w*|users?|backend|latency|payment)\b/gi],
];

/** Keyword heuristic: the topic with the most mentions wins, weighted toward the opening. */
export function classifyTopic(text: string): Topic {
  const head = text.slice(0, 400);
  let best: Topic = 'Other';
  let score = 0;
  for (const [topic, re] of TOPIC_RULES) {
    const s = (text.match(re)?.length ?? 0) + 2 * (head.match(re)?.length ?? 0);
    if (s > score) [best, score] = [topic, s];
  }
  return best;
}

export function classifyFormat(text: string): Format {
  const head = text.slice(0, 300);
  if (/\bSELECT\b[\s\S]*\bFROM\b|^\s*(def|const|function|git|SELECT)\b/m.test(head)) return 'code';
  if (/\bA[.)]\s[\s\S]*\bB[.)]\s/.test(text.slice(0, 600))) return 'quiz';
  if (/\b(you|your|a user|a developer|an? (app|api|server|bug|engineer))\b/i.test(head)) return 'scenario';
  return 'explainer';
}

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const shingles = (s: string) => {
  const w = words(s);
  return new Set(w.slice(0, Math.max(1, w.length - 2)).map((_, i) => w.slice(i, i + 3).join(' ')));
};

/** Share of the candidate's word trigrams that already appear in a past post (0–1). */
export function overlap(candidate: string, past: string): number {
  const a = shingles(candidate);
  const b = shingles(past);
  let hit = 0;
  for (const s of a) if (b.has(s)) hit++;
  return a.size ? hit / a.size : 0;
}
