/**
 * Switch many plugins in one call (Nat 2026-12-09: "disable all plugin, keep brain view and planets"). Before this an
 * agent called oracle_plugin_set once per plugin, ten calls for one wish, and had to order them by hand so a plugin
 * that others depend on went off last. Each plugin still goes through setPlugin, so every rule of a single switch holds:
 * a required plugin is never turned off (it is listed under skipped, not refused), and a plugin others still need is
 * refused unless force. Refused ones are tried once more after the rest, which turns "off in the wrong order" into
 * "off" when their dependents were in the same request.
 */
import { readCatalog, setPlugin } from './catalog.ts';

export interface SwitchPluginsInput {
  enabled?: unknown;
  /** These plugins. */
  names?: unknown;
  /** Every plugin (required ones are skipped when turning off). */
  all?: unknown;
  /** With all: leave these as they are. */
  except?: unknown;
  force?: unknown;
}

export type SwitchPluginsResult =
  | { ok: true; enabled: boolean; changed: string[]; unchanged: string[]; skipped: { name: string; why: string }[]; refused: { name: string; error: string; dependents?: string[] }[]; alsoOff: string[]; alsoOn: string[]; installedChanged: boolean }
  | { ok: false; status: 400 | 404; error: string; names?: string[] };

const stringList = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every((v) => typeof v === 'string') ? value as string[] : null;

export function switchPlugins(input: SwitchPluginsInput): SwitchPluginsResult {
  if (typeof input.enabled !== 'boolean') return { ok: false, status: 400, error: 'enabled must be true or false' };
  const enabled = input.enabled;
  const all = input.all === true;
  const names = input.names === undefined ? null : stringList(input.names);
  const except = input.except === undefined ? [] : stringList(input.except);
  if (input.names !== undefined && !names) return { ok: false, status: 400, error: 'names must be a list of plugin names' };
  if (!except) return { ok: false, status: 400, error: 'except must be a list of plugin names' };
  if (all === Boolean(names?.length)) return { ok: false, status: 400, error: 'give names (a list) or all: true, not both' };

  const before = readCatalog();
  const known = new Set(before.map((p) => p.name));
  const unknown = [...(names ?? []), ...except].filter((name) => !known.has(name));
  if (unknown.length) return { ok: false, status: 404, error: `no plugin named ${unknown.join(', ')} (oracle_plugins lists them)`, names: [...known] };

  const skip = new Set(except);
  const targets = (all ? before.map((p) => p.name) : [...new Set(names)]).filter((name) => !skip.has(name));
  const skipped: { name: string; why: string }[] = [];
  const unchanged: string[] = [];
  let todo: string[] = [];
  for (const name of targets) {
    const plugin = before.find((p) => p.name === name)!;
    if (!enabled && plugin.required) skipped.push({ name, why: 'required: cannot be turned off' });
    else if (plugin.enabled === enabled) unchanged.push(name);
    else todo.push(name);
  }

  const changed: string[] = [];
  let refused: { name: string; error: string; dependents?: string[] }[] = [];
  for (let pass = 0; pass < 2 && todo.length; pass += 1) {
    refused = [];
    for (const name of todo) {
      const result = setPlugin(name, { enabled, force: input.force });
      if (result.ok) changed.push(name);
      else refused.push({ name, error: result.error, ...(result.dependents ? { dependents: result.dependents } : {}) });
    }
    todo = refused.map((r) => r.name);
  }

  const after = readCatalog();
  const was = new Map(before.map((p) => [p.name, p.enabled]));
  const asked = new Set(changed);
  return {
    ok: true,
    enabled,
    changed,
    unchanged,
    skipped,
    refused,
    alsoOff: after.filter((p) => !asked.has(p.name) && was.get(p.name) === true && !p.enabled).map((p) => p.name),
    alsoOn: after.filter((p) => !asked.has(p.name) && was.get(p.name) === false && p.enabled).map((p) => p.name),
    installedChanged: after.some((p) => p.source !== 'builtin' && was.get(p.name) !== p.enabled),
  };
}
