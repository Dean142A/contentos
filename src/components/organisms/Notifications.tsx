import { useState } from 'react';
import { api } from '../../api';

export function Notifications({ offline, toast }: { offline: boolean; toast: (m: string) => void }) {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const [on, setOn] = useState(supported && Notification.permission === 'granted');

  async function enable() {
    try {
      if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked for this site.');
      const registration = await navigator.serviceWorker.ready;
      const { publicKey } = await api<{ publicKey: string }>('/push/key');
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      await api('/push/subscribe', 'POST', { endpoint: subscription.endpoint });
      setOn(true);
      await api('/push/test', 'POST');
      toast('Notifications are on. A test is on its way.');
    } catch (e) {
      toast(`Could not turn on notifications: ${(e as Error).message}`);
    }
  }

  return (
    <section className="card" style={{ maxWidth: 665, marginTop: 15 }}>
      <h2>Notifications</h2>
      <p className="sub">Draft ready, posted, failed, held for approval, or LinkedIn about to expire.</p>
      <div className="step-body">
        {supported
          ? <button type="button" className="btn block" disabled={offline} onClick={() => void enable()}>{on ? 'Send a test to this device' : 'Turn on for this device'}</button>
          : <p className="note">On iPhone, add ContentOS to your Home Screen and open it from there to turn these on.</p>}
      </div>
    </section>
  );
}
