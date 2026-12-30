// A script that a test writes into a temp dir finds no node_modules there: bun then downloads each package it names, on every run.
// Such a script names a package by its full path (sdk() in tests/mcp/support/external-server.ts).
import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
/** Imports of a package by name inside a template text that is written to a file. */
export const packagesInScripts = (source: string): string[] =>
  [...source.matchAll(/write(?:FileSync)?\([^`;]*`((?:[^`\\]|\\.)*)`/g)].flatMap(([, script]) => [...script!.matchAll(/from ['"](@[\w-]+\/[^'"]+)['"]/g)].map((found) => found[1]!));

test('no test writes a script that imports a scoped package by its name and runs outside the repo', async () => {
  const found: string[] = [];
  for await (const file of new Glob('tests/**/*.ts').scan(ROOT)) {
    for (const name of packagesInScripts(await Bun.file(join(ROOT, file)).text())) found.push(`${file}: ${name}`);
  }
  expect(found).toEqual([]);
});

test('the search sees such an import, and not the full path', () => {
  const write = 'writeFileSync(file, `';
  expect(packagesInScripts(`${write}\nimport { x } from '@zz/made-up/x.js';\n\`)`)).toEqual(['@zz/made-up/x.js']);
  expect(packagesInScripts(`${write}\nimport { x } from \${sdk('x.js')};\n\`)`)).toEqual([]);
});
