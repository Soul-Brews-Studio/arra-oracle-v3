import { useEffect, useState } from 'react';
import { AppLink as Link } from '@ui-oracle/shared-ui';
import { getMetrics } from '../../api/ops';
import { formatBytes, formatDuration, type MetricsSnapshot } from '../../pages/metrics/metricsModel';
import { addSample, ratesFrom, sparkPath, type Sample } from './runtimeModel';

const EVERY_MS = 10_000;
const W = 240, H = 44;

/**
 * Summary's live runtime strip (Nat 2026-12-07: "bring this to summary page too, make cool"; Paper "L3 Summary ·
 * live runtime strip"). GET /api/v1/metrics every 10 s while the tab is visible; the line is requests per minute
 * over the last 30 samples, drawn as they arrive. The Metrics page keeps the full breakdown.
 */
export function RuntimeStrip() {
  const [snap, setSnap] = useState<MetricsSnapshot | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const m = await getMetrics();
        if (!alive) return;
        setSnap(m); setError('');
        setSamples((s) => addSample(s, { at: Date.now(), count: m.requestCount }));
      } catch (err) { if (alive) setError(err instanceof Error ? err.message : String(err)); }
    };
    void load();
    const id = setInterval(() => { if (!document.hidden) void load(); }, EVERY_MS);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const rates = ratesFrom(samples), spark = sparkPath(rates, W, H);
  const perMin = rates.length ? Math.round(rates[rates.length - 1]) : null;
  const errors = snap?.errorCount ?? 0;
  const stat = (value: string, label: string, width: string, tone = 'text-text-primary') => (
    <div className={`flex shrink-0 flex-col gap-0.5 ${width}`}>
      <span className={`text-[22px] font-semibold leading-7 tabular-nums ${tone}`}>{value}</span>
      <span className="text-xs text-text-muted">{label}</span>
    </div>
  );

  return (
    <section aria-label="Server, live" className="mb-8 flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-border bg-bg-card px-6 py-5" data-runtime-strip>
      <div className="flex w-[120px] shrink-0 flex-col gap-1.5">
        <span className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] ${error ? 'text-text-muted' : 'text-success'}`}>
          <span className={`h-2 w-2 rounded-full ${error ? 'bg-text-muted' : 'bg-success shadow-[0_0_0_4px_rgba(74,222,128,0.15)] motion-safe:animate-pulse'}`} />
          {error ? 'Offline' : 'Live'}
        </span>
        <span className="font-mono text-xs text-text-muted">{snap ? `up ${formatDuration(snap.uptime)}` : '…'}</span>
      </div>
      {error && !snap ? (
        <span className="min-w-0 flex-1 text-sm text-text-muted">Runtime metrics unavailable: {error}</span>
      ) : (
        <div className="flex min-w-0 basis-full flex-wrap gap-x-7 gap-y-3 md:flex-1 md:basis-auto">
          {stat(snap ? snap.requestCount.toLocaleString() : '…', perMin === null ? 'requests' : `requests · ${perMin}/min`, 'w-[104px]')}
          {stat(snap?.lastResponseMs !== undefined ? `${snap.lastResponseMs} ms` : '…', 'last response', 'w-[104px]')}
          {stat(snap ? String(snap.activeConnections) : '…', 'in flight', 'w-[88px]')}
          {stat(snap ? String(errors) : '…', 'errors (5xx)', 'w-[88px]', errors > 0 ? 'text-red-400' : 'text-success')}
          {stat(snap ? formatBytes(snap.memoryUsage.rss) : '…', 'memory (rss)', 'w-[104px]')}
        </div>
      )}
      <div className="flex basis-full flex-col gap-1.5 md:w-[240px] md:shrink-0 md:basis-auto">
        <div className="flex justify-between text-xs">
          <span className="text-text-muted">requests / min · 5 min</span>
          <Link to="/tools/metrics" className="text-accent hover:underline">Metrics →</Link>
        </div>
        <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Requests per minute, last five minutes" className="overflow-visible">
          {spark ? (
            <>
              <path d={spark.area} fill="rgba(100,181,246,0.12)" />
              <polyline points={spark.line} fill="none" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={spark.last[0]} cy={spark.last[1]} r="2.5" fill="var(--color-accent)" />
            </>
          ) : (
            <line x1="0" y1={H - 2} x2={W} y2={H - 2} stroke="var(--color-border)" strokeDasharray="3 4" />
          )}
        </svg>
      </div>
    </section>
  );
}
