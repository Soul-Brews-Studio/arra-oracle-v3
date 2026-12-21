import { AppLink, useLocale, useT } from '@ui-oracle/shared-ui';
import type { TraceSummary } from './types';
import { Chip, StatusBadge, TenantChip, scopeLabel } from './badges';

function digPoints(t: ReturnType<typeof useT>, r: TraceSummary): string {
  const parts: string[] = [];
  if (r.fileCount) parts.push(t('traces.count.files', { n: r.fileCount }));
  if (r.commitCount) parts.push(t('traces.count.commits', { n: r.commitCount }));
  if (r.issueCount) parts.push(t('traces.count.issues', { n: r.issueCount }));
  return parts.length ? parts.join(t('common.comma')) : t('traces.count.none');
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** When a row was made: the time alone today, the date and time on any other day (and the year when it is not this year). */
export function rowTime(ms: number, now: number = Date.now(), locale?: string): string {
  const at = new Date(ms);
  const today = new Date(now);
  const time: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  if (sameDay(at, today)) return at.toLocaleTimeString(locale, time);
  const year = at.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' as const };
  return at.toLocaleString(locale, { ...year, month: 'short', day: 'numeric', ...time });
}

/** One row of the list: a LogCard-like card that opens the trace. A child row is indented under its parent by the caller. */
export function TraceRow({ row, child = false }: { row: TraceSummary; child?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const linked = row.prevTraceId || row.nextTraceId;
  return (
    <AppLink to={`/traces/${row.traceId}`} data-trace-row={row.traceId} data-child={child || undefined}
      className={`block min-w-0 rounded-xl border border-border px-4 py-3 no-underline transition-colors hover:border-accent ${child ? 'bg-black/20' : 'bg-bg-card group-even:bg-transparent'}`}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-base font-medium text-text-primary">{child && <span className="mr-2 text-accent">↳</span>}{row.query}</span>
        <StatusBadge status={row.status} hasAwakening={row.hasAwakening} />
      </div>
      <div className="mb-2 text-sm text-text-secondary">{digPoints(t, row)}</div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <code className="rounded bg-white/5 px-1.5 py-0.5 text-[11px]">{row.traceId.slice(0, 8)}</code>
        {row.depth > 0 && <Chip>{t('traces.depth', { n: row.depth })}</Chip>}
        {linked && <Chip>{row.prevTraceId ? '←' : ''} {t('traces.linked')} {row.nextTraceId ? '→' : ''}</Chip>}
        {row.scope && <Chip kind={`scope:${row.scope}`} title={t('traces.fact.scope')}>{scopeLabel(t, row.scope)}</Chip>}
        <TenantChip tenant={row.tenant} />
        <time dateTime={new Date(row.createdAt).toISOString()}>{rowTime(row.createdAt, Date.now(), locale)}</time>
      </div>
    </AppLink>
  );
}
