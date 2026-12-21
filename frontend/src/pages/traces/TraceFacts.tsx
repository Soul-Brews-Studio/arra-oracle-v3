import { useT } from '@ui-oracle/shared-ui';
import type { TraceDetail } from './types';
import { Chip, ProjectChip, StatusBadge, TenantChip, scopeLabel } from './badges';

const when = (ms?: number | null) => (ms ? new Date(ms).toLocaleString() : '');
const seconds = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

/** The stored fields of a trace the page used to ignore: scope, session, agents, duration, distilled/updated times, space. */
export function TraceFacts({ trace: x }: { trace: TraceDetail }) {
  const t = useT();
  const rows: Array<[string, React.ReactNode]> = [];
  if (x.scope) rows.push([t('traces.fact.scope'), scopeLabel(t, x.scope)]);
  if (x.sessionId) rows.push([t('traces.fact.session'), <code key="s" className="break-all text-xs">{x.sessionId}</code>]);
  if (x.agentCount != null) rows.push([t('traces.fact.agents'), x.agentCount]);
  if (x.durationMs != null) rows.push([t('traces.fact.duration'), seconds(x.durationMs)]);
  if (x.distilledAt) rows.push([t('traces.fact.distilledAt'), when(x.distilledAt)]);
  if (x.updatedAt) rows.push([t('traces.fact.updatedAt'), when(x.updatedAt)]);
  return (
    <div className="mb-6 border-b border-border pb-5">
      <h1 className="mb-3 break-words text-2xl font-semibold leading-snug text-text-primary">{x.query}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={x.status} hasAwakening={!!x.awakening} />
        <Chip>{x.queryType}</Chip>
        <ProjectChip project={x.project} />
        <TenantChip tenant={x.tenant} />
        {x.depth > 0 && <Chip>{t('traces.depth', { n: x.depth })}</Chip>}
        <span className="text-xs text-text-muted">{when(x.createdAt)}</span>
      </div>
      {rows.length > 0 && (
        <dl data-trace-facts className="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-text-muted">{k}</dt><dd className="m-0 text-text-secondary">{v}</dd></div>)}
        </dl>
      )}
    </div>
  );
}
