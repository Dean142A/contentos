import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, cache, type AppState } from './api';
import { AppShell } from './components/templates/AppShell';
import { Analytics } from './pages/Analytics';
import { History } from './pages/History';
import { Login } from './pages/Login';
import { Settings } from './pages/Settings';
import { Today } from './pages/Today';

export function App() {
  const [path, setPath] = useState(location.pathname);
  const [state, setState] = useState<AppState | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [stale, setStale] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');

  const go = useCallback((to: string) => { history.pushState(null, '', to); setPath(to); window.scrollTo(0, 0); }, []);

  const load = useCallback(async () => {
    try {
      const fresh = await api<AppState>('/state');
      cache.write(fresh);
      setState(fresh); setStale(''); setError(''); setSignedOut(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { cache.clear(); setState(null); setSignedOut(true); return; }
      const saved = cache.read();
      if (saved) { setState(saved.state); setStale(saved.savedAt); }
      else setError(e instanceof ApiError ? e.message : 'We couldn’t load this page. Please try again.');
    }
  }, []);

  useEffect(() => {
    void load();
    const pop = () => setPath(location.pathname);
    const wake = () => document.visibilityState === 'visible' && void load();
    addEventListener('popstate', pop);
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { removeEventListener('popstate', pop); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [load]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(t);
  }, [message]);

  const run = useCallback(async (task: () => Promise<unknown>, done?: string) => {
    try {
      await task();
      await load();
      if (done) setMessage(done);
      return true;
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : 'You appear to be offline. Nothing was changed.');
      return false;
    }
  }, [load]);

  const signOut = async () => { await api('/logout', 'POST').catch(() => {}); cache.clear(); sessionStorage.clear(); setState(null); setSignedOut(true); go('/'); };

  if (signedOut) return <Login onDone={load} />;
  if (!state) {
    return (
      <div className="center">
        {error
          ? <div className="card"><h2>Something went wrong</h2><p className="sub">{error}</p><div><button className="btn primary" onClick={() => void load()}>Retry</button></div></div>
          : <p className="sub">Loading…</p>}
      </div>
    );
  }

  const id = Number(path.match(/^\/post\/(\d+)/)?.[1]);
  const post = id ? state.posts.find((p) => p.id === id) : state.posts.find((p) => p.localDate === state.today);
  const open = (postId: number) => go(`/post/${postId}`);
  const offline = !!stale;

  return (
    <AppShell path={path} go={go} avatar={state.settings.avatar} query={query}
      onQuery={(q) => { setQuery(q); if (q && path !== '/history' && path !== '/analytics') go('/history'); }}>
      {offline && (
        <div className="note warn banner" role="status">
          <span>Offline. Showing the copy saved {new Date(stale).toLocaleString()}.</span>
          <button className="btn" onClick={() => void load()}>Retry</button>
        </div>
      )}
      {path === '/history' ? <History state={state} query={query} open={open} />
        : path === '/analytics' ? <Analytics state={state} query={query} run={run} offline={offline} />
        : path === '/settings' ? <Settings initial={state.settings} latest={state.posts[0]?.id} linkedin={state.linkedin} run={run} offline={offline} signOut={signOut} toast={setMessage} />
        : <Today state={state} post={post} open={open} run={run} toast={setMessage} offline={offline} />}
      {message && <div className="toast" role="status">{message}</div>}
    </AppShell>
  );
}
