/**
 * The live catalog: built-in plugins + the installed ones + what was chosen, resolved (./resolve.ts). Read by
 * GET /api/plugins/catalog, GET /api/menu/nav, the MCP tools oracle_plugins / oracle_plugin_set, and at start by the
 * extension registry and the unified loader (so a plugin that is off does not start its routes, jobs or MCP tools).
 */
import { PluginConfigValidationError, validatePluginConfig, type JsonSchema } from '../plugins/config-schema.ts';
import { BUILTIN_PLUGINS } from './builtin.ts';
import { needText } from '../plugins/dependency-spec.ts';
import { neededBy } from './dependents.ts';
import { installedPlugins } from './installed.ts';
import { resolveCatalog } from './resolve.ts';
import { forgetPluginChoice, savePluginChoice, savedChoices, savedSwitch } from './state.ts';
import type { CatalogPlugin, PluginStateMap } from './types.ts';

type ExtensionStateLike = { name: string; state: 'on' | 'off' | 'failed'; why?: string };
let extensionStates: () => ExtensionStateLike[] = () => [];

/** Set at server start: the extension registry's states, so an extension that is off by env shows on its plugin. */
export function configureCatalog(options: { extensionStates?: () => ExtensionStateLike[] }): void {
  if (options.extensionStates) extensionStates = options.extensionStates;
}

/** The reason the registry gives an extension this switch turned off. */
export const SWITCH_REASON = 'plugin ';

function extensionOff(states: ExtensionStateLike[], ext: string): string | undefined {
  const s = states.find((e) => e.name === ext);
  if (!s || s.state === 'on' || s.why?.startsWith(SWITCH_REASON)) return undefined;
  return `extension ${ext} is ${s.state}: ${s.why ?? 'no reason given'}`;
}

/** What was chosen; when that cannot be read, everything that can be off is off, as savedSwitch says it to the loader. */
function choicesFor(installed: ReturnType<typeof installedPlugins>): PluginStateMap {
  const others = () => [...BUILTIN_PLUGINS.filter((plugin) => !plugin.required), ...installed.map((plugin) => plugin.def)];
  return savedChoices() ?? Object.fromEntries(others().map(({ name }) => [name, { enabled: false }]));
}

/** The catalog as it would be with these choices saved. */
export function catalogFor(saved: PluginStateMap, installed = installedPlugins()): CatalogPlugin[] {
  const states = extensionStates();
  return resolveCatalog({ builtin: BUILTIN_PLUGINS, installed, saved, extensionOff: (ext) => extensionOff(states, ext) });
}

export function readCatalog(): CatalogPlugin[] {
  const states = extensionStates(), installed = installedPlugins();
  const list = catalogFor(choicesFor(installed), installed);
  for (const plugin of list) {
    const owned = (plugin.extensions ?? []).flatMap((ext) => states.filter((s) => s.name === ext));
    if (!owned.length) continue;
    const running = owned.every((s) => s.state === 'on');
    if (plugin.enabled && !running && owned.some((s) => s.why?.startsWith(SWITCH_REASON))) plugin.pending = 'its server part starts at the next restart';
    if (!plugin.enabled && running) plugin.pending = 'its server part stops at the next restart';
  }
  return list;
}

/** For the extension registry at start: why an extension is off because its plugin is, or undefined. */
export function extensionSwitch(): (extension: string) => string | undefined {
  const installed = installedPlugins();
  const catalog = resolveCatalog({ builtin: BUILTIN_PLUGINS, installed, saved: choicesFor(installed) });
  return (extension) => {
    const owner = catalog.find((plugin) => plugin.extensions?.includes(extension));
    return owner && !owner.enabled ? `${SWITCH_REASON}${owner.name} is off (${owner.why})` : undefined;
  };
}

