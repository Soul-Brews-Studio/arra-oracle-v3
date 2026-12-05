import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader, PageShell, Segmented } from '@ui-oracle/shared-ui';
import { DIG_FINDINGS_ENDPOINT, fetchDigFindings, type DigEvidence, type DigFinding } from '../../api/dig';
import { DigFilterBar } from './DigFilters';
import { DigEvidenceView, DigFindingsList } from './DigFindings';
import { fixtureEvidence, mockOracleFindings } from './digFixture';
import { digSummary, emptyOracleDigFilters, filterFindings, toggleValue, type EvidenceLookup, type OracleDigFilters } from './digModel';
import { OracleDigToggle } from './OracleDigToggle';

type Mode = 'live' | 'fixture';
const MODES = [{ key: 'live', label: 'Live' }, { key: 'fixture', label: 'Fixture' }];
const NO_EVIDENCE: DigEvidence[] = [];

function Stat({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-bg-card p-4">
      <p className="font-mono text-[11px] uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold text-text-primary">{value}</p>
      <p className="mt-1 truncate text-xs text-text-secondary">{detail}</p>
    </div>
  );
}

function useLiveFindings(enabled: boolean) {
  const [state, setState] = useState<{ findings: DigFinding[]; total: number; loading: boolean; error: string }>({ findings: [], total: 0, loading: enabled, error: '' });
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState((current) => ({ ...current, loading: true, error: '' }));
    fetchDigFindings()
      .then((result) => { if (!cancelled) setState({ findings: result.findings, total: result.total, loading: false, error: '' }); })
      .catch((cause) => { if (!cancelled) setState({ findings: [], total: 0, loading: false, error: cause instanceof Error ? cause.message : String(cause) }); });
    return () => { cancelled = true; };
  }, [enabled]);
  return state;
}

export function OracleDigPage() {
  const [mode, setMode] = useState<Mode>('live');
  const [filters, setFilters] = useState<OracleDigFilters>(emptyOracleDigFilters);
  const [selectedId, setSelectedId] = useState('');
  const live = useLiveFindings(mode === 'live');
  const isFixture = mode === 'fixture';
  const evidenceFor = useCallback<EvidenceLookup>((id) => (isFixture ? fixtureEvidence(id) : NO_EVIDENCE), [isFixture]);
  const source = isFixture ? mockOracleFindings : live.findings;
  const findings = useMemo(() => filterFindings(source, evidenceFor, filters), [source, evidenceFor, filters]);
  const activeId = selectedId && findings.some((finding) => finding.id === selectedId) ? selectedId : findings[0]?.id ?? '';
  const active = findings.find((finding) => finding.id === activeId);
  const summary = digSummary(findings, evidenceFor);
  const emptyText = isFixture
    ? 'No fixture findings match the current filters.'
    : live.error ? 'Live findings are unavailable — switch to Fixture to preview the browser.' : 'No oracle_dig findings stored yet, or none match the filters.';

  return (
    <PageShell width="wide">
      <PageHeader
        title="Oracle Dig"
        subtitle="Relationship findings with typed provenance evidence"
        actions={<Segmented label="Data source" items={MODES} value={mode} onChange={(key) => { setMode(key as Mode); setSelectedId(''); }} />}
      />
      <OracleDigToggle />
      <section className="mb-4 grid gap-3 sm:grid-cols-3" aria-label="Oracle Dig summary">
        <Stat label="Findings" value={!isFixture && live.loading ? '…' : findings.length} detail={isFixture ? 'fixture triples after filters' : `of ${live.total} stored, after filters`} />
        <Stat label="Evidence" value={isFixture ? summary.evidence : '—'} detail={isFixture ? 'typed records on visible findings' : 'not returned by the list route'} />
        <Stat label="High confidence" value={summary.high} detail="findings at or above 85%" />
      </section>
      <DigFilterBar
        filters={filters}
        onChange={(updates) => setFilters((current) => ({ ...current, ...updates }))}
        onTopic={(topic) => setFilters((current) => ({ ...current, topics: toggleValue(current.topics, topic) }))}
        onKind={(kind) => setFilters((current) => ({ ...current, evidenceKinds: toggleValue(current.evidenceKinds, kind) }))}
        onReset={() => { setFilters(emptyOracleDigFilters); setSelectedId(''); }}
      />
      <p className="mb-4 break-all font-mono text-xs text-text-muted">{isFixture ? 'Fixture for' : 'GET'} {DIG_FINDINGS_ENDPOINT}</p>
      {!isFixture && live.error && <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{live.error}</p>}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(22rem,0.75fr)] xl:items-start">
        {!isFixture && live.loading
          ? <div className="py-12 text-center text-sm text-text-secondary">Loading findings…</div>
          : <DigFindingsList findings={findings} evidenceFor={evidenceFor} evidenceKnown={isFixture} activeId={activeId} onSelect={setSelectedId} emptyText={emptyText} />}
        <DigEvidenceView finding={active} evidence={active ? evidenceFor(active.id) : NO_EVIDENCE} evidenceKnown={isFixture} />
      </div>
    </PageShell>
  );
}
