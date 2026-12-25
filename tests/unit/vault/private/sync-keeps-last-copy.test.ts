// A sync replaces or removes a vault file only when a commit has its bytes, and never a note that lives in the vault itself.
import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { seed } from '@tests/_support/note-writers-kit.ts';
import { bare, git, has, makeRepo, makeVault, put, textAt, vault } from './_kit.ts';

const { syncVault } = await import('@/vault/handler.ts');
const { gitHistory } = await import('@/vault/git-history.ts');
const home = path.join(vault, 'github.com/acme/app');
const at = (name: string) => `ψ/memory/learnings/2026-12-01_${name}.md`;
let app: string;

beforeAll(() => { makeVault(); app = makeRepo('app'); put(app, at('first'), 'first\n'); syncVault({ repoRoot: app }); });

test('a vault note no commit has is not removed; one a commit has is', () => {
  put(app, at('leaves'), 'leaves\n'); syncVault({ repoRoot: app });
  Bun.spawnSync(['rm', path.join(app, at('leaves'))]);
  put(home, at('only-here'), 'only here\n');
  for (const dryRun of [true, false]) expect(syncVault({ repoRoot: app, dryRun })).toMatchObject({ deleted: 1, kept: 1 });
  expect(textAt(home, at('only-here'))).toBe('only here\n');
  expect(has(home, at('leaves'))).toBe(false);
});

test('a note oracle_learn wrote into the vault stays, committed or not, and is not written over', () => {
  put(home, at('learned'), 'learned in the vault\n');
  seed({ id: 'learning_2026-12-01_learned', sourceFile: `github.com/acme/app/${at('learned')}`, createdBy: 'oracle_learn' });
  put(app, at('learned'), 'another note with the same name\n');
  for (let run = 0; run < 3; run += 1) syncVault({ repoRoot: app });
  expect(textAt(home, at('learned'))).toBe('learned in the vault\n');
  Bun.spawnSync(['rm', path.join(app, at('learned'))]);
  for (let run = 0; run < 2; run += 1) syncVault({ repoRoot: app });
  expect(textAt(home, at('learned'))).toBe('learned in the vault\n');
});

test('a handoff in the vault stays: nothing says where it was written', () => {
  put(home, 'ψ/inbox/handoff/2026-12-01_10-00_tide.md', 'tide\n');
  for (let run = 0; run < 3; run += 1) syncVault({ repoRoot: app });
  expect(textAt(home, 'ψ/inbox/handoff/2026-12-01_10-00_tide.md')).toBe('tide\n');
});

test('an edit in the vault nobody committed is not written over: the sync commits it first', () => {
  put(home, at('first'), 'edited in the vault\n');
  put(app, at('first'), 'edited in the repo\n');
  const dry = syncVault({ repoRoot: app, dryRun: true });
  expect(dry.modified).toBe(0);
  expect(syncVault({ repoRoot: app }).kept).toBe(dry.kept);
  expect(textAt(home, at('first'))).toBe('edited in the vault\n');
  syncVault({ repoRoot: app });
  expect(textAt(home, at('first'))).toContain('edited in the repo');
  expect(git(bare, 'log', '--all', '-p', '--format=')).toContain('edited in the vault');
});

test('the history knows the bytes of a commit, not those of the work tree', () => {
  put(vault, 'loose.md', 'never committed\n');
  const history = gitHistory(vault);
  expect([history.holds('the vault\n'), history.holds('never committed\n'), gitHistory(path.dirname(bare)).holds('the vault\n')]).toEqual([true, false, false]);
});
