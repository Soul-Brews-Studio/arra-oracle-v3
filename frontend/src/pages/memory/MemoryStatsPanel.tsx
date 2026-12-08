import { percentText } from './memoryModel';
import { share, type MemoryStatsResponse } from './memoryStats';
import { MeterBar, SectionTitle, StatTile, panelClass } from './ui';

/** Whole-tier counts from /api/memory/stats — independent of the recall filter above it. */
export function MemoryStatsPanel({ stats, error }: { stats: MemoryStatsResponse | null; error?: string }) {
  if (error) {
    return <p className="text-xs font-mono text-amber-300/80">Tier stats unavailable: {error}</p>;
  }
  if (!stats) return <p className="text-xs font-mono text-white/30">Loading tier stats…</p>;
  const heat = stats.heat_distribution;
  const conf = stats.confidence_histogram;
  return (
    <section className="grid min-w-0 gap-3" aria-label="Memory tier stats">
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Tier total" value={stats.total} detail={`${stats.active} active`} />
        <StatTile label="Superseded" value={stats.superseded} detail={`${stats.supersede_chain.linked} linked · depth ${stats.supersede_chain.max_depth}`} tone={stats.superseded ? 'warn' : 'muted'} />
        <StatTile label="Valid-time coverage" value={percentText(stats.valid_time_coverage.percent)} detail={`${stats.valid_time_coverage.count} with a window`} />
        <StatTile label="Hot memories" value={heat.hot} detail={`${heat.warm} warm · ${heat.cold} cold`} tone="good" />
      </div>
      <div className={`${panelClass} grid min-w-0 gap-6 px-5 py-4 md:grid-cols-2`}>
        <div className="grid gap-2.5">
          <SectionTitle eyebrow="heat distribution" title="Retrieval heat" />
          <MeterBar label="Hot" tone="good" percent={share(heat.hot, heat.hot, heat.warm, heat.cold) * 100} valueText={String(heat.hot)} />
          <MeterBar label="Warm" tone="warn" percent={share(heat.warm, heat.hot, heat.warm, heat.cold) * 100} valueText={String(heat.warm)} />
          <MeterBar label="Cold" tone="muted" percent={share(heat.cold, heat.hot, heat.warm, heat.cold) * 100} valueText={String(heat.cold)} />
        </div>
        <div className="grid gap-2.5">
          <SectionTitle eyebrow="confidence histogram" title="Confidence" />
          <MeterBar label="High" tone="good" percent={share(conf.high, conf.high, conf.medium, conf.low) * 100} valueText={String(conf.high)} />
          <MeterBar label="Medium" tone="warn" percent={share(conf.medium, conf.high, conf.medium, conf.low) * 100} valueText={String(conf.medium)} />
          <MeterBar label="Low" tone="bad" percent={share(conf.low, conf.high, conf.medium, conf.low) * 100} valueText={String(conf.low)} />
        </div>
      </div>
    </section>
  );
}
