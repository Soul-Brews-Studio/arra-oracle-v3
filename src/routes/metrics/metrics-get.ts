import { t } from 'elysia';
import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';
import { serverMetrics, type MetricsTracker } from './metrics.ts';

export type MetricsRouteOptions = { tracker?: MetricsTracker };

const MemoryUsageSchema = t.Object({
  rss: t.Number(),
  heapTotal: t.Number(),
  heapUsed: t.Number(),
  external: t.Number(),
  arrayBuffers: t.Number(),
});

const MetricsResponseSchema = t.Object({
  uptime: t.Number(),
  requestCount: t.Number(),
  avgResponseMs: t.Number(),
  lastResponseMs: t.Number(),
  maxResponseMs: t.Number(),
  activeConnections: t.Number(),
  errorCount: t.Number(),
  statusCounts: t.Record(t.String(), t.Number()),
  methodCounts: t.Record(t.String(), t.Number()),
  lastRestart: t.String(),
  memoryUsage: MemoryUsageSchema,
  tenant: t.Optional(t.Object({ id: t.String(), scope: t.Literal('tenant_id') })),
});

export default route('GET /api/metrics', (app, path, options: MetricsRouteOptions = {}) => {
  const tracker = options.tracker ?? serverMetrics;
  return app.get(path, () => tracker.snapshot(), {
    response: withEnvelope(MetricsResponseSchema),
    detail: {
      tags: ['metrics'],
      menu: { group: 'hidden' },
      description: 'Returns runtime process metrics for operations telemetry and diagnostics.',
      summary: 'Runtime process metrics',
    },
  });
});
