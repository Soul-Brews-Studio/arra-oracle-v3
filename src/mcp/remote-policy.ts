/**
 * What the Streamable HTTP endpoint (/mcp) serves of the tools a server has (#3157).
 * - core tools: only the remoteable ones (src/tools/mcp-rest-map.ts); the allowlist never sees a plugin tool.
 * - plugin tools: every one the live plugin runtime lists, unless the plugin wrote `remote: false` on it. A call to such
 *   a tool is an unknown tool here; one that moved out of core says where it went and that the plugin keeps it off /mcp.
 * - the plugin installer (`oracle_plugin_install`, `oracle_plugin_uninstall`, the write side of `oracle_plugin_set`, and
 *   `oracle_plugin_switch`, which only writes)
 *   runs code from the plugin index: refused here unless ARRA_MCP_ALLOW_PLUGIN_ADMIN=1. stdio is not remote and is unchanged.
 * - a plugin tool call is cut at `pluginTimeoutCapMs`, whatever its own `timeoutMs` says.
 */
import type { RuntimeMcpToolManifest } from '../tools/mcp-manifest.ts';
import { movedToolOffRemote } from './moved-tool.ts';

export const REMOTE_PLUGIN_TIMEOUT_CAP_MS = 120_000;
export const PLUGIN_ADMIN_ENV = 'ARRA_MCP_ALLOW_PLUGIN_ADMIN';
const ADMIN_ONLY = new Set(['oracle_plugin_install', 'oracle_plugin_uninstall', 'oracle_plugin_switch']);
const SET_WRITES = ['enabled', 'config', 'reset'];

export interface RemoteMcpPolicy {
  /** Core tool names served remotely. */
  coreTools: ReadonlySet<string>;
  allowPluginAdmin: boolean;
  pluginTimeoutCapMs: number;
}

export function remoteMcpPolicy(coreTools: Iterable<string>, env: Record<string, string | undefined> = process.env): RemoteMcpPolicy {
  return { coreTools: new Set(coreTools), allowPluginAdmin: env[PLUGIN_ADMIN_ENV] === '1', pluginTimeoutCapMs: REMOTE_PLUGIN_TIMEOUT_CAP_MS };
}

function isAdminCall(name: string, args: Record<string, unknown>): boolean {
  return ADMIN_ONLY.has(name) || (name === 'oracle_plugin_set' && SET_WRITES.some((key) => key in args));
}

/** Whether tools/list shows the tool. `core` = the name belongs to a core tool, not a plugin's. */
export function remoteListed(policy: RemoteMcpPolicy, tool: RuntimeMcpToolManifest, core: boolean): boolean {
  if (ADMIN_ONLY.has(tool.name) && !policy.allowPluginAdmin) return false;
  return core ? policy.coreTools.has(tool.name) : tool.remote !== false;
}

/** The error a tools/call gets, or undefined when the call may go on. */
export function remoteRefusal(policy: RemoteMcpPolicy, tool: RuntimeMcpToolManifest, core: boolean, args: Record<string, unknown>): string | undefined {
  const reachable = core ? policy.coreTools.has(tool.name) : tool.remote !== false;
  if (!reachable) return (!core && movedToolOffRemote(tool.name)) || `Error: Unknown tool: ${tool.name}`;
  if (!policy.allowPluginAdmin && isAdminCall(tool.name, args)) {
    return `Error: Tool "${tool.name}" is not served over remote MCP: it changes which plugins run on the server. Use stdio MCP or the Studio, or set ${PLUGIN_ADMIN_ENV}=1 on the server to allow it here.`;
  }
  return undefined;
}
