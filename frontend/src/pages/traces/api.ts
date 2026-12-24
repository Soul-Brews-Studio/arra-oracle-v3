import { API_BASE } from '../../api/oracle';
import type { Loaded, TraceDetail, TraceSummary } from './types';

export const TRACE_PAGE = 50;
export const TENANT_HEADER = 'X-Oracle-Tenant';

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

/**
 * The space a trace lives in, named on the request. Under Everything the tenant wrapper (shared-ui space.ts) sends
 * `*` only on the list and detail reads, and nothing at all on a POST, so a trace from another space is asked of
 * its own space by name. No tenant (a single space) = the wrapper's own header.
 */
export const inTenant = (tenant?: string | null, init: RequestInit = {}): RequestInit =>
  tenant ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), [TENANT_HEADER]: tenant } } : init;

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

const traceUrl = (id: string, rest = '') => `${API_BASE}/traces/${encodeURIComponent(id)}${rest}`;

export const loadTrace = (id: string, tenant?: string | null) =>
  call<TraceDetail>(traceUrl(id), inTenant(tenant), (b) => b as TraceDetail);

export interface DistillResult { learningId?: string; status?: string; alreadyDistilled?: boolean }

export const distillTrace = (id: string, awakening: string, promoteToLearning: boolean, tenant?: string | null) =>
  call<DistillResult>(traceUrl(id, '/distill'), inTenant(tenant, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ awakening, promoteToLearning }),
  }), (b) => b as DistillResult);

/** The linked chain (prev/next) of a trace, oldest first, and where this trace sits in it. */
export const loadLinkedChain = (id: string, tenant?: string | null) => call<{ chain: TraceDetail[]; position: number }>(
  traceUrl(id, '/linked-chain'), inTenant(tenant),
  (b) => ({ chain: Array.isArray(b?.chain) ? b.chain : [], position: Number(b?.position) || 0 }));

/** found path -> the document id it was indexed as (GET /api/traces/:id/doc-ids). */
export const loadDocIds = (id: string, tenant?: string | null) => call<Record<string, string>>(
  traceUrl(id, '/doc-ids'), inTenant(tenant),
  (b) => (b?.ids && typeof b.ids === 'object' ? b.ids : {}));
