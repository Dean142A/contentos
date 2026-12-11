import { useSyncExternalStore } from 'react';
import { install, installState, onInstallChange } from '../../install';

const HELP = {
  ios: ['Open this site in Safari.', 'Tap the Share button.', 'Choose Add to Home Screen, then Add.'],
  manual: ['Open the browser menu.', 'Choose Install app, Add to Home screen, or Add to Dock.'],
};

export function InstallApp({ toast }: { toast: (m: string) => void }) {
  const state = useSyncExternalStore(onInstallChange, installState);
  return (
    <section className="card" style={{ maxWidth: 665, marginTop: 15 }}>
      <h2>Install app</h2>
      <p className="sub">Opens full screen from its own icon, and keeps your last post available offline.</p>
      <div className="step-body">
        {state === 'installed' && <p className="note">ContentOS is installed and running as an app.</p>}
        {state === 'promptable' && (
          <button type="button" className="btn block primary" onClick={async () => { if (await install()) toast('Installed'); }}>Install ContentOS</button>
        )}
        {(state === 'ios' || state === 'manual') && HELP[state].map((step, i) => (
          <div className="kv" key={step}><span>Step {i + 1}</span><span>{step}</span></div>
        ))}
      </div>
    </section>
  );
}
