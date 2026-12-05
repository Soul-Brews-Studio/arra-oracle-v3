// Small shared pieces for the Vector + Storage pages, in old Studio's class vocabulary
// (Settings.tsx / Superseded.tsx): bg-bg-card cards, text-text-* tones, font-mono labels.
import type { ReactNode } from 'react';

export const inputCls =
  'bg-bg-secondary border border-border text-text-primary px-3 py-2 rounded-lg text-sm font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted disabled:opacity-50';
export const primaryBtn =
  'bg-accent border-none text-white px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors duration-200 hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed';
export const ghostBtn =
  'bg-transparent border border-border text-text-secondary px-3 py-2 rounded-lg text-sm cursor-pointer transition-colors duration-200 hover:border-accent hover:text-accent disabled:opacity-50 disabled:cursor-not-allowed';
export const dangerBtn =
  'bg-transparent border border-[rgba(239,68,68,0.5)] text-[#ef4444] px-3 py-2 rounded-lg text-sm cursor-pointer transition-all duration-200 hover:bg-[rgba(239,68,68,0.1)] disabled:opacity-50 disabled:cursor-not-allowed';

export function Card({ title, label, actions, children, className = '' }: {
  title?: ReactNode; label?: string; actions?: ReactNode; children?: ReactNode; className?: string;
}) {
  return (
    <section className={`min-w-0 bg-bg-card border border-border rounded-xl p-4 md:p-5 ${className}`}>
      {(title || label || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            {label && <div className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{label}</div>}
            {title && <h2 className="text-lg font-semibold text-text-primary">{title}</h2>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tone = 'ok' | 'warn' | 'err' | 'muted' | 'accent';
const TONES: Record<Tone, string> = {
  ok: 'bg-[rgba(74,222,128,0.12)] text-[#4ade80] border-[rgba(74,222,128,0.3)]',
  warn: 'bg-[rgba(251,191,36,0.12)] text-[#fbbf24] border-[rgba(251,191,36,0.3)]',
  err: 'bg-[rgba(239,68,68,0.12)] text-[#ef4444] border-[rgba(239,68,68,0.3)]',
  muted: 'bg-white/5 text-text-secondary border-border',
  accent: 'bg-accent/10 text-accent border-accent/30',
};

export function Pill({ tone = 'muted', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-0.5 text-[11px] font-medium ${TONES[tone]}`}>{children}</span>;
}

export function Notice({ tone = 'muted', title, children }: { tone?: Tone; title?: ReactNode; children?: ReactNode }) {
  return (
    <div role={tone === 'err' ? 'alert' : 'status'} className={`rounded-lg border px-3.5 py-2.5 text-[13px] ${TONES[tone]}`}>
      {title && <div className="font-medium">{title}</div>}
      {children && <div className={`${title ? 'mt-1 ' : ''}opacity-90 [overflow-wrap:anywhere]`}>{children}</div>}
    </div>
  );
}

export function Loading({ children = 'Loading…' }: { children?: ReactNode }) {
  return <div className="text-white/30 font-mono text-sm py-6 text-center">{children}</div>;
}

/** Definition row: mono label over a value. */
export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-text-primary [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] text-text-muted">
      <span className="font-mono uppercase tracking-wider text-[11px]">{label}</span>
      {children}
    </label>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)}>
      <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${p}%` }} />
    </div>
  );
}
