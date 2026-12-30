/**
 * The plugin catalog's shapes (docs/design/everything-is-a-plugin.md). Every module of arra is a plugin: the ones in
 * the Studio build are declared in ./builtin.ts, installed ones come from a plugin.json in a plugin dir
 * (./installed.ts). Both resolve to one CatalogPlugin (./resolve.ts), which the header, the Plugins page and the MCP
 * tools oracle_plugins / oracle_plugin_set read. No server imports here, so the frontend and the pure builders can
 * use these types.
 */

/** The existing enum (docs/UNIFIED-PLUGIN.md). core: ships with arra and cannot be removed, some can be turned off.
 *  standard: ships with arra, on by default. extra: installed by the user. */
export type Tier = 'core' | 'standard' | 'extra';

/** One tab a plugin puts in the Studio header. `section` is a header section key; none means `hub`. */
export interface MenuEntry {
  section?: string;
  label: string;
  path: string;
  also?: string[];
  order?: number;
  /** Listed in the Menu editor but not in the header until someone ticks it. */
  hidden?: boolean;
}

/**
 * A page: `react` names a component in the Studio build, `mjs` a module with the { name, mount(ctx) } contract (a
 * Three.js scene unless `kind` is "dom": then a plain box, no WebGL), `bundle` a prebuilt ESM React page (option B of
 * docs/design/plugin-sdk.md) with its own `css`.
 */
export interface PluginPage {
  path: string;
  react?: string;
  mjs?: string;
  /** A prebuilt ESM bundle: default export { name, Page } or { name, mount(el, ctx) }; React and the shared UI come from the host. */
  bundle?: string;
  /** The stylesheet a bundle page ships; the Studio links it while the page is mounted. */
  css?: string;
  /** An `mjs` page that only draws into a DOM box. */
  kind?: 'dom';
}

/** One setting, drawn as a form field on the plugin's page. Validated with src/plugins/config-schema.ts. */
export interface ConfigField {
  type: 'number' | 'string' | 'boolean';
  default?: unknown;
  description?: string;
  minimum?: number;
  maximum?: number;
  enum?: unknown[];
}

/** What a plugin declares, built-in or installed. */
export interface PluginDef {
  name: string;
  what: string;
  tier: Tier;
  /** Cannot be turned off (search, knowledge, dashboard, admin, viz-data). */
  required?: boolean;
  /** An older plugin name whose saved switch (`plugin_state`) still applies here until this plugin has a choice of its own (a split: knowledge -> tiers, traces, knowledge-feed). */
  legacy?: string;
  depends?: string[];
  /** The version ranges written for some of `depends` (plugin.json `{ "name": ">=26.12.8" }`); a name without one takes any version. */
  dependRanges?: Record<string, string>;
  /** Server extensions (src/extensions) that belong to it: off with it, from the next start. */
  extensions?: string[];
  api?: string[];
  pages?: PluginPage[];
  menu?: MenuEntry[];
  config?: Record<string, ConfigField>;
  /** Points a child plugin may fill (views: nodeColor; time-travel and brain-view add their own). */
  hooks?: string[];
  /** The base plugin this one changes: it inherits the base's pages, menu and config and writes only what differs. */
  extends?: string;
  /** More module files of an installed plugin that its pages import (`import "./brain-time.mjs"`), served like them. */
  ui?: string[];
  /** What it offers (embedder, page, mcp, api, cli, server, menu, ...): the manifest's `provides`, else derived from what it declares. */
  provides?: string[];
  /** Its translation catalogs, `{ en: 'locales/en.json', th: ... }` (plugin.json `i18n`, #3161): files in its own folder, served by GET /api/plugins/:name/i18n/:locale. */
  i18n?: Record<string, string>;
}

/** Where a plugin came from. `builtin+installed`: a built-in whose server half is a plugin.json (oracle-dig). */
export type PluginSource = 'builtin' | 'installed' | 'builtin+installed';

/** scene: a Three.js scene (PluginScene). dom: a module that draws into a plain box. react: a prebuilt bundle. */
export type PageKind = 'scene' | 'dom' | 'react';

/** What one plugin's .mjs page loads: the base module first, then each child's wrapper, in order. */
export interface PageChain {
  path: string;
  kind: PageKind;
  /** A bundle page's stylesheet (url), linked while the page is mounted. */
  css?: string;
  modules: Array<{ plugin: string; url: string }>;
}

export interface CatalogPlugin extends Omit<PluginDef, 'config' | 'provides' | 'i18n'> {
  provides: string[];
  /** The languages its catalogs cover (`['en', 'th']`); the files are fetched per language, never listed here. */
  i18n?: string[];
  source: PluginSource;
  version?: string;
  enabled: boolean;
  /** Why it is off, or why it cannot be turned off. */
  why?: string;
  /** Server surfaces of an installed plugin (mcpTools, apiRoutes, cliSubcommands, ...). */
  surfaces: string[];
  /** The settings, with each field's current value. */
  config: Record<string, ConfigField & { value: unknown }>;
  /** The plugins that extend this one and are on. */
  children: string[];
  /** Every plugin that lists this one in its `depends`, on or off (on ones first needs `force` to switch this one off: src/catalog/dependents.ts). */
  dependents: string[];
  pageChains: PageChain[];
  /** Turning it on or off changes server routes or jobs, which happens at the next start. */
  restartToApply: boolean;
  /** Set while the switch and the running server disagree: what the next restart will do. */
  pending?: string;
  /** An installed plugin's folder may serve UI modules at /api/plugins/:name/ui/:file. */
  uiFiles: boolean;
}

/** What is saved per plugin (settings row `plugin_state`). */
export interface PluginSaved {
  enabled?: boolean;
  config?: Record<string, unknown>;
}
export type PluginStateMap = Record<string, PluginSaved>;
