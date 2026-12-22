import { useEffect, useState, type ReactNode } from 'react';

/** Hidden dev panel, toggled with Ctrl+Shift+D. Sections are passed in as children. */
export function DebugPanel({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!open) return null;
  return (
    <aside className="debug" aria-label="Debug panel">
      {children}
    </aside>
  );
}

export function DebugSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h3>{title}</h3>
      <div className="debug__row">{children}</div>
    </>
  );
}
