import type { ReactNode } from 'react';
import { PillRow, pillClass } from '@ui-oracle/shared-ui';
import type { DigEvidenceKind } from '../../api/dig';
import { CONFIDENCE_OPTIONS, EVIDENCE_KINDS, FINDING_TOPICS, type OracleDigFilters } from './digModel';

const inputClass = 'min-w-0 bg-bg-secondary border border-border text-text-primary px-3 py-2 rounded-lg text-sm font-[inherit] outline-none focus:border-accent transition-colors duration-200 placeholder:text-text-muted';
const labelClass = 'flex min-w-0 flex-col gap-1.5 text-[11px] font-mono uppercase tracking-wide text-text-muted';
const ghostButton = 'bg-transparent border border-border text-text-secondary px-3 py-2 rounded-lg text-sm cursor-pointer transition-colors duration-200 hover:text-text-primary hover:border-accent';

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <label className={labelClass} htmlFor={id}>{label}{children}</label>;
}

function Toggles<T extends string>({ label, options, selected, onToggle }: {
  label: string;
  options: readonly T[];
  selected: readonly string[];
  onToggle: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="w-16 text-[11px] font-mono uppercase tracking-wide text-text-muted">{label}</span>
      <PillRow label={`${label} filter`}>
        {options.map((option) => (
          <button key={option} type="button" role="tab" aria-selected={selected.includes(option)} className={pillClass(selected.includes(option))} onClick={() => onToggle(option)}>
            {option}
          </button>
        ))}
      </PillRow>
    </div>
  );
}

export function DigFilterBar({ filters, onChange, onTopic, onKind, onReset }: {
  filters: OracleDigFilters;
  onChange: (updates: Partial<OracleDigFilters>) => void;
  onTopic: (topic: string) => void;
  onKind: (kind: DigEvidenceKind) => void;
  onReset: () => void;
}) {
  return (
    <section className="mb-4 flex flex-col gap-4 rounded-xl border border-border bg-bg-card p-4" aria-label="Oracle Dig filters">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_repeat(3,minmax(0,0.7fr))_auto] lg:items-end">
        <Field id="oracle-dig-query" label="Search findings">
          <input id="oracle-dig-query" className={inputClass} type="search" placeholder="schema, provenance, fleet…" value={filters.query} onChange={(event) => onChange({ query: event.currentTarget.value })} />
        </Field>
        <Field id="oracle-dig-dug-by" label="Dug by">
          <input id="oracle-dig-dug-by" className={inputClass} placeholder="metis" value={filters.dugBy} onChange={(event) => onChange({ dugBy: event.currentTarget.value })} />
        </Field>
        <Field id="oracle-dig-confidence" label="Confidence">
          <select id="oracle-dig-confidence" className={inputClass} value={filters.confidence} onChange={(event) => onChange({ confidence: event.currentTarget.value as OracleDigFilters['confidence'] })}>
            {CONFIDENCE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </Field>
        <Field id="oracle-dig-since" label="Since">
          <input id="oracle-dig-since" className={inputClass} type="date" value={filters.since} onChange={(event) => onChange({ since: event.currentTarget.value })} />
        </Field>
        <Field id="oracle-dig-until" label="Until">
          <input id="oracle-dig-until" className={inputClass} type="date" value={filters.until} onChange={(event) => onChange({ until: event.currentTarget.value })} />
        </Field>
        <button className={ghostButton} type="button" onClick={onReset}>Reset</button>
      </div>
      <Toggles label="Topic" options={FINDING_TOPICS} selected={filters.topics} onToggle={onTopic} />
      <Toggles label="Evidence" options={EVIDENCE_KINDS} selected={filters.evidenceKinds} onToggle={onKind} />
    </section>
  );
}
