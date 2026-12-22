// A test run leaves the database alone that the shell points at (tests/preload-own-data-dir.ts). Proven, not read from the config:
// a second `bun test` runs a test that empties a table, with ORACLE_DB_PATH and ORACLE_DATA_DIR set to a database that has rows.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { removeAtEnd, tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = resolve(import.meta.dir, '../..');

test('a test that empties a table without naming a database does not reach the one in the environment', async () => {
  const dir = tempDir('arra-shell-data-'), file = join(dir, 'oracle.db');
  const shell = new Database(file);
  shell.run('CREATE TABLE member_tokens (id TEXT)');
  shell.run("INSERT INTO member_tokens VALUES ('keep-me')");
  const probeDir = removeAtEnd(join(ROOT, 'tests/build', `.own-database-${process.pid}`)), seen = join(dir, 'seen.json');
  mkdirSync(probeDir);
  await Bun.write(join(probeDir, 'probe.test.ts'), `
    import { test } from 'bun:test';
    import { writeFileSync } from 'node:fs';
    import { db, memberTokens } from '@/db/index.ts';
    test('empties a table', () => {
      db.delete(memberTokens).run();
      writeFileSync(${JSON.stringify(seen)}, JSON.stringify([process.env.ORACLE_DB_PATH ?? null, process.env.ORACLE_DATA_DIR]));
    });`);
  const run = Bun.spawnSync([process.execPath, 'test', '--isolate', join(probeDir, 'probe.test.ts')], {
    cwd: ROOT, env: { ...process.env, ORACLE_DB_PATH: file, ORACLE_DATA_DIR: dir }, stdout: 'pipe', stderr: 'pipe',
  });
  expect({ code: run.exitCode, out: run.exitCode ? run.stderr.toString().slice(-600) : '' }).toEqual({ code: 0, out: '' });
  expect(shell.query('SELECT id FROM member_tokens').all()).toEqual([{ id: 'keep-me' }]);
  const [dbPath, dataDir] = await Bun.file(seen).json() as [string | null, string];
  expect(dbPath).toBeNull();
  expect(dataDir).not.toBe(dir);
}, 30_000);

test('the preload runs before anything that could open a database', async () => {
  const { test: config } = Bun.TOML.parse(await Bun.file(join(ROOT, 'bunfig.toml')).text()) as { test: { preload: string[] } };
  expect(config.preload[0]).toBe('./tests/preload-own-data-dir.ts');
});
