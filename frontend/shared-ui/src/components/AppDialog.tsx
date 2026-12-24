import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { UI } from '../ui-classes';
import { useT } from '../i18n';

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
type ConfirmOpts = { title: string; body?: ReactNode; confirm?: string; danger?: boolean };

function mount<T>(render: (done: (v: T) => void) => ReactElement): Promise<T> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v: T) => { root.unmount(); host.remove(); resolve(v); };
    root.render(render(done));
  });
}

export function Frame({ title, body, children, onCancel }: { title: string; body?: ReactNode; children: ReactNode; onCancel: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center bg-black/50 p-4 pt-[15vh] backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-[460px] rounded-xl border border-border bg-bg-card p-5 shadow-2xl">
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        {body && <div className="mt-2 text-sm leading-6 text-text-secondary">{body}</div>}
        {children}
      </div>
    </div>
  );
}

function TextDialog({ o, done }: { o: TextOpts; done: (v: string | null) => void }) {
  const t = useT();
  const [value, setValue] = useState(o.value ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <Frame title={o.title} body={o.body} onCancel={() => done(null)}>
      <form className="mt-4" onSubmit={(e) => { e.preventDefault(); done(value.trim()); }}>
        <input ref={ref} value={value} onChange={(e) => setValue(e.target.value)} placeholder={o.placeholder}
          className={`${UI.input} font-mono`} />
        {o.examples?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {o.examples.map((x) => (
              <button key={x} type="button" onClick={() => setValue(x)} className={`${UI.btnXs} font-mono`}>{x}</button>
            ))}
          </div>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => done(null)} className={UI.btn}>{t('common.cancel')}</button>
          <button type="submit" className={UI.btnPrimary}>{o.confirm ?? t('common.ok')}</button>
        </div>
      </form>
    </Frame>
  );
}

function ConfirmDialog({ o, done }: { o: ConfirmOpts; done: (v: boolean) => void }) {
  const t = useT();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <Frame title={o.title} body={o.body} onCancel={() => done(false)}>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={() => done(false)} className={UI.btn}>{t('common.cancel')}</button>
        <button ref={ref} type="button" onClick={() => done(true)}
          className={o.danger ? UI.btnDanger : UI.btnPrimary}>
          {o.confirm ?? t('common.ok')}
        </button>
      </div>
    </Frame>
  );
}

export const askText = (o: TextOpts) => mount<string | null>((done) => <TextDialog o={o} done={done} />);
export const askConfirm = (o: ConfirmOpts) => mount<boolean>((done) => <ConfirmDialog o={o} done={done} />);
