import type { LinkedinStatus, Post, Settings } from '../shared/post';
import type { TopicStat } from '../shared/strategy';
import type { InsightReport } from '../shared/insights';

export interface TopPostRow { title: string; url: string; topic: string; publishedOn: string; impressions: number; engagements: number | null }
export interface AppState {
  today: string; settings: Settings; posts: Post[]; topics: TopicStat[]; learning: InsightReport; top: TopPostRow[];
  coverage: { posts: number; measured: number };
  linkedin: LinkedinStatus;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T = { ok: true }>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const raw = body instanceof ArrayBuffer;
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'x-contentos': '1', ...(body === undefined || raw ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Something went wrong. Please try again.', res.status);
  return data as T;
}

const KEY = 'contentos:last-state';
export const cache = {
  read(): { state: AppState; savedAt: string } | null {
    try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
  },
  write(state: AppState) {
    try { localStorage.setItem(KEY, JSON.stringify({ state, savedAt: new Date().toISOString() })); } catch { /* storage full: offline copy is optional */ }
  },
  clear() { localStorage.removeItem(KEY); },
};
