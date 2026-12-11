/** Chrome and Edge fire this once, often before Settings is open, so it is held here. */
interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pending: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pending = e as InstallPrompt;
  changed();
});
addEventListener('appinstalled', () => { pending = null; installed = true; changed(); });

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export type InstallState = 'installed' | 'promptable' | 'ios' | 'manual';

export function installState(): InstallState {
  if (installed || standalone()) return 'installed';
  if (pending) return 'promptable';
  // iPadOS reports itself as a Mac, but Macs have no touch points.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'manual';
}

export const onInstallChange = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export async function install() {
  const prompt = pending;
  if (!prompt) return false;
  pending = null;
  const { outcome } = await prompt.prompt();
  changed();
  return outcome === 'accepted';
}
