import { useCallback, useEffect, useState } from 'react';
import { EmptyState, PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { getMetrics } from '../../api/ops';
import { errorText } from '../status/envelope';
import {
  countRows, formatBytes, formatDuration, memoryBars, requestRate, restartLabel, type MetricsSnapshot,
} from './metricsModel';
import { Meter, Panel, Stat } from './MetricsParts';

const BAR_COLORS = ['bg-accent', 'bg-[#64b5f6]', 'bg-emerald-400', 'bg-amber-400', 'bg-red-400'];
const STATUS_COLORS: Record<string, string> = { '2xx': 'bg-emerald-400', '3xx': 'bg-[#64b5f6]', '4xx': 'bg-amber-400', '5xx': 'bg-red-400' };
const AUTO_REFRESH_MS = 10_000;

export function MetricsPage() {
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setMetrics(await getMetrics());
      setError('');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => { if (!document.hidden) void load(); }, AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const rate = metrics ? requestRate(metrics) : 0;
  const status = countRows(metrics?.statusCounts);
  const methods = countRows(metrics?.methodCounts);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Runtime Metrics"
        subtitle="Counters from GET /api/v1/metrics, refreshed every 10s"
        actions={metrics && <div className="text-text-secondary text-sm bg-bg-card px-4 py-2 rounded-lg font-mono">up {formatDuration(metrics.uptime)}</div>}
      />

      {error && (
        <div className="px-4 py-3 rounded-lg text-sm mb-6 border border-red-400/25 bg-red-400/10 text-red-300">
          Could not load metrics: {error}
        </div>
      )}
      {loading && <div className="text-center text-sm text-text-secondary py-12">Loading metrics…</div>}
      {!loading && !metrics && !error && <EmptyState title="No metrics snapshot is available yet." />}

      {metrics && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mb-6">
            <Stat label="Requests" value={metrics.requestCount.toLocaleString()} detail={`${rate.toFixed(1)} req/min since restart`} />
            <Stat label="Avg response" value={`${metrics.avgResponseMs.toFixed(1)} ms`} detail={metrics.maxResponseMs !== undefined ? `max ${metrics.maxResponseMs} ms · last ${metrics.lastResponseMs ?? '—'} ms` : undefined} />
            <Stat label="Active connections" value={metrics.activeConnections} detail="HTTP requests in flight" />
            <Stat label="Errors" value={metrics.errorCount ?? '—'} detail={`last restart ${restartLabel(metrics.lastRestart)}`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Memory" subtitle="Process memory, each bar scaled to the largest figure.">
              <ul className="grid gap-3">
                {memoryBars(metrics.memoryUsage).map((bar, i) => (
                  <li key={bar.label}>
                    <Meter label={bar.label} percent={bar.percent} valueText={formatBytes(bar.bytes)} color={BAR_COLORS[i % BAR_COLORS.length]} />
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Responses" subtitle="Share of requests by status class and method.">
              {status.length === 0 && methods.length === 0 ? (
                <p className="text-sm text-text-muted">No per-status counts reported by this server.</p>
              ) : (
                <div className="grid gap-5">
                  <ul className="grid gap-3">
                    {status.map((row) => (
                      <li key={row.key}><Meter label={row.key} percent={row.percent} valueText={row.count.toLocaleString()} color={STATUS_COLORS[row.key] ?? 'bg-white/40'} /></li>
                    ))}
                  </ul>
                  <ul className="grid gap-3">
                    {methods.map((row) => (
                      <li key={row.key}><Meter label={row.key} percent={row.percent} valueText={row.count.toLocaleString()} /></li>
                    ))}
                  </ul>
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </PageShell>
  );
}
