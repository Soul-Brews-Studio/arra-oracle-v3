import { loadToolGroupConfig, type ToolGroupConfig } from '../config/tool-groups.ts';
import { mcpToolByName } from '../tools/mcp-manifest.ts';
import { remoteableMcpRestMap } from '../tools/mcp-rest-map.ts';

const REMOTEABLE_TOOL_NAMES = new Set(remoteableMcpRestMap.map((entry) => entry.name));
export const remoteableMcpToolNames = [...REMOTEABLE_TOOL_NAMES];

export function remoteHttpToolGroups(base: ToolGroupConfig = loadToolGroupConfig()): ToolGroupConfig {
  return {
    ...base,
    // The remote allowlist covers core tools only: a name that is not a core tool (a plugin's) stays whitelisted (#3157).
    enabled_tools: base.enabled_tools?.filter((name) => REMOTEABLE_TOOL_NAMES.has(name) || !mcpToolByName.has(name)),
  };
}
