import { useEffect, useRef, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * In-app dialogs instead of the browser's prompt() / confirm() (Nat 2026-11-30: "popup like this not cool,
 * no alert"). The native box is unstyled, blocks the tab, and puts the site's address in its title.
 * These render in the page, in Studio colours, and return a promise:
 *
 *   const host = await askText({ title: 'Change host', placeholder: 'localhost:47778', value: current });
 *   if (await askConfirm({ title: 'Remove passkey?', body: '…', confirm: 'Remove', danger: true })) { … }
 *
 * askText resolves to the text (possibly '') or null on Cancel / Escape; askConfirm to true / false.
 */
type TextOpts = { title: string; body?: string; value?: string; placeholder?: string; examples?: string[]; confirm?: string };
type ConfirmOpts = { title: string; body?: string; confirm?: string; danger?: boolean };

function mount<T>(render: (done: (v: T) => void) => ReactElement): Promise<T> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v: T) => { root.unmount(); host.remove(); resolve(v); };
    root.render(render(done));
  });
}

function Frame({ title, body, children, onCancel }: { title: string; body?: string; children: React.ReactNode; onCancel: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center bg-black/50 p-4 pt-[15vh] backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-[460px] rounded-xl border border-border bg-bg-card p-5 shadow-2xl">
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        {body && <p className="mt-2 text-sm leading-6 text-text-secondary">{body}</p>}
        {children}
      </div>
    </div>
  );
}

const btn = 'rounded-lg px-4 py-2 text-sm font-medium';

function TextDialog({ o, done }: { o: TextOpts; done: (v: string | null) => void }) {
  const [value, setValue] = useState(o.value ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <Frame title={o.title} body={o.body} onCancel={() => done(null)}>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); done(value.trim()); }}>
        <input ref={ref} value={value} onChange={(e) => setValue(e.target.value)} placeholder={o.placeholder}
          className="w-full rounded-lg border border-border bg-bg-secondary px-3.5 py-2.5 font-mono text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-accent" />
        {o.examples?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {o.examples.map((x) => (
              <button key={x} type="button" onClick={() => setValue(x)} className="rounded-md border border-border px-2 py-0.5 font-mono text-xs text-text-secondary hover:border-accent hover:text-accent">{x}</button>
            ))}
          </div>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => done(null)} className={`${btn} border border-border text-text-primary hover:bg-bg-hover`}>Cancel</button>
          <button type="submit" className={`${btn} bg-accent text-white hover:opacity-90`}>{o.confirm ?? 'OK'}</button>
        </div>
      </form>
    </Frame>
  );
}

function ConfirmDialog({ o, done }: { o: ConfirmOpts; done: (v: boolean) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <Frame title={o.title} body={o.body} onCancel={() => done(false)}>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={() => done(false)} className={`${btn} border border-border text-text-primary hover:bg-bg-hover`}>Cancel</button>
        <button ref={ref} type="button" onClick={() => done(true)}
          className={`${btn} ${o.danger ? 'bg-[#dc2626] text-white hover:bg-[#b91c1c]' : 'bg-accent text-white hover:opacity-90'}`}>
          {o.confirm ?? 'OK'}
        </button>
      </div>
    </Frame>
  );
}

export const askText = (o: TextOpts) => mount<string | null>((done) => <TextDialog o={o} done={done} />);
export const askConfirm = (o: ConfirmOpts) => mount<boolean>((done) => <ConfirmDialog o={o} done={done} />);
