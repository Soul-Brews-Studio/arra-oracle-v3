/**
 * Which types a GET /api/list answers. `type=feed` is "the types the Feed's All tab shows": every type except those whose
 * content-type file says `"feed": {"all": false}`. `exclude_type=a,b` drops named types from any list. Both end as one
 * `d.type NOT IN (...)` clause that the tenant, space and all-spaces lists share.
 */
import { loadRegistry } from '@/content-types/registry.ts';

export const FEED_TYPE = 'feed';

/** Keys of the types kept out of the Feed's All tab. */
export function feedHiddenTypes(): string[] {
  return loadRegistry().types.filter((t) => !t.feed.all).map((t) => t.key);
}

export function resolveListTypes(type: string, excludeParam?: string): { type: string; exclude: string[] } {
  const exclude = (excludeParam ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (type !== FEED_TYPE) return { type, exclude };
  return { type: 'all', exclude: [...new Set([...exclude, ...feedHiddenTypes()])] };
}

export function excludeClause(exclude: string[]): { sql: string; params: string[] } {
  return exclude.length
    ? { sql: `d.type NOT IN (${exclude.map(() => '?').join(',')})`, params: exclude }
    : { sql: '', params: [] };
}
