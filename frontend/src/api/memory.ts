// Memory tier client: recall, stats, health search and the consolidation review queue.
//
// Follows old Studio's convention (`${API_BASE}/x`, see ./oracle.ts). The server 308s
// `/api/x` → `/api/v1/x` and answers `{ success, data, ...flattened }`, so every payload goes
// through `unwrap()`, which prefers `data` when it is an object and falls back to the body.
import { API_BASE } from './oracle';
import { normalizeMemoryStats, type MemoryStatsResponse } from '../pages/memory/memoryStats';
import type { MemoryRecallResponse, RankedMemory } from '../pages/memory/memoryModel';
import { suggestionsFromPayload, type ConsolidationSuggestion } from '../pages/memory/consolidationModel';

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const defaultFetch: Fetcher = (input, init) => fetch(input, init);

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Envelope `{ success, data }` → data; a bare body stays as it is. */
export function unwrap(payload: unknown): unknown {
  const body = record(payload);
  const data = body.data;
  return data && typeof data === 'object' ? data : payload;
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** GET/POST `${API_BASE}${path}` and return the unwrapped JSON, throwing a readable error. */
export async function requestJson(path: string, init: RequestInit = {}, fetcher: Fetcher = defaultFetch): Promise<unknown> {
  const label = `/api${path.split('?')[0]}`;
  let response: Response;
  try {
    response = await fetcher(`${API_BASE}${path}`, {
      ...init,
      headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
    });
  } catch (error) {
    throw new Error(`${label} is unreachable: ${messageFor(error)}`);
  }
  const text = await response.text();
  let payload: unknown = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${label} returned invalid JSON`);
  }
  if (!response.ok) {
    const detail = record(payload).error;
    throw Object.assign(
      new Error(`${label} returned ${response.status}${typeof detail === 'string' && detail ? `: ${detail}` : ''}`),
      { status: response.status },
    );
  }
  return unwrap(payload);
}

export type RecallParams = { q?: string; asOf?: string; limit?: number };

export async function fetchMemoryRecall(params: RecallParams = {}, fetcher?: Fetcher): Promise<MemoryRecallResponse> {
  const qs = new URLSearchParams({ limit: String(params.limit ?? 50) });
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.asOf?.trim()) qs.set('asOf', params.asOf.trim());
  const data = record(await requestJson(`/memory/recall?${qs}`, {}, fetcher));
  const total = Number(data.total);
  return {
    query: typeof data.query === 'string' ? data.query : undefined,
    asOf: typeof data.asOf === 'string' ? data.asOf : undefined,
    items: Array.isArray(data.items) ? data.items as RankedMemory[] : [],
    total: Number.isFinite(total) ? total : 0,
  };
}

export async function fetchMemoryStats(fetcher?: Fetcher): Promise<MemoryStatsResponse> {
  return normalizeMemoryStats(await requestJson('/memory/stats', {}, fetcher));
}

export type MemorySearchResponse = { results: Record<string, unknown>[]; total: number; query: string };

/** Memory search feeding the health panels. 503s when sqlite-vec is not connected. */
export async function searchMemoryHealth(query: string, limit = 20, fetcher?: Fetcher): Promise<MemorySearchResponse> {
  const qs = new URLSearchParams({ q: query, limit: String(limit) });
  const data = record(await requestJson(`/memory/search?${qs}`, {}, fetcher));
  const results = Array.isArray(data.results) ? data.results.map(record) : [];
  const total = Number(data.total);
  return { results, total: Number.isFinite(total) ? total : results.length, query: typeof data.query === 'string' ? data.query : query };
}

export async function listConsolidationSuggestions(limit = 50, fetcher?: Fetcher): Promise<ConsolidationSuggestion[]> {
  return suggestionsFromPayload(await requestJson(`/memory/consolidation/suggestions?limit=${limit}`, {}, fetcher));
}

function suggestionPath(item: ConsolidationSuggestion, action: 'approve' | 'reject'): string {
  return `/memory/consolidation/suggestions/${encodeURIComponent(item.id)}/${action}`;
}

/**
 * Approve runs the supersede server-side and writes the audit row. Unlike the retired client this
 * does NOT fall back to POST /api/supersede/document on 404: a 404 means the suggestion is no
 * longer pending (rejected or already applied elsewhere), and superseding anyway would override that.
 */
export async function approveSuggestion(item: ConsolidationSuggestion, fetcher?: Fetcher): Promise<void> {
  const body = { oldId: item.original.id, newId: item.suggested.id, reason: item.reason };
  await requestJson(suggestionPath(item, 'approve'), { method: 'POST', body: JSON.stringify(body) }, fetcher);
}

export async function rejectSuggestion(item: ConsolidationSuggestion, reason = 'rejected by reviewer', fetcher?: Fetcher): Promise<void> {
  await requestJson(suggestionPath(item, 'reject'), { method: 'POST', body: JSON.stringify({ reason }) }, fetcher);
}
