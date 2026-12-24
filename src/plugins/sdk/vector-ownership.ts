/**
 * Whose vector an id is, asked before `host.vector` writes over it or drops it (#3388). The store is shared by every space, and
 * a write by id replaces whatever is stored under that id, so the rule a read follows holds for a write too:
 *   - a STORED stamp that names another space always refuses, whatever else is true: the caller has a document row under the
 *     id, the server is single-user, the id has a row or not. That space is then remembered (vector-other-spaces.ts);
 *   - an id (or the document a chunk / entity id came from) with a document row belongs to that row's space;
 *   - an id with no row (`memory:<id>`) belongs to the space its stored `tenant_id` names; unstamped = the default space;
 *     metadata that cannot be read (vector-stored.ts: 'unknown') = cannot say, and is refused like "no proof" below;
 *   - an id that is not stored yet is free: the caller creates it.
 * The stored stamps are read for EVERY call: by id where the store can (sqlite-vec, LanceDB), else the store is read WHOLE,
 * once per call, when it can prove it gave every row (`wholeStore`). Only a store that can give neither
 * ("no proof": no export, a failed or slow export, 1000 rows or more) is written unread; then a rowless id is refused for every
 * space, except for the default space on a server with no other space at all (the single-user exception).
 * The check and the write are one critical section: the adapter's own transaction where it has one (`addDocumentsGuarded` /
 * `deleteDocumentsGuarded`, no lock here), else the one in-process lock of vector-lock.ts.
 * A claimed note (claimed-notes.ts) is asked for twice more: `last` in that same section, first thing in the transaction or last thing before
 * a plain write, and `after` when the write is done. The notes are in oracle.db and the vectors are not (vectors.db, a LanceDB directory,
 * a service), so no transaction covers both. With sqlite-vec the check, the write and the commit run with no `await` between them: nothing
 * in THIS process can change the note there, another process can. Any other store takes time to write, and a note can be deleted, moved or
 * made private meanwhile. `after` finds that: the vectors are deleted again and the call throws, so the job is not completed; until then
 * they were in the store. When that delete fails too, or `after` cannot read the notes, the log and the call say so. A crash in between leaves them, and so does a note that goes
 * after `after`: removing vectors with their note is not this file's work.
 * A named space is remembered (its `tenants` row) BEFORE its first allowed add of a rowless id, on both paths, so a failed
 * remember throws and writes nothing. On the guarded path the remember must not be a second database write inside the store's
 * transaction, so the same check runs once ahead of it (outside, by id) and again inside, where it decides. A delete, and an
 * add that is refused, remember nothing. The whole call is refused when one id fails, so nothing is half done.
 */
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { otherSpacesExist, rememberNamedSpace, rememberStampedSpaces, spaceRemembered } from './vector-other-spaces.ts';
import { noteIdsOf } from '@/indexer/private-docs.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { allowedDocIds, otherTenantIds } from '@/search/filters-sql.ts';
import type { StoredGuard } from '@/vector/adapter.ts';
import { errorForLog } from '@/util/log-text.ts';
import { SHARED_STORE_LOCK, withStoreLock } from './vector-lock.ts';
import { stampOf, toStored, wholeStore, type OwnershipReader, type Stored } from './vector-stored.ts';

export { WHOLE_STORE_CAP, wholeStore, type OwnershipReader } from './vector-stored.ts';
export interface OwnedWrite { kind: 'add' | 'delete'; last?(): void; after?(): { ids: string[]; why: string } | undefined; undo?(ids: string[]): Promise<void>; plain(): Promise<void>; guarded?(guard: StoredGuard): Promise<void> }
class OtherSpace extends Error { constructor(message: string, readonly spaces: Set<string>) { super(message); } }

/**
 * Run one write by id as the calling space: every id is checked, then `write` runs, and no other `host.vector` write to the
 * store happens in between. Throws (and writes nothing) unless every id is the caller's. `done` ends the message.
 */
