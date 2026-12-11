import { useState } from 'react';
import { api } from '../api';

export function Login({ onDone }: { onDone: () => void }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="center">
      <form className="card" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        try { await api('/login', 'POST', { passcode }); onDone(); }
        catch (err) { setError((err as Error).message); }
      }}>
        <h2>ContentOS</h2>
        <p className="sub">Enter your passcode to see today’s post.</p>
        <input className="input" type="password" autoComplete="current-password" aria-label="Passcode" value={passcode} onChange={(e) => setPasscode(e.target.value)} required />
        {error && <p className="note warn" role="alert">{error}</p>}
        <button className="btn block primary">Sign in</button>
      </form>
    </div>
  );
}
