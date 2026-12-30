// Small building blocks for the memory pages, in old Studio's flat dark vocabulary
// (rounded-xl, border-white/[0.08], bg-white/[0.03], font-mono labels, #64b5f6 accent).
import type { ReactNode } from 'react';

export type Tone = 'accent' | 'good' | 'warn' | 'bad' | 'muted';

const chipTones: Record<Tone, string> = {
  accent: 'border-[#64b5f6]/30 bg-[#64b5f6]/10 text-[#64b5f6]',
  good: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  warn: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  bad: 'border-red-400/30 bg-red-400/10 text-red-300',
  muted: 'border-white/[0.08] bg-white/[0.03] text-white/50',
};

export const panelClass = 'rounded-xl border border-white/[0.08] bg-white/[0.03]';
export const labelClass = 'text-[10px] font-mono uppercase tracking-wider text-white/40';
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

export function SectionTitle({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-3">
      <div className={labelClass}>{eyebrow}</div>
      <h2 className="mt-1 text-base font-bold text-white">{title}</h2>
      {children ? <p className="mt-1 text-xs text-white/45">{children}</p> : null}
    </div>
  );
}
