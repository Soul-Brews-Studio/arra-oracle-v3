// Beside a running server a dry run reads a copy of oracle.db, with every private note in it, in a folder of the system's temp dir. Stopped with Ctrl-C it left
// that folder there. The `vectors` commands took theirs away; the move and the undo do it too, and all of them also when the terminal is closed.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { clear, dbMod, move, oldNote, repoRoot } from '@tests/_support/move-notes-kit.ts';

const CLI = path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), box = tempDir('arra-stopped-'), server = path.join(box, 'server');
clear(); oldNote('learning_2026-12-03_mossgate');
const backup = path.join(box, 'own'); move(undefined, { backup });
fs.cpSync(path.join(repoRoot, 'ψ'), path.join(server, 'ψ'), { recursive: true });
dbMod.sqlite.query('VACUUM INTO ?').run(path.join(server, 'oracle.db'));
const live = new Database(path.join(server, 'oracle.db')); // the running server: its last rows are in the -wal
live.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0'); live.query("INSERT INTO settings (key, value, updated_at) VALUES ('padding', hex(randomblob(12000000)), 1)").run();

let runs = 0;
/** One run, stopped from outside as soon as its copy is there. A signal reaches it at its next `await`: one that is done before that ends as always. */
async function stopped(args: readonly string[], signal: 'SIGINT' | 'SIGTERM' | 'SIGHUP') {
  const tmp = path.join(box, `tmp${runs += 1}`); fs.mkdirSync(tmp);
  const child = Bun.spawn([process.execPath, 'run', CLI, ...args], { env: { ...process.env, NODE_ENV: 'test', TMPDIR: tmp, ORACLE_DATA_DIR: server, ORACLE_REPO_ROOT: server, ORACLE_DB_PATH: path.join(server, 'oracle.db') }, stdout: 'ignore', stderr: 'ignore' });
  let done = false; void child.exited.then(() => { done = true; });
  while (!done && !(fs.readdirSync(tmp, { recursive: true }) as string[]).some((name) => name.endsWith('.db'))) await Bun.sleep(1);
  if (!done) child.kill(signal);
  await child.exited;
  return { code: child.exitCode, left: fs.readdirSync(tmp).filter((name) => name.startsWith('arra-')) };
}

for (const [what, args] of [['the move', ['notes', 'move-private-files']], ['the undo', ['notes', 'undo-move', '--backup', backup]], ['purge-private', ['vectors', 'purge-private']]] as const) for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const) {
  test(`the dry run of ${what}, stopped by ${signal}: its copy of the database is gone`, async () => {
    for (let n = 0; n < 3; n += 1) {
      const end = await stopped(args, signal);
      expect(end).toEqual({ code: end.code === 0 ? 0 : code, left: [] });
      if (end.code === code) return;
    }
  }, 60_000);
}
