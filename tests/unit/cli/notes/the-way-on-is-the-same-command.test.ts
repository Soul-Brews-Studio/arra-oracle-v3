// The move could not finish the vector stores: another program had one open. It says NOT FINISHED and names the command that finishes: the same move once more,
// with a new folder for its own backup, whole as printed. Not `vectors purge-private`: that one goes by the rows of the private spaces, and does more than the move.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { fullBackup } from '@tests/_support/full-backup-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, fileOf, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';

const REPO = path.resolve(import.meta.dir, '../../../..'), NOTE = 'learning_2026-12-03_mossgate', COPY = `${NOTE}_0`, text = longText('mossgate');
const box = tempDir("arra-way-on-it's-");
const shell = (command: string) => { const child = Bun.spawnSync(['sh', '-c', command.replace(/\bbun run /, () => `'${process.execPath}' run `)], { env, cwd: REPO }); return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() }; };
const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

let servers = 0, server = '', store = '', env: Record<string, string | undefined> = {};
/** A server of its own with one private note in the shared folder, an indexer's copy of it, and that copy's vectors; its full backup. */
async function made(): Promise<string> {
  server = path.join(box, `server${servers += 1}`); store = path.join(server, 'vectors.db');
  env = { ...process.env, NODE_ENV: 'test', ORACLE_DATA_DIR: server, ORACLE_REPO_ROOT: server };
  delete env.ORACLE_DB_PATH;
  clear(); oldNote(NOTE, text);
  seed({ id: COPY, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: text });
  fs.cpSync(path.join(repoRoot, 'ψ'), path.join(server, 'ψ'), { recursive: true });
  dbMod.sqlite.query('VACUUM INTO ?').run(path.join(server, 'oracle.db'));
  const vectors = new SqliteVecAdapter('notes', store, { name: 'fake', dimensions: 4, embed: async (texts: string[]) => texts.map((item, i) => [item.length, i, 1, 0]) } as never);
  await vectors.connect(); await vectors.ensureCollection();
  await vectors.addDocuments([COPY, `${COPY}__chunk_1`].map((id) => ({ id, document: text, metadata: { tenant_id: 'default', type: 'learning' } })) as never);
  await vectors.close();
  return fullBackup(server, `${server}-full`);
}

test('a file that cannot be moved: the same command, whole, once the cause is put right', async () => {
  const full = await made(), backup = path.join(box, 'own-files'), folder = path.join(server, path.dirname(fileOf(NOTE)));
  fs.chmodSync(folder, 0o555); // nothing can be taken away here
  const first = (() => { try { return shell(`bun run src/cli/index.ts notes move-private-files --apply --backup ${quoted(backup)} --full-backup ${quoted(full)}`); } finally { fs.chmodSync(folder, 0o755); } })();
  expect([first.code, first.text]).toEqual([1, expect.stringContaining('NOT FINISHED: 1 file(s) could not be moved')]);
  const command = /bun run src\/cli\/index\.ts notes move-private-files --apply .*$/m.exec(first.text)?.[0] ?? '';
  expect(command).toContain(`--backup ${quoted(`${backup}-2`)}`);
  expect(shell(command)).toEqual({ code: 0, text: expect.not.stringContaining('NOT FINISHED') });
  expect(fs.existsSync(path.join(server, fileOf(NOTE)))).toBe(false);
}, 40_000);

test('NOT FINISHED prints the move itself with a new backup folder, and that command finishes', async () => {
  const full = await made(), backup = path.join(box, 'own'), busy = new Database(store);
  busy.exec('BEGIN'); busy.query('SELECT count(*) FROM notes_meta').get(); // a reader: nobody can write until it ends
  const first = shell(`bun run src/cli/index.ts notes move-private-files --apply --backup ${quoted(backup)} --full-backup ${quoted(full)}`);
  busy.exec('COMMIT'); busy.close();
  expect([first.code, first.text]).toEqual([1, expect.stringContaining('NOT FINISHED')]);
  expect(first.text).not.toContain('purge-private');
  const command = /bun run src\/cli\/index\.ts notes move-private-files --apply .*$/m.exec(first.text)?.[0] ?? '';
  expect(command).toContain(`--backup ${quoted(`${backup}-2`)} --full-backup ${quoted(full)}`);
  expect(shell(command)).toEqual({ code: 0, text: expect.not.stringContaining('NOT FINISHED') });
  expect(fs.readFileSync(store).includes('mossgate')).toBe(false);
  const db = new Database(path.join(server, 'oracle.db'), { readonly: true });
  try { expect(db.query("SELECT value FROM settings WHERE key = 'private_vectors_to_remove'").get()).toBeNull(); } finally { db.close(); }
}, 40_000);
