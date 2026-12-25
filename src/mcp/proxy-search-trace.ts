/**
 * oracle_search trace: true in HTTP-proxy mode. GET /api/search only reads (trace and sessionId are not in its query map,
 * src/tools/mcp-rest-map.ts), so the save is a second call: POST /api/traces/from-search with the results the search returned.
 * The server maps them with the same code as the embedded tool (src/trace/from-search.ts).
 */
import { MAX_TRACE_HITS, wantsTrace } from '../trace/from-search.ts';
import { callerMayWrite, READ_ONLY_TRACE_ERROR } from './write-access.ts';

export type PostJson = (path: string, body: unknown) => Promise<{ ok: boolean; status: number; payload: unknown }>;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** The search answer plus traceId (saved) or traceError (not saved). Without trace: true it is the answer unchanged. */
export async function withProxiedSearchTrace(args: Record<string, unknown>, payload: unknown, post: PostJson): Promise<unknown> {
  const answer = asRecord(payload);
  if (!wantsTrace(args.trace) || !answer) return payload;
  if (!callerMayWrite()) return { ...answer, traceError: READ_ONLY_TRACE_ERROR };
  const results = Array.isArray(answer.results) ? answer.results.slice(0, MAX_TRACE_HITS) : [];
  const project = asRecord(answer.metadata)?.project ?? args.project;
  const body = {
    query: typeof args.query === 'string' ? args.query : '',
    results,
    ...(typeof project === 'string' && project ? { project } : {}),
    ...(typeof args.sessionId === 'string' && args.sessionId ? { sessionId: args.sessionId } : {}),
  };
  try {
    const saved = await post('/api/traces/from-search', body);
    const reply = asRecord(saved.payload);
    if (saved.ok && typeof reply?.trace_id === 'string') return { ...answer, traceId: reply.trace_id };
    return { ...answer, traceError: typeof reply?.error === 'string' ? reply.error : `HTTP ${saved.status}` };
  } catch (error) {
    return { ...answer, traceError: error instanceof Error ? error.message : String(error) };
  }
}
