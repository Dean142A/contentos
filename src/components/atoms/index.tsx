import type { ReactNode } from 'react';
import type { Status } from '../../../shared/post';

export const Pill = ({ tone, children }: { tone?: 'cyan' | 'lilac' | 'warn'; children: ReactNode }) => (
  <span className={`pill ${tone ?? ''}`}>{children}</span>
);

const STATUS = {
  ready: ['lilac', 'Ready'], held: ['warn', 'Needs approval'], publishing: ['lilac', 'Posting'], unknown: ['warn', 'Check LinkedIn'],
  posted: ['cyan', 'Posted'], skipped: [undefined, 'Skipped'],
} as const;
export const StatusPill = ({ status }: { status: Status }) => <Pill tone={STATUS[status][0]}>{STATUS[status][1]}</Pill>;

export const Avatar = ({ src }: { src: string }) =>
  src ? <img className="avatar" src={src} alt="" /> : <span className="avatar" aria-hidden>DO</span>;

export const formatDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
