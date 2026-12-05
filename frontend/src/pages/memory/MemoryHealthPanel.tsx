import { healthSummary, heatLabel, lastRecalledLabel } from './memorySignals';
import { SectionTitle, StatTile, panelClass } from './ui';

/** Heat and recency over a set of memory search results (MemoryOS-style heat-score / last-recalled). */
export function MemoryHealthPanel({ results, ready }: { results: unknown[]; ready: boolean }) {
  const s = healthSummary(results);
  return (
    <section className={`${panelClass} min-w-0 px-5 py-4`} aria-labelledby="memory-health-title">
      <SectionTitle eyebrow="memory health" title="Heat and recency">
        Tracks heat-score and last-recalled signals when the backend returns them.
      </SectionTitle>
      <div className="grid min-w-0 grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Avg heat" value={heatLabel(s.averageHeat)} detail={s.heatBacked ? `${s.heatBacked}/${s.total} heat-backed` : 'waiting for heat_score'} />
        <StatTile label="Hot memories" value={s.hot.toLocaleString()} detail="heat-score ≥ 75%" tone="good" />
        <StatTile label="Cold memories" value={s.cold.toLocaleString()} detail="heat-score < 40%" tone="bad" />
        <StatTile label="Last recalled" value={lastRecalledLabel(s.latestRecall)} detail={`${s.recalled}/${s.total} recalled`} />
      </div>
      {!ready || !s.total ? (
        <p className="mt-3 text-xs font-mono text-white/35" role="status">Run a search to inspect memory health signals.</p>
      ) : s.pending ? (
        <p className="mt-3 text-xs font-mono text-amber-300/80" role="status">
          {s.pending} result{s.pending === 1 ? '' : 's'} missing heat-score; showing a stub until the backend field lands.
        </p>
      ) : null}
    </section>
  );
}
