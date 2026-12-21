import type { TraceSummary } from './types';

export interface TraceNode { root: TraceSummary; children: TraceSummary[] }

/**
 * Children under their parent's tree. A row whose parent is not listed (an older page, another filter) stays a
 * root so it is never lost; a grandchild is shown under the nearest listed root, so it is not lost either. Rows
 * without `parentTraceId` (a server that does not send it yet) are all roots.
 */
export function flattenToRoots(rows: readonly TraceSummary[]): TraceNode[] {
  const byId = new Map(rows.map((r) => [r.traceId, r]));
  const rootOf = (r: TraceSummary, hops = 0): TraceSummary => {
    const p = r.parentTraceId ? byId.get(r.parentTraceId) : undefined;
    return p && hops < 20 ? rootOf(p, hops + 1) : r;
  };
  const nodes = new Map<string, TraceNode>();
  const out: TraceNode[] = [];
  for (const r of rows) {
    const root = rootOf(r);
    if (!nodes.has(root.traceId)) { const n = { root, children: [] }; nodes.set(root.traceId, n); out.push(n); }
    if (root !== r) nodes.get(root.traceId)!.children.push(r);
  }
  return out;
}
