/**
 * `private-store undo-move` (#3436): the rows of a side file go back into the shared store. Only what is missing is written,
 * and never under an id that is another space's note: search tells whose a shared row is by its id. So whose an id is gets
 * asked again for every batch, while this command holds the database's write lock, and the rows are written before it lets go.
 */
import { baseDocId } from '@/indexer/private-docs.ts';
import { holdingNotes, Refused, type Context } from './context.ts';
import { BATCH, type MoveHooks, type Opened } from './move.ts';
import { hasCollection, openShared, placeKey, sharedCollections } from './shared.ts';
import { readRows, spacesOfNotes } from './shared-rows.ts';
import { readSideFile, sameRows, type SideRow } from './side-file.ts';

interface Tally { back: number; there: number; gone: number; wrong: number }

async function oneBatch({ args, space, sqlite }: Context, opened: Opened, adapter: string, batch: SideRow[], tally: Tally): Promise<void> {
  const { store } = opened, ids = batch.map((row) => row.id);
  const present = new Set((await store.getMetadataByIds!(ids)).ids);
  const notes = spacesOfNotes(sqlite, ids.map(baseDocId));
  // A note of another space: never. No note: only a row that had none when it was moved.
  const stale = (row: SideRow) => {
    const now = notes.get(baseDocId(row.id));
    return now === undefined ? row.hadNote : now !== space;
  };
  const missing = batch.filter((row) => !present.has(row.id)), add = missing.filter((row) => !stale(row));
  tally.there += present.size;
  tally.gone += missing.length - add.length;
  tally.back += add.length;
  if (!args.apply || add.length === 0) return;
  opened.replay(add.map((row) => row.vector));
  // The sqlite-vec adapter asks the embedder (the replay above); the LanceDB adapter takes `vector`.
  const docs = add.map(({ id, document, metadata, vector }) => (adapter === 'lancedb' ? { id, document, metadata, vector } : { id, document, metadata }));
  if ('addDocumentsGuarded' in store) {
    // A row that appeared since the look above is not written over.
    await store.addDocumentsGuarded(docs, (stored) => {
      if (stored(docs.map((doc) => doc.id)).ids.length) throw new Refused('a row appeared in the shared store while it was copied back: run it again');
    });
  } else await store.addDocuments(docs);
  if (!sameRows(add, await readRows(store, add.map((row) => row.id)))) tally.wrong++;
}

export async function undoMove(context: Context, hooks: MoveHooks = {}): Promise<number> {
  const { args, space, sqlite, log, counts } = context;
  const copied = readSideFile(args.sideFile!, space);
  const collections = new Map(sharedCollections(log).map((at) => [placeKey(at), at]));
  const groups = new Map<string, SideRow[]>();
  for (const row of copied) groups.set(placeKey(row), [...groups.get(placeKey(row)) ?? [], row]);
  // Every target is looked at before the first write: rows go back only where they came from, and no table is made.
  const targets = [...groups].map(([key, rows]) => {
    const at = collections.get(key);
    if (!at) throw new Refused('a collection of the side file is not configured here as it was copied from (engine, name, place and model): nothing was changed');
    if (!hasCollection(at)) throw new Refused('a collection the rows came from is not there any more, and the undo makes none: nothing was changed');
    return { at, rows };
  });
  const tally: Tally = { back: 0, there: 0, gone: 0, wrong: 0 }, size = hooks.batchSize ?? BATCH;
  for (const { at, rows } of targets) {
    const opened = await openShared(at, rows[0]!.vector.length);
    try {
      if (!opened.store.getMetadataByIds) throw new Refused('a shared store cannot look rows up by id');
      for (let i = 0; i < rows.length; i += size) {
        const step = () => oneBatch(context, opened, at.adapter, rows.slice(i, i + size), tally);
        if (args.apply) await holdingNotes(sqlite, step); else await step();
        if (args.apply) await hooks.batchWritten?.();
      }
    } finally { await opened.store.close().catch(() => {}); }
  }
  counts.copiedBack = args.apply ? tally.back : 0;
  log(`rows in the side file: ${copied.length}; already in the shared store: ${tally.there}; of notes gone, or in another space now (left out): ${tally.gone}; ${args.apply ? 'copied back' : 'to copy back'}: ${tally.back}`);
  if (!args.apply) log('dry run: nothing changed.');
  if (tally.wrong) log('a row copied back does not read as it was copied: keep the side file');
  return tally.wrong ? 1 : 0;
}
