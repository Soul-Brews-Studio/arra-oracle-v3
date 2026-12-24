// The move and its undo change nothing before the backup of the whole server was read back. A folder that only looks like one is no way back: a sum that
// is not right or not there, notes that are here and not in it, no vectors.db with the vectors that go. An old one that has everything is taken, with a word.
import { Database } from 'bun:sqlite';
import { beforeAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { fullBackup, sums } from '@tests/_support/full-backup-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { readFullBackup } from '@/cli/notes/full-backup.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';

const NOTE = 'learning_2026-12-03_mossgate', COPY = `${NOTE}_0`, text = longText('mossgate');
const box = tempDir('arra-hollow-'), whole = path.join(box, 'whole');
let server = whole, made = 0;
const full = (spoil: (dir: string) => void = () => {}) => { const dir = fullBackup(server, path.join(box, `full-${made += 1}`)); spoil(dir); return dir; };
const read = (dir: string) => readFullBackup(dir, { root: server, dbPath: path.join(server, 'oracle.db') });
/** SHA256SUMS without the lines on these files. */
const without = (dir: string, word: string) => { const list = path.join(dir, 'SHA256SUMS'); fs.writeFileSync(list, fs.readFileSync(list, 'utf-8').split('\n').filter((line) => !line.includes(word)).join('\n')); };
const inDb = (dir: string, sql: string) => { const db = new Database(path.join(dir, 'oracle.db')); try { db.exec(sql); } finally { db.close(); } };

beforeAll(async () => {
  clear(); oldNote(NOTE, text); oldNote('learning_2026-12-04_fernlock', longText('fernlock')); oldNote('learning_2026-12-05_openpier', longText('openpier'), 'default');
  seed({ id: COPY, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: text });
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(whole, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(path.join(whole, 'oracle.db'));
  const store = new SqliteVecAdapter('notes', path.join(whole, 'vectors.db'), { name: 'fake', dimensions: 4, embed: async (texts: string[]) => texts.map((item, i) => [item.length, i, 1, 0]) } as never);
  await store.connect(); await store.ensureCollection();
  await store.addDocuments([COPY, `${COPY}__chunk_1`, 'learning_2026-12-05_openpier'].map((id) => ({ id, document: id.startsWith(NOTE) ? text : 'openpier', metadata: { tenant_id: 'default', type: 'learning' } })) as never);
  await store.close();
});
beforeEach(() => { server = path.join(box, `server-${made += 1}`); fs.cpSync(whole, server, { recursive: true }); });

test('a whole one: two lines of numbers, the backup\'s and the server\'s', () => {
  expect(read(full())).toEqual([expect.stringMatching(/^Full backup read back, .* Rows: default 2, relic 2\. Note files: 3\.$/), 'The server now. Rows: default 2, relic 2. Note files: 3.']);
});

test.each<[string, (dir: string) => void, RegExp]>([
  ['SHA256SUMS and README.md are empty', (dir) => { for (const name of ['README.md', 'SHA256SUMS']) fs.writeFileSync(path.join(dir, name), ''); }, /has no README\.md of its own/],
  ['only SHA256SUMS is empty', (dir) => fs.writeFileSync(path.join(dir, 'SHA256SUMS'), ''), /has no SHA256SUMS of its own/],
  ['SHA256SUMS does not name the database', (dir) => without(dir, 'oracle.db'), /SHA256SUMS does not name its oracle\.db/],
  ['a line of SHA256SUMS says nothing', (dir) => fs.appendFileSync(path.join(dir, 'SHA256SUMS'), 'and so on\n'), /1 file\(s\) .* not as SHA256SUMS says/],
  ['a note file has other bytes than its sum', (dir) => fs.appendFileSync(path.join(dir, fileOf(NOTE)), 'one more word'), /1 file\(s\) .* not as SHA256SUMS says/],
  ['a file of the list is not there', (dir) => fs.renameSync(path.join(dir, fileOf(NOTE)), `${dir}.md`), /1 file\(s\) .* not as SHA256SUMS says/],
  ['a file of the list is only a link to the one the server has', (dir) => { fs.renameSync(path.join(dir, fileOf(NOTE)), `${dir}.md`); fs.symlinkSync(path.join(server, fileOf(NOTE)), path.join(dir, fileOf(NOTE))); }, /1 file\(s\) .* not as SHA256SUMS says/],
  ['a note file is there and nothing says what is in it', (dir) => without(dir, 'mossgate'), /1 note file\(s\) that are here now are not in it/],
  ['the files of the private notes are not in it', (dir) => { for (const id of [NOTE, 'learning_2026-12-04_fernlock']) fs.renameSync(path.join(dir, fileOf(id)), `${dir}.${id}`); sums(dir); }, /2 note file\(s\) that are here now are not in it/],
  ['a database from before one of the notes', (dir) => { inDb(dir, "DELETE FROM oracle_documents WHERE id = 'learning_2026-12-04_fernlock'"); sums(dir); }, /its database does not have note\(s\) that are here now: relic 1/],
  ['another database, with more notes than there are here', (dir) => { inDb(dir, "UPDATE oracle_documents SET id = 'other_' || id; INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('o', 'default', 'learning', 'o', '[]', 1, 1, 1)"); sums(dir); }, /its database does not have note\(s\) that are here now: default 2, relic 2/],
])('refused: %s', (_, spoil, why) => { expect(() => read(full(spoil))).toThrow(why); });

test('nine hours old, and everything that is here is in it: taken, and it says so', () => {
  const at = Date.now() / 1000 - 9 * 3600;
  expect(read(full((dir) => fs.utimesSync(path.join(dir, 'oracle.db'), at, at))).join('\n')).toContain('It is 9 hours old');
  expect(read(full()).join('\n')).not.toContain('hours old');
});

const run = (...args: string[]) => {
  const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: 'test', ORACLE_DATA_DIR: server, ORACLE_REPO_ROOT: server };
  delete env.ORACLE_DB_PATH;
  const child = Bun.spawnSync([process.execPath, 'run', path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), 'notes', 'move-private-files', ...args], { env });
  return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
};
const apply = (dir: string, backup: string) => run('--apply', '--backup', `${server}-${backup}`, '--full-backup', dir);

