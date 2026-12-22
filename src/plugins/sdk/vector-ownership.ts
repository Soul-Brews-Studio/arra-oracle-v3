/**
 * Whose vector an id is, asked before `host.vector` writes over it or drops it (#3388). The store is shared by every space, and
 * a write by id replaces whatever is stored under that id, so the rule a read follows holds for a write too:
 *   - an id (or the document a chunk / entity id came from) with a document row belongs to that row's space, unless the
 *     stored vector is stamped with another space: then it is that space's and the write is refused (where the stamp is read);
 *   - an id with no row (`memory:<id>`) belongs to the space its STORED metadata `tenant_id` names; unstamped = the default space;
 *   - an id that is not stored yet is free: the caller creates it.
 * The check and the write are one critical section (`writeOwned`): the adapter's own transaction where it has one
 * (`addDocumentsGuarded` / `deleteDocumentsGuarded`: the stored stamps are read in the transaction that writes, no lock here),
 * else the one in-process lock of vector-lock.ts. Without that, two spaces could both find a new id free and both write it.
 * A store with no by-id read is read WHOLE first, for every caller, when it can prove it gave every row (`wholeStore`).
 * Only when no such proof is to be had: a rowless id is refused for every space, except for the default space on a server
 * with no other space at all (vector-other-spaces.ts). A named space is remembered (its `tenants` row) before its first rowless
 * write, so that exception ends for good the moment another space owns a vector, also on a store too large to read whole.
 * The whole call is refused when one id fails, so nothing is half done.
 */
import type { Database } from 'bun:sqlite';
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { otherSpacesExist, rememberNamedSpace } from './vector-other-spaces.ts';
import { tenantOfMetadata } from '@/search/default-tenant-hits.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { allowedDocIds, otherTenantIds } from '@/search/filters-sql.ts';
import type { StoredGuard } from '@/vector/adapter.ts';
import { MAX_PROXY_LIMIT } from '@/vector/adapters/proxy.ts';
import { SHARED_STORE_LOCK, withStoreLock } from './vector-lock.ts';

type Read = { ids: string[]; metadatas: unknown[] };
export type OwnershipReader = {
  getMetadataByIds?(ids: string[]): Promise<Read>;
  getAllMetadata?(limit?: number): Promise<Read>;
  getAllEmbeddings?(limit?: number): Promise<Read>;
  getStats?(): Promise<{ count: number }>;
  getStatsStrict?(): Promise<{ count: number }>;
};
export interface OwnedWrite { plain(): Promise<void>; guarded?(guard: StoredGuard): Promise<void> }
type Metadata = Record<string, unknown> | null | undefined;
type Stored = Map<string, Metadata>;
/** The most rows a whole read is asked for: what the proxy export gives at most. A larger store is never proven whole. */
export const WHOLE_STORE_CAP = MAX_PROXY_LIMIT;

/** Chunk (`<id>__chunk_N`) and entity (`<id>:entity:x`) vectors have no row of their own: the document they came from decides. */
const baseId = (id: string) => id.replace(/:entity:.*$/s, '').replace(/__chunk_\d+$/, '');

function toStored(read: Read, ids: string[]): Stored {
  const wanted = new Set(ids);
  const out: Stored = new Map();
  read.ids.forEach((id, i) => { if (wanted.has(id)) out.set(id, read.metadatas[i] as Metadata); });
  return out;
}

/**
 * Every row of a store with no by-id read, or null when it cannot prove the answer is complete (a miss would read as "free").
 * The proof: the store's own count, a real non-negative integer (a missing or malformed one proves nothing); one row more than
 * that is asked for; exactly `count` rows come back, each id once, each with its metadata.
 */
