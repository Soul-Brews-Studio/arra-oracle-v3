/**
 * Plugins that serve the embedder contract register themselves as embedding services (#3125).
 *
 * A plugin whose plugin.json has both `server` and `embedder` is registered as `embed:<plugin>`, with the plugin
 * server's route prefix on this server as the endpoint (`http://127.0.0.1:<port>/api/plugins/<plugin>/server`:
 * stable across restarts, and the proxy starts the plugin server on first use). A plugin that is no longer loaded
 * (uninstalled, disabled, or its embedder block removed) is unregistered on the next sync.
 *
 * Rules:
 * - Ground truth is the `embedders` block of vector-server.json (embedder-registry.ts). Nothing is written when
 *   there is nothing to change, so a server with no embedder plugin never touches the file.
 * - An entry is the plugin's own only when its name is `embed:<plugin>` AND its `plugin` field is that plugin. A
 *   service the user registered under the same name is never overwritten or removed: skip and warn.
 * - A user's `enabled: false` and `model` on the plugin's own entry survive a re-sync.
 * - Failures warn and never throw: a broken registry must not stop the server booting.
 */
import { PORT } from '../config.ts';
import { resolveServerHostname } from '../server-host.ts';
import { getEmbedder, listEmbedders, registerEmbedder, unregisterEmbedder } from '../vector/embedder-registry.ts';
import type { UnifiedEmbedderManifest } from './embedder-manifest.ts';

/** A loaded plugin that serves the contract (UnifiedRuntime.embedders). */
export interface PluginEmbedder { plugin: string; routePrefix: string; embedder: UnifiedEmbedderManifest }

export interface SyncResult { registered: string[]; skipped: string[]; removed: string[] }
export interface SyncOptions { warn?: (message: string) => void; /** This server's base URL; default: its own host and port. */ baseUrl?: string }

export const embedderServiceName = (plugin: string): string => `embed:${plugin}`;

/** This server, as a plugin server proxy is reached from inside: loopback unless bound to a specific address. */
export function selfBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const host = resolveServerHostname(env);
  const reachable = host === '0.0.0.0' || host === '::' || host === '[::]' ? '127.0.0.1' : host;
  return `http://${reachable.includes(':') && !reachable.startsWith('[') ? `[${reachable}]` : reachable}:${PORT}`;
}

/** Make the registry match the plugins that are loaded now. Returns what changed. */
export function syncPluginEmbedders(plugins: PluginEmbedder[], options: SyncOptions = {}): SyncResult {
  const warn = (message: string) => options.warn?.(`[unified-plugin] ${message}`);
  const result: SyncResult = { registered: [], skipped: [], removed: [] };
  const base = (options.baseUrl ?? selfBaseUrl()).replace(/\/+$/, '');
  const wanted = new Set<string>();
  try {
    for (const item of plugins) {
      const name = embedderServiceName(item.plugin);
      const existing = getEmbedder(name);
      if (existing && existing.plugin !== item.plugin) {
        result.skipped.push(name);
        warn(`embedder service "${name}" is already registered by a user: not overwritten (plugin ${item.plugin} serves the embedder contract; register it under another name or remove the service)`);
        continue;
      }
      wanted.add(item.plugin);
      const endpoint = `${base}${item.routePrefix}`;
      const model = existing?.model ?? (item.embedder.models.length === 1 ? item.embedder.models[0].name : undefined);
      if (existing && existing.endpoint === endpoint && existing.model === model) continue;
      registerEmbedder({ name, endpoint, plugin: item.plugin, ...(model && { model }), enabled: existing?.enabled ?? true });
      result.registered.push(name);
    }
    for (const entry of listEmbedders()) {
      if (!entry.plugin || entry.name !== embedderServiceName(entry.plugin) || wanted.has(entry.plugin)) continue;
      if (unregisterEmbedder(entry.name)) result.removed.push(entry.name);
    }
  } catch (error) {
    warn(`embedder registration failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return result;
}