test.each<[string, (dir: string) => void, string]>([
  ['no vectors.db', (dir) => { fs.renameSync(path.join(dir, 'vectors.db'), `${dir}.vectors`); sums(dir); }, 'has no vectors.db'],
  ['a vectors.db of 0 bytes', (dir) => { fs.writeFileSync(path.join(dir, 'vectors.db'), ''); sums(dir); }, '2 of 2 vector(s) the move takes out are not in its vectors.db'],
  ['a vectors.db without one of the vectors that go', (dir) => { const db = new Database(path.join(dir, 'vectors.db')); db.query('DELETE FROM notes_meta WHERE id = ?').run(COPY); db.close(); sums(dir); }, '1 of 2 vector(s) the move takes out are not in its vectors.db'],
])('refused before anything is moved: %s', (_, spoil, why) => {
  const { code, text: says } = apply(full(spoil), 'none');
  expect([code, says]).toEqual([1, expect.stringContaining(why)]);
  expect([fs.readFileSync(path.join(server, 'oracle.db')).equals(fs.readFileSync(path.join(whole, 'oracle.db'))), fs.existsSync(path.join(server, fileOf(NOTE))), fs.existsSync(`${server}-none`)]).toEqual([true, true, false]);
});

test('the dry run reads it too when it is named: the two lines, or why the move would not start', () => {
  expect(run('--full-backup', full())).toEqual({ code: 0, text: expect.stringMatching(/Full backup read back[\s\S]*The server now\.[\s\S]*Dry run/) });
  expect(run('--full-backup', path.join(box, 'nowhere'))).toEqual({ code: 1, text: expect.stringContaining('is not there') });
  expect(run().text).not.toContain('Full backup');
});

test('the one from before the move is good for the same command once more, and for the undo, until something new is stored', () => {
  const dir = full();
  expect(apply(dir, 'one')).toEqual({ code: 0, text: expect.stringContaining('Moved 2 file(s)') });
  expect(apply(dir, 'two')).toEqual({ code: 0, text: expect.stringContaining('Moved 0 file(s)') });
  inDb(server, "INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('new', 'relic', 'learning', 'x', '[]', 1, 1, 1)");
  expect(() => read(dir)).toThrow(/note\(s\) that are here now: relic 1/);
  fs.writeFileSync(path.join(server, 'ψ/memory/learnings/new.md'), 'new');
  inDb(server, "DELETE FROM oracle_documents WHERE id = 'new'");
  expect(() => read(dir)).toThrow(/1 note file\(s\) that are here now are not in it/);
});
