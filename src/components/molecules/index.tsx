import type { ReactNode } from 'react';
import { Drawer } from 'vaul';
import { Check } from 'lucide-react';

export function Step({ n, title, hint, done, children }: { n: number; title: string; hint: string; done?: boolean; children: ReactNode }) {
  return (
    <section className="step">
      <span className={`dot ${done ? 'done' : ''}`}>{done ? <Check size={13} strokeWidth={3} aria-label="Done" /> : n}</span>
      <div style={{ minWidth: 0 }}>
        <h3>{title}</h3>
        <p className="sub">{hint}</p>
        <div className="step-body">{children}</div>
      </div>
    </section>
  );
}

export function ConfirmSheet({ open, title, text, keep, confirm, onClose, onConfirm }:
  { open: boolean; title: string; text: string; keep: string; confirm: string; onClose: () => void; onConfirm: () => void }) {
  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="overlay" />
        <Drawer.Content className="sheet">
          <Drawer.Title asChild><h2>{title}</h2></Drawer.Title>
          <Drawer.Description className="sub">{text}</Drawer.Description>
          <button className="btn block" onClick={onClose}>{keep}</button>
          <button className="btn block primary" onClick={onConfirm}>{confirm}</button>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
