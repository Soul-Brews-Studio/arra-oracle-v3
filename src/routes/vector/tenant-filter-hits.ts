/**
 * Tenant filter for the vector routes that return hits or rows straight from a store (#3383): fanout and export.
 * - all-spaces: everything except private spaces (#3374).
 * - no header: the default tenant's rule (#3313): drop a hit another tenant owns; a rowless hit stays.
 * - a named tenant reading the SHARED store (fanout: the cached store is opened outside any tenant): only ids it owns.
 * - a named tenant reading ITS OWN store (export: the store is opened inside the request, so tenantDataPath puts it
 *   under tenants/<id>/): drop a hit another tenant owns; its own rowless rows stay.
 */
import { sqlite } from '@/db/index.ts';
import { DEFAULT_TENANT_ID, currentTenantId, readTenantId } from '@/middleware/tenant.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { defaultTenantHits, tenantOfMetadata } from '@/search/default-tenant-hits.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { allowedDocIds, otherTenantIds } from '@/search/filters-sql.ts';

/** The tenant a result cache entry belongs to, and the rule it was filtered by: no header and an explicit 'default' differ. */
export function cacheTenant(): string {
  return `${readTenantId() ?? '*'}|${currentTenantId() ? 'named' : 'omitted'}`;
}

function privateIds(ids: string[]): Set<string> {
  const priv = [...privateSpaces()];
  const out = new Set<string>();
  if (priv.length === 0 || ids.length === 0) return out;
  for (let i = 0; i < ids.length; i += 500) {
    const slice = ids.slice(i, i + 500);
    const rows = sqlite.prepare(
      `SELECT id FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')}) AND lower(tenant_id) IN (${priv.map(() => '?').join(',')})`,
    ).all(...slice, ...priv) as Array<{ id: string }>;
    for (const row of rows) out.add(row.id);
  }
  return out;
}

export type StoreKind = 'shared' | 'own';

export function tenantFilterHits<T>(
  hits: T[],
  docIdOf: (hit: T) => string,
  metadataOf: (hit: T) => Record<string, unknown> | null | undefined = () => undefined,
  store: StoreKind = 'shared',
): T[] {
  if (hits.length === 0) return hits;
  const tenantId = readTenantId();
  if (!tenantId) {
    const hidden = privateIds(hits.map(docIdOf));
    return hidden.size ? hits.filter((hit) => !hidden.has(docIdOf(hit))) : hits;
  }
  if (tenantId === DEFAULT_TENANT_ID && !currentTenantId()) return defaultTenantHits(sqlite, hits, docIdOf, metadataOf);
  if (store === 'shared') {
    const allowed = allowedDocIds(sqlite, hits.map(docIdOf), tenantId, NO_FILTERS);
    return hits.filter((hit) => allowed.has(docIdOf(hit)));
  }
  const other = otherTenantIds(sqlite, hits.map(docIdOf).filter(Boolean), tenantId);
  return hits.filter((hit) => {
    const tenant = tenantOfMetadata(metadataOf(hit));
    return (tenant === undefined || tenant === tenantId) && !other.has(docIdOf(hit));
  });
}

type QueryResult = { ids: string[]; documents: string[]; distances: number[]; metadatas: any[] };

/** A raw store answer narrowed with the rule above, while row metadata (a tenant tag) is still there. */
export function tenantFilterQueryResult(result: QueryResult, store: StoreKind = 'shared'): QueryResult {
  const rows = result.ids.map((_, i) => i);
  const kept = tenantFilterHits(rows, (i) => result.ids[i], (i) => result.metadatas?.[i], store);
  if (kept.length === rows.length) return result;
  return {
    ids: kept.map((i) => result.ids[i]), documents: kept.map((i) => result.documents?.[i]),
    distances: kept.map((i) => result.distances?.[i]), metadatas: kept.map((i) => result.metadatas?.[i]),
  };
}

const scoped = { shared: new WeakMap<object, object>(), own: new WeakMap<object, object>() };

/**
 * A cached store whose query and queryById answers are narrowed (#3383). `kind` is the rule: 'shared' keeps only ids the
 * tenant owns; 'own' also keeps rowless vectors (a plugin's `memory:<id>`) but never another tenant's or a private space's.
 * One proxy per raw store and rule, so a caller's identity-keyed state (an "ensured" set) survives a reconnect.
 */
export function tenantScopedStore<S extends { query: (...a: any[]) => Promise<any>; queryById?: (...a: any[]) => Promise<any> }>(store: S, kind: StoreKind = 'shared'): S {
  const hit = scoped[kind].get(store);
  if (hit) return hit as S;
  const proxy = new Proxy(store, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if ((prop === 'query' || prop === 'queryById') && typeof value === 'function') {
        return async (...args: unknown[]) => tenantFilterQueryResult(await value.apply(target, args), kind);
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  scoped[kind].set(store, proxy);
  return proxy;
}
