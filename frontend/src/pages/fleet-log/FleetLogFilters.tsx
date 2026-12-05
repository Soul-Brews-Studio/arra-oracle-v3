import { PillRow, pillClass } from '@ui-oracle/shared-ui';
import type { ReactNode } from 'react';
import { FLEET_CHANNELS, type FleetChannel, type FleetLogFilters } from '../fleetLogMock';

export const inputClass = 'min-w-0 bg-bg-secondary border border-border text-text-primary px-3 py-2 rounded-lg text-sm font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted';
const labelClass = 'flex min-w-0 flex-col gap-1.5 text-[11px] font-mono uppercase tracking-wide text-text-muted';
const ghostButton = 'bg-transparent border border-border text-text-secondary px-3 py-2 rounded-lg text-sm cursor-pointer transition-colors duration-200 hover:text-text-primary hover:border-accent';

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <label className={labelClass} htmlFor={id}>{label}{children}</label>;
}

export function FleetLogFilterBar({ filters, onChange, onToggle, onReset }: {
  filters: FleetLogFilters;
  onChange: (updates: Partial<FleetLogFilters>) => void;
  onToggle: (channel: FleetChannel) => void;
  onReset: () => void;
}) {
  return (
    <section className="mb-4 flex flex-col gap-4 rounded-xl border border-border bg-bg-card p-4" aria-label="Fleet log filters">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_repeat(4,minmax(0,0.8fr))_auto] lg:items-end">
        <Field id="fleet-log-query" label="Search text">
          <input id="fleet-log-query" className={inputClass} type="search" placeholder="handoff, customer, schema…" value={filters.query} onChange={(event) => onChange({ query: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-from" label="From">
          <input id="fleet-log-from" className={inputClass} placeholder="m5:digger" value={filters.from} onChange={(event) => onChange({ from: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-to" label="To">
          <input id="fleet-log-to" className={inputClass} placeholder="oracle-support" value={filters.to} onChange={(event) => onChange({ to: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-since" label="Since">
          <input id="fleet-log-since" className={inputClass} type="date" value={filters.since} onChange={(event) => onChange({ since: event.currentTarget.value })} />
        </Field>
        <Field id="fleet-log-until" label="Until">
          <input id="fleet-log-until" className={inputClass} type="date" value={filters.until} onChange={(event) => onChange({ until: event.currentTarget.value })} />
        </Field>
        <button className={ghostButton} type="button" onClick={onReset}>Reset</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[11px] font-mono uppercase tracking-wide text-text-muted">Channel</span>
        <PillRow label="Channel filter">
          {FLEET_CHANNELS.map((channel) => {
            const selected = filters.channels.includes(channel);
            return (
              <button key={channel} type="button" role="tab" aria-selected={selected} className={pillClass(selected)} onClick={() => onToggle(channel)}>
                {channel}
              </button>
            );
          })}
        </PillRow>
      </div>
    </section>
  );
}
