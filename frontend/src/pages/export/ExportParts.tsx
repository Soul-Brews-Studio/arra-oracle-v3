import type { ReactNode } from 'react';
import { formatBytes } from '../metrics/metricsModel';
import { statusText, type ExportDownloadLink, type ExportProgressState } from './exportJob';
import { EXPORT_FORMATS, type ExportFormat } from './exportModel';

export const INPUT = 'w-full min-w-0 bg-bg-secondary border border-border text-text-primary px-3.5 py-2.5 rounded-lg text-[14px] font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted disabled:opacity-50';
export const PRIMARY = 'bg-accent border-none text-white px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors duration-200 hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed';
export const SECONDARY = 'bg-bg-card border border-border text-text-secondary px-4 py-2 rounded-lg cursor-pointer text-[13px] transition-all duration-200 hover:text-text-primary hover:border-accent disabled:opacity-50 disabled:cursor-not-allowed';

export function Section({ title, subtitle, children, className = '' }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 bg-bg-card border border-border rounded-xl p-4 md:p-6 ${className}`} aria-label={title}>
      <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
      {subtitle && <p className="text-text-secondary text-sm mt-1">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function FormatPicker({ formats, value, onChange }: { formats: ExportFormat[]; value: ExportFormat; onChange: (f: ExportFormat) => void }) {
  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Export format">
      {EXPORT_FORMATS.filter((f) => formats.includes(f.value)).map((f) => (
        <label key={f.value} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-all ${
          value === f.value ? 'border-accent/40 bg-accent/10' : 'border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05]'
        }`}>
          <input className="mt-1" type="radio" name="export-format" checked={value === f.value} onChange={() => onChange(f.value)} />
          <span><span className="block font-medium text-text-primary">{f.label}</span><span className="text-xs text-text-secondary">{f.detail}</span></span>
        </label>
      ))}
    </div>
  );
}

const PILL: Record<ExportProgressState['status'], string> = {
  idle: 'border-white/[0.08] bg-white/[0.03] text-white/50',
  starting: 'border-[#64b5f6]/30 bg-[#64b5f6]/10 text-[#64b5f6]',
  running: 'border-[#64b5f6]/30 bg-[#64b5f6]/10 text-[#64b5f6]',
  done: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
  error: 'border-red-400/25 bg-red-400/10 text-red-300',
};

export function ProgressCard({ state, link, onRetry }: { state: ExportProgressState; link: ExportDownloadLink | null; onRetry: () => void }) {
  const active = state.status === 'starting' || state.status === 'running';
  const pct = Math.max(0, Math.min(100, state.progress));
  const shown = active || state.status === 'done' ? pct : 0;
  return (
    <Section title="Export progress">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={`rounded-md border px-2.5 py-1 font-mono text-xs ${PILL[state.status]}`} aria-live="polite">{statusText(state)}</span>
        {link && state.status === 'done' && (
          <a className={`${PRIMARY} no-underline`} href={link.url} download={link.filename}>Download {link.filename}</a>
        )}
        {state.status === 'error' && <button type="button" className={SECONDARY} onClick={onRetry}>Retry</button>}
      </div>
      <div className="mt-4 h-1.5 rounded-full bg-white/[0.06]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(shown)} aria-valuetext={statusText(state)}>
        <div className={`h-full rounded-full transition-all ${state.status === 'error' ? 'bg-red-400' : state.status === 'done' ? 'bg-emerald-400' : 'bg-accent'}`} style={{ width: `${shown}%` }} />
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-[11px] font-mono uppercase tracking-wider text-white/40">Job</dt><dd className="mt-1 break-all font-mono text-xs text-white/80">{state.jobId ?? 'not started'}</dd></div>
        <div><dt className="text-[11px] font-mono uppercase tracking-wider text-white/40">Size</dt><dd className="mt-1 font-mono text-xs text-white/80">{state.fileSizeEstimate !== undefined ? formatBytes(state.fileSizeEstimate) : '—'}</dd></div>
        <div><dt className="text-[11px] font-mono uppercase tracking-wider text-white/40">File</dt><dd className="mt-1 break-all font-mono text-xs text-white/80">{state.filename ?? 'pending'}</dd></div>
      </dl>
      {state.status === 'error' && state.error && (
        <p className="mt-4 rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-2 text-sm text-red-300">{state.error}</p>
      )}
    </Section>
  );
}
