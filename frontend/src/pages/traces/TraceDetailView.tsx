import { AppLink, EmptyState, PageShell, UI, useT } from '@ui-oracle/shared-ui';
import { DistillPanel, type DistillPanelProps } from './DistillPanel';
import { FoundItems } from './FoundItems';
import { TraceFacts } from './TraceFacts';
import { TraceFamily } from './TraceFamily';
import type { TraceExtras } from './detail';
import type { TraceDetail } from './types';

export interface DetailProps extends Omit<DistillPanelProps, 'trace'> {
  trace: TraceDetail | null;
  status: 'loading' | 'ready' | 'error';
  /** When status is error: why the trace could not be read. Otherwise: why the last distill failed. */
  error?: string;
  /** Read after the trace: the linked chain, the family, the found-document ids. */
  extras: TraceExtras;
}

function ChainNav({ chain, position }: { chain: TraceDetail[]; position: number }) {
  const t = useT();
  if (chain.length <= 1) return null;
  const go = (i: number) => `/traces/${chain[i].traceId}`;
  return (
    <nav aria-label={t('traces.chain')} className="flex items-center gap-1">
      {position > 0 && <AppLink to={go(position - 1)} className={UI.btn} title={t('traces.prev')}>←</AppLink>}
      {chain.map((c, i) => (
        <AppLink key={c.traceId} to={go(i)} title={c.query} aria-current={i === position || undefined}
          className={`flex h-7 w-7 items-center justify-center rounded-md border text-[13px] ${i === position ? 'border-accent bg-accent text-white' : 'border-border text-text-secondary hover:border-accent'}`}>{i + 1}</AppLink>
      ))}
      {position < chain.length - 1 && <AppLink to={go(position + 1)} className={UI.btn} title={t('traces.next')}>→</AppLink>}
    </nav>
  );
}

/** One trace: its facts, the distill panel (or its result), its family, everything it found, its place in a linked chain. Drawn from props only. */
export function TraceDetailView(p: DetailProps) {
  const t = useT();
  const x = p.trace;
  const dig = x ? (x.foundFiles?.length ?? 0) + (x.foundCommits?.length ?? 0) + (x.foundIssues?.length ?? 0) + (x.foundRetrospectives?.length ?? 0) + (x.foundLearnings?.length ?? 0) + (x.foundResonance?.length ?? 0) : 0;
  return (
    <PageShell width="reading">
      <div className="mb-6 flex items-center justify-between gap-3">
        <AppLink to="/traces" className={UI.btnGhost}>{t('traces.back')}</AppLink>
        <ChainNav chain={p.extras.chain} position={p.extras.position} />
      </div>
      {p.status === 'loading' && <div className="py-12 text-center text-text-muted">{t('common.loading')}</div>}
      {p.status === 'error' && <div role="alert" data-traces-error><EmptyState title={t('traces.error.trace')}>{p.error || undefined}</EmptyState></div>}
      {p.status === 'ready' && x && (
        <>
          <TraceFacts trace={x} />
          <DistillPanel trace={x} busy={p.busy} error={p.error} onDistill={p.onDistill} />
          <TraceFamily family={p.extras.family} />
          <div className="mb-4 text-sm text-text-secondary">{t('traces.digPoints', { n: dig })}</div>
          <FoundItems trace={x} docIds={p.extras.docIds} />
          {dig === 0 && <EmptyState title={t('traces.noDig')} />}
        </>
      )}
    </PageShell>
  );
}
