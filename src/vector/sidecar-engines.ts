/**
 * The vector sidecar (src/vector-server.ts) is its own process, so the engine registry (engine-registry.ts) starts empty there.
 * This fills it the way the main server and the stdio MCP process do (src/server.ts, src/mcp/plugin-runtime.ts): load the
 * installed plugins and register their `vectorEngines` (#3160), so a collection on a plugin engine (#3143: qdrant, chroma,
 * cloudflare, turbovec) works in the sidecar too.
 *
 * Limits, on purpose:
 * - Loaded once at boot: no watcher, so a plugin installed later needs a sidecar restart.
 * - No `init()`: `vectorEngines` is filled when the runtime is built; no plugin lifecycle, migration, server or route runs here.
 * - The Plugins-page on/off switch is not read: the manifest's own `enabled` decides.
 * - An engine with a `server` block and no `endpoint` points at the main server's plugin proxy (`ORACLE_PORT`), which must be up;
 *   for a sidecar deployment give the engine an explicit `endpoint`, or `proxyEndpoint` on the collection.
 * Failures warn and never throw: a broken plugin must not stop the sidecar booting.
 */
import { defaultUnifiedPluginDirs, loadUnifiedPlugins } from '../plugins/unified-loader.ts';
import { syncPluginVectorEngines } from '../plugins/vector-engine-registration.ts';
import type { SyncResult } from '../plugins/embedder-registration.ts';

export interface SidecarEngineOptions {
  dirs?: string[];
  warn?: (message: string) => void;
}

export async function registerSidecarVectorEngines(options: SidecarEngineOptions = {}): Promise<SyncResult> {
  const warn = options.warn ?? (() => {});
  try {
    const runtime = await loadUnifiedPlugins({ dirs: options.dirs ?? defaultUnifiedPluginDirs(), warn });
    return syncPluginVectorEngines(runtime.vectorEngines, { warn });
  } catch (error) {
    warn(`[vector-sidecar] plugin vector engines not loaded: ${error instanceof Error ? error.message : String(error)}`);
    return { registered: [], skipped: [], removed: [] };
  }
}
