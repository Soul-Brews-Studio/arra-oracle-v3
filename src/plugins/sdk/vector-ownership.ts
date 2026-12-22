/**
 * Whose vector an id is, asked before `host.vector` writes over it or drops it (#3388). The store is shared by every space, and
 * a write by id replaces whatever is stored under that id, so the rule a read follows holds for a write too:
 *   - an id (or the document a chunk / entity id came from) with a document row belongs to that row's space;
 *   - an id with no row (`memory:<id>`) belongs to the space its STORED metadata `tenant_id` names; unstamped = the default space;
 *   - an id that is not stored yet is free: the caller creates it.
 * A named space is refused a rowless id when the store cannot read metadata by id: nothing says the id is its own.
 * The whole call is refused when one id fails, so nothing is half done.
 */
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { tenantOfMetadata } from '@/search/default-tenant-hits.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { allowedDocIds, otherTenantIds } from '@/search/filters-sql.ts';

export type OwnershipReader = {
  getMetadataByIds?(ids: string[]): Promise<{ ids: string[]; metadatas: unknown[] }>;
  getAllMetadata?(limit?: number): Promise<{ ids: string[]; metadatas: unknown[] }>;
  getStats?(): Promise<{ count: number }>;
};
type Metadata = Record<string, unknown> | null | undefined;

/** Chunk (`<id>__chunk_N`) and entity (`<id>:entity:x`) vectors have no row of their own: the document they came from decides. */
const baseId = (id: string) => id.replace(/:entity:.*$/s, '').replace(/__chunk_\d+$/, '');

/** Stored metadata of these ids (absent = not stored), or null when this store cannot say. */
async function storedMetadata(store: OwnershipReader, ids: string[]): Promise<Map<string, Metadata> | null> {
  let read: { ids: string[]; metadatas: unknown[] };
  if (store.getMetadataByIds) read = await store.getMetadataByIds(ids);
  else if (store.getAllMetadata && store.getStats) read = await store.getAllMetadata(Math.max((await store.getStats()).count, 1)); // every row, or a miss would read as "free"
  else return null;
  const wanted = new Set(ids);
  const out = new Map<string, Metadata>();
  read.ids.forEach((id, i) => { if (wanted.has(id)) out.set(id, read.metadatas[i] as Metadata); });
  return out;
}

/** Throws unless every id is the calling space's to write or drop. `done` ends the message: "nothing was deleted". */
export async function assertOwnVectorIds(store: OwnershipReader, ids: string[], done: string): Promise<void> {
  if (ids.length === 0) return;
  const { sqlite } = await import('@/db/index.ts');
  const tenant = activeTenantId();
  const refused = (n: number) => new Error(`host.vector: ${n} of these ids belong to another space; ${done} (#3388)`);
  const candidates = [...new Set(ids.flatMap((id) => [id, baseId(id)]))];
  const foreign = otherTenantIds(sqlite, candidates, tenant);
  if (foreign.size > 0) throw refused(foreign.size);
  const withRow = allowedDocIds(sqlite, candidates, undefined, NO_FILTERS);
  const rowless = [...new Set(ids.filter((id) => !withRow.has(id) && !withRow.has(baseId(id))))];
  if (rowless.length === 0) return;
  const stored = await storedMetadata(store, rowless);
  if (stored === null) {
    if (tenant === DEFAULT_TENANT_ID) return; // a named space cannot write a rowless id here, so every rowless vector is the default space's
    throw new Error(`host.vector: this vector store cannot say whose ${rowless.length} id(s) with no document row are; ${done} (#3388)`);
  }
  const mine = (stamp: string | undefined) => (tenant === DEFAULT_TENANT_ID ? stamp === undefined || stamp === DEFAULT_TENANT_ID : stamp === tenant);
  const others = rowless.filter((id) => stored.has(id) && !mine(tenantOfMetadata(stored.get(id))));
  if (others.length > 0) throw refused(others.length);
}
