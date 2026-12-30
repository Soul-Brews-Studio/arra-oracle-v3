// A test run writes no note into the folders the shell names (#3481: a live notes folder got over a thousand made-up files).
// The "real" folders are made up here and handed to the child by name, so this does not lean on whoever runs this test.
import { expect, test } from 'bun:test';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = resolve(import.meta.dir, '../..');
/** Tests that wrote there: they load the config before they name a folder of their own, or learn "a decision". */
const WRITERS = ['unit/tools/learn-private-no-embed.test.ts', 'unit/content-types/learn-provenance.test.ts', 'unit/tools/tier-tool-keeps-who-said-it.test.ts'];

function madeUpShell() {
  const real = tempDir('arra-real-folders-');
  for (const dir of ['home/.arra-oracle-v2/ψ', 'data/ψ', 'notes/ψ']) mkdirSync(join(real, dir), { recursive: true });
  const env = {
    ...process.env, HOME: join(real, 'home'), ORACLE_DATA_DIR: join(real, 'data'), ORACLE_REPO_ROOT: join(real, 'notes'),
    ORACLE_DB_PATH: join(real, 'data/oracle.db'), DATABASE_URL: '', ORACLE_HTTP_URL: 'http://127.0.0.1:1',
  };
  const files = () => (readdirSync(real, { recursive: true }) as string[]).filter((path) => statSync(join(real, path)).isFile() && !/^home\/(?:Library|\.bun\/install\/cache)\//.test(path)); // bun's own compile cache, on macOS and on Linux
  return { env, files };
}
const bunTest = (from: string, env: Record<string, string | undefined>) => {
  const run = Bun.spawnSync([process.execPath, 'test', '--isolate', ...WRITERS.map((file) => join(ROOT, 'tests', file))], { cwd: join(ROOT, from), env, stdout: 'pipe', stderr: 'pipe' });
  return { code: run.exitCode, out: run.stderr.toString() };
};

test.each(['.', 'tests'])('from %s the tests that learn pass and leave the folders of the shell empty', (from) => {
  const shell = madeUpShell(), run = bunTest(from, shell.env);
  expect(shell.files()).toEqual([]);
  expect({ code: run.code, out: run.code ? run.out.slice(-1500) : '' }).toEqual({ code: 0, out: '' });
}, 60_000);

test.each(['tests/unit/tools', 'tests/build'])('from %s, which has no bunfig.toml, the run is refused and nothing is written', (from) => {
  const shell = madeUpShell(), run = bunTest(from, shell.env);
  expect(shell.files()).toEqual([]);
  expect(run.code).not.toBe(0);
  expect(run.out).toContain('without the test preload');
}, 60_000);
