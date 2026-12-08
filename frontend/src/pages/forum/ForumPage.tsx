import { useEffect, useState } from 'react';
import { EmptyState, PageHeader, PageShell, Segmented } from '@ui-oracle/shared-ui';
import { API_BASE } from '../../api/oracle';
import { fetchForumThreads, type ForumThreadStatus, type ForumThreadSummary, type ForumThreadsResponse } from '../../api/forum';
import { FORUM_STATUS_OPTIONS, forumEndpointFor, formatForumDate, statusCounts, statusTone, type ForumStatusFilter } from './forumModel';

type PageState = 'loading' | 'ready' | 'error';
export type ForumClient = { threads: (status?: ForumThreadStatus) => Promise<ForumThreadsResponse> };
const defaultClient: ForumClient = { threads: (status) => fetchForumThreads({ status }) };
const STATUS_ITEMS = FORUM_STATUS_OPTIONS.map((key) => ({ key, label: key }));

function Stat({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-bg-card p-4">
      <p className="font-mono text-[11px] uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold text-text-primary">{value}</p>
      <p className="mt-1 truncate text-xs text-text-secondary">{detail}</p>
    </div>
  );
}

function ThreadCard({ thread }: { thread: ForumThreadSummary }) {
  return (
    <article className="min-w-0 rounded-xl border border-border bg-bg-card p-5" aria-label={`Forum thread ${thread.id}`}>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-wide text-text-muted">Thread #{thread.id}</p>
          <h3 className="mt-1 break-words text-base font-semibold text-text-primary">{thread.title}</h3>
        </div>
        <span className={`inline-flex w-fit shrink-0 items-center rounded-md px-2 py-0.5 font-mono text-[11px] ${statusTone(thread.status)}`}>{thread.status}</span>
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-text-muted">Messages</dt><dd className="font-mono text-text-primary">{thread.message_count}</dd></div>
        <div><dt className="text-xs text-text-muted">Created</dt><dd className="font-mono text-text-primary">{formatForumDate(thread.created_at)}</dd></div>
        <div>
          <dt className="text-xs text-text-muted">API</dt>
          <dd><a className="break-all font-mono text-accent no-underline hover:underline" href={`${API_BASE}/thread/${thread.id}`} target="_blank" rel="noreferrer">/api/thread/{thread.id}</a></dd>
        </div>
      </dl>
      {thread.issue_url && (
        <a className="mt-3 inline-flex max-w-full break-all text-sm text-accent no-underline hover:underline" href={thread.issue_url} rel="noreferrer" target="_blank">
          Linked issue: {thread.issue_url}
        </a>
      )}
    </article>
  );
}

export function ForumPage({ client = defaultClient }: { client?: ForumClient }) {
  const [status, setStatus] = useState<ForumStatusFilter>('all');
  const [threads, setThreads] = useState<ForumThreadSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<PageState>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setError('');
    client.threads(status === 'all' ? undefined : status)
      .then((response) => {
        if (cancelled) return;
        setThreads(response.threads);
        setTotal(response.total);
        setState('ready');
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setState('error');
      });
    return () => { cancelled = true; };
  }, [client, status]);

  const counts = statusCounts(threads);
  const endpoint = forumEndpointFor(status);
  return (
    <PageShell width="reading">
      <PageHeader
        title="Forum"
        subtitle="Operational threads between oracles and people"
        actions={<Segmented label="Thread status" items={STATUS_ITEMS} value={status} onChange={(key) => setStatus(key as ForumStatusFilter)} />}
      />
      <section className="mb-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-5" aria-label="Forum summary">
        <Stat label="Threads" value={state === 'loading' ? '…' : total} detail="total from the backend" />
        <Stat label="Active" value={counts.active} detail="open conversations" />
        <Stat label="Pending" value={counts.pending} detail="waiting on follow-up" />
        <Stat label="Answered" value={counts.answered} detail="resolved by Oracle" />
        <Stat label="Closed" value={counts.closed} detail="archived threads" />
      </section>
      <p className="mb-4 break-all font-mono text-xs text-text-muted">GET {endpoint}</p>
      {state === 'error' && <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {state === 'loading' ? (
        <div className="py-12 text-center text-sm text-text-secondary">Loading forum threads…</div>
      ) : threads.length ? (
        <div className="flex flex-col gap-3">{threads.map((thread) => <ThreadCard key={thread.id} thread={thread} />)}</div>
      ) : state === 'ready' ? (
        <EmptyState title="No forum threads">
          {status === 'all' ? 'Threads appear here once an oracle opens one with oracle_thread.' : `No ${status} threads.`}
        </EmptyState>
      ) : null}
    </PageShell>
  );
}
