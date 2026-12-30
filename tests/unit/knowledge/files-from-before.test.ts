// Private notes an older build wrote into the shared folders, under names with words of the note in them: every reader, as
// every other caller, before an index run, after it, and after the move. The default space holds copies of them, as it would.
import { beforeAll, describe, expect, test } from 'bun:test';
import path from 'node:path';
import { asBefore, longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS, WRITERS, leaked } from '@tests/_support/space-files-kit.ts';
import { count, dbMod, exists, move, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper';
const TEXTS = { short: (word: string) => `${word} opens the made up gate`, long: longText };
const notes: { word: string; file: string; space: string }[] = [];
// Without the handoffs: an old one names no space, so it is closed to everybody (cli/notes/ownerless-files.test.ts).
const writers = Object.keys(WRITERS).filter((name) => !name.includes('handoff'));

beforeAll(async () => {
  let i = 0;
  for (const space of ['relic', 'vesper']) for (const text of Object.values(TEXTS)) for (const name of writers) {
    const word = `fernword${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i++ % 26))}x`; // the x: the index treats word endings as one word
    const { id, file } = await WRITERS[name]!(space, text(word));
    if (id) {
      const old = `ψ/memory/learnings/2026-12-01_${word}-lesson.md`;
      asBefore(id, old);
      seed({ id: `learning_2026-12-01_${word}-lesson_0`, sourceFile: old, createdBy: i % 2 ? 'indexer' : 'oracle_learn', content: read(old) });
      notes.push({ word, file: old, space });
    } else {
      const old = `ψ/memory/learnings/2026-12-01_trace-${word}.md`;
      write(old, read(file));
      require('node:fs').unlinkSync(path.join(repoRoot, file));
      dbMod.sqlite.prepare('UPDATE trace_log SET found_learnings = ? WHERE found_learnings = ?').run(JSON.stringify([old]), JSON.stringify([file]));
      notes.push({ word, file: old, space });
    }
  }
});

for (const when of ['before an index run', 'after index runs', 'after the move']) describe(when, () => {
  beforeAll(async () => {
    if (when === 'after index runs') for (const space of [undefined, 'cedar', 'relic', 'vesper']) await reindex(space);
    if (when === 'after the move') {
      expect(move().moved).toBe(notes.length);
      for (const space of ['relic', 'vesper']) expect(count(space)).toMatchObject({ notes: 0, traces: 0, copies: 0, unsure: 0 });
      for (const { file } of notes) expect(exists(file)).toBe(false);
    }
  });
  for (const who of ['default', '*', 'cedar', undefined, 'relic', 'vesper']) for (const reader of Object.keys(READERS)) {
    test(`${reader} as ${who ?? 'no space'} shows none of it`, async () => {
      for (const { word, file, space } of notes) if (space !== who) expect(await READERS[reader]!(who, file)).not.toContain(word);
    });
  }
  if (when !== 'before an index run') test('no other space has a row with its text', () => {
    for (const { word, space } of notes) expect({ word, rows: leaked(word, space) }).toEqual({ word, rows: [] });
  });
});
