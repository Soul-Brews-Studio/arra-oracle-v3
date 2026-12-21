import { API_BASE } from '../../api/oracle';
import type { Loaded, TraceDetail, TraceSummary } from './types';

export const TRACE_PAGE = 50;

export interface TraceListQuery { status: string; project: string; query: string; offset: number; limit?: number }
export interface TraceListPage { traces: TraceSummary[]; total: number; hasMore: boolean }

/** The server's own words when it sent any, else the status line. A non-OK answer is a value here, never an exception. */
async function failure(res: Response): Promise<{ ok: false; status: number; message: string }> {
  let message = `${res.status} ${res.statusText}`.trim();
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string') message = body.error;
  } catch { /* not JSON */ }
  return { ok: false, status: res.status, message };
}

async function call<T>(url: string, init: RequestInit | undefined, read: (body: any) => T): Promise<Loaded<T>> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return await failure(res);
    return { ok: true, data: read(await res.json()) };
  } catch (err) {
    return { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
  }
}

export function listUrl(q: TraceListQuery): string {
  const params = new URLSearchParams({ limit: String(q.limit ?? TRACE_PAGE), offset: String(q.offset) });
  if (q.status && q.status !== 'all') params.set('status', q.status);
  if (q.project) params.set('project', q.project);
  if (q.query.trim()) params.set('query', q.query.trim());
  return `${API_BASE}/traces?${params}`;
}

export const loadTraceList = (q: TraceListQuery) => call<TraceListPage>(listUrl(q), undefined, (b) => ({
  traces: Array.isArray(b?.traces) ? b.traces : [],
  total: Number(b?.total) || 0,
  hasMore: Boolean(b?.hasMore),
}));

export const loadTrace = (id: string) => call<TraceDetail>(`${API_BASE}/traces/${encodeURIComponent(id)}`, undefined, (b) => b as TraceDetail);

export interface DistillResult { learningId?: string; status?: string; alreadyDistilled?: boolean }

export const distillTrace = (id: string, awakening: string, promoteToLearning: boolean) =>
  call<DistillResult>(`${API_BASE}/traces/${encodeURIComponent(id)}/distill`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ awakening, promoteToLearning }),
  }, (b) => b as DistillResult);

/** The linked chain (prev/next) of a trace, oldest first, and where this trace sits in it. */
export const loadLinkedChain = (id: string) => call<{ chain: TraceDetail[]; position: number }>(
  `${API_BASE}/traces/${encodeURIComponent(id)}/linked-chain`, undefined,
  (b) => ({ chain: Array.isArray(b?.chain) ? b.chain : [], position: Number(b?.position) || 0 }));
