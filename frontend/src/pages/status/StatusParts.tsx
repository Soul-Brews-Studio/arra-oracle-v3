import { UI } from '@ui-oracle/shared-ui';
import type { ReactNode } from 'react';
import {
  statusTone, vectorProxyRows, type PluginHealthItem, type SubsystemRow, type Tone, type VectorHealthView,
} from './statusModel';

export const TONE_CLASS: Record<Tone, string> = {
  ok: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
  warn: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
  bad: 'border-red-400/25 bg-red-400/10 text-red-300',
};

export function Card({ title, subtitle, children, aside }: { title: string; subtitle?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={`${UI.card} mb-6`} aria-label={title}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
          {subtitle && <p className="text-text-secondary text-sm mt-1">{subtitle}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function StatusPill({ status, small = false }: { status?: string; small?: boolean }) {
  const label = status ?? 'unknown';
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border font-mono ${small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'} ${TONE_CLASS[statusTone(status)]}`}>
      <span aria-hidden="true">●</span>{label}
    </span>
  );
}

export function StatusBadge({ label, status }: { label: string; status?: string }) {
  return (
    <div className={`min-w-0 rounded-xl border p-4 ${TONE_CLASS[statusTone(status)]}`}>
      <p className="text-[11px] font-mono uppercase tracking-wider opacity-80">{label}</p>
      <p className="mt-2 flex items-center gap-2 break-words text-xl font-semibold"><span aria-hidden="true" className="text-sm">●</span>{status ?? 'unknown'}</p>
    </div>
  );
}

export function Field({ label, value }: { label: string; value: string | number | undefined }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
      <dt className="text-[11px] font-mono uppercase tracking-wider text-white/40">{label}</dt>
      <dd className="mt-1.5 break-words font-mono text-sm text-white/85">{value ?? 'unknown'}</dd>
    </div>
  );
}

const ROW = 'flex min-w-0 flex-col gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between';

export function SubsystemList({ rows }: { rows: SubsystemRow[] }) {
  if (!rows.length) return <p className="text-sm text-text-muted">No subsystem rows returned.</p>;
  return (
    <ul className="grid gap-2">
      {rows.map((row) => (
        <li key={row.key} className={ROW}>
          <div className="min-w-0">
            <span className="font-mono text-sm text-text-primary">{row.label}</span>
            {row.critical && <span className="ml-2 text-[10px] font-mono uppercase text-white/35">critical</span>}
            {row.detail && <p className="mt-0.5 break-words text-xs text-text-secondary">{row.detail}</p>}
          </div>
          <StatusPill status={row.status} small />
        </li>
      ))}
    </ul>
  );
}

export function PluginList({ items }: { items: PluginHealthItem[] }) {
  if (!items.length) return <p className="text-sm text-text-muted">No plugin health rows returned.</p>;
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {items.map((plugin) => (
        <li key={plugin.name} className={ROW}>
          <div className="min-w-0">
            <span className="break-all font-mono text-sm text-text-primary">{plugin.name}</span>
            {plugin.error && <p className="mt-0.5 break-words text-xs text-amber-300">{plugin.error}</p>}
          </div>
          <StatusPill status={plugin.status} small />
        </li>
      ))}
    </ul>
  );
}

export function ProxyList({ vector }: { vector: VectorHealthView | null }) {
  const rows = vectorProxyRows(vector);
  if (!rows.length) return <p className="text-sm text-text-muted">No proxy service rows returned by /api/v1/vector/health.</p>;
  return (
    <ul className="grid gap-2">
      {rows.map((row) => (
        <li key={`${row.name}-${row.endpoint}`} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span className="break-all font-mono text-sm text-text-primary">{row.name}</span>
            <StatusPill status={row.status} small />
          </div>
          <p className="mt-1.5 break-words font-mono text-xs text-white/40">{row.endpoint}</p>
          <p className="mt-0.5 break-words text-xs text-text-secondary">{row.detail}</p>
        </li>
      ))}
    </ul>
  );
}
