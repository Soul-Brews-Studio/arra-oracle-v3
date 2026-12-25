/**
 * The plugin catalog in the Studio (GET /api/plugins/catalog, src/catalog/ on the server): which plugins are on, why
 * one is off, each one's settings and page modules. One shared store, fetched once per page load and again after a
 * change, so the Plugins page, the gates on plugin pages and the Memory view switcher agree.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { loadSections } from '@ui-oracle/shared-ui';
import { API_BASE } from '../api/oracle';
import { loadPluginCatalogs } from '../i18n/plugin-catalogs';
import { fetchPluginSurfaces } from './surfaces';

export type Tier = 'core' | 'standard' | 'extra';
/** scene: Three.js scene (PluginScene). dom: a module drawing into a plain box. react: a prebuilt bundle (PluginBundle). */
export type PageKind = 'scene' | 'dom' | 'react';
export interface PageChain { path: string; kind: PageKind; css?: string; modules: Array<{ plugin: string; url: string }> }
/** A backend older than the page kinds sends none: those pages are scenes, as they always were. */
export const pageKind = (chain: PageChain): PageKind => chain.kind ?? 'scene';
export interface ConfigField { type: 'number' | 'string' | 'boolean'; default?: unknown; value: unknown; description?: string; minimum?: number; maximum?: number; enum?: unknown[] }
/** A plugin's MCP tool as GET /api/plugins sends it (src/plugins/registry.ts publicMcpToolsByPlugin). */
export interface PluginMcpTool { name: string; group?: string; description?: string; inputSchema?: unknown }
export interface PluginApiRoute { path: string; methods?: string[] }
export interface CatalogPlugin {
  name: string;
  what: string;
  tier: Tier;
  required?: boolean;
  depends?: string[];
  /** The version ranges written for some of `depends` (`{ "viz-data": ">=26.12.8" }`); a name without one takes any version. */
  dependRanges?: Record<string, string>;
  extends?: string;
  children: string[];
  /** Every plugin that lists this one in its `depends`, on or off (#3162). The ones that are on block a switch-off. */
  dependents: string[];
  extensions?: string[];
  api?: string[];
  hooks?: string[];
  /** Filled from GET /api/plugins (the catalog route does not carry them); absent from an older server. */
  mcpTools?: PluginMcpTool[];
  apiRoutes?: PluginApiRoute[];
  pages?: Array<{ path: string; react?: string; mjs?: string; bundle?: string; css?: string; kind?: 'dom' }>;
  menu?: Array<{ section?: string; label: string; path: string; order?: number; hidden?: boolean }>;
  pageChains: PageChain[];
  config: Record<string, ConfigField>;
  source: 'builtin' | 'installed' | 'builtin+installed';
  version?: string;
  enabled: boolean;
  why?: string;
  surfaces: string[];
  /** What it offers: embedder, page, mcp, api, cli, server, menu, ... */
  provides: string[];
  /** The languages its own catalogs cover (plugin.json `i18n`); merged under `<plugin>.*` (i18n/plugin-catalogs.ts). */
  i18n?: string[];
  restartToApply: boolean;
  pending?: string;
}

let current: Map<string, CatalogPlugin> | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const notify = () => { for (const listener of listeners) listener(); };

/** True when the server gave the list. */
async function readCatalog(): Promise<boolean> {
  try {
    const [res, surfaces] = await Promise.all([fetch(`${API_BASE}/plugins/catalog`), fetchPluginSurfaces()]);
    if (!res.ok) return false;
    const json = await res.json();
    if (!Array.isArray(json?.plugins)) return false;
    current = new Map((json.plugins as CatalogPlugin[]).map((plugin) => [plugin.name, { ...plugin, ...surfaces.get(plugin.name) }]));
    notify();
    void loadPluginCatalogs([...current.values()]);
    return true;
  } catch {
    return false; // server unreachable: pages stay open (the gate only closes on a known "off")
  }
}

const ASK_AGAIN_MS = 5000;
let again: ReturnType<typeof setTimeout> | undefined;
/** Ask the server once per page load unless `force`; a failed answer keeps what we had (null = not known yet), and while a page waits for the first one it is asked for again. */
export function loadCatalog(force = false): Promise<void> {
  if (inflight && !force) return inflight;
  const run: Promise<void> = readCatalog().then((answered) => {
    if (answered || inflight !== run) return;
    inflight = null;
    clearTimeout(again);
    if (!current) again = setTimeout(() => { if (listeners.size) void loadCatalog(); }, ASK_AGAIN_MS);
  });
  inflight = run;
  return run;
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => current;

/** Every plugin by name, or null until the server answered. */
export function useCatalog(): Map<string, CatalogPlugin> | null {
  useEffect(() => { void loadCatalog(); }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** One plugin, or undefined (not known yet, or no such plugin). */
export function usePlugin(name: string): CatalogPlugin | undefined {
  return useCatalog()?.get(name);
}

/** The settings as plain values, for a page module's ctx.options. */
export function pluginOptions(plugin: CatalogPlugin | undefined): Record<string, unknown> {
  return Object.fromEntries(Object.entries(plugin?.config ?? {}).map(([key, field]) => [key, field.value]));
}

/** `force`: turn it off although plugins that are on need it (the server refuses without it, see NeededError). */
export interface PluginChange { enabled?: boolean; config?: Record<string, unknown | null>; reset?: boolean; force?: boolean }
export interface PluginChanged { restart?: string; alsoOff: string[]; alsoOn: string[] }

/** The server's 409 for taking away a plugin that others need: `dependents` are the plugins that are on and list it in `depends` (src/catalog/dependents.ts). */
export class NeededError extends Error {
  readonly dependents: string[];
  constructor(message: string, dependents: string[]) {
    super(message);
    this.name = 'NeededError';
    this.dependents = dependents;
  }
}

/** POST /api/plugins/catalog/:name, then refresh the catalog and the header (its tabs follow the switch). */
export async function changePlugin(name: string, change: PluginChange): Promise<PluginChanged> {
  const res = await fetch(`${API_BASE}/plugins/catalog/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(change),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 409 && Array.isArray(json?.dependents) && json.dependents.length) throw new NeededError(json.error ?? `plugin ${name}: 409`, json.dependents.map(String));
  if (!res.ok) throw new Error(json?.error ?? `plugin ${name}: ${res.status}`);
  await Promise.all([loadCatalog(true), loadSections(true)]);
  return { restart: json.restart, alsoOff: json.alsoOff ?? [], alsoOn: json.alsoOn ?? [] };
}

/** Paper "09 /menu · Studio header as rows": the chip says which tier gave the tab. core blue, standard purple, extra green. */
export const TIER_CHIP: Record<Tier, string> = {
  core: 'border-transparent bg-[#64B5F6]/[0.12] text-[#90CAF9]',
  standard: 'border-transparent bg-[#C084FC]/[0.12] text-[#D8B4FE]',
  extra: 'border-transparent bg-[#4ADE80]/[0.12] text-[#86EFAC]',
};
