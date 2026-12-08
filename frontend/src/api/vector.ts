// Vector API client for the Vector area (/vector/*).
//
// Calls /api/v1/vector/* directly (no 308 hop through /api/vector/*) and reads the
// {success,data} envelope the way api/passkey.ts does: `data` wins, top-level fields are
// the fallback, so the backend can drop its transitional spread (#2821) without
// blanking these pages.
import { API_BASE } from './oracle';
import type { EmbedderRow, EmbedderTest } from '../pages/vector/lib/embedders';
import type {
  VectorCostEstimate, VectorCostTracking, VectorHealthResponse, VectorIndexModelsResponse,
  VectorIndexStartResponse, VectorIndexStatusResponse, VectorProvider, VectorProviderTestResult,
  VectorSearchParams, VectorSearchResponse, VectorService, VectorServiceHealth, VectorStatsResponse,
} from '../pages/vector/lib/types';

export type VectorFetch = (input: string, init?: RequestInit) => Promise<Response>;

let fetcher: VectorFetch = (input, init) => fetch(input, init);
/** Test seam: swap the network for a stub. Returns the previous fetcher. */
export function setVectorFetch(next: VectorFetch): VectorFetch {
  const prev = fetcher;
  fetcher = next;
  return prev;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Unwrap `{success, data}` only when it looks exactly like the envelope. */
export function unwrapEnvelope(payload: unknown): unknown {
  if (!isRecord(payload) || !('success' in payload)) return payload;
  const inner = payload.data;
  if (!isRecord(inner) || Array.isArray(inner)) return payload;
  return { ...payload, ...inner };
}

/** `/vector/health` → `${API_BASE}/v1/vector/health` */
export function v1Url(path: string): string {
  return `${API_BASE}/v1${path}`;
}

export async function v1Json<T>(path: string, init: RequestInit = {}, opts: { allowError?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetcher(v1Url(path), { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  } catch (cause) {
    throw new Error(`/api/v1${path} is unreachable: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const text = await res.text();
  let payload: unknown = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`/api/v1${path} returned invalid JSON`);
  }
  if (!res.ok && !opts.allowError) {
    const detail = isRecord(payload) && typeof payload.error === 'string' ? payload.error : res.statusText || 'request failed';
    throw new Error(`/api/v1${path} returned ${res.status}: ${detail}`);
  }
  return unwrapEnvelope(payload) as T;
}

const post = (body?: unknown): RequestInit => ({ method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

// ── Collections, health, stats ──────────────────────────────────────
export const getIndexModels = () => v1Json<VectorIndexModelsResponse>('/vector/index/models');
/** /vector/health answers 503 with a full body when collections are down; that body is the data. */
export const getVectorHealth = () => v1Json<VectorHealthResponse>('/vector/health', {}, { allowError: true });
export const getStats = () => v1Json<VectorStatsResponse>('/stats');

// ── Index jobs + cost ───────────────────────────────────────────────
export const getIndexStatus = () => v1Json<VectorIndexStatusResponse>('/vector/index/status');
export const startIndex = (model: string) => v1Json<VectorIndexStartResponse>('/vector/index/start', post({ model }));
export function getCostEstimate(provider?: string): Promise<VectorCostEstimate> {
  const qs = provider ? `?provider=${encodeURIComponent(provider)}` : '';
  return v1Json<VectorCostEstimate>(`/vector/cost-estimate${qs}`);
}
export const getCosts = () => v1Json<VectorCostTracking>('/vector/costs');

// ── Search + documents ──────────────────────────────────────────────
export function vectorSearchPath(params: VectorSearchParams): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    qs.set(key, String(value));
  }
  return `/vector/search?${qs.toString()}`;
}
export const vectorSearch = (params: VectorSearchParams) => v1Json<VectorSearchResponse>(vectorSearchPath(params));
export function getDocuments(collection: string, page: number, limit: number): Promise<unknown> {
  const qs = new URLSearchParams({ collection, page: String(page), limit: String(limit) });
  return v1Json<unknown>(`/vector/documents?${qs.toString()}`);
}

// ── Config ──────────────────────────────────────────────────────────
export const getVectorConfig = () => v1Json<unknown>('/vector/config');
export const reloadVectorConfig = () => v1Json<unknown>('/vector/config/reload', post());
export function updateVectorCollection(key: string, patch: Record<string, unknown>): Promise<unknown> {
  return v1Json(`/vector/config/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(patch) });
}
/**
 * Choose the registered embedding service of one collection ('' = the built-in backend). The server refuses an
 * unknown or disabled service and a dimension mismatch with a 400 and the reason in `error`; that body is the
 * result (read it with embedderChoiceResult), not a thrown error.
 */
export function setCollectionEmbedderService(key: string, service: string): Promise<unknown> {
  return v1Json<unknown>(`/vector/config/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ embedderService: service }) }, { allowError: true });
}
export function patchVectorConfig(body: Record<string, unknown>): Promise<unknown> {
  return v1Json('/vector/config', { method: 'PATCH', body: JSON.stringify(body) });
}
export function testVectorCollection(key: string) {
  return v1Json<{ success?: boolean; count?: number; error?: string; status?: string }>(
    `/vector/config/${encodeURIComponent(key)}/test`, post(),
  );
}

// ── Providers + services ────────────────────────────────────────────
export async function getProviders(): Promise<VectorProvider[]> {
  return (await v1Json<{ providers?: VectorProvider[] }>('/vector/providers')).providers ?? [];
}
export const testProvider = (provider: string) =>
  v1Json<VectorProviderTestResult>('/vector/providers/test', post({ provider, text: 'oracle studio vector setup' }));
export async function getServices(): Promise<VectorService[]> {
  return (await v1Json<{ services?: VectorService[] }>('/vector/services')).services ?? [];
}
export const registerService = (service: VectorService) => v1Json('/vector/services/register', post(service));
export const unregisterService = (name: string) =>
  v1Json(`/vector/services/${encodeURIComponent(name)}`, { method: 'DELETE' });
export const testService = (name: string) =>
  v1Json<VectorServiceHealth>(`/vector/services/${encodeURIComponent(name)}/test`, post());

// ── Embedding services (the embedder registry, docs/design/embedder-contract.md) ──
export async function getEmbedders(): Promise<EmbedderRow[]> {
  return (await v1Json<{ embedders?: EmbedderRow[] }>('/vector/embedders')).embedders ?? [];
}
export const registerEmbedder = (input: { name: string; endpoint: string; model?: string }) =>
  v1Json<{ embedder?: EmbedderRow }>('/vector/embedders/register', post(input));
export const unregisterEmbedder = (name: string) =>
  v1Json(`/vector/embedders/${encodeURIComponent(name)}`, { method: 'DELETE' });
/** A service that is down answers 503 with the reason in the body; that body is the result. */
export const testEmbedder = (name: string) =>
  v1Json<EmbedderTest>(`/vector/embedders/${encodeURIComponent(name)}/test`, post(), { allowError: true });

// ── Export ──────────────────────────────────────────────────────────
export const getExportFormats = () => v1Json<unknown>('/vector/export/formats');
export function vectorExportPath(collection: string, format: string): string {
  return `/vector/export?${new URLSearchParams({ collection, format }).toString()}`;
}
/** Fetch one collection export as a Blob. Saving it is the page's job (lib/exporting.ts). */
export async function fetchVectorExport(collection: string, format: string, accept: string): Promise<Blob> {
  const res = await fetcher(v1Url(vectorExportPath(collection, format)), { headers: { accept } });
  if (!res.ok) throw new Error(`/api/v1/vector/export returned ${res.status}`);
  return res.blob();
}
