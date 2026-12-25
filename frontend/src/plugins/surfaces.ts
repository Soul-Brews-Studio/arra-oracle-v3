/**
 * What a plugin adds to the server, from GET /api/plugins (the loaded registry): its MCP tools and API routes. The
 * catalog route (/api/plugins/catalog) knows tiers and settings but not these, so the Studio joins the two by name.
 */
import { API_BASE } from '../api/oracle';
import type { CatalogPlugin } from './catalog';

type Surfaces = Pick<CatalogPlugin, 'mcpTools' | 'apiRoutes'>;

/** Plugin name to its tools and routes; empty when the server is old or unreachable (the pages then show none). */
export async function fetchPluginSurfaces(): Promise<Map<string, Surfaces>> {
  const out = new Map<string, Surfaces>();
  try {
    const res = await fetch(`${API_BASE}/plugins`);
    if (!res.ok) return out;
    const json = await res.json();
    if (!Array.isArray(json?.plugins)) return out;
    for (const row of json.plugins) {
      if (typeof row?.name !== 'string') continue;
      out.set(row.name, {
        ...(Array.isArray(row.mcpTools) ? { mcpTools: row.mcpTools.filter((t: unknown) => typeof (t as { name?: unknown })?.name === 'string') } : {}),
        ...(Array.isArray(row.apiRoutes) ? { apiRoutes: row.apiRoutes.filter((r: unknown) => typeof (r as { path?: unknown })?.path === 'string') } : {}),
      });
    }
  } catch {
    // keep the catalog without them
  }
  return out;
}
