// Forum threads client — ported from the retired UI's api/forum.ts (#3110).
// Follows old Studio's convention: `${API_BASE}/threads`, which the backend 308s to /api/v1/threads.
import { API_BASE } from './oracle';

export const FORUM_THREADS_ENDPOINT = '/api/threads';
export const FORUM_THREAD_STATUSES = ['active', 'answered', 'pending', 'closed'] as const;
export type ForumThreadStatus = typeof FORUM_THREAD_STATUSES[number];

export interface ForumThreadSummary {
  id: number;
  title: string;
  status: ForumThreadStatus | string;
  message_count: number;
  created_at: string;
  issue_url?: string | null;
}

export interface ForumThreadsResponse {
  threads: ForumThreadSummary[];
  total: number;
}

export type ForumThreadQuery = { status?: ForumThreadStatus; limit?: number; offset?: number };

/**
 * Unwrap the v1 envelope. `/api/v1/*` answers `{success, data}`; some routes also mirror the
 * payload at the top level, some do not (fleet-log). Prefer `data` when the envelope is present.
 */
export function unwrapEnvelope<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'success' in body && 'data' in body) {
    const data = (body as { data: unknown }).data;
    if (data !== undefined && data !== null) return data as T;
  }
  return body as T;
}

function errorText(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body) return String((body as { error: unknown }).error);
  return fallback;
}

/** Read a JSON response, throwing `<path> returned <status>: <error>` on a non-2xx answer. */
export async function readApiJson<T>(response: Response, path: string): Promise<T> {
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${path} returned ${response.status}: not JSON`);
  }
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${errorText(body, response.statusText)}`);
  return unwrapEnvelope<T>(body);
}

export function toThread(value: unknown): ForumThreadSummary | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = typeof row.id === 'number' ? row.id : Number(row.id);
  if (!Number.isSafeInteger(id)) return null;
  const messageCount = typeof row.message_count === 'number' ? row.message_count : Number(row.message_count ?? 0);
  return {
    id,
    title: typeof row.title === 'string' && row.title.trim() ? row.title : `Thread ${id}`,
    status: typeof row.status === 'string' ? row.status : 'active',
    message_count: Number.isFinite(messageCount) ? messageCount : 0,
    created_at: typeof row.created_at === 'string' ? row.created_at : '',
    issue_url: typeof row.issue_url === 'string' ? row.issue_url : null,
  };
}

export function forumThreadsQuery(query: ForumThreadQuery = {}): string {
  const params = new URLSearchParams();
  params.set('limit', String(query.limit ?? 50));
  if (query.offset) params.set('offset', String(query.offset));
  if (query.status) params.set('status', query.status);
  return params.toString();
}

export function normalizeThreads(payload: Partial<ForumThreadsResponse> | null | undefined): ForumThreadsResponse {
  const threads = Array.isArray(payload?.threads)
    ? payload.threads.map(toThread).filter((item): item is ForumThreadSummary => Boolean(item))
    : [];
  const total = typeof payload?.total === 'number' && Number.isFinite(payload.total) ? payload.total : threads.length;
  return { threads, total };
}

export async function fetchForumThreads(query: ForumThreadQuery = {}): Promise<ForumThreadsResponse> {
  const path = `/threads?${forumThreadsQuery(query)}`;
  const response = await fetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' } });
  return normalizeThreads(await readApiJson<Partial<ForumThreadsResponse>>(response, `/api${path}`));
}
