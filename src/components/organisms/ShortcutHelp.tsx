import { Drawer } from 'vaul';

export const SHORTCUTS: [string, string][] = [
  ['g then t', 'Go to Today'], ['g then h', 'Go to History'], ['g then a', 'Go to Analytics'], ['g then s', 'Go to Settings'],
  ['/', 'Search posts'], ['[ and ]', 'Previous and next post'], ['?', 'Show this list'],
];

export function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="overlay" />
        <Drawer.Content className="sheet">
          <Drawer.Title asChild><h2>Keyboard shortcuts</h2></Drawer.Title>
          <Drawer.Description className="sub">They work on any page unless you are typing in a field.</Drawer.Description>
          <dl className="shortcuts">
            {SHORTCUTS.map(([keys, what]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{what}</dd></div>)}
          </dl>
          <button className="btn block primary" onClick={onClose}>Close</button>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
