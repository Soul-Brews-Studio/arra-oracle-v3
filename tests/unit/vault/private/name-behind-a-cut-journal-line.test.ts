// The move's journal may hold a line that was cut by a kill, with the next entry right behind it. The vault check reads that entry
// too: the old name and the old bytes of the note stay known, so an old copy that is back does not go out.
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { put } from './_kit.ts';
import { dbMod, repoRoot } from '@tests/_support/note-writers-kit.ts';
import { MOVE_JOURNAL } from '@/indexer/moved-files.ts';
import { privateFilesOf } from '@/vault/private-copies.ts';

const NAME = 'ψ/memory/learnings/2026-12-01_hushrelic-behind.md', TEXT = 'the hushrelic note behind a cut line\n';
const entry = { from: NAME, to: 'ψ/tenants/relic/memory/learnings/2026-12-01_ab12cd34.md', sha256: createHash('sha256').update(TEXT).digest('hex') };

for (const [what, journal] of [['whole', `${JSON.stringify(entry)}\n`], ['cut', `{"from":"ψ/memory/le${JSON.stringify(entry)}\n`]] as const) test(`the entry is ${what}: name and bytes are known`, () => {
  put(repoRoot, `ψ/tenants/relic/${MOVE_JOURNAL}`, journal);
  const files = [{ relativePath: NAME, content: 'other words\n' }, { relativePath: 'ψ/memory/learnings/new-name.md', content: TEXT }, { relativePath: 'ψ/memory/learnings/open.md', content: 'an open page\n' }];
  expect([...privateFilesOf(dbMod.sqlite, files).keys()].map((file) => file.relativePath)).toEqual([NAME, 'ψ/memory/learnings/new-name.md']);
});
