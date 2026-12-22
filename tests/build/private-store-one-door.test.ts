/**
 * Who may open a vector store that is still behind its switch (#3436). lance-store.ts asks nobody for a token, so its
 * way into the private root has one caller, private-store.ts, which checks the token first. Until the read step lands
 * nothing calls either opener; that step changes the second list on purpose.
 */
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const sources = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src', 'cli', 'scripts', 'tools', 'workers'], { cwd: ROOT, encoding: 'utf8' }).split('\n'))]
  .filter((file) => /\.[cm]?[jt]sx?$/.test(file));
const naming = (word: string) => sources.filter((file) => { try { return readFileSync(join(ROOT, file), 'utf8').includes(word); } catch { return false; } }).sort();

test('only private-store.ts asks for the private root', () => {
  expect(naming('lanceStoreInPrivateRoot')).toEqual(['src/vector/lance-store.ts', 'src/vector/private-store.ts']);
  // `import *` or a dynamic import would reach it without naming it: every file that imports the module is known.
  expect(naming('lance-store')).toEqual(['src/lifecycle/shutdown-stores.ts', 'src/vector/private-store.ts']);
  expect(readFileSync(join(ROOT, 'src/lifecycle/shutdown-stores.ts'), 'utf8')).toContain("import { closeLanceStores } from '@/vector/lance-store.ts';");
});

test('nothing opens either store yet', () => {
  expect(naming('privateStoreFor')).toEqual(['src/vector/private-store.ts']);
  expect(naming('lanceStoreFor')).toEqual(['src/vector/lance-store.ts']);
  expect(naming('runAsOpenedPrivateSpace')).toEqual(['src/middleware/private-token-mark.ts']);
});
