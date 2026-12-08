/**
 * Plugins that exist in the static index (ORACLE_PLUGIN_INDEX) but are not installed: GET /api/plugins/available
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
  installed: false;
  /** owner/repo: what the install route takes. */
  source: string;
}
export interface AvailableAnswer {
  plugins: AvailablePlugin[];
  warnings: string[];
  index?: { url: string; from: 'network' | 'cache' | 'stale' | 'none'; fetchedAt?: string };
}

/** Every value some plugin provides, sorted. Feeds the filter row. */
export const providesValues = (items: Array<{ provides?: string[] }>): string[] =>
  [...new Set(items.flatMap((item) => item.provides ?? []))].sort((a, b) => a.localeCompare(b));

/** The items that provide `wanted` (all of them when nothing is picked). */
export const withProvides = <T extends { provides?: string[] }>(items: T[], wanted: string | null): T[] =>
  wanted ? items.filter((item) => item.provides?.includes(wanted)) : items;

async function fetchAvailable(): Promise<AvailableAnswer> {
  try {
    const res = await fetch(`${API_BASE}/plugins/available`);
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.plugins)) return { plugins: [], warnings: [`the server answered ${res.status} for the plugin index`] };
    return { plugins: json.plugins, warnings: Array.isArray(json.warnings) ? json.warnings : [], index: json.index };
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

/** POST /api/plugins/install { source }, then refresh the catalog and the header. The plugin starts off. */
export async function installAvailable(source: string): Promise<{ name: string; enabled: boolean }> {
  const res = await fetch(`${API_BASE}/plugins/install`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error ?? `install ${source}: ${res.status}`);
  await Promise.all([loadCatalog(true), loadSections(true)]);
  return { name: json.name, enabled: json.enabled === true };
}
