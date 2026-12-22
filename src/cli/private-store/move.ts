/**
 * `private-store move-old-rows` and `undo-move` (#3436): rows of a private space that sit in the SHARED store from before it
 * was locked. Copy, check the copy on disk, and only then remove. The copy back writes only what is missing.
 */
import { baseDocId } from '@/indexer/private-docs.ts';
import { Refused, type Context } from './context.ts';
import { openShared, sharedCollections, strictCount, type SharedCollection } from './shared.ts';
import { idsOfSpace, readRows, spacesOfNotes } from './shared-rows.ts';
import { readSideFile, sameRows, writeSideFile, type SideRow } from './side-file.ts';

const BATCH = 200;
/** For tests: runs between writing the side file and reading it back. */
export interface MoveHooks { written?(file: string): void }
type Opened = Awaited<ReturnType<typeof openShared>>;

export async function moveOldRows({ args, space, sqlite, log, counts }: Context, hooks: MoveHooks = {}): Promise<number> {
  const open: Opened[] = [];
  try {
    const plans: Array<{ store: Opened['store']; at: SharedCollection; total: number; rows: SideRow[] }> = [];
    let found = 0;
    const collections = sharedCollections();
    for (const at of collections) {
      const opened = await openShared(at);
      open.push(opened);
      const { total, ids } = await idsOfSpace(opened.store, sqlite, space, args.maxRows);
      if (ids.length === 0) continue;
      if (!opened.store.deleteDocuments) throw new Refused('a shared store cannot remove single rows');
      // The side file names a collection by engine and name, not by path: the undo must find one.
      if (collections.filter((other) => other.adapter === at.adapter && other.collection === at.collection).length > 1) {
        throw new Refused('two configured shared stores have a collection of the same name: the undo could not tell them apart');
      }
      found += ids.length;
      log(`${at.adapter} ${at.collection}: ${ids.length} of ${total} rows are of space ${space}`);
      if (!args.apply) continue;
      const notes = spacesOfNotes(sqlite, ids.map(baseDocId));
      const rows = (await readRows(opened.store, ids)).map((row) => ({ ...row, adapter: at.adapter, collection: at.collection, hadNote: notes.has(baseDocId(row.id)) }));
      plans.push({ store: opened.store, at, total, rows });
    }
    counts.found = found;
    log(`rows of space ${space} in the shared store: ${found}`);
    if (!args.apply) { log('dry run: nothing changed. Re-run with --apply --confirm <id> --side-file <new file>.'); return 0; }
    if (found === 0) return 0;

    const all = plans.flatMap((plan) => plan.rows);
    writeSideFile(args.sideFile!, space, all);
    hooks.written?.(args.sideFile!);
    const copied = readSideFile(args.sideFile!, space);
    for (const { at, rows } of plans) {
      const there = copied.filter((row) => row.adapter === at.adapter && row.collection === at.collection);
      if (copied.length !== all.length || !sameRows(rows, there)) throw new Refused('the copy in the side file does not match the store: nothing was removed');
    }
    log(`side file written and checked: ${copied.length} rows`);

    let removed = 0, wrong = 0;
    for (const { store, rows, total } of plans) {
      for (let i = 0; i < rows.length; i += BATCH) await store.deleteDocuments!(rows.slice(i, i + BATCH).map((row) => row.id));
      const after = await strictCount(store);
      removed += total - after;
      if (after !== total - rows.length) wrong++;
    }
    counts.moved = removed;
    log(`removed from the shared store: ${removed}`);
    if (wrong) log('a collection does not hold the number of rows expected: run the dry run again; the side file holds every row taken out');
    return wrong ? 1 : 0;
  } finally {
    for (const { store } of open) await store.close().catch(() => {});
  }
}

export async function undoMove({ args, space, sqlite, log, counts }: Context): Promise<number> {
  const copied = readSideFile(args.sideFile!, space);
  const collections = sharedCollections();
  const groups = new Map<string, SideRow[]>();
  for (const row of copied) {
    const key = JSON.stringify([row.adapter, row.collection]);
    groups.set(key, [...groups.get(key) ?? [], row]);
  }
  const targets = [...groups].map(([key, rows]) => {
    const found = collections.filter((at) => JSON.stringify([at.adapter, at.collection]) === key);
    if (found.length !== 1) throw new Refused('a collection of the side file is not configured here (or is there twice): nothing was changed');
    return { at: found[0]!, rows };
  });
  const notes = spacesOfNotes(sqlite, copied.map((row) => baseDocId(row.id)));
  let back = 0, there = 0, gone = 0, wrong = 0;
  for (const { at, rows } of targets) {
    const opened = await openShared(at, rows[0]!.vector.length);
    try {
      const { store } = opened;
      if (!store.getMetadataByIds) throw new Refused('a shared store cannot look rows up by id');
      const present = new Set((await store.getMetadataByIds(rows.map((row) => row.id))).ids);
      there += present.size;
      // A note removed, or moved to another space, since the move: its text does not go back.
      const stale = (row: SideRow) => row.hadNote && notes.get(baseDocId(row.id)) !== space;
      const missing = rows.filter((row) => !present.has(row.id));
      gone += missing.filter(stale).length;
      const add = missing.filter((row) => !stale(row));
      back += add.length;
      if (!args.apply || add.length === 0) continue;
      for (let i = 0; i < add.length; i += BATCH) {
        const batch = add.slice(i, i + BATCH);
        opened.replay(batch.map((row) => row.vector));
        // The sqlite-vec adapter asks the embedder (the replay above); the LanceDB adapter takes `vector`.
        await store.addDocuments(batch.map(({ id, document, metadata, vector }) => (at.adapter === 'lancedb' ? { id, document, metadata, vector } : { id, document, metadata })));
      }
      if (!sameRows(add, await readRows(store, add.map((row) => row.id)))) wrong++;
    } finally { await opened.store.close().catch(() => {}); }
  }
  counts.copiedBack = args.apply ? back : 0;
  log(`rows in the side file: ${copied.length}; already in the shared store: ${there}; of notes gone or moved since (left out): ${gone}; ${args.apply ? 'copied back' : 'to copy back'}: ${back}`);
  if (!args.apply) log('dry run: nothing changed.');
  if (wrong) log('a row copied back does not read as it was copied: keep the side file');
  return wrong ? 1 : 0;
}
