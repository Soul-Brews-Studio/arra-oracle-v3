import { distillTrace, loadDocIds, loadLinkedChain, loadTrace } from './api';
import type { Loaded, TraceDetail, TraceFamily, TraceLink } from './types';

const MAX_CHILDREN = 30;

export interface TraceExtras { chain: TraceDetail[]; position: number; family: TraceFamily; docIds: Record<string, string> }

export const NO_EXTRAS: TraceExtras = { chain: [], position: 0, family: { parent: null, children: [] }, docIds: {} };

const link = (r: Loaded<TraceDetail>, id: string): TraceLink => (r.ok ? { traceId: id, query: r.data.query } : { traceId: id, query: '' });

/**
 * Its parent and children, read from the trace's own space. A link that cannot be read is still listed by id, so
 * the family is never silently smaller than the trace says.
 */
export async function loadFamily(trace: TraceDetail): Promise<TraceFamily> {
  const tenant = trace.tenant;
  const childIds = (trace.childTraceIds ?? []).slice(0, MAX_CHILDREN);
  const [parent, ...children] = await Promise.all([
    trace.parentTraceId ? loadTrace(trace.parentTraceId, tenant).then((r) => link(r, trace.parentTraceId!)) : Promise.resolve(null),
    ...childIds.map((id) => loadTrace(id, tenant).then((r) => link(r, id))),
  ]);
  return { parent, children: children as TraceLink[] };
}

/**
 * What the detail page draws besides the trace: its linked chain, family and found-document ids. They are asked
 * AFTER the trace, of the trace's own space (`tenant`): under Everything none of these paths carries `*`, so asking
 * them alongside the trace read the default space and came back empty.
 */
export async function loadExtras(trace: TraceDetail): Promise<TraceExtras> {
  const [chain, family, docIds] = await Promise.all([
    loadLinkedChain(trace.traceId, trace.tenant),
    loadFamily(trace),
    loadDocIds(trace.traceId, trace.tenant),
  ]);
  return {
    chain: chain.ok ? chain.data.chain : [],
    position: chain.ok ? chain.data.position : 0,
    family,
    docIds: docIds.ok ? docIds.data : {},
  };
}

/**
 * Distill in the trace's own space, then read it again so status, text and learning link are the server's. When the
 * re-read fails the answer of the POST is applied to the trace already drawn.
 */
export async function distillAndReload(trace: TraceDetail, awakening: string, promote: boolean): Promise<Loaded<TraceDetail>> {
  const r = await distillTrace(trace.traceId, awakening, promote, trace.tenant);
  if (!r.ok) return r;
  const fresh = await loadTrace(trace.traceId, trace.tenant);
  if (fresh.ok) return { ok: true, data: { ...fresh.data, tenant: fresh.data.tenant ?? trace.tenant } };
  return { ok: true, data: { ...trace, status: 'distilled', awakening, distilledToId: r.data.learningId ?? trace.distilledToId ?? null, distilledAt: Date.now() } };
}
