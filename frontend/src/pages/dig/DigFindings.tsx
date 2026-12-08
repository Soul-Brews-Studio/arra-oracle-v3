import { EmptyState } from '@ui-oracle/shared-ui';
import type { DigEvidence, DigEvidenceKind, DigFinding } from '../../api/dig';
import { confidenceBand, evidenceDetail, evidenceLabel, findingText, formatDigTime, type ConfidenceBand, type EvidenceLookup } from './digModel';

const bandTone: Record<ConfidenceBand, string> = {
  high: 'bg-success/15 text-success',
  medium: 'bg-accent/15 text-accent',
  low: 'bg-warning/15 text-warning',
};
const kindTone: Record<DigEvidenceKind, string> = {
  github: 'bg-success/15 text-success',
  session: 'bg-accent/15 text-accent',
  'oracle-msg': 'bg-warning/15 text-warning',
  web: 'bg-white/10 text-text-secondary',
};
const chip = 'inline-flex w-fit shrink-0 items-center rounded-md px-2 py-0.5 font-mono text-[11px]';

function FindingRow({ finding, evidenceCount, evidenceKnown, active, onSelect }: {
  finding: DigFinding; evidenceCount: number; evidenceKnown: boolean; active: boolean; onSelect: () => void;
}) {
  const band = confidenceBand(finding.confidence);
  const evidenceText = evidenceKnown ? `${evidenceCount} evidence record${evidenceCount === 1 ? '' : 's'}` : 'evidence not listed';
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={`grid w-full min-w-0 cursor-pointer gap-2 rounded-xl border p-4 text-left font-[inherit] transition-colors duration-150 md:grid-cols-[9rem_minmax(0,1fr)_auto] md:items-start ${active ? 'border-accent bg-accent/10' : 'border-border bg-bg-card hover:border-accent/50'}`}
      >
        <time className="font-mono text-xs text-text-muted" dateTime={new Date(finding.asOfTs).toISOString()}>{formatDigTime(finding.asOfTs)}</time>
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium text-text-primary">{findingText(finding)}</span>
          <span className="mt-1 block text-xs text-text-secondary">{finding.dugBy} · {finding.topic ?? 'no topic'} · {evidenceText}</span>
        </span>
        <span className={`${chip} ${bandTone[band]}`}>{band} {Math.round(finding.confidence * 100)}%</span>
      </button>
    </li>
  );
}

export function DigFindingsList({ findings, evidenceFor, evidenceKnown, activeId, onSelect, emptyText }: {
  findings: DigFinding[];
  evidenceFor: EvidenceLookup;
  evidenceKnown: boolean;
  activeId: string;
  onSelect: (id: string) => void;
  emptyText: string;
}) {
  if (!findings.length) return <EmptyState title="No findings">{emptyText}</EmptyState>;
  return (
    <ol className="flex min-w-0 flex-col gap-2" aria-label="Oracle Dig findings">
      {findings.map((finding) => (
        <FindingRow key={finding.id} finding={finding} evidenceCount={evidenceFor(finding.id).length} evidenceKnown={evidenceKnown} active={finding.id === activeId} onSelect={() => onSelect(finding.id)} />
      ))}
    </ol>
  );
}

function EvidenceLine({ item }: { item: DigEvidence }) {
  return (
    <article className="rounded-lg border border-border bg-bg-secondary p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${chip} ${kindTone[item.kind]}`}>{item.kind}</span>
        <span className="font-mono text-xs text-text-muted">#{item.id}</span>
      </div>
      <p className="mt-2 break-all text-sm font-medium text-text-primary">{evidenceLabel(item)}</p>
      <p className="mt-1 break-words text-sm text-text-secondary">{evidenceDetail(item)}</p>
      <p className="mt-2 break-all font-mono text-xs text-text-muted">commit {item.commit ?? 'not pinned'}</p>
    </article>
  );
}

export function DigEvidenceView({ finding, evidence, evidenceKnown }: { finding: DigFinding | undefined; evidence: DigEvidence[]; evidenceKnown: boolean }) {
  if (!finding) return <EmptyState title="No finding selected">Select a finding to inspect typed evidence.</EmptyState>;
  return (
    <aside className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-bg-card p-4" aria-labelledby="oracle-dig-evidence-title">
      <div className="min-w-0">
        <p className="font-mono text-[11px] uppercase tracking-wide text-accent">Evidence</p>
        <h2 id="oracle-dig-evidence-title" className="mt-1 break-words text-base font-semibold text-text-primary">{findingText(finding)}</h2>
        <p className="mt-1 break-all font-mono text-xs text-text-muted">
          finding {finding.id} · as of {formatDigTime(finding.asOfTs)}{finding.asOfCommit ? ` · ${finding.asOfCommit}` : ''}
        </p>
      </div>
      {evidenceKnown
        ? evidence.length
          ? evidence.map((item) => <EvidenceLine key={item.id} item={item} />)
          : <p className="text-sm text-text-secondary">No evidence rows recorded.</p>
        : <p className="text-sm text-text-secondary">The plugin list route returns findings without their evidence rows.</p>}
    </aside>
  );
}
