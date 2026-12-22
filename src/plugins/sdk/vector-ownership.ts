/**
 * Whose vector an id is, asked before `host.vector` writes over it or drops it (#3388). The store is shared by every space, and
 * a write by id replaces whatever is stored under that id, so the rule a read follows holds for a write too:
 *   - an id (or the document a chunk / entity id came from) with a document row belongs to that row's space;
 *   - an id with no row (`memory:<id>`) belongs to the space its STORED metadata `tenant_id` names; unstamped = the default space;
 *   - an id that is not stored yet is free: the caller creates it.
 * The check and the write are one critical section (`writeOwned`): the per-collection lock of vector-lock.ts, and inside it the
 * adapter's own transaction where it has one (`addDocumentsGuarded` / `deleteDocumentsGuarded`: the stored stamps are read in
 * the transaction that writes). Without that, two spaces could both find a new id free and both write it.
 * A rowless id whose owner the store cannot read is refused for every space, the default one too. Two exceptions, both for
 * the default space only: a server with no named space at all (named-spaces.ts), and a caller that is the server itself.
 * A store with no by-id read is read whole when it can prove it gave every row (`getAllMetadata`, or the export of a small store).
 * The whole call is refused when one id fails, so nothing is half done.
 */
import type { Database } from 'bun:sqlite';
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { namedSpacesExist } from '@/middleware/named-spaces.ts';
import { tenantOfMetadata } from '@/search/default-tenant-hits.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { allowedDocIds, otherTenantIds } from '@/search/filters-sql.ts';
import type { StoredGuard } from '@/vector/adapter.ts';
import { withStoreLock } from './vector-lock.ts';

type Read = { ids: string[]; metadatas: unknown[] };
export type OwnershipReader = {
  getMetadataByIds?(ids: string[]): Promise<Read>;
  getAllMetadata?(limit?: number): Promise<Read>;
  getAllEmbeddings?(limit?: number): Promise<Read>;
  getStats?(): Promise<{ count: number }>;
};
/** 'plugin': a `host.vector` call. 'server': core's own write, trusted with a rowless id of the default space it cannot read back. */
export type VectorCaller = 'plugin' | 'server';
export interface OwnedWrite { plain(): Promise<void>; guarded?(guard: StoredGuard): Promise<void> }
type Metadata = Record<string, unknown> | null | undefined;
type Stored = Map<string, Metadata>;

/** Chunk (`<id>__chunk_N`) and entity (`<id>:entity:x`) vectors have no row of their own: the document they came from decides. */
const baseId = (id: string) => id.replace(/:entity:.*$/s, '').replace(/__chunk_\d+$/, '');

function toStored(read: Read, ids: string[]): Stored {
  const wanted = new Set(ids);
  const out: Stored = new Map();
  read.ids.forEach((id, i) => { if (wanted.has(id)) out.set(id, read.metadatas[i] as Metadata); });
  return out;
}

/** Every row of a store with no by-id read, or null when it cannot prove the answer is complete (a miss would read as "free"). */
async function wholeStore(store: OwnershipReader, ids: string[]): Promise<Stored | null> {
  const readAll = store.getAllMetadata ?? store.getAllEmbeddings;
  if (!readAll || !store.getStats) return null;
  const count = (await store.getStats()).count;
  const read = await readAll.call(store, Math.max(count, 1));
  return read.ids.length >= count ? toStored(read, ids) : null;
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
 * Run one write by id as the calling space: every id is checked, then `write` runs, and no other `host.vector` write to this
 * collection happens in between. Throws (and writes nothing) unless every id is the caller's. `done` ends the message.
 */
export async function writeOwned(lock: string, store: OwnershipReader, ids: string[], done: string, write: OwnedWrite, caller: VectorCaller = 'plugin'): Promise<void> {
  if (ids.length === 0) return;
  const { sqlite } = await import('@/db/index.ts');
  const tenant = activeTenantId();
  const refused = (n: number) => new Error(`host.vector: ${n} of these ids belong to another space; ${done} (#3388)`);
  const mine = (stamp: string | undefined) => (tenant === DEFAULT_TENANT_ID ? stamp === undefined || stamp === DEFAULT_TENANT_ID : stamp === tenant);
  const judge = (rowless: string[], stored: Stored | null) => {
    if (stored === null) throw new Error(`host.vector: this vector store cannot say whose ${rowless.length} id(s) with no document row are; ${done} (#3388)`);
    const others = rowless.filter((id) => stored.has(id) && !mine(tenantOfMetadata(stored.get(id))));
    if (others.length > 0) throw refused(others.length);
  };
  await withStoreLock(lock, async () => {
    if (write.guarded) {
      return write.guarded((read) => { const rowless = rowlessOf(sqlite, ids, tenant, refused); if (rowless.length > 0) judge(rowless, toStored(read(rowless), rowless)); });
    }
    const rowless = rowlessOf(sqlite, ids, tenant, refused);
    if (rowless.length > 0) {
      if (store.getMetadataByIds) judge(rowless, toStored(await store.getMetadataByIds(rowless), rowless));
      // nothing here reads one id back: the default space keeps its rowless ids only where no other space can have written one
      else if (!(tenant === DEFAULT_TENANT_ID && (caller === 'server' || !namedSpacesExist()))) judge(rowless, await wholeStore(store, rowless));
    }
    await write.plain();
  });
}
