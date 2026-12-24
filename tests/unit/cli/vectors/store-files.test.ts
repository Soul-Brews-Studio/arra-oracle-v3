// The move and the vector stores of this disk, with real sqlite-vec and LanceDB files: a removed copy's text is in none of
// them afterwards, neither as a row nor as bytes; a store no setting names is cleaned too; a killed run is finished.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { fullBackup } from '@tests/_support/full-backup-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, move, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { cleanVectorFiles, findVectors } from '@/cli/notes/vector-clean.ts';
import { vectorFilesIn, vectorsIn, type VectorFiles } from '@/cli/notes/vector-files.ts';
import { removeVectors } from '@/cli/notes/vector-step.ts';
import { vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';

const { sqlite } = dbMod;
const NOTE = 'learning_2026-12-03_mossgate', COPY = `${NOTE}_0`, text = longText('mossgate'), open = longText('openpier');
const embedder = { name: 'fake', dimensions: 4, embed: async (texts: string[]) => texts.map((item, i) => [item.length, i, 1, 0]) } as never;
let dir: string, files: VectorFiles;
const doc = (id: string, document: string, space = 'default') => ({ id, document, metadata: { tenant_id: space, type: 'learning' } }) as never;
async function fill(store: SqliteVecAdapter | LanceDBAdapter, docs: never[]): Promise<void> { await store.connect(); await store.ensureCollection(); await store.addDocuments(docs); await store.close(); }
/** Files of the stores that have the word in their bytes. */
const bytes = (word = 'mossgate') => (fs.readdirSync(dir, { recursive: true }) as string[]).map((name) => path.join(dir, name)).filter((file) => fs.statSync(file).isFile() && fs.readFileSync(file).includes(word)).map((file) => path.relative(dir, file));
const left = () => countPrivateLeft(sqlite, repoRoot, files);

beforeEach(async () => {
  clear();
  dir = tempDir('arra-vector-files-');
  oldNote(NOTE, text);
  seed({ id: COPY, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: text });
  seed({ id: 'open', sourceFile: 'ψ/memory/open.md', createdBy: 'indexer', content: open });
  const main = [doc(COPY, text), doc(`${COPY}__chunk_1`, text.slice(0, 300)), doc('open', open), doc('gone-long-ago', text.slice(100, 900))], entities = [doc(`${COPY}:entity:0`, 'Mossgate keeper'), doc('open:entity:0', 'Openpier keeper')];
  for (const collection of ['notes', 'not_in_any_setting']) await fill(new SqliteVecAdapter(collection, path.join(dir, 'vectors.db'), embedder), main);
  await fill(new SqliteVecAdapter('notes_entities', path.join(dir, 'vectors.db'), embedder), entities);
  await fill(new LanceDBAdapter('notes', path.join(dir, 'lancedb'), embedder), main);
  await fill(new LanceDBAdapter('notes_entities', path.join(dir, 'lancedb'), embedder), entities);
  files = vectorFilesIn(dir);
});

test('the dry run counts them, the move takes them out of both engines, health looks into the file', async () => {
  expect(files).toEqual({ sqliteVec: [path.join(dir, 'vectors.db')], lance: [path.join(dir, 'lancedb')] });
  const before = await findVectors(sqlite, repoRoot, files, [COPY]);
  expect(before.map(({ engine, collection, ids }) => [engine, collection, ids.length])).toEqual([
    ['sqlite-vec', 'not_in_any_setting', 3], ['sqlite-vec', 'notes', 3], ['sqlite-vec', 'notes_entities', 1], ['lancedb', 'notes', 3], ['lancedb', 'notes_entities', 1]]);
  move();
  expect(left().vectors).toBeGreaterThan(0);
  expect((await cleanVectorFiles(sqlite, repoRoot, files)).removed).toBe(11);
  expect(await findVectors(sqlite, repoRoot, files)).toEqual([]);
  expect(bytes().filter((file) => file.startsWith('vectors.db'))).toEqual([]);
  expect(bytes('openpier').length).toBeGreaterThan(0);
  const db = new Database(path.join(dir, 'vectors.db'), { readonly: true });
  expect([db.query('SELECT id FROM notes_meta').all(), db.query('SELECT id FROM notes_vec_rowids').all(), db.query('SELECT id FROM notes_entities_meta').all()]).toEqual([[{ id: 'open' }], [{ id: 'open' }], [{ id: 'open:entity:0' }]]);
  db.close();
});

test('killed between the delete and the rewrite: the ids stay on record and the next run rewrites the file', async () => {
  move();
  await expect(cleanVectorFiles(sqlite, repoRoot, files, () => { throw new Error('killed'); })).rejects.toThrow('killed');
  expect(vectorsToRemove(sqlite).sort()).toEqual([COPY, `${COPY}__chunk_1`, 'gone-long-ago'].sort());
  expect(left().vectors).toBe(3);
  expect((await cleanVectorFiles(sqlite, repoRoot, files)).removed).toBe(0);
  expect(bytes().filter((file) => file.startsWith('vectors.db'))).toEqual([]);
});

test('a build before this one had removed the rows and written nothing down: found by the words, and removed', async () => {
  move();
  sqlite.exec("DELETE FROM settings WHERE key = 'private_vectors_to_remove'");
  expect(left()).toMatchObject({ copies: 0, vectors: 3 });
  expect(await removeVectors(sqlite.filename, repoRoot, files, 'the same command', 'as a server')).toBe(0);
  sqlite.exec("DELETE FROM settings WHERE key = 'private_vectors_to_remove'");
  expect(left().vectors).toBe(0);
  expect(vectorsIn(await findVectors(sqlite, repoRoot, files))).toBe(0);
});

test('the command itself, on a server\'s own data dir in WAL mode: the dry run counts and writes nothing, one --apply finishes both', () => {
  const data = path.join(dir, 'server'), copy = path.join(data, 'oracle.db');
  fs.mkdirSync(data);
  for (const store of ['vectors.db', 'lancedb']) fs.cpSync(path.join(dir, store), path.join(data, store), { recursive: true });
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(data, 'ψ'), { recursive: true });
  sqlite.query('VACUUM INTO ?').run(copy);
  const db = new Database(copy); db.exec('PRAGMA journal_mode = WAL'); db.close();
  const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: 'test', ORACLE_DATA_DIR: data, ORACLE_REPO_ROOT: data }; delete env.ORACLE_DB_PATH;
  const run = (...args: string[]) => {
    const child = Bun.spawnSync([process.execPath, 'run', path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), ...args], { env });
    return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
  };
  const names = () => (fs.readdirSync(data, { recursive: true }) as string[]).sort();
  const before = names(), dry = run('notes', 'move-private-files');
  expect(dry.text).toContain('Vectors with text of a private note to remove from the vector stores: 11 (not_in_any_setting 3, notes 3, notes_entities 1, notes 3, notes_entities 1)');
  expect(names()).toEqual(before);
  const full = fullBackup(data, path.join(dir, 'full')); // of the whole server, made before
  const done = run('notes', 'move-private-files', '--apply', '--backup', path.join(dir, 'backup'), '--full-backup', full);
  expect(done.text).toContain('Moved 1 file(s)');
  expect(done.text).toContain('Vectors removed from the stores on this disk: 11');
  expect(done.text).toContain(`4 vector(s) go out of a store that no full backup has (${path.join(data, 'lancedb')})`);
  expect([done.code, done.text]).toEqual([0, expect.not.stringContaining('NOT FINISHED')]);
  expect(run('notes', 'move-private-files').text).toContain('from the vector stores: 0');
  expect(fs.readFileSync(path.join(data, 'vectors.db')).includes('mossgate')).toBe(false);
  const after = new Database(copy, { readonly: true });
  expect(after.query("SELECT value FROM settings WHERE key = 'private_vectors_to_remove'").get()).toBeNull();
  after.close();
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'backup', 'backup.json'), 'utf-8')).vectors).toContain(COPY);
}, 60_000);

test('another program has the store open: said, not finished, and still on record', async () => {
  move();
  const busy = new Database(path.join(dir, 'vectors.db')); busy.exec('PRAGMA journal_mode = WAL; BEGIN'); busy.query('SELECT count(*) FROM notes_meta').get();
  try { expect(await removeVectors(sqlite.filename, repoRoot, files, 'the same command')).toBe(1); } finally { busy.exec('COMMIT'); busy.close(); }
  expect(left().vectors).toBeGreaterThan(0);
}, 30_000);
