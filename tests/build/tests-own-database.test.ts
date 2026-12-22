// A test run leaves the database alone that the shell points at (tests/preload-own-data-dir.ts). Proven, not read from the config:
// a second `bun test` empties a table, itself and in a child, with every name for a database set to one that has rows.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { removeAtEnd, tempDir } from '@tests/_support/temp-dir.ts';
import { spawnsWithoutEnv, startsBunWithoutEnv } from '@tests/_support/spawn-scan.ts';
import { assertTestPreload } from '@/config/test-preload-guard.ts';
import { assertNotProductionDb } from '@/db/production-db-guard.ts';
import { resolveOracleApiBase } from '../../cli/src/lib/config.ts';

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

test('each folder that has its own bunfig has the preload too', async () => {
  const listed = Bun.spawnSync(['git', 'ls-files', '-co', '--exclude-standard', '*/bunfig.toml'], { cwd: ROOT, env: { ...process.env } }).stdout.toString().trim().split('\n');
  expect(listed).toContain('tests/bunfig.toml');
  for (const file of listed) {
    const { test: config } = Bun.TOML.parse(await Bun.file(join(ROOT, file)).text()) as { test: { preload: string[] } };
    expect(resolve(ROOT, file, '..', config.preload[0]!)).toBe(join(ROOT, 'tests/preload-own-data-dir.ts'));
  }
});

test.each(['.', 'cli', 'tests'])('from %s: no server, token, notes folder or home of the shell reaches a test, nor a child that is given env', async (from) => {
  const dir = tempDir('arra-shell-names-'), seen = join(dir, 'seen.json');
  const shell = {
    ORACLE_HTTP_URL: 'http://live.invalid:1', ORACLE_API: 'http://live.invalid:2', NEO_ARRA_API: 'http://live.invalid:3', ARRA_API: 'http://live.invalid:4',
    ORACLE_ASK_LLM_URL: 'http://live.invalid:5', ARRA_API_TOKEN: 'made-up-token', ORACLE_MCP_HTTP_TOKEN: 'made-up-token-2', OLLAMA_BASE_URL: 'http://live.invalid:6',
    ORACLE_REPO_ROOT: join(dir, 'notes'), HOME: join(dir, 'home'), GHQ_ROOT: join(dir, 'ghq'), ORACLE_VECTOR_IDENTITY_PATH: join(dir, 'identity.json'),
  };
  const probeDir = removeAtEnd(join(ROOT, 'tests/build', `.own-names-${process.pid}-${crypto.randomUUID().slice(0, 8)}`));
  mkdirSync(probeDir);
  await Bun.write(join(probeDir, 'probe.test.ts'), `
    import { test } from 'bun:test';
    import { writeFileSync } from 'node:fs';
    test('sees', () => {
      const names = ${JSON.stringify(Object.keys(shell))};
      const mine = names.map((n) => process.env[n] ?? '');
      const child = Bun.spawnSync([process.execPath, '-e', 'console.log(JSON.stringify(' + JSON.stringify(names) + '.map((n) => process.env[n] ?? "")))'], { env: { ...process.env } });
      writeFileSync(${JSON.stringify(seen)}, JSON.stringify([mine, JSON.parse(child.stdout.toString())]));
    });`);
  const run = Bun.spawnSync([process.execPath, 'test', '--isolate', join(probeDir, 'probe.test.ts')], { cwd: join(ROOT, from), env: { ...process.env, ...shell }, stdout: 'pipe', stderr: 'pipe' });
  expect({ code: run.exitCode, out: run.exitCode ? run.stderr.toString().slice(-600) : '' }).toEqual({ code: 0, out: '' });
  for (const values of await Bun.file(seen).json() as string[][]) {
    expect(Object.keys(shell).filter((name, i) => values[i] === shell[name as keyof typeof shell])).toEqual([]);
  }
}, 30_000);

test('no test starts bun without env: such a child gets the environment of the shell', () => {
  expect(spawnsWithoutEnv("Bun.spawn(['bun', 'x.ts']); Bun.spawnSync({ cmd: [process.execPath] }); Bun.spawn(['bun'], { cwd: '.' })")).toHaveLength(3);
  expect(spawnsWithoutEnv("Bun.spawn(['bun'], { env: {} }); Bun.spawn(['git', 'log']); Bun.spawnSync({ cmd: ['bun'], env })")).toEqual([]);
  expect(startsBunWithoutEnv(ROOT)).toEqual([]);
});

test('no test deletes a database name from the env of a child: a .env would fill it in again, an empty value stays', async () => {
  const found: string[] = [];
  for (const file of new Bun.Glob('tests/**/*.ts').scanSync({ cwd: ROOT })) {
    if (/'ORACLE_DB_PATH'[^\n]*\) delete (?!process\.)\w+\[/.test(await Bun.file(join(ROOT, file)).text())) found.push(file);
  }
  expect(found).toEqual([]);
});

test('without the preload a test file is refused; other programs are not; a link into a live data dir is refused', () => {
  const mark = Symbol.for('arra.tests.preload'), scope = globalThis as unknown as Record<symbol, boolean>;
  scope[mark] = false;
  try {
    expect(() => assertTestPreload('/r/a.test.ts')).toThrow('without the test preload');
    expect(() => assertTestPreload('/r/a.spec.tsx')).toThrow('without the test preload');
    expect(() => resolveOracleApiBase({ env: {} })).toThrow('without the test preload'); // the default is a real server
    expect(() => assertTestPreload('/r/src/server.ts')).not.toThrow();
  } finally { scope[mark] = true; }
  expect(() => assertTestPreload('/r/a.test.ts')).not.toThrow();
  const dir = tempDir('arra-guard-link-');
  mkdirSync(join(dir, 'live'));
  symlinkSync(join(dir, 'live'), join(dir, 'link'));
  expect(() => assertNotProductionDb(join(dir, 'link', 'oracle.db'), join(dir, 'live'))).toThrow('Refusing');
});