export async function writeOwned(store: OwnershipReader, ids: string[], done: string, write: OwnedWrite): Promise<void> {
  if (ids.length === 0) return;
  const { sqlite } = await import('@/db/index.ts');
  const tenant = activeTenantId();
  const unique = [...new Set(ids)];
  const refused = (n: number, spaces = new Set<string>()) => new OtherSpace(`host.vector: ${n} of these ids belong to another space; ${done} (#3388)`, spaces);
  const cannotSay = (n: number) => new Error(`host.vector: this vector store cannot say whose ${n} id(s) with no document row are; ${done} (#3388)`);
  const singleUser = () => tenant === DEFAULT_TENANT_ID && !otherSpacesExist();
  // Chunk (`<id>__chunk_N`) and entity (`<id>:entity:x`) vectors have no row of their own: with no row the notes they can come from decide (`noteIdsOf`).
  /** The ids with no document row. Throws when a row says an id is another space's. */
  const rowlessOf = (): string[] => {
    const candidates = [...new Set(unique.flatMap(noteIdsOf))];
    const withRow = allowedDocIds(sqlite, candidates, undefined, NO_FILTERS), others = otherTenantIds(sqlite, candidates, tenant);
    const rowsOf = (id: string) => (withRow.has(id) ? [id] : noteIdsOf(id).filter((one) => withRow.has(one)));
    const foreign = unique.filter((id) => rowsOf(id).some((one) => others.has(one)));
    if (foreign.length > 0) throw refused(foreign.length);
    return unique.filter((id) => rowsOf(id).length === 0);
  };
  /** `stored`: what the store holds under the ids (all of them), or null when nothing could be read (no proof). */
  const judge = (rowless: string[], stored: Stored | null) => {
    if (stored === null) { if (rowless.length > 0 && !singleUser()) throw cannotSay(rowless.length); return; }
    const free = new Set(rowless), spaces = new Set<string>();
    let others = 0, unsure = 0;
    for (const id of unique) {
      if (!stored.has(id)) continue;
      const stamp = stampOf(stored.get(id));
      if (typeof stamp === 'object') { if (stamp.space !== tenant) { others++; spaces.add(stamp.space); } }
      else if (!free.has(id)) continue; // the caller's own document row decides for an unstamped or unreadable vector of it
      else if (stamp === 'unknown') unsure++;
      else if (tenant !== DEFAULT_TENANT_ID) others++; // unstamped and rowless: the default space's
    }
    if (others > 0) throw refused(others, spaces);
    if (unsure > 0 && !singleUser()) throw cannotSay(unsure);
  };
  const check = async (read: () => Stored | null | Promise<Stored | null>): Promise<string[]> => {
    const rowless = rowlessOf();
    judge(rowless, await read());
    return rowless;
  };
  const remember = (rowless: string[]) => { if (write.kind === 'add' && rowless.length > 0) rememberNamedSpace(tenant, sqlite); };
  const settled = async () => {
    let left: ReturnType<NonNullable<OwnedWrite['after']>>;
    try { left = write.after?.(); } catch (error) { // the code only: a message could name a note
      console.error(`[host.vector] the notes could NOT be read after a write (${(error as { code?: string }).code ?? 'no code'}): ${unique.length} vector(s) were not checked and may still be stored`);
      throw new Error('host.vector: the notes could not be read after the write: its vectors were not checked and may still be stored');
    }
    if (!left) return;
    try { await write.undo!(left.ids); } catch (error) {
      console.error(`[host.vector] ${left.ids.length} vector(s) of notes that went or became private during the write could NOT be deleted again: ${errorForLog(error)}`);
      throw new Error(`host.vector: ${left.why}, BUT the vector just written could not be deleted: remove it by hand (vectors purge-private --apply for a private space)`);
    }
    throw new Error(`host.vector: ${left.why}`);
  };
  try {
    if (write.guarded) { // the adapter's own transaction is the critical section, across processes too: no lock of ours
      if (write.kind === 'add' && !spaceRemembered(tenant, sqlite) && store.getMetadataByIds) {
        const by = store.getMetadataByIds.bind(store); // ahead of the transaction: an add that would pass is remembered first
        remember(await check(async () => toStored(await by(unique), unique)));
      }
      let rowless: string[] = [];
      await write.guarded((read) => { write.last?.(); rowless = rowlessOf(); judge(rowless, toStored(read(unique), unique)); });
      // only a guarded store with no by-id read comes here unremembered: its vectors are committed, so this one logs and does not throw
      try { if (!spaceRemembered(tenant, sqlite)) remember(rowless); } catch (error) { console.warn(`[host.vector] space "${tenant}" could not be remembered after its write: ${error instanceof Error ? error.message : String(error)}`); }
      await settled();
      return;
    }
    await withStoreLock(SHARED_STORE_LOCK, async () => {
      const by = store.getMetadataByIds?.bind(store);
      remember(await check(async () => (by ? toStored(await by(unique), unique) : wholeStore(store, unique))));
      write.last?.();
      if (write.kind === 'add') rowlessOf(); // the read above took time: whose the rows are is asked again, for every write
      let failed: unknown;
      try { await write.plain(); } catch (error) { failed = error ?? new Error('host.vector: the write failed'); } // a write that failed can have landed all the same
      await settled();
      if (failed) throw failed;
    });
  } catch (error) {
    if (error instanceof OtherSpace) rememberStampedSpaces(error.spaces, sqlite); // outside any store transaction
    throw error;
  }
}
