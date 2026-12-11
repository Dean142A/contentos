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

export type Status = 'ready' | 'posted' | 'skipped';
export interface Post extends Draft {
  id: number;
  status: Status;
  footer: string;
  postUrl: string | null;
  postedAt: string | null;
  impressions: number | null;
  engagements: number | null;
  revision: number;
  createdAt: string;
}

export const fullCaption = (p: Pick<Post, 'body' | 'footer'>) => (p.footer ? `${p.body}\n\n${p.footer}` : p.body);

/** A different posting time each day, between 4:30 and 6:00 PM in Dean's timezone. */
export function suggestedTime(date: string) {
  const day = Math.floor(Date.parse(date) / 864e5);
  // 37 is coprime with 91, so the minute only repeats every 91 days.
  const minutes = 16 * 60 + 30 + ((day * 37) % 91);
  return `${Math.floor(minutes / 60) - 12}:${String(minutes % 60).padStart(2, '0')} PM`;
}

export const localDate = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
