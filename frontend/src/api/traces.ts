// Save what a search found as one trace: the server maps the results (src/trace/from-search.ts), the page only sends them.
import { API_BASE } from './oracle';

/** The server's MAX_TRACE_HITS (src/trace/from-search.ts): it refuses a longer list, so the page sends at most this many. */
export const MAX_TRACE_HITS = 100;

export async function saveSearchAsTrace(query: string, results: unknown[], fetcher: typeof fetch = fetch): Promise<string> {
  const res = await fetcher(`${API_BASE}/traces/from-search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, results: results.slice(0, MAX_TRACE_HITS) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.trace_id !== 'string') throw new Error(data.error || `HTTP ${res.status}`);
  return data.trace_id;
}
