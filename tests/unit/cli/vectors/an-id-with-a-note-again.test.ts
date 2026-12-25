// The move took a copy of a private note out, and a note has its id again. Taking the old vectors out of the stores leaves the vector of that note, also where another
// collection has the old one under the same id, and the job that waits for it; health counts what is in a file and nobody's. A vector with the words of the note goes too
// when what stands beside them is of then, and a note whose vectors may have gone gets its job.
import { beforeEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, move, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { fakeStore, seedJob } from '@tests/unit/scripts/private-kit.ts';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { cleanVectorFiles, findVectors, judgeFor } from '@/cli/notes/vector-clean.ts';
import { leftInSqliteVec, vectorFilesIn } from '@/cli/notes/vector-files.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { vectorsRemoved, vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { guardSharedStore } from '@/vector/shared-vector-guard.ts';

const { sqlite } = dbMod, NOTE = 'learning_2026-12-03_mossgate', ID = `${NOTE}_0`, NEXT = `${NOTE}_1`, GONE = `${NOTE}_2`, OLD = longText('mossgate'), NEW = longText('harborlight'), PART = NEW.slice(0, 300);
const embedder = { name: 'fake', dimensions: 4, embed: async (texts: string[]) => texts.map((text, i) => [text.length, i, 1, 0]) } as never;
const doc = (id: string, document: string, source_file = 'ψ/memory/new.md') => ({ id, document, metadata: id.includes(':entity:') ? { type: 'entity', entity: document } : { type: 'learning', source_file } });
/** By collection: the old one of the id, the note's own, and of its second part one with the words of now and the file of then. */
const HELD = {
  a: [doc(ID, OLD), doc(NEXT, PART, 'ψ/memory/mossgate.md'), doc('open', 'a pier', 'ψ/memory/open.md')], a_entities: [doc(`${ID}:entity:0`, 'mossgate'), doc(`${ID}:entity:1`, 'harborlight')],
  b: [doc(ID, NEW), doc(NEXT, PART)], b_entities: [doc(`${ID}:entity:0`, 'mossgate')],
};
const KEPT = { a: ['open'], a_entities: [`${ID}:entity:1`], b: [ID, NEXT], b_entities: [] }, NAMES = Object.keys(HELD) as Array<keyof typeof HELD>;
beforeEach(() => {
  clear(); oldNote(NOTE, OLD);
  seed({ id: ID, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: OLD }); for (const id of [NEXT, GONE]) seed({ id, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: OLD.slice(0, 400) });
  seed({ id: 'open', sourceFile: 'ψ/memory/open.md', createdBy: 'indexer', content: 'a pier' });
  move();
  for (const [id, content] of [[ID, NEW], [NEXT, PART]] as const) seed({ id, sourceFile: 'ψ/memory/new.md', createdBy: 'indexer', content });
  seedJob(sqlite, 'its-job', ID, 'b'); seedJob(sqlite, 'old-job', NEXT, 'a', 'done'); // it made the vector that goes
});
const MODELS = { a: { collection: 'a', model: 'x' }, b: { collection: 'b', model: 'y' } } as never;
const jobs = () => (sqlite.query("SELECT doc_id || ' ' || model_key AS job FROM indexing_jobs WHERE status = 'pending' ORDER BY job").all() as Array<{ job: string }>).map(({ job }) => job);
const ITS = [`${ID} b`], ALL = [ID, NEXT].flatMap((id) => [`${id} a`, `${id} b`]);
type Held = Record<string, ReturnType<typeof fakeStore>>;
const purge = (all: Held, model?: string) => runPurgePrivate({ sqlite, models: MODELS, createStore: (preset) => all[preset.collection] as never, apply: true, onlyRemoved: true, model });

for (const [how, less] of [['', {}], [', also one that tells what it has only with everything beside it', { getAllMetadata: undefined }]] as const) test(`the configured stores${how}: only the old ones go, the job of the note stays`, async () => {
  const all: Held = Object.fromEntries(NAMES.map((name) => [name, guardSharedStore({ ...fakeStore(HELD[name]), ...less })])); // guarded, as every configured one is
  const report = await purge(all);
  expect([report.refused, report.models.map((model) => model.deleted)]).toEqual([undefined, [3, 1]]);
  expect(Object.fromEntries(NAMES.map((name) => [name, all[name]!.ids()]))).toEqual(KEPT);
  expect([vectorsToRemove(sqlite), jobs()]).toEqual([[], ALL]);
});

test('a store that does not say the words of its vectors: all of that id go, and the job of the note is there to make its own again', async () => {
  const all = Object.fromEntries(NAMES.map((name) => [name, { ...fakeStore(HELD[name]), getDocumentsByIds: undefined }])) as unknown as Held;
  await purge(all);
  expect([all.a!.ids(), all.b!.ids(), jobs()]).toEqual([['open'], [], ALL]);
});

const stores = (): Held => Object.fromEntries(NAMES.map((name) => [name, fakeStore(HELD[name])]));
test('asked for one model: only that one gets a job, and the ids stay written down for the others', async () => {
  await purge(stores(), 'a');
  expect([jobs(), vectorsToRemove(sqlite).sort()]).toEqual([[`${ID} a`, ...ITS, `${NEXT} a`], [ID, NEXT, GONE]]);
});
test('a note that is marked as a copy of another gets no job, as in a run', async () => {
  sqlite.query('UPDATE oracle_documents SET superseded_reason = ? WHERE id = ?').run(DUP_REASON, NEXT);
  await purge(stores());
  expect(jobs()).toEqual(ALL.slice(0, 2));
});
test('a job that could not be written: the ids stay written down, and the next time finishes it', async () => {
  sqlite.exec("CREATE TRIGGER no_job BEFORE INSERT ON indexing_jobs BEGIN SELECT RAISE(ABORT, 'locked'); END");
  const all = stores();
  try { await purge(all); } finally { sqlite.exec('DROP TRIGGER no_job'); }
  expect([jobs(), vectorsToRemove(sqlite).sort()]).toEqual([ITS, [ID, NEXT]]);
  await purge(all);
  expect([jobs(), vectorsToRemove(sqlite)]).toEqual([ALL, []]);
});

test('a table of a store that has no metadata is judged by the words, and one it cannot say more of goes', () => {
  const file = path.join(tempDir('arra-id-again-'), 'vectors.db'), db = new Database(file);
  db.exec('CREATE TABLE plain_meta (id TEXT, document TEXT)');
  for (const [id, text] of [[ID, NEW], ['open', 'a pier'], ['nobody_0', OLD]]) db.query('INSERT INTO plain_meta VALUES (?, ?)').run(id!, text!);
  db.close();
  expect(leftInSqliteVec([file], judgeFor(sqlite, repoRoot)).map(({ ids }) => ids)).toEqual([[ID, 'nobody_0']]);
});

test('the files on this disk, of both engines, whatever collection they are in', async () => {
  const dir = tempDir('arra-id-again-'), open = [(name: string) => new SqliteVecAdapter(name, path.join(dir, 'vectors.db'), embedder), (name: string) => new LanceDBAdapter(name, path.join(dir, 'lancedb'), embedder)];
  for (const make of open) for (const name of NAMES) { const store = make(name); await store.connect(); await store.ensureCollection(); await store.addDocuments(HELD[name] as never); await store.close(); }
  const files = vectorFilesIn(dir), left = (all = files) => countPrivateLeft(sqlite, repoRoot, all).vectors, onlySqlite = { ...files, lance: [] };
  expect((await findVectors(sqlite, repoRoot, files)).map(({ engine, collection, ids }) => [engine, collection, ids.length])).toEqual(
    [['sqlite-vec', 'a', 2], ['sqlite-vec', 'a_entities', 1], ['sqlite-vec', 'b_entities', 1], ['lancedb', 'a', 2], ['lancedb', 'a_entities', 1], ['lancedb', 'b_entities', 1]]);
  expect([left(), left(onlySqlite)]).toEqual([3, 3]);
  expect((await cleanVectorFiles(sqlite, repoRoot, files)).removed).toBe(8);
  for (const make of open) for (const name of NAMES) { const store = make(name); await store.connect(); expect([name, (await store.getAllMetadata()).ids]).toEqual([name, KEPT[name]]); await store.close(); }
  expect([left(), left(onlySqlite), jobs()]).toEqual([3, 1, ITS]); // health does not look into LanceDB: it may have one until every store has answered
  vectorsRemoved(sqlite, []);
  expect(left()).toBe(0);
}, 30_000);