/** For the unified loader: is this installed plugin on? The choice saved here, else its plugin.json. */
export function pluginSwitch(name: string, manifestEnabled: boolean): boolean {
  if (BUILTIN_PLUGINS.some((plugin) => plugin.name === name && plugin.required)) return true;
  return savedSwitch(name, manifestEnabled);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function checkConfig(plugin: CatalogPlugin, raw: unknown): { config: Record<string, unknown> } | { error: string } {
  if (!isRecord(raw)) return { error: 'config must be an object of setting: value (null = back to the default)' };
  const fields = plugin.config;
  const schema: JsonSchema = {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, { type: field.type, ...(field.enum ? { enum: field.enum } : {}) }])),
  };
  const issues: string[] = [];
  try {
    validatePluginConfig(Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== null)), schema, plugin.name);
  } catch (error) {
    if (!(error instanceof PluginConfigValidationError)) throw error;
    issues.push(...error.issues);
  }
  for (const [key, value] of Object.entries(raw)) {
    const field = fields[key];
    if (value === null && !field) issues.push(`$.${key} is not allowed`);
    if (!field || typeof value !== 'number') continue;
    if (!Number.isFinite(value)) issues.push(`$.${key} must be a finite number`);
    if (field.minimum !== undefined && value < field.minimum) issues.push(`$.${key} must be at least ${field.minimum}`);
    if (field.maximum !== undefined && value > field.maximum) issues.push(`$.${key} must be at most ${field.maximum}`);
  }
  if (!issues.length) return { config: raw };
  const known = Object.keys(fields);
  return { error: `${issues.join('; ')} (settings of ${plugin.name}: ${known.length ? known.join(', ') : 'none'})` };
}

export type SetPluginResult =
  | { ok: true; plugin: CatalogPlugin; alsoOff: string[]; alsoOn: string[] }
  | { ok: false; status: 400 | 404 | 409; error: string; dependents?: string[] };

/** Turn a plugin on or off, change its settings, or forget both (reset). Checked first; a bad change saves nothing. */
export function setPlugin(name: string, input: { enabled?: unknown; config?: unknown; reset?: unknown; force?: unknown }): SetPluginResult {
  const before = readCatalog();
  const plugin = before.find((p) => p.name === name);
  if (!plugin) return { ok: false, status: 404, error: `no plugin named ${JSON.stringify(name)} (oracle_plugins lists them)` };
  if (input.reset === true) {
    forgetPluginChoice(name);
  } else {
    if (input.enabled !== undefined && typeof input.enabled !== 'boolean') return { ok: false, status: 400, error: 'enabled must be true or false' };
    if (input.enabled === false && plugin.required) return { ok: false, status: 400, error: `${name} is required and cannot be turned off` };
    const needed = input.enabled === false && plugin.enabled ? neededBy(name, before, 'turning it off', input.force) : null; // #3162
    if (needed) return needed;
    const checked = input.config === undefined ? undefined : checkConfig(plugin, input.config);
    if (checked && 'error' in checked) return { ok: false, status: 400, error: checked.error };
    if (input.enabled === undefined && !checked) return { ok: false, status: 400, error: 'send enabled, config, or reset: true' };
    savePluginChoice(name, { ...(typeof input.enabled === 'boolean' ? { enabled: input.enabled } : {}), ...(checked ? { config: checked.config } : {}) });
  }
  const after = readCatalog();
  const was = new Map(before.map((p) => [p.name, p.enabled]));
  return {
    ok: true,
    plugin: after.find((p) => p.name === name)!,
    alsoOff: after.filter((p) => p.name !== name && was.get(p.name) === true && !p.enabled).map((p) => p.name),
    alsoOn: after.filter((p) => p.name !== name && was.get(p.name) === false && p.enabled).map((p) => p.name),
  };
}

/** One line per plugin, for people and agents: `map3d [core] on: Every document as a point in 3D; tabs: …; settings: …`. */
export function catalogOutline(list: CatalogPlugin[]): string {
  return list.map((p) => {
    const tabs = (p.menu ?? []).map((entry) => `${entry.label} ${entry.path}`).join(', ');
    const settings = Object.entries(p.config).map(([key, field]) => `${key}=${JSON.stringify(field.value)}`).join(', ');
    const needs = (p.depends ?? []).map((dep) => needText(dep, p.dependRanges)).join(', ');
    return `${p.name} [${p.tier}] ${p.enabled ? 'on' : `off (${p.why})`}: ${p.what || '-'}${needs ? `; needs: ${needs}` : ''}${p.dependents.length ? `; needed by: ${p.dependents.join(', ')}` : ''}${tabs ? `; tabs: ${tabs}` : ''}${settings ? `; settings: ${settings}` : ''}`;
  }).join('\n');
}
