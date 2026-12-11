import { unzipSync, strFromU8 } from 'fflate';

export interface TopPost { url: string; shareId: string; publishedOn: string; impressions: number | null; engagements: number | null }
export interface SharedPost { shareId: string; url: string; publishedOn: string; text: string }

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textRuns = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');
export const shareIdOf = (url: string) => url.match(/\d{19}/)?.[0] ?? '';

/** Parses LinkedIn's "AggregateAnalytics_*.xlsx" TOP POSTS sheet. A missing metric stays null. */
export function parseAnalytics(bytes: Uint8Array): TopPost[] {
  const files = unzipSync(bytes, { filter: (f) => f.originalSize < 5_000_000 });
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : '');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textRuns(m[1]));
  const names = [...read('xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1]);
  const index = names.indexOf('TOP POSTS');
  if (index < 0) throw new Error('This is not a LinkedIn content analytics export (no TOP POSTS sheet).');

  const posts = new Map<string, TopPost>();
  for (const row of read(`xl/worksheets/sheet${index + 1}.xml`).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: Record<string, string> = {};
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, col, attrs, inner = ''] = c;
      const raw = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      cells[col] = /t="s"/.test(attrs) ? (shared[Number(raw)] ?? '') : raw === undefined ? textRuns(inner) : decode(raw);
    }
    // Left table: URL, date, engagements. Right table: URL, date, impressions.
    for (const [urlCol, dateCol, valueCol, key] of [['A', 'B', 'C', 'engagements'], ['E', 'F', 'G', 'impressions']] as const) {
      const url = cells[urlCol] ?? '';
      const shareId = shareIdOf(url);
      if (!shareId || !url.startsWith('https://')) continue;
      const [m, d, y] = (cells[dateCol] ?? '').split('/');
      const post = posts.get(shareId) ?? { url, shareId, publishedOn: `${y}-${m?.padStart(2, '0')}-${d?.padStart(2, '0')}`, impressions: null, engagements: null };
      const value = Number(cells[valueCol]);
      if (cells[valueCol] && Number.isFinite(value)) post[key] = value;
      posts.set(shareId, post);
    }
  }
  return [...posts.values()];
}

/** RFC 4180 CSV. */
export function parseCsv(input: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = input.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header = [], ...rest] = rows;
  return rest.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export function parseShares(csv: string): SharedPost[] {
  return parseCsv(csv).flatMap((r) => {
    const url = decodeURIComponent(r.ShareLink ?? '');
    const shareId = shareIdOf(url);
    // LinkedIn writes each caption line break as "\n""  (closing quote, newline, two quotes).
    const text = (r.ShareCommentary ?? '').replace(/"\r?\n"/g, '\n').trim();
    return shareId && text ? [{ shareId, url, publishedOn: r.Date.slice(0, 10), text }] : [];
  });
}
