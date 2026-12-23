/** Does a plugin.json bring code that runs in this server, or only pages, menu entries, texts and settings? */
import type { UnifiedPluginManifest } from '../plugins/unified-manifest.ts';

/** Every field of a manifest: true where it makes this server run code of the plugin. A new field does not compile until it is judged here. */
const RUNS: Record<keyof UnifiedPluginManifest, boolean> = {
  mcpTools: true, apiRoutes: true, api: true, proxy: true, server: true, embedder: true, lifecycle: true, db: true, exportFormats: true, cliSubcommands: true, cli: true, host: true,
  name: false, version: false, entry: false, sdk: false, tier: false, enabled: false, description: false, depends: false, provides: false, config: false, configSchema: false,
  i18n: false, menu: false, seedMenu: false,
};
const given = (value: unknown): boolean => value !== undefined && value !== null && !(Array.isArray(value) && !value.length);
export const manifestRunsCode = (raw: Record<string, unknown>): boolean => Object.entries(RUNS).some(([key, runs]) => runs && given(raw[key]));
