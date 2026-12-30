/**
 * The MCP tool names core owns. A plugin tool with one of these names is never served (core wins): the loader skips it,
 * warns, and shows the reason on that plugin's status (#3157). src/tools/mcp-manifest.ts fills this at load; it lives
 * here, a leaf, so the loader does not import the tool handlers. `tests/plugins/reserved-tools-match-core.test.ts` pins both.
 */
let reserved: ReadonlySet<string> = new Set();

export function setReservedMcpToolNames(names: Iterable<string>): void { reserved = new Set(names); }
export function reservedMcpToolNames(): ReadonlySet<string> { return reserved; }

/** The tools plugins serve, as of the last load: a tier's tool may not take one of these names (src/tiers/tools.ts). */
let served: readonly string[] = [];
export function setPluginMcpToolNames(names: readonly string[]): void { served = [...names]; }
export function pluginMcpToolNames(): readonly string[] { return served; }

export function mcpToolNameClash(plugin: string, tool: string): string {
  return `mcpTools.${tool} has the name of a core MCP tool; core wins, so ${plugin} does not serve it (rename it in plugin.json)`;
}
