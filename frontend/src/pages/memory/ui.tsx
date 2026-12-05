// Small building blocks for the memory pages, in old Studio's flat dark vocabulary
// (rounded-xl, border-white/[0.08], bg-white/[0.03], font-mono labels, #64b5f6 accent).
import { useId, type ReactNode } from 'react';

export type Tone = 'accent' | 'good' | 'warn' | 'bad' | 'muted';

const chipTones: Record<Tone, string> = {
  accent: 'border-[#64b5f6]/30 bg-[#64b5f6]/10 text-[#64b5f6]',
  good: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  warn: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  bad: 'border-red-400/30 bg-red-400/10 text-red-300',
  muted: 'border-white/[0.08] bg-white/[0.03] text-white/50',
};

const fillTones: Record<Tone, string> = {
  accent: 'bg-[#64b5f6]',
  good: 'bg-emerald-400',
  warn: 'bg-amber-400',
  bad: 'bg-red-400',
  muted: 'bg-white/30',
};

export const panelClass = 'rounded-xl border border-white/[0.08] bg-white/[0.03]';
export const labelClass = 'text-[10px] font-mono uppercase tracking-wider text-white/40';
export const inputClass =
  'min-w-0 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm font-mono text-white placeholder:text-white/25 outline-none focus:border-[#64b5f6]/40';
export const buttonClass =
  'rounded-lg border border-[#64b5f6]/30 bg-[#64b5f6]/10 px-4 py-2 text-xs font-mono font-bold text-[#64b5f6] transition-all hover:bg-[#64b5f6]/20 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer';
export const ghostButtonClass =
  'rounded-lg border border-white/[0.08] px-4 py-2 text-xs font-mono text-white/60 transition-all hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer';

export function Chip({ tone = 'muted', children, label }: { tone?: Tone; children: ReactNode; label?: string }) {
  return (
    <span aria-label={label} className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-mono ${chipTones[tone]}`}>
      {children}
    </span>
  );
}

export function StatTile({ label, value, detail, tone = 'muted' }: { label: string; value: ReactNode; detail?: ReactNode; tone?: Tone }) {
  const valueTone = tone === 'muted' ? 'text-white' : chipTones[tone].split(' ').at(-1);
  return (
    <div className={`${panelClass} min-w-0 px-4 py-3`}>
      <div className={labelClass}>{label}</div>
      <div className={`mt-1 text-2xl font-mono font-bold ${valueTone}`}>{value}</div>
      {detail ? <div className="mt-0.5 truncate text-xs font-mono text-white/35">{detail}</div> : null}
    </div>
  );
}

export function clampPercent(percent: number): number {
  return Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
}

export function MeterBar({ label, valueText, percent, tone = 'accent', description }: {
  label: string; valueText: string; percent: number; tone?: Tone; description?: string;
}) {
  const labelId = useId();
  const bounded = clampPercent(percent);
  const rounded = Math.round(bounded);
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex items-center justify-between gap-3 text-xs font-mono">
        <span id={labelId} className="text-white/45">{label}</span>
        <span className="text-white/80">{valueText}</span>
      </div>
      <div
        aria-labelledby={labelId}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={rounded}
        aria-valuetext={`${valueText} · ${rounded}%`}
        className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]"
        role="meter"
      >
        <div className={`h-full rounded-full ${fillTones[tone]}`} style={{ width: `${Math.max(3, bounded).toFixed(0)}%` }} />
      </div>
      {description ? <p className="text-[11px] text-white/35">{description}</p> : null}
    </div>
  );
}

export function SectionTitle({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-3">
      <div className={labelClass}>{eyebrow}</div>
      <h2 className="mt-1 text-base font-bold text-white">{title}</h2>
      {children ? <p className="mt-1 text-xs text-white/45">{children}</p> : null}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm font-mono text-red-300">{children}</p>;
}
