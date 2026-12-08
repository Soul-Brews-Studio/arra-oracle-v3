// Pure helpers for the Forum page (ported from the retired ForumPage.tsx).
import { FORUM_THREAD_STATUSES, FORUM_THREADS_ENDPOINT, forumThreadsQuery, type ForumThreadStatus, type ForumThreadSummary } from '../../api/forum';

export type ForumStatusFilter = ForumThreadStatus | 'all';
export const FORUM_STATUS_OPTIONS: ForumStatusFilter[] = ['all', ...FORUM_THREAD_STATUSES];

export function forumEndpointFor(status: ForumStatusFilter): string {
  return `${FORUM_THREADS_ENDPOINT}?${forumThreadsQuery(status === 'all' ? {} : { status })}`;
}

export function statusTone(status: string): string {
  if (status === 'answered') return 'bg-success/15 text-success';
  if (status === 'pending' || status === 'active') return 'bg-warning/15 text-warning';
  if (status === 'closed') return 'bg-white/10 text-text-secondary';
  return 'bg-red-500/15 text-red-400';
}

export function formatForumDate(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'unknown';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function statusCounts(threads: ForumThreadSummary[]): Record<ForumThreadStatus, number> {
  const counts: Record<ForumThreadStatus, number> = { active: 0, answered: 0, pending: 0, closed: 0 };
  for (const thread of threads) {
    if ((FORUM_THREAD_STATUSES as readonly string[]).includes(thread.status)) counts[thread.status as ForumThreadStatus] += 1;
  }
  return counts;
}
