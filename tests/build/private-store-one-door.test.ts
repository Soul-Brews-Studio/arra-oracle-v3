/**
 * Who may open a vector store that is still behind its switch (#3436). lance-store.ts asks nobody for a token, so its
 * ways into the private root have one caller each on the way to private-store.ts, which checks the token first. Who may ask
 * private-store.ts is a short list too: the two searches and the job. A cache, a statistic, the tier list or anything else that
 * could hand a private answer to another reader is not on it.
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
  expect(naming('lance-store')).toEqual(['src/cli/commands/private-store-cli.ts', 'src/mcp/server.ts', 'src/server.ts', 'src/vector/lance-change.ts', 'src/vector/private-search.ts', 'src/vector/private-store.ts']);
  for (const file of ['src/server.ts', 'src/mcp/server.ts']) expect(readFileSync(join(ROOT, file), 'utf8')).toMatch(/import \{ shutDownLanceStores \} from '[./]+\/vector\/lance-store\.ts';/);
  // The commands only close what they opened.
  expect(readFileSync(join(ROOT, 'src/cli/commands/private-store-cli.ts'), 'utf8')).toContain("import { closeLanceStores } from '@/vector/lance-store.ts';");
  expect(readFileSync(join(ROOT, 'src/vector/private-search.ts'), 'utf8')).toContain("import type { LanceHit } from './lance-store.ts';");
  expect(naming('openPrivateTable')).toEqual(['src/vector/lance-change.ts', 'src/vector/lance-store.ts']);
  expect(naming('lance-change')).toEqual(['src/vector/lance-store.ts', 'src/vector/private-store.ts']);
});

test('who reads and who writes a private store', () => {
  expect(naming('privateStoreFor')).toEqual(['src/cli/private-store/backup.ts', 'src/cli/private-store/store-state.ts', 'src/vector/private-search.ts', 'src/vector/private-store.ts']);
  expect(naming('privateVectorHits')).toEqual(['src/routes/search/tenant-hybrid.ts', 'src/tools/search/handler.ts', 'src/vector/private-search.ts']);
  expect(naming('changePrivateStore')).toEqual(['src/vector/private-catch-up.ts', 'src/vector/private-store.ts']);
  // The person-run commands: a copy of a store, and the lock, for backup and restore only.
  expect(naming('privateStoreCopy')).toEqual(['src/cli/private-store/backup.ts', 'src/cli/private-store/restore.ts', 'src/vector/private-store.ts']);
  expect(naming('underPrivateStoreLock')).toEqual(['src/cli/private-store/backup.ts', 'src/cli/private-store/restore.ts', 'src/vector/private-store.ts']);
  expect(naming('underStoreLock')).toEqual(['src/vector/lance-change.ts', 'src/vector/private-store.ts']);
  expect(naming('private-store.ts')).toEqual(['src/cli/private-store/backup.ts', 'src/cli/private-store/restore.ts', 'src/cli/private-store/store-state.ts', 'src/routes/search/tenant-hybrid.ts', 'src/tools/learn.ts', 'src/tools/search/handler.ts', 'src/vector/lance-store.ts', 'src/vector/private-catch-up.ts', 'src/vector/private-search.ts']);
  expect(naming('lanceStoreFor')).toEqual(['src/vector/lance-store.ts']);
  expect(naming('runAsOpenedPrivateSpace')).toEqual(['src/cli/private-store/context.ts', 'src/middleware/private-token-mark.ts', 'src/vector/private-catch-up.ts']);
});

test('who calls the commands: no route, no tool, only the command line', () => {
  expect(naming('privateStoreCommand')).toEqual(['src/cli/commands/private-store-cli.ts', 'src/cli/index.ts']);
  expect(naming('private-store-cli')).toEqual(['src/cli/index.ts']);
  // The commands' own helpers lead to a private store too: nothing outside src/cli imports them.
  for (const word of ["'@/cli/private-store/", '../cli/private-store/']) expect(naming(word).filter((file) => !file.startsWith('src/cli/'))).toEqual([]);
});
