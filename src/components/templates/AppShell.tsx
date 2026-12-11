import type { MouseEvent, ReactNode } from 'react';
import { ChartLine, History, House, Settings as Cog } from 'lucide-react';
import { Avatar } from '../atoms';

const LINKS = [['/', 'Today', House], ['/history', 'History', History], ['/analytics', 'Analytics', ChartLine], ['/settings', 'Settings', Cog]] as const;

export function AppShell({ path, go, avatar, query, onQuery, children }:
  { path: string; go: (to: string) => void; avatar: string; query: string; onQuery: (q: string) => void; children: ReactNode }) {
  const link = ([to, label, Icon]: (typeof LINKS)[number], size: number) => (
    <a key={to} href={to} aria-current={path === to ? 'page' : undefined}
      onClick={(e: MouseEvent) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); go(to); } }}>
      <Icon size={size} strokeWidth={1.6} />{label}
    </a>
  );
  return (
    <div className="shell">
      <aside className="sidebar">
        <span className="brand">ContentOS</span>
        <nav className="nav">{LINKS.slice(0, 3).map((l) => link(l, 16))}</nav>
        <nav className="nav nav-foot">{link(LINKS[3], 16)}</nav>
      </aside>
      <div className="column">
        <header className="topbar">
          <input className="search" placeholder="Search posts, topics, etc." aria-label="Search posts" value={query} onChange={(e) => onQuery(e.target.value)} />
          <div className="who"><Avatar src={avatar} /></div>
        </header>
        <header className="mobile-head"><span className="brand">ContentOS</span><Avatar src={avatar} /></header>
        <main className="main">{children}</main>
      </div>
      <nav className="tabbar">{LINKS.map((l) => link(l, 20))}</nav>
    </div>
  );
}
