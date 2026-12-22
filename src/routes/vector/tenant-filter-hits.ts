/**
 * Tenant filter for the vector routes that return hits or rows straight from a store (#3383): fanout, export and its progress.
 * - all-spaces: everything except private spaces (#3374).
 * - no header: the default tenant's rule (#3313): drop a hit another tenant owns; a rowless hit stays.
 * - a named tenant reading the SHARED store (fanout: the cached store is opened outside any tenant): only ids it owns.
 *   Export reads this way too since #3388: every run writes to the shared store, so a named export opens that one.
 * - 'own', a named tenant reading a store that holds only its own vectors: drop a hit another tenant owns; its rowless rows stay.
 *   No route reads this way since #3388 (there is no per-tenant store any more); the rule is kept for a caller that has one.
 * - a plugin's view of the shared store ('plugin', host.vector, #3388): a named tenant keeps the ids it owns and a rowless vector
 *   its metadata stamps with its own tenant_id; an unstamped rowless vector is default-only. An explicit 'default' reads like no header.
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

export type StoreKind = 'shared' | 'own' | 'plugin';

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
  if (tenantId === DEFAULT_TENANT_ID && (store === 'plugin' || !currentTenantId())) return defaultTenantHits(sqlite, hits, docIdOf, metadataOf);
  if (store === 'plugin') {
    const ids = hits.map(docIdOf).filter(Boolean);
    const owned = allowedDocIds(sqlite, ids, tenantId, NO_FILTERS);
    const other = otherTenantIds(sqlite, ids, tenantId);
    return hits.filter((hit) => {
      const id = docIdOf(hit);
      const stamp = tenantOfMetadata(metadataOf(hit));
      if (owned.has(id)) return stamp === undefined || stamp === tenantId;
      return !other.has(id) && stamp === tenantId;
    });
  }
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

<<<<<<< Updated upstream
const scoped = { shared: new WeakMap<object, object>(), own: new WeakMap<object, object>(), plugin: new WeakMap<object, object>() };

/**
 * A cached store whose query and queryById answers are narrowed (#3383). `kind` is the rule: 'shared' keeps only ids the
 * tenant owns; 'own' also keeps rowless vectors of a store that is the tenant's own; 'plugin' keeps a rowless vector only when
 * its metadata carries the tenant's id (#3388). Never another tenant's or a private space's.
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
=======
/** A shared cached store whose query and queryById answers are narrowed with the shared-store rule (#3383). */
export function tenantScopedStore<S extends { query: (...a: any[]) => Promise<any>; queryById?: (...a: any[]) => Promise<any> }>(store: S): S {
  return new Proxy(store, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, target);
      if ((prop === 'query' || prop === 'queryById') && typeof value === 'function') {
        return async (...args: unknown[]) => tenantFilterQueryResult(await value.apply(target, args), 'shared');
>>>>>>> Stashed changes
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
<<<<<<< Updated upstream
  scoped[kind].set(store, proxy);
  return proxy;
=======
>>>>>>> Stashed changes
}
