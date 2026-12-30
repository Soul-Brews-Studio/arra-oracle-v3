// Names are words: a shared list that names private notes stays out of the pushed repo, and so does a commit that waits there.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod } from '@tests/_support/note-writers-kit.ts';
import { git, has, headFiles, makeRepo, makeVault, movedAway, privateFiles, pushed, put, SECRET, textAt, vault } from './_kit.ts';

const { PRIVATE_SPACE_REFUSAL } = await import('@/middleware/private-spaces.ts');
const { syncVault } = await import('@/vault/handler.ts');
const { migrate } = await import('@/vault/migrate.ts');
const OVERRIDES = 'ψ/memory/tier-overrides.json';
let app: string, moved: string;

beforeAll(() => {
  makeVault();
  app = makeRepo('app');
  privateFiles(app, 'relic'); privateFiles(app, 'cove');
  put(app, 'ψ/memory/learnings/2026-12-01_open.md', 'open\n');
  put(app, 'ψ/memory/open-list.json', '["ψ/memory/learnings/2026-12-01_open.md"]\n');
  moved = 'ψ/memory/learnings/2026-12-01_trace-hushrelic.md';
  put(app, OVERRIDES, JSON.stringify({ 'ψ/memory/learnings/2026-12-01_hushcove-row.md': 'core', [moved]: 'core' }));
  put(app, 'ψ/memory/seen.jsonl', '{"id":"learning_2026-12-01_hushcove-row"}\n');
  put(app, 'ψ/memory/moves.txt', `moved ${moved} today\n`);
});

test('a sync copies no list that names a private note, also one that was moved since', () => {
  movedAway(app, 'relic', moved);
  expect(syncVault({ repoRoot: app }).leftOut).toBeGreaterThanOrEqual(3);
  expect(headFiles()).toContain('ψ/memory/open-list.json');
  expect(headFiles()).toContain('2026-12-01_open.md');
  expect(pushed()).not.toMatch(SECRET);
});

test('a migrate copies none either', () => {
  migrate({ dryRun: false });
  for (const name of ['tier-overrides.json', 'seen.jsonl', 'moves.txt']) expect(has(vault, `github.com/acme/app/ψ/memory/${name}`)).toBe(false);
  expect(pushed()).not.toMatch(SECRET);
});

test('the list the server keeps in the vault stays there and is not committed, also when somebody staged it', () => {
  put(vault, OVERRIDES, JSON.stringify({ 'ψ/memory/learnings/2026-12-01_hushcove-row.md': 'core' }));
  git(vault, 'add', '--', OVERRIDES);
  put(app, 'ψ/memory/learnings/2026-12-02_open.md', 'open two\n');
  expect(syncVault({ repoRoot: app }).dryRun).toBe(false);
  expect(textAt(vault, OVERRIDES)).toMatch(SECRET);
  expect(headFiles()).toContain('2026-12-02_open.md');
  expect(headFiles()).not.toContain('tier-overrides');
  expect(pushed()).not.toMatch(SECRET);
});

test('a commit that waits in the vault with a private file is not pushed by a sync or a migrate', () => {
  const file = 'github.com/acme/app/ψ/memory/learnings/2026-12-01_hushcove-row.md';
  put(vault, file, 'the hushcove row\n');
  git(vault, 'add', '--', file); git(vault, 'commit', '-q', '-m', 'waits');
  fs.unlinkSync(path.join(vault, file));
  put(app, 'ψ/memory/learnings/2026-12-03_open.md', 'open three\n');
  expect(() => syncVault({ repoRoot: app })).toThrow('never pushed');
  expect(() => migrate({ dryRun: false })).toThrow('never pushed');
  expect(pushed()).not.toMatch(SECRET);
});

test('a repo of a private space is not synced, and a missing setting is noticed', () => {
  const own = path.join(process.env.GHQ_ROOT!, 'github.com/relic/log');
  put(own, 'ψ/memory/learnings/2026-12-01_x.md', 'x\n');
  expect(() => syncVault({ repoRoot: own })).toThrow(PRIVATE_SPACE_REFUSAL('relic'));
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  try {
    expect(() => syncVault({ repoRoot: app })).toThrow('ORACLE_PRIVATE_SPACES does not name it');
    expect(migrate({ dryRun: true }).skipped.join()).toContain('ORACLE_PRIVATE_SPACES does not name it');
  } finally { process.env.ORACLE_PRIVATE_SPACES = 'relic,cove'; }
  expect(dbMod.getSetting('vault_repo')).toBe('acme/vault');
});
