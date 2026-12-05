import { isRecord } from '../status/envelope';

/** Shape of GET /api/v1/settings/tools — see src/routes/settings/tools.ts (serializeToolConfig). */
export interface ToolEntry { name: string; enabled: boolean }
export interface ToolGroupEntry { group: string; tools: ToolEntry[] }
export interface ToolConfig {
  groups: ToolGroupEntry[];
  enabled_tools: string[];
  disabled_tools: string[];
  /** No group — on by default, still disableable. ALWAYS_ON_TOOLS in tool-groups-core.ts. */
  always_on_tools: string[];
  /** The file a PUT will write. First-match-wins, so this may not be the global one. */
  config_path: string;
  config_exists: boolean;
  /** ORACLE_ENABLED_TOOLS / ORACLE_DISABLED_TOOLS in effect — env beats the file. */
  env_override: boolean;
}

export const TOOLS_ENDPOINT = '/api/v1/settings/tools';

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function asGroups(value: unknown): ToolGroupEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!isRecord(raw) || typeof raw.group !== 'string') return [];
    const tools = Array.isArray(raw.tools)
      ? raw.tools.flatMap((t) => (isRecord(t) && typeof t.name === 'string' ? [{ name: t.name, enabled: t.enabled === true }] : []))
      : [];
    return [{ group: raw.group, tools }];
  });
}

/** Parse defensively rather than casting: a shape change must surface here, not as `undefined` at render. */
export function parseToolConfig(body: unknown): ToolConfig {
  if (!isRecord(body)) throw new Error(`${TOOLS_ENDPOINT} returned a non-object payload`);
  const groups = asGroups(body.groups);
  if (groups.length === 0) throw new Error(`${TOOLS_ENDPOINT} returned no tool groups`);
  return {
    groups,
    enabled_tools: asStringList(body.enabled_tools),
    disabled_tools: asStringList(body.disabled_tools),
    always_on_tools: asStringList(body.always_on_tools),
    config_path: typeof body.config_path === 'string' ? body.config_path : '',
    config_exists: body.config_exists === true,
    env_override: body.env_override === true,
  };
}

/** Flip one tool and return the allow-list to submit (PUT takes the full list). */
export function toggleTool(config: ToolConfig, name: string): string[] {
  const enabled = new Set(config.enabled_tools);
  if (enabled.has(name)) enabled.delete(name);
  else enabled.add(name);
  return [...enabled];
}

/** Flip a whole group at once — off if any member is on, otherwise on. */
export function toggleGroup(config: ToolConfig, group: string): string[] {
  const entry = config.groups.find((g) => g.group === group);
  if (!entry) return config.enabled_tools;
  const enabled = new Set(config.enabled_tools);
  const anyOn = entry.tools.some((t) => enabled.has(t.name));
  for (const tool of entry.tools) {
    if (anyOn) enabled.delete(tool.name);
    else enabled.add(tool.name);
  }
  return [...enabled];
}

export type GroupState = 'all' | 'some' | 'none';

export function groupState(config: ToolConfig, group: string): GroupState {
  const entry = config.groups.find((g) => g.group === group);
  if (!entry || entry.tools.length === 0) return 'none';
  const on = entry.tools.filter((t) => config.enabled_tools.includes(t.name)).length;
  if (on === 0) return 'none';
  return on === entry.tools.length ? 'all' : 'some';
}

export function servedSummary(config: ToolConfig): string {
  const total = config.enabled_tools.length + config.disabled_tools.length;
  return `${config.enabled_tools.length} of ${total} tools served`;
}
