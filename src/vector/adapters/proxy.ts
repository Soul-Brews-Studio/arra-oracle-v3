/**
 * Proxy Adapter — talks to a remote vector service that implements the
 * standard proxy protocol:
 *   - POST /vectors/add
 *   - POST /vectors/query
 *   - GET  /vectors/stats
 *   - GET  /vectors/export[?limit=N][&fields=metadata]
 *   - DELETE /vectors/collection
 *   - GET  /health
 */

import type {
  VectorStoreAdapter,
  VectorDocument,
  VectorQueryResult,
} from '../types.ts';
import { currentTenantId, TENANT_HEADER } from '@/middleware/tenant.ts';
import {
  VECTOR_PROXY_EXPORT_FIELDS,
  VECTOR_PROXY_ROUTES,
  buildVectorProxyUrl,
  isHealthyVectorProxy,
  type VectorProxyAddRequest,
  type VectorProxyExportResponse,
  type VectorProxyHealthResponse,
  type VectorProxyQueryRequest,
  type VectorProxyQueryResponse,
  type VectorProxyStatsResponse,
} from '../proxy-protocol.ts';

/** The most rows one query or export answers. */
export const MAX_PROXY_LIMIT = 1000;

function tenantHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = json ? { 'Content-Type': 'application/json' } : {};
  const tenantId = currentTenantId();
  if (tenantId) headers[TENANT_HEADER] = tenantId;
  return headers;
}

export class ProxyVectorAdapter implements VectorStoreAdapter {
  readonly name: string = 'proxy';

  constructor(
    private readonly collectionName: string,
    private readonly endpoint: string,
    private readonly requestTimeoutMs = 15_000,
    /** Sent on every request, under the tenant header (a plugin engine gets `x-arra-collection` here, src/vector/engine-headers.ts). */
    private readonly extraHeaders: Record<string, string> = {},
  ) {}

  private headers(json = false): Record<string, string> { return { ...this.extraHeaders, ...tenantHeaders(json) }; }

  async connect(): Promise<void> {
    const health = await this.health();
    if (!isHealthyVectorProxy(health)) {
      throw new Error('Proxy vector service unavailable');
    }
  }

  async close(): Promise<void> {
    return undefined;
  }

  async ensureCollection(): Promise<void> {
    return undefined;
  }

  async deleteCollection(): Promise<void> {
    await this.del(VECTOR_PROXY_ROUTES.collection);
  }

  async addDocuments(docs: VectorDocument[]): Promise<void> {
    if (docs.length === 0) return;
    const body: VectorProxyAddRequest = { documents: docs };
    await this.post(VECTOR_PROXY_ROUTES.add, body);
  }

  async replaceDocuments(docs: VectorDocument[]): Promise<void> {
    await this.deleteCollection();
    if (docs.length > 0) await this.addDocuments(docs);
  }

  async query(text: string, limit: number = 10, where?: Record<string, any>): Promise<VectorQueryResult> {
    const body: VectorProxyQueryRequest = { text, limit: normalizeLimit(limit), ...(where ? { where } : {}) };
    return this.postJson<VectorProxyQueryResponse>(VECTOR_PROXY_ROUTES.query, body);
  }

  async queryById(id: string, nResults: number = 5): Promise<VectorQueryResult> {
    return this.query('', nResults, { id });
  }

  async getStats(): Promise<{ count: number }> {
    const stats = await this.proxyStats();
    return { count: stats.count };
  }

  /** The count exactly as the service gave it (#3388): anything but a non-negative integer throws instead of reading as 0. */
  async getStatsStrict(): Promise<{ count: number }> {
    const count: unknown = (await this.fetchJson<VectorProxyStatsResponse>(VECTOR_PROXY_ROUTES.stats))?.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) throw new Error('Proxy vector stats gave no usable count');
    return { count };
  }

  async getCollectionInfo(): Promise<{ count: number; name: string }> {
    const stats = await this.proxyStats();
    return { name: stats.name || this.collectionName, count: stats.count };
  }

  async getAllEmbeddings(limit?: number): Promise<{
    ids: string[];
    embeddings: number[][];
    metadatas: any[];
    documents?: string[];
  }> {
    return this.fetchJson<VectorProxyExportResponse>(exportPath(limit));
  }

  /**
   * Ids + metadata only (#3388): the export is asked for `fields=metadata`, so a service that knows the parameter (ours:
   * src/vector/proxy-server.ts) sends no embeddings and no text. One that ignores it answers the full export, which reads the same.
   */
  async getAllMetadata(limit?: number): Promise<{ ids: string[]; metadatas: any[] }> {
    const all = await this.fetchJson<VectorProxyExportResponse>(exportPath(limit, 'metadata'));
    return { ids: all?.ids, metadatas: all?.metadatas };
  }

  private async proxyStats(): Promise<VectorProxyStatsResponse> {
    const stats = await this.fetchJson<VectorProxyStatsResponse>(VECTOR_PROXY_ROUTES.stats);
    return { count: nonNegativeCount(stats?.count), name: displayName(stats?.name, this.collectionName) };
  }

  private async health(): Promise<VectorProxyHealthResponse> {
    const result = await this.fetchJson<VectorProxyHealthResponse>(VECTOR_PROXY_ROUTES.health, 5_000);
    if (!result) {
      return { status: 'down', name: this.collectionName, version: 'unknown' };
    }
    return result;
  }

  private async post(path: string, body: Record<string, any>): Promise<void> {
    const res = await fetch(buildVectorProxyUrl(this.endpoint, path), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    });
    await this.assertResponse(res);
  }

  private async postJson<T>(path: string, body: Record<string, any>): Promise<T> {
    const res = await fetch(buildVectorProxyUrl(this.endpoint, path), {
      method: 'POST',
      headers: this.headers(true),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    });
    await this.assertResponse(res);
    return (await res.json()) as T;
  }

  private async del(path: string): Promise<void> {
    const res = await fetch(buildVectorProxyUrl(this.endpoint, path), {
      method: 'DELETE',
      headers: this.headers(),
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    });
    await this.assertResponse(res);
  }

  private async fetchJson<T>(path: string, timeoutMs = this.requestTimeoutMs): Promise<T> {
    const res = await fetch(buildVectorProxyUrl(this.endpoint, path), {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    await this.assertResponse(res);
    return (await res.json()) as T;
  }

  private async assertResponse(res: Response): Promise<void> {
    if (res.ok) return;
    const body = await res.text().catch(() => '');
    const error = new Error(`Proxy vector request failed: ${res.status} ${res.statusText} ${body}`);
    Object.assign(error, { status: res.status, statusCode: res.status });
    throw error;
  }
}

function normalizeLimit(limit: number): number {
  return Number.isFinite(limit) && limit > 0 ? Math.min(MAX_PROXY_LIMIT, Math.floor(limit)) : 10;
}

function nonNegativeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function displayName(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function exportPath(limit: number | undefined, fields?: 'metadata'): string {
  const normalized = Number.isFinite(limit) && Number(limit) > 0
    ? Math.min(MAX_PROXY_LIMIT, Math.floor(Number(limit)))
    : undefined;
  const query = [...(normalized ? [`limit=${normalized}`] : []), ...(fields ? [`${VECTOR_PROXY_EXPORT_FIELDS}=${fields}`] : [])].join('&');
  return query ? `${VECTOR_PROXY_ROUTES.export}?${query}` : VECTOR_PROXY_ROUTES.export;
}
