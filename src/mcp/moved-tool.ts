/**
 * What a call answers when the tool moved out of core into a plugin (src/catalog/moved.ts) and this server does not
 * serve it (#3157). It used to say "not installed" whatever the reason. It now says where the plugin stands:
 * - no folder for it: not installed, and how to install it (the sentence from before);
 * - a folder that is switched off: switched off, and how to switch it on;
 * - a folder that is switched on: installed and on, and why the tool is still not served, in the runtime's own words
 *   when it has them (a degraded plugin).
 * stdio and Streamable HTTP /mcp are the same OracleMCPServer, so both answer through this file: `movedToolAnswer` for a
 * tool the server does not have, `movedToolOffRemote` for one the plugin keeps off /mcp (./remote-policy.ts).
 *
 * The state is read where it is known, and never from a database of its own (the stdio process may not open one):
 * the runtime knows the plugins it loaded and why one is degraded; the catalog's scan (src/catalog/installed.ts, which
 * keeps the plugins that are off) reads the folders that runtime was loaded from; the loader's own switch says whether
 * a folder is on (the catalog's choice on the server, plugin.json `enabled` in a process that never wired it).
 */
import { scanPluginDirs } from '../catalog/installed.ts';
import { movedTool, movedToolMessage, type MovedPluginState } from '../catalog/moved.ts';
import { unifiedPluginOn } from '../plugins/unified-discovery.ts';
import type { UnifiedRuntime } from '../plugins/unified-loader.ts';

type RuntimeView = Pick<UnifiedRuntime, 'pluginStatuses' | 'dirs'>;

function pluginState(plugin: string, runtime: RuntimeView): MovedPluginState {
  const loaded = runtime.pluginStatuses().find((status) => status.name === plugin);
  if (loaded?.status === 'degraded') return { is: 'on', but: `is degraded, so the tool is not served: ${loaded.error ?? 'no reason given'}` };
  if (loaded) return { is: 'on', but: 'does not serve the tool: its plugin.json does not list it, or turns it off' };
  const folder = scanPluginDirs(runtime.dirs ?? []).find((found) => found.def.name === plugin);
  if (!folder) return { is: 'absent' };
  if (!unifiedPluginOn(plugin, folder.manifestEnabled)) return { is: 'off' };
  return { is: 'on', but: 'is not loaded by this server yet: restart the server, or look in its log for why the plugin was skipped' };
}

/** The error text for a call to `tool` that this server does not have, or null when nobody moved it (an unknown tool). */
export function movedToolAnswer(tool: string, runtime: RuntimeView): string | null {
  const moved = movedTool(tool);
  return moved && movedToolMessage(moved, tool, pluginState(moved.plugin, runtime));
}

/** The same sentence for a moved tool the plugin does serve, but not over remote MCP. Null when nobody moved it. */
export function movedToolOffRemote(tool: string): string | null {
  const moved = movedTool(tool);
  return moved && movedToolMessage(moved, tool, { is: 'on', but: 'keeps the tool off remote MCP (remote: false in its plugin.json): call it over stdio MCP' });
}
