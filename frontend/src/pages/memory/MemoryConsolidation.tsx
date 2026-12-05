import { useEffect, useMemo, useState } from 'react';
import { AppLink as Link, EmptyState, PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { approveSuggestion, listConsolidationSuggestions, rejectSuggestion } from '../../api/memory';
import { queueSummary, type ConsolidationSuggestion } from './consolidationModel';
import { QueueSummary, SuggestionCard } from './SuggestionCard';
import { ErrorNote, buttonClass, ghostButtonClass } from './ui';

type LoadState = 'loading' | 'ready' | 'error';
type ReviewAction = 'approve' | 'reject';

export type QueueClient = {
  list: () => Promise<ConsolidationSuggestion[]>;
  approve: (item: ConsolidationSuggestion) => Promise<void>;
  reject: (item: ConsolidationSuggestion) => Promise<void>;
};

export const consolidationQueueClient: QueueClient = {
  list: () => listConsolidationSuggestions(50),
  approve: (item) => approveSuggestion(item),
  reject: (item) => rejectSuggestion(item),
};

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * /memory/consolidation — human review of supersede suggestions from the consolidation worker.
 * Approve runs the supersede server-side and writes an audit row; reject is audited and hidden from the queue.
 */
export function MemoryConsolidation({ client = consolidationQueueClient, initialSuggestions }: {
  client?: QueueClient; initialSuggestions?: ConsolidationSuggestion[];
}) {
  const [state, setState] = useState<LoadState>(initialSuggestions ? 'ready' : 'loading');
  const [items, setItems] = useState<ConsolidationSuggestion[]>(initialSuggestions ?? []);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<Record<string, ReviewAction>>({});

  useEffect(() => {
    if (initialSuggestions) return;
    let active = true;
    setState('loading');
    client.list()
      .then((next) => { if (active) { setItems(next); setState('ready'); } })
      .catch((err) => { if (active) { setError(message(err)); setState('error'); } });
    return () => { active = false; };
  }, [client, initialSuggestions]);

  const summary = useMemo(() => queueSummary(items), [items]);

  async function review(item: ConsolidationSuggestion, action: ReviewAction) {
    setBusy((current) => ({ ...current, [item.id]: action }));
    setError('');
    try {
      if (action === 'approve') await client.approve(item);
      else await client.reject(item);
      setItems((current) => current.filter((candidate) => candidate.id !== item.id));
      setNotice(`${action === 'approve' ? 'Approved' : 'Rejected'} ${item.original.id} → ${item.suggested.id}.`);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(({ [item.id]: _done, ...rest }) => rest);
    }
  }

  return (
    <PageShell width="wide">
      <PageHeader
        title="Consolidation review queue"
        subtitle="Approve only when the suggested document is the better current source — approving supersedes the original."
        actions={<Link to="/memory" className={ghostButtonClass}>Memory dashboard</Link>}
      />
      <div className="grid min-w-0 gap-4">
        <QueueSummary {...summary} />
        {notice ? <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm font-mono text-emerald-300">{notice}</p> : null}
        {error && state !== 'error' ? <ErrorNote>{error}</ErrorNote> : null}
        {state === 'loading' ? <p className="text-sm font-mono text-white/30">Loading pending memory consolidation suggestions…</p> : null}
        {state === 'error' ? <EmptyState title="Consolidation queue unavailable">{error}</EmptyState> : null}
        {state === 'ready' && !items.length ? (
          <EmptyState title="No pending reviews">Memory consolidation has no supersede suggestions awaiting human review.</EmptyState>
        ) : null}
        <section className="grid gap-3" aria-label="Pending supersede suggestions">
          {items.map((item) => (
            <SuggestionCard key={item.id} item={item} actions={(
              <>
                <button className={ghostButtonClass} disabled={Boolean(busy[item.id])} type="button" onClick={() => void review(item, 'reject')}>
                  {busy[item.id] === 'reject' ? 'Rejecting…' : 'Reject'}
                </button>
                <button className={buttonClass} disabled={Boolean(busy[item.id])} type="button" onClick={() => void review(item, 'approve')}>
                  {busy[item.id] === 'approve' ? 'Approving…' : 'Approve'}
                </button>
              </>
            )} />
          ))}
        </section>
      </div>
    </PageShell>
  );
}

export default MemoryConsolidation;
