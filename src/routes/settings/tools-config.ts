/** Shared by tools-get.ts and tools-update.ts (GET/PUT /api/settings/tools). */
import fs from 'fs';
import { t } from 'elysia';
import { REPO_ROOT } from '../../config.ts';
import {
  ALL_TOOL_NAMES,
  ALWAYS_ON_TOOLS,
  TOOL_GROUPS,
  envToolList,
  getEnabledToolNames,
  loadToolGroupConfig,
  resolveToolConfigSource,
  type ToolGroupName,
} from '../../config/tool-groups.ts';

/** Ordered projection of the shared config vocabulary — the same set the loader governs. */
export const ALL_TOOL_LIST = [...ALL_TOOL_NAMES];

export const UpdateToolsBody = t.Object({
  enabled_tools: t.Array(t.String()),
});

export function repoRoot(): string {
  return process.env.ORACLE_REPO_ROOT || REPO_ROOT;
}

export function readExistingConfig(filePath: string): Record<string, unknown> {
  try {
    if (!fs.existsSync(filePath)) return {};
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function serializeToolConfig() {
  const source = resolveToolConfigSource(repoRoot());
  const config = loadToolGroupConfig(repoRoot());
  const enabled = new Set(getEnabledToolNames(config));
  return {
    groups: Object.entries(TOOL_GROUPS).map(([group, tools]) => ({
      group: group as ToolGroupName,
      tools: tools.map((name) => ({ name, enabled: enabled.has(name) })),
    })),
    enabled_tools: ALL_TOOL_LIST.filter((name) => enabled.has(name)),
    disabled_tools: ALL_TOOL_LIST.filter((name) => !enabled.has(name)),
    // Tools with no group: deliberately on by default, still disableable. See
    // ALWAYS_ON_TOOLS in src/config/tool-groups-core.ts.
    always_on_tools: [...ALWAYS_ON_TOOLS],
    // The file a PUT will write. First-match-wins: a repo-root arra.config.json
    // shadows the global one, so surface which file is actually in play.
    config_path: source.path,
    config_exists: source.found,
    // True when ORACLE_ENABLED_TOOLS / ORACLE_DISABLED_TOOLS are in effect. Env
    // beats the file, so a PUT will not visibly change the surface while set.
    env_override: Boolean(envToolList('ORACLE_ENABLED_TOOLS') || envToolList('ORACLE_DISABLED_TOOLS')),
  };
}
