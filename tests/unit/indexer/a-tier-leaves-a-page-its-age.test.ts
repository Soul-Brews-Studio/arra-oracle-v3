// A private note repeats a page of the owner whole. The page came into the index after the note, and is known not to be a copy of it by its age alone: its file is older. Anybody may give
// a page another tier (POST /api/tiers/move, PUT /api/learn/:id), and that writes a line into the head of the file. The file stays as old as it was, and the page open.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, count as counted, dbMod, longText, read, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { moveDocument } from '@/tiers/move.ts';

const { sqlite } = dbMod, PAGE = 'ψ/memory/learnings/2026-11-03_hill.md', TEXT = longText('hillmark'), YEAR = 365 * 86_400_000;
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });

const WAYS: Record<string, (id: string, tier: string) => Promise<{ status: number }>> = {
  'POST /api/tiers/move': async (_, tier) => ({ status: moveDocument(sqlite, { sourceFile: PAGE, tier }, defaultTiers(), repoRoot).ok ? 200 : 400 }),
  'PUT /api/learn/:id': (id, tier) => call('PUT', `/api/learn/${encodeURIComponent(id)}`, { tier }),
};
for (const [way, move] of Object.entries(WAYS)) test(`${way}: archived and brought back, the page is as old as before, and open`, async () => {
  asBefore(await learnIn('relic', TEXT));
  write(PAGE, `---\ntitle: Hill\n---\n\n# Hill\n\n${TEXT}\n`); const at = path.join(repoRoot, PAGE), old = new Date(Date.now() - 3 * YEAR); fs.utimesSync(at, old, old); await reindex();
  const { id } = sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? ORDER BY id').get(PAGE) as { id: string };
  const now = () => { refreshClosed(sqlite, repoRoot); return [closedAmong(sqlite, [id]).size, counted('relic').copies, Math.round(fs.statSync(at).mtimeMs / 1000)]; }, before = now();
  expect(before).toEqual([0, 0, Math.round(old.getTime() / 1000)]);
  for (const tier of ['archive', 'learning']) { expect([(await move(id, tier)).status, /^tier: (\w+)$/m.exec(read(PAGE))?.[1]]).toEqual([200, tier]); expect(now()).toEqual(before); }
});
