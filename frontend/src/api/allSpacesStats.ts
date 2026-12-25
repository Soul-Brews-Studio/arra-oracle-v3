import { ALL_SPACES, fetchTenantStats, getTenant, listOwnSpaces, listTenants } from '@ui-oracle/shared-ui';
import { getStats } from './oracle';
import type { Stats } from './oracle';

/** The home's totals, and how many spaces they add up (only when "Everything" is chosen). */
export interface HomeStats { stats: Stats; spaces?: number }

type Counts = Record<string, number> | undefined;

function addCounts(a: Counts, b: Counts): Record<string, number> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = (out[k] ?? 0) + (Number(v) || 0);
  return out;
}

/**
 * Every space's stats added together. Files are summed only when every part counted them: a partial sum would read as the
 * whole.
 */
export function sumStats(parts: Stats[]): Stats {
  const sum: Stats = { ...parts[0], total: 0, by_type: {} };
  for (const p of parts) {
    sum.total += Number(p.total) || 0;
    sum.by_type = addCounts(sum.by_type, p.by_type);
  }
  if (parts.every((p) => p.by_type_files)) sum.by_type_files = parts.reduce((acc, p) => addCounts(acc, p.by_type_files), {} as Record<string, number>);
  else delete sum.by_type_files;
  return sum;
}

/**
 * The totals the Advanced home shows. Under "Everything" (tenant `*`) GET /api/stats would answer for the default space
 * only (the server takes the all-spaces marker on search/list/doc reads, not here), so add up this machine's own stats
 * and each hosted organisation's, one parallel call per space, the way the Space picker counts "Everything".
 */
export async function getHomeStats(): Promise<HomeStats> {
  if (getTenant() !== ALL_SPACES) return { stats: await getStats() };
  const [own, ownSpaces, tenants] = await Promise.all([getStats(), listOwnSpaces(), listTenants().catch(() => [])]);
  const rest = await Promise.all(tenants.map((t) => fetchTenantStats(t.id)));
  const parts = [own, ...rest.filter((s): s is NonNullable<typeof s> => !!s)];
  return { stats: sumStats(parts), spaces: (ownSpaces?.length || 1) + tenants.length };
}
