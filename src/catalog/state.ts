/**
 * What was chosen per plugin: on or off, and its settings. One settings row (`plugin_state`), read on every request,
 * so a change made through the MCP tools, from another process on the same database, shows on the next page load.
 * It is the one switch for every plugin, built-in or installed; a plugin.json `enabled: false` is only the default
 * until someone chooses (the older /api/plugins/:name/toggle and /state routes write plugin.json, and clear the choice
 * here so the file decides again).
 */
import { getSetting, setSetting } from '../db/index.ts';
import type { PluginSaved, PluginStateMap } from './types.ts';

export const PLUGIN_STATE_SETTING = 'plugin_state';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function readPluginState(): PluginStateMap {
  let parsed: unknown;
  try { parsed = JSON.parse(getSetting(PLUGIN_STATE_SETTING) ?? '{}'); } catch { return {}; }
  if (!isRecord(parsed)) return {};
  const out: PluginStateMap = {};
  for (const [name, raw] of Object.entries(parsed)) {
    if (!isRecord(raw)) continue;
    const saved: PluginSaved = {};
    if (typeof raw.enabled === 'boolean') saved.enabled = raw.enabled;
    if (isRecord(raw.config)) saved.config = raw.config;
    out[name] = saved;
  }
  return out;
}

function write(map: PluginStateMap): void {
  const kept = Object.fromEntries(Object.entries(map).filter(([, saved]) => saved.enabled !== undefined || (saved.config && Object.keys(saved.config).length)));
  setSetting(PLUGIN_STATE_SETTING, Object.keys(kept).length ? JSON.stringify(kept) : null);
}

/** Change one plugin: `enabled` sets the switch; each `config` key sets a value, and null takes it back to the default. */
export function savePluginChoice(name: string, change: { enabled?: boolean; config?: Record<string, unknown> }): void {
  const map = readPluginState();
  const saved: PluginSaved = { ...(map[name] ?? {}) };
  if (change.enabled !== undefined) saved.enabled = change.enabled;
  if (change.config) {
    const config = { ...(saved.config ?? {}) };
    for (const [key, value] of Object.entries(change.config)) {
      if (value === null) delete config[key];
      else config[key] = value;
    }
    saved.config = config;
  }
  map[name] = saved;
  write(map);
}

/** Forget what was chosen for one plugin (all of it, or only the switch): its defaults apply again. */
export function forgetPluginChoice(name: string, only?: 'enabled'): void {
  const map = readPluginState();
  if (!map[name]) return;
  if (only === 'enabled') delete map[name].enabled;
  else delete map[name];
  write(map);
}
