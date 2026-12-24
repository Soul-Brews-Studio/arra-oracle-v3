// A tier move of a note whose file is not ours to edit goes to a list that names the note's path: each space has its own.
import { expect, test } from 'bun:test';
import { dbMod, exists, read, repoRoot, seed, write } from '@tests/_support/note-writers-kit.ts';
import { runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { moveDocument } from '@/tiers/move.ts';
import { loadOverrides } from '@/tiers/store.ts';

const SHARED = 'ψ/memory/tier-overrides.json';
const FILE = 'ψ/learn/acme/tide/ridgeline-words.md';

test('a private space\'s move is in its own list, read by that space only', async () => {
  seed({ id: 'ridge', sourceFile: FILE, createdBy: 'oracle_learn', file: true });
  dbMod.sqlite.exec("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'ridge'");
  const moved = runWithTenant('relic', () => moveDocument(dbMod.sqlite, { sourceFile: FILE, tier: 'dream' }, defaultTiers(), repoRoot));
  expect(moved).toMatchObject({ ok: true, wrote: 'override' });
  expect(exists(SHARED)).toBe(false);
  expect(JSON.parse(read('ψ/tenants/relic/memory/tier-overrides.json'))).toEqual({ [FILE]: 'dream' });
  expect(runWithTenant('relic', () => loadOverrides(repoRoot))).toEqual({ [FILE]: 'dream' });
  expect(loadOverrides(repoRoot)).toEqual({});
});

test('the shared list is the default space\'s, still read for a space\'s earlier moves, and served to nobody by path', async () => {
  write(SHARED, JSON.stringify({ [FILE]: 'archive', 'ψ/learn/x.md': 'dream' }));
  expect(runWithTenant('cedar', () => loadOverrides(repoRoot))['ψ/learn/x.md']).toBe('dream');
  expect(runWithTenant('relic', () => loadOverrides(repoRoot))[FILE]).toBe('dream');
  for (const who of [undefined, 'cedar', 'relic']) for (const reader of ['GET /api/file', 'oracle_read by path']) {
    expect(await READERS[reader]!(who, SHARED)).not.toContain('ridgeline');
  }
});
