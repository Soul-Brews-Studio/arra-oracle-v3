// A row on a path is not the file: an old index run left default a copy of a private note, and a tier move of default would
// write into the private note's file.
import { expect, test } from 'bun:test';
import { dbMod, read, repoRoot, seed } from '@tests/_support/note-writers-kit.ts';
import { oldNote } from '@tests/_support/move-notes-kit.ts';
import { runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { moveDocument } from '@/tiers/move.ts';

const tier = (space: string | undefined, sourceFile: string) => runWithTenant(space, () => moveDocument(dbMod.sqlite, { sourceFile, tier: 'archive' }, defaultTiers(), repoRoot));

test('default is told there is no such note and the file stays; its owner, and default for its own note, move it', () => {
  const id = 'learning_2026-12-01_mossgate', text = '---\ntitle: m\n---\n\nmossgate words\n', file = oldNote(id, text);
  seed({ id: `${id}_0`, sourceFile: file, createdBy: 'indexer' });
  for (const space of [undefined, 'default']) expect(tier(space, file)).toMatchObject({ ok: false, status: 404 });
  expect(read(file)).toBe(text);
  expect(dbMod.sqlite.query('SELECT DISTINCT tier FROM oracle_documents').all()).not.toContainEqual({ tier: 'archive' });
  expect(tier('relic', file)).toMatchObject({ ok: true, wrote: 'frontmatter' });
  seed({ id: 'learning_2026-12-01_open', sourceFile: 'ψ/memory/learnings/2026-12-01_open.md', createdBy: 'oracle_learn', content: '---\ntitle: o\n---\n\nopen\n', file: true });
  expect(tier('default', 'ψ/memory/learnings/2026-12-01_open.md')).toMatchObject({ ok: true, wrote: 'frontmatter' });
});
