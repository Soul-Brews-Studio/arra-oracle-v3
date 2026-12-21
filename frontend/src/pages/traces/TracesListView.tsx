import { EmptyState, PageHeader, PageShell, PillRow, UI, ZEBRA_ROW, pillClass, useT } from '@ui-oracle/shared-ui';
import { TraceRow } from './TraceRow';
import { flattenToRoots } from './tree';
import type { TraceSummary } from './types';

export const STATUS_TABS = ['all', 'raw', 'reviewed', 'distilling', 'distilled'] as const;

export interface TracesListProps {
  traces: TraceSummary[];
  total: number;
  status: 'loading' | 'ready' | 'error';
  /** Why the list could not be read (the server's words, or empty). */
  error?: string;
  /** HTTP status of the failure: 400 is "pick a space". */
  errorCode?: number;
  loadingMore: boolean;
  /** Why the last Load more brought nothing (empty = it did not fail). */
  moreError?: string;
  statusFilter: string;
  project: string;
  query: string;
  onStatus: (s: string) => void;
  onProject: (p: string) => void;
  onQuery: (q: string) => void;
  onMore: () => void;
}

const statusLabel = (t: ReturnType<typeof useT>, s: string) =>
  s === 'raw' ? t('traces.status.raw') : s === 'reviewed' ? t('traces.status.reviewed') : s === 'distilling' ? t('traces.status.distilling')
    : s === 'distilled' ? t('traces.status.distilled') : t('traces.status.all');

/** No traces: how traces get made (never the git /trace command, which writes no trace). With a filter on: none match it. */
export function EmptyTraces({ filtered = false }: { filtered?: boolean }) {
  const t = useT();
  if (filtered) return <EmptyState title={t('traces.empty.filtered')} />;
  return (
    <EmptyState title={t('traces.empty.title')}>
      <p className="m-0">{t('traces.empty.how')}</p>
      <ul className="mx-auto mt-3 max-w-md list-none space-y-1 p-0 text-left">
        <li><code className="rounded bg-white/5 px-1.5 py-0.5 text-accent">oracle_trace</code> {t('traces.empty.mcp')}</li>
        <li>{t('traces.empty.chain')}</li>
        <li>{t('traces.empty.save')}</li>
      </ul>
    </EmptyState>
  );
}

function Failure({ error, code }: { error?: string; code?: number }) {
  const t = useT();
  return (
    <div role="alert" data-traces-error={code ?? 0}>
      <EmptyState title={code === 400 ? t('traces.error.space') : t('traces.error.load')}>{error || undefined}</EmptyState>
    </div>
  );
}

/** The Traces list: filters, then the traces newest first with children under their parent, then Load more. Drawn from props only. */
export function TracesListView(p: TracesListProps) {
  const t = useT();
  const nodes = flattenToRoots(p.traces);
  return (
    <PageShell width="reading">
      <PageHeader title={t('traces.title')} subtitle={t('traces.subtitle')} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" className={`${UI.input} max-w-xs`} aria-label={t('traces.filter.text')} placeholder={t('traces.filter.text')}
          value={p.query} onChange={(e) => p.onQuery(e.target.value)} />
        <input type="search" className={`${UI.input} max-w-xs font-mono`} aria-label={t('traces.filter.project')} placeholder={t('traces.filter.project')}
          value={p.project} onChange={(e) => p.onProject(e.target.value)} />
      </div>
      <PillRow label={t('traces.filter.status')} className="mb-6">
        {STATUS_TABS.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={p.statusFilter === s} data-trace-filter={s} className={pillClass(p.statusFilter === s)} onClick={() => p.onStatus(s)}>{statusLabel(t, s)}</button>
        ))}
      </PillRow>
      {p.status === 'loading' && <div className="py-12 text-center text-text-muted">{t('common.loading')}</div>}
      {p.status === 'error' && <Failure error={p.error} code={p.errorCode} />}
      {p.status === 'ready' && p.traces.length === 0 && <EmptyTraces filtered={p.statusFilter !== 'all' || !!p.query.trim() || !!p.project.trim()} />}
      {p.status === 'ready' && p.traces.length > 0 && (
        <>
          <div className="mb-4 text-sm text-text-muted">{t('traces.total', { n: p.total })}</div>
          <div className="flex flex-col gap-3">
            {nodes.map(({ root, children }) => (
              <div key={root.traceId} data-trace-group={root.traceId} className={`group flex flex-col gap-2 rounded-xl ${ZEBRA_ROW}`}>
                <TraceRow row={root} />
                {children.length > 0 && (
                  <div className="ml-6 flex flex-col gap-2 border-l-2 border-border pl-4" data-trace-children={root.traceId}>
                    {children.map((c) => <TraceRow key={c.traceId} row={c} child />)}
                  </div>
                )}
              </div>
            ))}
          </div>
          {p.traces.length < p.total && (
            <div className="py-4 text-center">
              <button type="button" className={UI.btn} data-trace-more disabled={p.loadingMore} onClick={p.onMore}>{p.loadingMore ? t('common.loading') : t('traces.more')}</button>
              {p.moreError && <div role="alert" data-traces-more-error className="mt-2 text-sm text-danger-ink">{t('traces.error.more', { error: p.moreError })}</div>}
            </div>
          )}
        </>
      )}
    </PageShell>
  );
}
