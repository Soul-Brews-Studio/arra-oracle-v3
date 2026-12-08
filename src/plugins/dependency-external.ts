/**
 * Plugins a loaded plugin may depend on that are not in the loaded set (#3162): the core built-in plugins of the
 * Studio build (`viz-data`, `knowledge`, ... src/catalog/builtin.ts), which are present at arra's own version, and
 * installed plugins that are switched off. The server wires the live catalog in at start (src/catalog/boot.ts); without
 * it (tests, createApp) every built-in counts as present and nothing else is known.
 */
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { CORE_VERSION } from './core-version.ts';

export interface ExternalPlugin {
  version: string;
  enabled: boolean;
  /** Why it is off, when it is. */
  why?: string;
}
export type ExternalLookup = (name: string) => ExternalPlugin | undefined;

let view: (() => ExternalLookup) | null = null;
/** Set at server start (src/catalog/boot.ts): called once each time dependencies are resolved, so the catalog is read once, not per name. */
export function setUnifiedDependencyView(next: typeof view): void { view = next; }

export function builtinLookup(): ExternalLookup {
  const names = new Set(BUILTIN_PLUGINS.map((plugin) => plugin.name));
  return (name) => (names.has(name) ? { version: CORE_VERSION, enabled: true } : undefined);
}

export const currentExternalLookup = (): ExternalLookup => (view ? view() : builtinLookup());
