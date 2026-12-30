// `mine <folder>` over a notes folder reads no private space's own folder.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { repoRoot, write } from '@tests/_support/note-writers-kit.ts';
import { found } from '@tests/_support/space-notes-kit.ts';
import { mineFolder } from '@/indexer/mine.ts';

test('mine leaves the folder of a private space out', async () => {
  write('ψ/tenants/relic/memory/learnings/2026-12-01_aa.md', 'minedword is private');
  write('ψ/memory/learnings/open.md', 'openword is shared');
  await mineFolder({ dir: path.join(repoRoot, 'ψ'), dbPath: process.env.ORACLE_DB_PATH } as never);
  expect(found('openword', 'default').length).toBe(1);
  expect(found('minedword', 'default')).toEqual([]);
});
