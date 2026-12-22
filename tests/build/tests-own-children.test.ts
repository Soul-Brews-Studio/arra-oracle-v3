// A test started by hand from a folder without a bunfig runs no preload. What it starts with `{ ...process.env }` must still not
// reach the database or the server of the shell (src/config/test-preload-guard.ts, #3481).
import { expect, test } from 'bun:test';
import { mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { removeAtEnd, tempDir } from '@tests/_support/temp-dir.ts';
import { assertTestTarget, PRELOAD_MARK } from '@/config/test-preload-guard.ts';

const ROOT = resolve(import.meta.dir, '../..');
const LIVE = '/srv/arra-made-up/live.db';
const inTemp = ['/private/', realpathSync(tmpdir())].some((dir) => realpathSync(ROOT).startsWith(dir)); // then no file of the checkout is "outside"
const REFUSED = 'NODE_ENV=test without the test preload';

test('only a child of a test without the mark is refused, and only for a real target', () => {
  const env = { NODE_ENV: 'test' };
  expect(() => assertTestTarget(LIVE, env)).toThrow(REFUSED);
  for (const name of ['ORACLE_HTTP_URL', 'ORACLE_API', 'NEO_ARRA_API']) expect(() => assertTestTarget(undefined, { ...env, [name]: 'http://live.invalid' })).toThrow(name);
  for (const db of [':memory:', join(tempDir('arra-target-'), 'a.db'), '/tmp/a.db']) expect(() => assertTestTarget(db, env)).not.toThrow();
  expect(() => assertTestTarget(LIVE, { ...env, [PRELOAD_MARK]: '1' })).not.toThrow();
  for (const NODE_ENV of [undefined, '', 'production', 'development']) expect(() => assertTestTarget(LIVE, { NODE_ENV, ORACLE_API: 'http://live.invalid' })).not.toThrow();
});

test.skipIf(inTemp).each([
  ['the database', 'src/config.ts', { ORACLE_DB_PATH: '<live>' }],
  ['the database by its url', 'src/config.ts', { DATABASE_URL: 'file://<live>' }],
  ['the server, over MCP', 'src/index.ts', { ORACLE_HTTP_URL: 'http://live.invalid:1' }],
  ['the server, by the CLI', 'cli/src/lib/config.ts', { ORACLE_API: 'http://live.invalid:1' }],
])('without the preload, %s of the shell is refused in a child', async (_what, entry, shell) => {
  const dir = tempDir('arra-no-preload-'), seen = join(dir, 'seen.json');
  const probeDir = removeAtEnd(join(ROOT, 'tests/build', `.own-children-${process.pid}-${crypto.randomUUID().slice(0, 8)}`));
  mkdirSync(probeDir);
  await Bun.write(join(probeDir, 'live.db'), ''); // stands for a real one: it exists and lies outside the temp dir
  const call = entry.startsWith('cli/') ? '.then((m) => m.resolveOracleApiBase())' : '';
  await Bun.write(join(probeDir, 'probe.test.ts'), `
    import { test } from 'bun:test';
    import { writeFileSync } from 'node:fs';
    test('starts a program', () => {
      const child = Bun.spawnSync([process.execPath, '-e', ${JSON.stringify(`await import(${JSON.stringify(join(ROOT, entry))})${call}; console.log('went on'); process.exit(0)`)}], { env: { ...process.env }, stdin: 'ignore', timeout: 15000 });
      writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ code: child.exitCode, out: child.stdout.toString(), err: child.stderr.toString() }));
    });`);
  const env = { PATH: process.env.PATH, HOME: join(dir, 'home'), TMPDIR: dir, ORACLE_DATA_DIR: join(dir, 'data'), ...Object.fromEntries(Object.entries(shell).map(([name, value]) => [name, value.replace('<live>', join(probeDir, 'live.db'))])) };
  Bun.spawnSync([process.execPath, 'test', './probe.test.ts'], { cwd: probeDir, env });
  const child = await Bun.file(seen).json() as { code: number; out: string; err: string };
  expect(child.err).toContain(REFUSED);
  expect(child.out).not.toContain('went on');
  expect(child.code).not.toBe(0);
}, 30_000);

test('a test that starts the server or the CLI with the environment of the shell names the database', async () => {
  const listed = Bun.spawnSync(['git', 'ls-files', '-co', '--exclude-standard', 'tests', 'cli', 'tools', 'frontend'], { cwd: ROOT, env: { ...process.env } }).stdout.toString().trim().split('\n');
  const starts = [], silent = [];
  for (const file of listed.filter((name) => /\.tsx?$/.test(name) && !name.includes('/.own-') /* the probes that these tests write */ && (name.startsWith('tests/') || /\.test\./.test(name)))) {
    const text = await Bun.file(join(ROOT, file)).text().catch(() => '');
    if (!text.includes('...process.env') || !/src\/(server|index|cli\/index|indexer\/cli)\.ts|cli\/src\/cli\.ts/.test(text)) continue;
    starts.push(file);
    if (!text.includes('ORACLE_DB_PATH')) silent.push(file);
  }
  expect(starts.length).toBeGreaterThan(20);
  expect(silent).toEqual([]);
});
