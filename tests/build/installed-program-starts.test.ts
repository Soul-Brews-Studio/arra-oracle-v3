/**
 * `bun add -g github:Soul-Brews-Studio/arra-oracle-v3` puts this package into a node_modules folder. There the `@/` alias of
 * tsconfig.json is found from src/ and bin/, but not from cli/, whose tsconfig.json only extends the root one: one such import
 * and no arra command starts any more, while every test run from a checkout stays green.
 */
import { expect, test } from 'bun:test';
import { cpSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = resolve(import.meta.dir, '../..');
const bins = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).bin as Record<string, string>;

/** The package as it lies after an install: a copy, because bun looks at the real path of a link. */
function installed(): string {
  const at = join(tempDir('arra-installed-'), 'node_modules', 'arra-oracle-v3');
  mkdirSync(at, { recursive: true });
  for (const part of ['package.json', 'tsconfig.json', 'bin', 'cli', 'src']) {
    cpSync(join(ROOT, part), join(at, part), { recursive: true, filter: (from) => !from.includes('/node_modules') });
  }
  symlinkSync(join(ROOT, 'node_modules'), join(at, 'node_modules'));
  return at;
}

test('every program of package.json that prints and ends does so from a node_modules folder', () => {
  const at = installed();
  const home = tempDir('arra-installed-home-');
  const env = { PATH: process.env.PATH ?? '', HOME: home, ORACLE_DATA_DIR: join(home, 'data'), ORACLE_REPO_ROOT: home };
  const asks: Record<string, string[]> = { 'cli/src/cli.ts': ['--version'], 'bin/arra.ts': ['--help'] };
  const seen = new Set<string>();
  for (const [name, file] of Object.entries(bins)) {
    const program = file.replace(/^\.\//, '');
    if (!asks[program]) continue; // src/index.ts is the stdio MCP server: it waits for its client
    seen.add(program);
    const run = Bun.spawnSync([process.execPath, join(at, program), ...asks[program]], { cwd: home, env, stdout: 'pipe', stderr: 'pipe' });
    expect({ name, code: run.exitCode, error: run.exitCode ? run.stderr.toString().slice(0, 400) : '' }).toEqual({ name, code: 0, error: '' });
  }
  expect([...seen].sort()).toEqual(Object.keys(asks).sort());
}, 30_000);

test('no file of cli/src uses the @/ alias', () => {
  const using = [...new Bun.Glob('cli/src/**/*.ts').scanSync(ROOT)].filter((file) => /(?:from|import\()\s*['"]@\//.test(readFileSync(join(ROOT, file), 'utf8')));
  expect(using).toEqual([]);
});

/** Installing arra brings each of these along: a package that only a worker or a tool uses belongs in that folder's own package.json. */
test('every dependency of the package is imported by the program', () => {
  const peers = ['zod']; // the MCP SDK wants it beside itself
  const dependencies = Object.keys(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies);
  const text = ['src', 'cli/src', 'bin'].flatMap((dir) => [...new Bun.Glob(`${dir}/**/*.ts`).scanSync(ROOT)]).map((file) => readFileSync(join(ROOT, file), 'utf8')).join('\n');
  const imported = (name: string) => new RegExp(`(?:from|import|import\\(|require\\()\\s*['"]${name.replace(/[/.]/g, '\\$&')}(?:/[^'"]*)?['"]`).test(text);
  expect(imported('elysia')).toBe(true); // the search itself finds something
  expect(dependencies.filter((name) => !imported(name) && !peers.includes(name))).toEqual([]);
  expect(imported('agents')).toBe(false);
});
