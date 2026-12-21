// Traces client: the /api/traces calls Studio's Traces page makes (moved out of pages/Traces.tsx).
import { API_BASE } from './oracle';

export interface TraceSummary {
  traceId: string;
  query: string;
  depth: number;
  fileCount: number;
  commitCount: number;
  issueCount: number;
  status: 'raw' | 'reviewed' | 'distilled';
  hasAwakening: boolean;
  createdAt: number;
  parentTraceId?: string | null;
  prevTraceId?: string | null;
  nextTraceId?: string | null;
}

export interface TraceDetail {
  traceId: string;
  query: string;
  queryType: string;
  project: string | null;
  foundFiles: Array<{ path: string; type?: string; confidence?: string; matchReason?: string }>;
  foundCommits: Array<{ hash: string; shortHash?: string; message: string; date?: string }>;
  foundIssues: Array<{ number: number; title: string; state?: string; url?: string }>;
  foundRetrospectives: string[];
  foundLearnings: string[];
  fileCount: number;
  commitCount: number;
  issueCount: number;
  depth: number;
  parentTraceId: string | null;
  childTraceIds: string[];
  prevTraceId: string | null;
  nextTraceId: string | null;
  status: string;
  awakening: string | null;
  createdAt: number;
}

export interface TracesResponse {
  traces: TraceSummary[];
  total: number;
  hasMore: boolean;
}

export async function fetchTraces(statusFilter: string): Promise<TracesResponse> {
  const params = new URLSearchParams({ limit: '100' });
  if (statusFilter !== 'all') params.set('status', statusFilter);
  const res = await fetch(`${API_BASE}/traces?${params}`);
  return res.json();
}

/** One trace, or null when the server does not answer 2xx. */
export async function fetchTrace(traceId: string): Promise<TraceDetail | null> {
  const res = await fetch(`${API_BASE}/traces/${traceId}`);
  if (!res.ok) return null;
  return res.json();
}

/** The prev → next chain the trace sits in, or null when the server does not answer 2xx. */
export async function fetchLinkedChain(traceId: string): Promise<{ chain: TraceDetail[]; position: number } | null> {
  const res = await fetch(`${API_BASE}/traces/${traceId}/linked-chain`);
  if (!res.ok) return null;
  const data = await res.json();
  return { chain: data.chain || [], position: data.position || 0 };
}

/** Parent, the trace, its children and its siblings, oldest first; null when the trace itself does not load. */
export async function fetchFamilyChain(traceId: string): Promise<{ family: TraceDetail[]; position: number } | null> {
  // Fetch current trace to get parent/children info
  const res = await fetch(`${API_BASE}/traces/${traceId}`);
  if (!res.ok) return null;
  const current: TraceDetail = await res.json();

  const family: TraceDetail[] = [];

  // Fetch parent if exists
  if (current.parentTraceId) {
    const parentRes = await fetch(`${API_BASE}/traces/${current.parentTraceId}`);
    if (parentRes.ok) {
      const parent: TraceDetail = await parentRes.json();
      family.push(parent);
    }
  }

  // Add current
  family.push(current);

  // Fetch children
  if (current.childTraceIds && current.childTraceIds.length > 0) {
    for (const childId of current.childTraceIds) {
      const childRes = await fetch(`${API_BASE}/traces/${childId}`);
      if (childRes.ok) {
        const child: TraceDetail = await childRes.json();
        family.push(child);
      }
    }
  }

  // Also check if current is a child and has siblings
  if (current.parentTraceId) {
    const parentRes = await fetch(`${API_BASE}/traces/${current.parentTraceId}`);
    if (parentRes.ok) {
      const parent: TraceDetail = await parentRes.json();
      // Add siblings (other children of parent)
      for (const siblingId of parent.childTraceIds || []) {
        if (siblingId !== traceId && !family.some(f => f.traceId === siblingId)) {
          const sibRes = await fetch(`${API_BASE}/traces/${siblingId}`);
          if (sibRes.ok) {
            const sibling: TraceDetail = await sibRes.json();
            family.push(sibling);
          }
        }
      }
    }
  }

  // Sort by createdAt
  family.sort((a, b) => a.createdAt - b.createdAt);
  const finalPosition = family.findIndex(f => f.traceId === traceId);
  return { family, position: finalPosition >= 0 ? finalPosition : 0 };
}
