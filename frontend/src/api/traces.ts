// Save what a search found as one trace: the server maps the results (src/trace/from-search.ts), the page only sends them.
import { API_BASE } from './oracle';

export async function saveSearchAsTrace(query: string, results: unknown[], fetcher: typeof fetch = fetch): Promise<string> {
  const res = await fetcher(`${API_BASE}/traces/from-search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, results }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.trace_id !== 'string') throw new Error(data.error || `HTTP ${res.status}`);
  return data.trace_id;
}
