/**
 * Plugins that declare `vectorEngines` register them with the factory's registry (#3133, src/vector/engine-registry.ts).
 * Same shape as embedder-registration.ts: the loader hands the list to `onVectorEngines` each time the runtime is
 * initialised (boot, reload), and this makes the registry match it. An engine whose plugin is gone (uninstalled,
 * disabled, entry removed) is unregistered on the next sync; a store already built keeps working until it is closed.
 *
 * The adapter is the `vector-proxy-v1` HTTP client (src/vector/adapters/proxy.ts) pointed at the entry's `endpoint`,
 * or at the plugin's own server (`routePrefix`, through this server's plugin proxy) when there is none.
 * `proxyEndpoint` in the collection's config (vector-server.json, PUT /api/vector/config/:collection) overrides it, then an env
 * fallback core's own engine of that name had (`ORACLE_TURBOVEC_URL`, `TURBOVEC_URL`), then the entry's. Every request carries
 * `x-arra-collection` and `x-arra-engine-config` (src/vector/engine-headers.ts): one engine process serves many collections.
 * Failures warn and never throw: a broken engine must not stop the server booting.
 */
import { ProxyVectorAdapter } from '../vector/adapters/proxy.ts';
import { registerVectorEngine, listVectorEngines, unregisterVectorEngine } from '../vector/engine-registry.ts';
import { requireVectorProxyContract } from '../vector/proxy-contract.ts';
import { engineRequestHeaders } from '../vector/engine-headers.ts';
import { engineEndpointFromEnv } from '../vector/engine-env.ts';
import { selfBaseUrl, type SyncOptions, type SyncResult } from './embedder-registration.ts';
import type { UnifiedVectorEngineManifest } from './vector-engine-manifest.ts';

/** A loaded plugin that declares engines (UnifiedRuntime.vectorEngines): one entry per engine. */
export interface PluginVectorEngine { plugin: string; routePrefix?: string; engine: UnifiedVectorEngineManifest }

/** Says which collection each request is about, and its settings, in headers (src/vector/engine-headers.ts, #3143). */
class PluginEngineAdapter extends ProxyVectorAdapter {
  constructor(readonly name: string, collection: string, endpoint: string, timeoutMs: number, headers: Record<string, string>) { super(collection, endpoint, timeoutMs, headers); }
}

export function syncPluginVectorEngines(items: PluginVectorEngine[], options: SyncOptions = {}): SyncResult {
  const warn = (message: string) => options.warn?.(`[unified-plugin] ${message}`);
  const result: SyncResult = { registered: [], skipped: [], removed: [] };
  const base = (options.baseUrl ?? selfBaseUrl()).replace(/\/+$/, '');
  const wanted = new Set<string>();
  try {
    for (const { plugin, routePrefix, engine } of items) {
      const endpoint = engine.endpoint ?? (routePrefix ? `${base}${routePrefix}` : undefined);
      if (!endpoint && !engineEndpointFromEnv(engine.name)) { result.skipped.push(engine.name); warn(`vector engine "${engine.name}" of plugin ${plugin} has no endpoint and the plugin has no server block: not registered`); continue; }
      try {
        registerVectorEngine({
          name: engine.name,
          plugin,
          create: ({ name, collectionName, config }) => {
            // the collection's own `proxyEndpoint`, then the env a core engine of this name always read (TurboVec), then the manifest's
            const contract = requireVectorProxyContract({ endpoint: config.proxyEndpoint || engineEndpointFromEnv(name) || endpoint, collectionName });
            return new PluginEngineAdapter(name, collectionName, contract.baseUrl, contract.timeoutMs, engineRequestHeaders(collectionName, config));
          },
        });
        wanted.add(engine.name);
        result.registered.push(engine.name);
      } catch (error) {
        result.skipped.push(engine.name);
        warn(`vector engine "${engine.name}" of plugin ${plugin} not registered: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const held of listVectorEngines()) {
      if (held.plugin && !wanted.has(held.name) && unregisterVectorEngine(held.name)) result.removed.push(held.name);
    }
  } catch (error) {
    warn(`vector engine registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return result;
}
