/**
 * `private-store move-old-rows` (#3436): rows of a private space that sit in the SHARED store from before it was locked.
 * Copy, check the copy on disk and against the store, and only then remove, each row only while it is still the one copied
 * and still this space's. The copy back is undo.ts.
 */
import type { Database } from 'bun:sqlite';
import { baseDocId } from '@/indexer/private-docs.ts';
import { holdingNotes, Refused, type Context, type Log } from './context.ts';
import { cutOffRemoval, markRemoval, removalDone } from './removal-mark.ts';
import { closedPlace } from './place.ts';
import { openShared, sharedCollections, type SharedCollection } from './shared.ts';
import { idsOfSpace, readRows, spacesOfNotes, stampOf } from './shared-rows.ts';
import { readSideFile, sameRows, writeSideFile, type SideRow } from './side-file.ts';

export const BATCH = 200;
/** For tests: after the side file is written, after the last look before removing, and after each batch of either way. */
export interface MoveHooks {
  written?(file: string): unknown;
  checked?(): unknown;
  batchSize?: number;
  batchWritten?(): unknown;
  batchRemoved?(): unknown;
}
export type Opened = Awaited<ReturnType<typeof openShared>>;
interface Plan { opened: Opened; at: SharedCollection; rows: SideRow[] }

/** True when nothing is left that the commands cannot answer for; else says what. */
export function sayNotClean(space: string, unsure: number, crossed: number, log: Log): boolean {
  if (unsure) log(`rows of the shared store these commands cannot say whose (no note, and no stamp): ${unsure}`);
  if (crossed) log(`rows stamped with this space, but the note is in another: ${crossed}; they are not moved`);
  const cut = cutOffRemoval(space);
  if (cut) log(cut);
  return !unsure && !crossed && !cut;
}

/** Each row leaves only while its note (or, without one, its stamp) is this space's, and it is as it was copied. */
async function removeBatch(sqlite: Database, space: string, opened: Opened, batch: SideRow[]): Promise<number> {
  return holdingNotes(sqlite, async () => {
    const notes = spacesOfNotes(sqlite, batch.map((row) => baseDocId(row.id)));
    return opened.removeUnchanged(batch.filter((row) => (notes.get(baseDocId(row.id)) ?? stampOf(row.metadata)) === space));
  });
}

export async function moveOldRows({ args, space, sqlite, log, counts }: Context, hooks: MoveHooks = {}): Promise<number> {
  // Refused before anything is read: the file holds the notes' text.
  const sideFile = args.sideFile === undefined ? undefined : closedPlace(args.sideFile, 'the side file');
  const open: Opened[] = [];
  try {
    const plans: Plan[] = [];
    let found = 0, unsure = 0, crossed = 0;
    const collections = sharedCollections(log);
    for (const at of collections) {
      const opened = await openShared(at);
      open.push(opened);
      const owned = await idsOfSpace(opened.store, sqlite, space, args.maxRows);
      unsure += owned.unsure;
      crossed += owned.crossed;
      if (owned.ids.length === 0) continue;
      // Two collections of one name in two places would make the side file easy to misread.
      if (collections.filter((other) => other.adapter === at.adapter && other.collection === at.collection).length > 1) {
        throw new Refused('two configured shared stores have a collection of the same name: the undo could not tell them apart');
      }
      found += owned.ids.length;
      log(`${at.adapter} ${at.collection}: ${owned.ids.length} of ${owned.total} rows are of space ${space}`);
      if (!args.apply) continue;
      const notes = spacesOfNotes(sqlite, owned.ids.map(baseDocId));
      const rows = (await readRows(opened.store, owned.ids)).map((row) => ({ ...row, ...at, hadNote: notes.has(baseDocId(row.id)) }));
      plans.push({ opened, at, rows });
    }
    counts.found = found;
    log(`rows of space ${space} in the shared store: ${found}`);
    const clean = sayNotClean(space, unsure, crossed, log);
    if (!args.apply) { log('dry run: nothing changed. Re-run with --apply --confirm <id> --side-file <new file>.'); return clean ? 0 : 1; }
    // A removal that was cut off and left nothing of the space behind is over once it has been said.
    if (found === 0) { removalDone(space); return unsure || crossed ? 1 : 0; }

    const all = plans.flatMap((plan) => plan.rows);
    writeSideFile(sideFile!, space, all);
    await hooks.written?.(sideFile!);
    const copied = readSideFile(sideFile!, space);
    const nothing = new Refused('the copy in the side file does not match the store: nothing was removed (run it again)');
    for (const plan of plans) {
      const there = copied.filter((row) => row.adapter === plan.at.adapter && row.collection === plan.at.collection);
      if (copied.length !== all.length || !sameRows(plan.rows, there)) throw nothing;
      // Against the store itself, as it is now: not against what was read before the file was written.
      const now = await readRows(plan.opened.store, there.map((row) => row.id)).catch(() => { throw nothing; });
      if (!sameRows(there, now)) throw nothing;
      plan.rows = there;
    }
    log(`side file written and checked: ${copied.length} rows`);
    await hooks.checked?.();

    let removed = 0;
    const size = hooks.batchSize ?? BATCH;
    markRemoval(space, all.length);
    try {
      for (const { opened, rows } of plans) {
        for (let i = 0; i < rows.length; i += size) {
          removed += await removeBatch(sqlite, space, opened, rows.slice(i, i + size));
          counts.moved = removed;
          await hooks.batchRemoved?.();
        }
      }
    } catch (error) {
      if (removed) log(`${removed} of ${all.length} rows were removed before it stopped; the side file is the only copy of them: keep it`);
      else removalDone(space);
      throw error;
    }
    removalDone(space);
    counts.moved = removed;
    log(`removed from the shared store: ${removed}`);
    if (removed < all.length) log(`left in the store because they changed since they were copied: ${all.length - removed}; run the dry run again`);
    return removed < all.length || unsure || crossed ? 1 : 0;
  } finally {
    for (const { store } of open) await store.close().catch(() => {});
  }
}
