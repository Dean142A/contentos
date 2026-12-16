import { z } from 'zod';

export const TOPICS = ['SQL & Databases', 'Backend & System Design', 'DevOps & Cloud', 'Security', 'Python', 'Web & Frontend', 'AI', 'Design & Brand', 'Other'] as const;
export const FORMATS = ['scenario', 'code', 'quiz', 'explainer'] as const;
export type Topic = (typeof TOPICS)[number];
export type Format = (typeof FORMATS)[number];

/** Limits keep every card inside the 1080×1350 template without shrinking the layout. */
export const imageSchema = z.object({
  text: z.array(z.string().trim().min(1).max(220)).min(1).max(3),
  code: z.object({
    language: z.enum(['sql', 'python', 'javascript', 'bash', 'text']),
    source: z.string().min(1).max(900)
      .refine((s) => s.split('\n').length <= 14, 'code: at most 14 lines')
      .refine((s) => s.split('\n').every((l) => l.length <= 52), 'code: at most 52 characters per line'),
  }).nullable(),
  options: z.array(z.string().trim().min(1).max(46)).max(4),
}).refine((i) => !(i.code && i.options.length), 'use code or options, not both')
  .refine((i) => i.text.join('').length <= (i.code ? 160 : 300), 'image text too long for the card');

export const draftSchema = z.object({
  localDate: z.iso.date(),
  topic: z.enum(TOPICS),
  format: z.enum(FORMATS),
  hook: z.string().trim().min(10).max(300),
  /** Caption WITHOUT the footer; the app appends the footer Dean chose. */
  body: z.string().trim().min(400).max(2600),
  image: imageSchema,
  answer: z.string().trim().min(1).max(600),
  altText: z.string().trim().min(10).max(500),
  verification: z.string().trim().min(10).max(1000),
  rationale: z.string().trim().max(400).default(''),
  /** Claims still in the post that could not be confirmed. Any entry holds the post for approval. */
  unverified: z.array(z.string().trim().min(1).max(300)).max(6).default([]),
});
export type Draft = z.infer<typeof draftSchema>;
export type CardImage = Draft['image'];

export const editSchema = z.object({ body: z.string().trim().min(1).max(2800), image: imageSchema });
export const postedSchema = z.object({
  url: z.url({ protocol: /^https$/ }).max(500).nullable(),
  postedAt: z.iso.datetime({ offset: true }),
});
export const metricsSchema = z.object({
  impressions: z.number().int().min(0).nullable(),
  engagements: z.number().int().min(0).nullable(),
});

export const settingsSchema = z.object({
  displayName: z.literal('Dean Ogude').default('Dean Ogude'),
  handle: z.string().trim().max(40).default(''),
  avatar: z.string().max(400_000).regex(/^(data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)?$/).default(''),
  footer: z.string().trim().max(600).default("I'm Dean Ogude, until next time."),
  timezone: z.string().max(60).refine((tz) => {
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
  }, 'unknown timezone').default('Africa/Lagos'),
});
export type Settings = z.infer<typeof settingsSchema>;

export type Status = 'ready' | 'held' | 'publishing' | 'unknown' | 'posted' | 'skipped';
export interface LinkedinStatus { available: boolean; name: string | null; expiresAt: string | null; autoSince: string | null }
export interface Post extends Draft {
  id: number;
  status: Status;
  footer: string;
  postUrl: string | null;
  postedAt: string | null;
  impressions: number | null;
  engagements: number | null;
  revision: number;
  publishError: string | null;
  createdAt: string;
}

export const fullCaption = (p: Pick<Post, 'body' | 'footer'>) => (p.footer ? `${p.body}\n\n${p.footer}` : p.body);

/** Minutes after midnight: a different time each day, between 4:30 and 6:00 PM. */
function slot(date: string) {
  // 37 is coprime with 91, so the minute only repeats every 91 days.
  return 16 * 60 + 30 + ((Math.floor(Date.parse(date) / 864e5) * 37) % 91);
}

export function localMinutes(timeZone: string, now: Date) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
  return h * 60 + m;
}

export const LAST_POSTING_MINUTE = 18 * 60 + 30;

/** True from the day's slot until 6:30 PM. A missed post is never published late. */
export function isDue(date: string, timeZone: string, now: Date) {
  const minutes = localMinutes(timeZone, now);
  return minutes >= slot(date) && minutes <= LAST_POSTING_MINUTE;
}

export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);

/** How many days past today the writer keeps drafted. */
export const DAYS_AHEAD = 30;

export function suggestedTime(date: string) {
  const minutes = slot(date);
  return `${Math.floor(minutes / 60) - 12}:${String(minutes % 60).padStart(2, '0')} PM`;
}

export const localDate = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
