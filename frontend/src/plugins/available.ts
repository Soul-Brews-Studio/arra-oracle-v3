/**
 * Plugins that exist in the static indexes (ORACLE_PLUGIN_INDEX or plugin-indexes.json) but are not installed: GET /api/plugins/available
 * (src/catalog/available.ts on the server). The Plugins page's Available tab lists them; Install calls the same
 * POST /api/plugins/install the MCP tool does, so the plugin lands off until someone turns it on.
 */
import { useCallback, useEffect, useState } from 'react';
import { loadSections } from '@ui-oracle/shared-ui';
import { API_BASE } from '../api/oracle';
import { loadCatalog } from './catalog';

export interface AvailablePlugin {
  name: string;
  repo: string;
  provides: string[];
  description: string;
  minArra?: string;
  /** The plugins it needs, as the index wrote them (optional there), and the version ranges written for some (#3162). */
  depends?: string[];
  dependRanges?: Record<string, string>;
  installed: false;
  /** owner/repo: what the install route takes. */
  source: string;
  /** The name of the index that listed it. */
  index: string;
}
/** One index in the answer. `count` is what it listed, before installed plugins are hidden; `source` is where it is configured. */
export interface AvailableIndex {
  name: string;
  url: string;
  source: 'env' | 'file' | 'default';
  from: 'network' | 'cache' | 'stale' | 'none';
  fetchedAt?: string;
  count: number;
  private: boolean;
}
export interface AvailableAnswer {
  plugins: AvailablePlugin[];
  /** Distinct plugins the indexes listed, installed ones included. */
  listed?: number;
  warnings: string[];
  indexes?: AvailableIndex[];
}

/** Every value some plugin provides, sorted. Feeds the filter row. */
export const providesValues = (items: Array<{ provides?: string[] }>): string[] =>
  [...new Set(items.flatMap((item) => item.provides ?? []))].sort((a, b) => a.localeCompare(b));

/** The items that provide `wanted` (all of them when nothing is picked). */
export const withProvides = <T extends { provides?: string[] }>(items: T[], wanted: string | null): T[] =>
  wanted ? items.filter((item) => item.provides?.includes(wanted)) : items;

/** Why the list is empty: everything is installed, the index is empty, or it could not be fetched. */
export function emptyMessage(answer: AvailableAnswer): string {
  if (answer.plugins.length) return 'No available plugin provides that.';
  const indexes = answer.indexes;
  if (!indexes) return `The index could not be fetched: ${answer.warnings[0] ?? 'no reason given'}`;
  if (!indexes.length) return 'No plugin index is set up. Add one above.';
  const listed = answer.listed ?? 0;
  if (listed > 0) return `All ${listed} plugin${listed === 1 ? '' : 's'} in the ${indexes.length > 1 ? 'indexes' : 'index'} ${listed === 1 ? 'is' : 'are'} already installed.`;
  if (indexes.some((index) => index.from === 'none')) return `The ${indexes.length > 1 ? 'indexes' : 'index'} could not be fetched: ${answer.warnings[0] ?? 'no reason given'}`;
  return `The ${indexes.length > 1 ? 'indexes are' : 'index is'} empty.`;
}

async function fetchAvailable(): Promise<AvailableAnswer> {
  try {
    const res = await fetch(`${API_BASE}/plugins/available`);
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.plugins)) return { plugins: [], warnings: [`the server answered ${res.status} for the plugin index`] };
    return { plugins: json.plugins, warnings: Array.isArray(json.warnings) ? json.warnings : [], listed: json.listed, indexes: Array.isArray(json.indexes) ? json.indexes : undefined };
  } catch {
    return { plugins: [], warnings: ['the server could not be reached'] };
  }
}

/** The index's not-yet-installed plugins; loads when `active` (the tab is open) and again on reload(). */
export function useAvailable(active: boolean): { answer: AvailableAnswer | null; reload: () => Promise<void> } {
  const [answer, setAnswer] = useState<AvailableAnswer | null>(null);
  const reload = useCallback(async () => { setAnswer(await fetchAvailable()); }, []);
  useEffect(() => { if (active) void reload(); }, [active, reload]);
  return { answer, reload };
}

/**
 * What the install answered (src/routes/plugins/install.ts). `added`: the dependencies it installed first, in order.
 * `off`: dependencies that were already there but are off; `warning` is the server's sentence about them.
 */
export interface InstallAnswer { name: string; enabled: boolean; added: Array<{ name: string; version?: string }>; off: string[]; warning?: string }

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isNamed = (item: unknown): item is { name: string; version?: unknown } =>
  typeof item === 'object' && item !== null && typeof (item as { name?: unknown }).name === 'string';

/** POST /api/plugins/install { source }, then refresh the catalog and the header. The plugin and what it brought start off. */
export async function installAvailable(source: string): Promise<InstallAnswer> {
  const res = await fetch(`${API_BASE}/plugins/install`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error ?? `install ${source}: ${res.status}`);
  await Promise.all([loadCatalog(true), loadSections(true)]);
  const added = list(json.added).filter(isNamed).map((item) => ({ name: item.name, ...(typeof item.version === 'string' ? { version: item.version } : {}) }));
  const off = list(json.off).filter((name): name is string => typeof name === 'string');
  return { name: json.name, enabled: json.enabled === true, added, off, ...(typeof json.warning === 'string' && json.warning ? { warning: json.warning } : {}) };
}
