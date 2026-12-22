// A test run leaves the database alone that the shell points at (tests/preload-own-data-dir.ts). Proven, not read from the config:
// a second `bun test` empties a table, itself and in a child, with every name for a database set to one that has rows.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { removeAtEnd, tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = resolve(import.meta.dir, '../..');

const names = (file: string, dir: string): Array<Record<string, string>> => [
  { ORACLE_DB_PATH: file, ORACLE_DATA_DIR: dir }, { DATABASE_URL: `file://${file}`, ORACLE_DATA_DIR: dir }, { DATABASE_URL: file, NODE_ENV: 'production' },
];
test.each([['.', 0], ['.', 1], ['.', 2], ['cli', 0], ['tests', 1]] as const)('from %s, with the names of case %i: a test that empties a table does not reach the database of the shell', async (from, which) => {
  const dir = tempDir('arra-shell-data-'), file = join(dir, 'oracle.db');
  const shell = new Database(file);
  shell.run('CREATE TABLE member_tokens (id TEXT)');
  shell.run("INSERT INTO member_tokens VALUES ('keep-me')");
  const probeDir = removeAtEnd(join(ROOT, 'tests/build', `.own-database-${process.pid}-${crypto.randomUUID().slice(0, 8)}`)), seen = join(dir, 'seen.json');
  mkdirSync(probeDir);
  await Bun.write(join(probeDir, 'probe.test.ts'), `
    import { test } from 'bun:test';
    import { writeFileSync } from 'node:fs';
    import { createDatabase, db, memberTokens } from '@/db/index.ts';
    test('empties a table', () => {
      db.delete(memberTokens).run();
      createDatabase().db.delete(memberTokens).run();
      const child = Bun.spawnSync([process.execPath, '-e', "import { DB_PATH } from '@/config.ts'; console.log(DB_PATH)"], { cwd: ${JSON.stringify(ROOT)}, env: { ...process.env } });
      writeFileSync(${JSON.stringify(seen)}, JSON.stringify([child.stdout.toString().trim(), process.env.ORACLE_DATA_DIR]));
    });`);
  const run = Bun.spawnSync([process.execPath, 'test', '--isolate', join(probeDir, 'probe.test.ts')], {
    cwd: join(ROOT, from), env: { ...process.env, ...names(file, dir)[which] }, stdout: 'pipe', stderr: 'pipe',
  });
  expect({ code: run.exitCode, out: run.exitCode ? run.stderr.toString().slice(-600) : '' }).toEqual({ code: 0, out: '' });
  expect(shell.query('SELECT id FROM member_tokens').all()).toEqual([{ id: 'keep-me' }]);
  const [childOpens, dataDir] = await Bun.file(seen).json() as [string, string];
  expect(dataDir).not.toBe(dir);
  expect(childOpens).toBe(join(dataDir, 'oracle.db'));
}, 30_000);

test('the preload runs before anything that could open a database', async () => {
  const { test: config } = Bun.TOML.parse(await Bun.file(join(ROOT, 'bunfig.toml')).text()) as { test: { preload: string[] } };
  expect(config.preload[0]).toBe('./tests/preload-own-data-dir.ts');
});

test('each folder with tests that has its own bunfig, or could be the current folder, has the preload too', async () => {
  for (const folder of ['cli', 'frontend', 'tools/maw-plugin', 'workers/mcp', 'tests']) {
    const { test: config } = Bun.TOML.parse(await Bun.file(join(ROOT, folder, 'bunfig.toml')).text()) as { test: { preload: string[] } };
    expect(resolve(ROOT, folder, config.preload[0]!)).toBe(join(ROOT, 'tests/preload-own-data-dir.ts'));
  }
});
