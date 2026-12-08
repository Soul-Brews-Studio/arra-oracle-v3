/**
 * The vector adapter liveness probe behind GET /api/vector/health and GET /api/vector/status.
 *
 * Pings each registered embedding engine. Returns:
 *   - status: 'ok' | 'degraded' | 'down'
 *   - engines[]: per-engine ok/error (and the embedding service a collection chose, if any)
 *   - embedders[]: registered embedding services: name, plugin, enabled, cached up/down/unknown + checkedAt
 *
 * Cheaper than /api/vector/stats (no count aggregation) — safe for
 * load-balancer health checks.
 */

import { createVectorProxy, type VectorProxy } from '@/server/vector-proxy.ts';
import { resolveVectorUrl } from '@/config.ts';
import { getDetectedEmbeddingProviders } from '@/vector/provider-detection.ts';
import { vectorServiceRegistry, type VectorServiceRegistryClient } from '@/vector/service-registry.ts';
import { embedderHealth, type EmbedderHealthRow } from '@/vector/embedder-health.ts';
import { attachVectorDashboardHealth, buildVectorServiceHealth, readVectorBackendHealth } from '@/vector/health.ts';

type VectorHealthResult = Awaited<ReturnType<typeof readVectorBackendHealth>>;

export interface VectorHealthEndpointOptions {
  vectorHealth?: () => Promise<VectorHealthResult>;
  detectProviders?: () => Promise<{ providers: Array<{ type: string; available: boolean; error?: string; detail?: string }> }>;
  proxy?: VectorProxy | null;
  serviceRegistry?: VectorServiceRegistryClient | null;
  /** The registered embedding services with their cached reachability. Default: the shared cache (never blocks). */
  embedders?: () => EmbedderHealthRow[];
}

/** The handler both /api/vector/health and /api/vector/status serve. */
export function createReadHealth(options: VectorHealthEndpointOptions = {}) {
  const vectorHealth = options.vectorHealth ?? readVectorBackendHealth;
  const detectProviders = options.detectProviders ?? (() => getDetectedEmbeddingProviders(false));
  const serviceRegistry = options.serviceRegistry === undefined ? vectorServiceRegistry : options.serviceRegistry;

  async function readServices() {
    if (!serviceRegistry) return [];
    try {
      const [services, health] = await Promise.all([
        serviceRegistry.discover(),
        serviceRegistry.healthCheck(),
      ]);
      return buildVectorServiceHealth(services, health);
    } catch {
      return [];
    }
  }

  async function readCore({ set }: { set: { status?: number | string } }) {
    const vectorUrl = resolveVectorUrl();
    const proxy = options.proxy === undefined ? createVectorProxy(vectorUrl) : options.proxy;
    if (proxy) {
      const ok = await proxy.available();
      if (ok) {
        const [detected, services] = await Promise.all([
          detectProviders().catch(() => ({ providers: [] })),
          readServices(),
        ]);
        return { ...attachVectorDashboardHealth({ status: 'ok' as const, engines: [], checked_at: new Date().toISOString() }, detected.providers, services), proxy: vectorUrl };
      }
      set.status = 503;
      const [detected, services] = await Promise.all([
        detectProviders().catch(() => ({ providers: [] })),
        readServices(),
      ]);
      return { ...attachVectorDashboardHealth({ status: 'down' as const, engines: [], checked_at: new Date().toISOString() }, detected.providers, services), proxy: vectorUrl };
    }
    try {
      const [result, detected, services] = await Promise.all([
        vectorHealth(),
        detectProviders().catch(() => ({ providers: [] })),
        readServices(),
      ]);
      if (result.status === 'down') set.status = 503;
      return attachVectorDashboardHealth(result, detected.providers, services);
    } catch (e: any) {
      set.status = 500;
      return { error: e.message, status: 'down', engines: [], checked_at: new Date().toISOString() };
    }
  }

  /** Every answer lists the embedding services: read from the cache, so a slow service never slows this call. */
  async function readHealth(context: { set: { status?: number | string } }) {
    const body = await readCore(context);
    return { ...body, embedders: (options.embedders ?? embedderHealth.read)() };
  }

  return readHealth;
}
