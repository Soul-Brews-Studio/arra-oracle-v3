// Shared by the Traces page tests: the browser stand-ins and catalogs (mode-kit), a trace factory, and a fake server
// that records each request (method, path, X-Oracle-Tenant, Content-Type, body) and answers from a table of routes.
import '../../../components/__tests__/mode-kit';
export { draw } from '../../../components/__tests__/mode-kit';
import type { TraceDetail, TraceSummary } from '../types';

export const summary = (traceId: string, over: Partial<TraceSummary> = {}): TraceSummary => ({
  traceId, query: `q ${traceId}`, depth: 0, fileCount: 0, commitCount: 0, issueCount: 0, status: 'raw', hasAwakening: false, createdAt: Date.now(), ...over,
});

export const trace = (traceId: string, over: Partial<TraceDetail> = {}): TraceDetail => ({
  traceId, query: `q ${traceId}`, queryType: 'general', project: null, foundFiles: [], foundCommits: [], foundIssues: [],
  foundRetrospectives: [], foundLearnings: [], fileCount: 0, commitCount: 0, issueCount: 0, depth: 0, parentTraceId: null,
  childTraceIds: [], prevTraceId: null, nextTraceId: null, status: 'raw', awakening: null, createdAt: Date.now(), ...over,
});

export interface Asked { method: string; path: string; tenant: string | null; contentType: string | null; body: unknown }

/** `routes` maps "METHOD /path" to [status, body]; anything else is a 404. */
export function fakeServer(routes: Record<string, [number, unknown]>) {
  const asked: Asked[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const path = new URL(String(input), 'http://studio.test').pathname;
    const headers = new Headers(init?.headers);
    asked.push({ method, path, tenant: headers.get('X-Oracle-Tenant'), contentType: headers.get('Content-Type'), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const [status, body] = routes[`${method} ${path}`] ?? [404, { error: 'Trace not found' }];
    return Response.json(body, { status });
  }) as unknown as typeof fetch;
  return { asked, restore: () => { globalThis.fetch = real; } };
}
