import type { ReactNode } from 'react';

export function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
      <p className="text-[11px] font-mono uppercase tracking-wider text-white/40">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold text-text-primary">{value}</p>
      {detail && <p className="mt-1 break-words text-xs text-text-secondary">{detail}</p>}
    </div>
  );
}

export function Meter({ label, percent, valueText, color = 'bg-accent' }: { label: string; percent: number; valueText: string; color?: string }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="font-mono text-xs text-white/70">{valueText}</span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.06]" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)} aria-valuetext={valueText}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 bg-bg-card border border-border rounded-xl p-4 md:p-6" aria-label={title}>
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      {subtitle && <p className="text-text-secondary text-sm mt-1">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