export async function wholeStore(store: OwnershipReader, ids: string[]): Promise<Stored | null> {
  const readAll = store.getAllMetadata ?? store.getAllEmbeddings;
  const stats = store.getStatsStrict ?? store.getStats;
  if (!readAll || !stats) return null;
  let count: unknown;
  try { count = (await stats.call(store))?.count; } catch { return null; }
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count + 1 > WHOLE_STORE_CAP) return null;
  const read = await readAll.call(store, count + 1);
  if (!Array.isArray(read?.ids) || !Array.isArray(read.metadatas) || read.ids.length !== count || read.metadatas.length !== count) return null;
  if (read.ids.some((id) => typeof id !== 'string') || new Set(read.ids).size !== count) return null;
  return toStored(read, ids);
}

/** The ids with no document row. Throws when a row says an id is another space's. */
function rowlessOf(sqlite: Database, ids: string[], tenant: string, refused: (n: number) => Error): string[] {
  const candidates = [...new Set(ids.flatMap((id) => [id, baseId(id)]))];
  const foreign = otherTenantIds(sqlite, candidates, tenant);
  if (foreign.size > 0) throw refused(foreign.size);
  const withRow = allowedDocIds(sqlite, candidates, undefined, NO_FILTERS);
  return [...new Set(ids.filter((id) => !withRow.has(id) && !withRow.has(baseId(id))))];
}

/**
 * Run one write by id as the calling space: every id is checked, then `write` runs, and no other `host.vector` write to the
 * store happens in between. Throws (and writes nothing) unless every id is the caller's. `done` ends the message.
 */
export async function writeOwned(store: OwnershipReader, ids: string[], done: string, write: OwnedWrite): Promise<void> {
  if (ids.length === 0) return;
  const { sqlite } = await import('@/db/index.ts');
  const tenant = activeTenantId();
  const refused = (n: number) => new Error(`host.vector: ${n} of these ids belong to another space; ${done} (#3388)`);
  const mine = (stamp: string | undefined) => (tenant === DEFAULT_TENANT_ID ? stamp === undefined || stamp === DEFAULT_TENANT_ID : stamp === tenant);
  /** `stored`: what the store holds under the ids (all of them), or null when nothing could be read. */
  const judge = (rowless: string[], stored: Stored | null) => {
    if (stored === null && rowless.length > 0) throw new Error(`host.vector: this vector store cannot say whose ${rowless.length} id(s) with no document row are; ${done} (#3388)`);
    const free = new Set(rowless);
    // a rowless id is the caller's when its stamp says so (unstamped = default); an id with a row only fails on a stamp that names another space
    const others = stored === null ? [] : [...new Set(ids)].filter((id) => stored.has(id) && (free.has(id) ? !mine(tenantOfMetadata(stored.get(id))) : ![undefined, tenant].includes(tenantOfMetadata(stored.get(id)))));
    if (others.length > 0) throw refused(others.length);
  };
  if (write.guarded) { // the adapter's own transaction is the critical section, across processes too: no lock of ours
    let rowless: string[] = [];
    await write.guarded((read) => { rowless = rowlessOf(sqlite, ids, tenant, refused); judge(rowless, toStored(read(ids), ids)); });
    if (rowless.length > 0) rememberNamedSpace(tenant, sqlite); // after: not a second database write inside the store's transaction
    return;
  }
  await withStoreLock(SHARED_STORE_LOCK, async () => {
    const rowless = rowlessOf(sqlite, ids, tenant, refused);
    if (store.getMetadataByIds) judge(rowless, toStored(await store.getMetadataByIds(ids), ids));
    else if (rowless.length > 0) {
      const whole = await wholeStore(store, ids); // first, for every caller: a stored stamp that names another space always refuses
      // no proof to be had: the default space keeps its rowless ids only where no other space can have written one
      if (whole !== null || !(tenant === DEFAULT_TENANT_ID && !otherSpacesExist())) judge(rowless, whole);
    }
    if (rowless.length > 0) rememberNamedSpace(tenant, sqlite); // before the write: from here on this server has a named space
    await write.plain();
  });
}
