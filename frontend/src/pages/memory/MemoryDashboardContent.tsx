import { useMemo } from 'react';
import { memoryDashboardSummary, percentText, type RankedMemory } from './memoryModel';
import { MemoryCard } from './MemoryCard';
import { MemoryEmptyState } from './MemoryEmptyState';
import { ErrorNote, MeterBar, StatTile, panelClass } from './ui';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/** Summary tiles, average meters and the memory cards for one recall result. Stateless — easy to render in tests. */
export function MemoryDashboardContent({ items, total, asOf, state, error, filtered = false }: {
  items: RankedMemory[];
  total: number;
  asOf?: string;
  state: LoadState;
  error?: string;
  /** True when a query or as-of filter produced this result set. */
  filtered?: boolean;
}) {
  const summary = useMemo(() => memoryDashboardSummary(items), [items]);
  const shown = items.length;
  return (
    <div className="grid min-w-0 gap-4">
      {asOf ? <p className="text-xs font-mono text-white/40">Snapshot as of {asOf}</p> : null}

      <section className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Memory signal summary">
        <StatTile label="Memories" value={shown} detail={total > shown ? `${total} total available` : 'hand-written memory tier'} tone="accent" />
        <StatTile label="High confidence" value={summary.highConfidenceCount} detail={`${percentText(summary.avgConfidence)} average`} tone="good" />
        <StatTile label="Source coverage" value={percentText(summary.sourceCoverage)} detail={`${percentText(summary.avgProvenance)} provenance avg`} />
        <StatTile label="Heat" value={percentText(summary.avgHeat)} detail="retrieval reinforcement" tone="warn" />
        <StatTile label="Valid-time" value={summary.validWindowCount} detail="bounded windows" />
      </section>

      <section className={`${panelClass} grid min-w-0 gap-4 px-5 py-4 md:grid-cols-4`} aria-label="Memory dashboard meters">
        <MeterBar label="Confidence" percent={summary.avgConfidence * 100} tone="good" valueText={percentText(summary.avgConfidence)} />
        <MeterBar label="Provenance" percent={summary.avgProvenance * 100} valueText={percentText(summary.avgProvenance)} />
        <MeterBar label="Heat" percent={summary.avgHeat * 100} tone="warn" valueText={percentText(summary.avgHeat)} />
        <MeterBar label="Source coverage" percent={summary.sourceCoverage * 100} tone="muted" valueText={percentText(summary.sourceCoverage)} />
      </section>

      {state === 'loading' ? <p className="text-sm font-mono text-white/30">Loading memories from /api/memory/recall…</p> : null}
      {state === 'error' ? <ErrorNote>Memory dashboard failed: {error || 'unable to load memory recall.'}</ErrorNote> : null}
      {state === 'ready' && !items.length ? <MemoryEmptyState filtered={filtered} /> : null}
      {items.length ? (
        <div className="grid min-w-0 gap-3 xl:grid-cols-2" aria-label="Memory dashboard results">
          {items.map((memory) => <MemoryCard key={memory.id} memory={memory} />)}
        </div>
      ) : null}
    </div>
  );
}
