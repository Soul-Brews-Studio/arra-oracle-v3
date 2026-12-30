// Copies an earlier index run made of a private note leave the other spaces: with the move, and with an index run while
// the note still lies in the shared folder. Whether the run finds the copy changed, unchanged or unstamped makes no difference.
import { beforeEach, expect, test } from 'bun:test';
import { found, longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, count, dbMod, exists, fileOf, move, oldNote, own, plan, read, readIn, runWithTenant, seed, write } from '@tests/_support/move-notes-kit.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { buildLearningMarkdown } from '@/learn/markdown.ts';
import { repoRoot } from '@tests/_support/note-writers-kit.ts';

const PRIVATE = process.env.ORACLE_PRIVATE_SPACES!;
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; clear(); });

/** What an old run stored: a copy per part, under the ids the parser gives, `created_by` as the file says. */
function oldCopies(id: string, file: string, space: string, by: string, n: number, text = read(file)): string[] {
  const prefix = space === 'default' ? '' : `${space}:`;
  return Array.from({ length: n }, (_, i) => {
    const copy = `${prefix}${id}_${i}${i === 1 ? '__chunk_0' : ''}`;
    seed({ id: copy, sourceFile: file, createdBy: by, content: `part ${i} of ${text}` });
    own(copy, space);
    return copy;
  });
}
const learned = (id: string, text: string) => buildLearningMarkdown({ id, pattern: text, title: 'T', concepts: [], createdAt: new Date(), source: 's' });
const TEXTS = { short: (word: string) => `the ${word} is short\n\n## One\n\n${word} one\n\n## Two\n\n${word} two`, long: longText };

for (const [length, text] of Object.entries(TEXTS)) for (const by of ['indexer', 'oracle_learn']) {
  test(`${length} notes of two private spaces, copies stored as ${by}: the move takes them all out, counted`, async () => {
    process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper';
    const notes = [['relic', 'learning_2026-12-01_alpha'], ['vesper', 'learning_2026-12-02_beta']] as const;
    for (const [space, id] of notes) {
      oldNote(id, learned(id, text(`${space}word`)), space);
      oldCopies(id, fileOf(id), 'default', by, 3);
      oldCopies(id, fileOf(id), 'cedar', by, 2);
      oldCopies(id, fileOf(id), space === 'relic' ? 'vesper' : 'relic', by, 1);
    }
    expect([count('relic').copies, count('vesper').copies]).toEqual([6, 6]);
    expect(move()).toMatchObject({ moved: 2, copies: 12 });
    for (const [space, id] of notes) {
      for (const who of ['default', 'cedar', 'relic', 'vesper']) expect({ who, ids: found(`${space}word`, who) }).toEqual({ who, ids: who === space ? [id] : [] });
      expect(await readIn('default', `${id}_0`)).toBe('');
    }
    for (const who of [undefined, 'cedar', 'relic', 'vesper']) await reindex(who);
    for (const [space, id] of notes) for (const who of ['default', 'cedar', 'relic', 'vesper']) expect({ who, ids: found(`${space}word`, who) }).toEqual({ who, ids: who === space ? [id] : [] });
  });
}

for (const mode of ['replace', 'append'] as const) for (const [length, text] of Object.entries(TEXTS)) {
  test(`an index run (${mode}) takes out the copies of a ${length} note that did not change since the last run`, async () => {
    const id = 'learning_2026-12-03_gamma';
    write(fileOf(id), learned(id, text('gammaword')));
    write('ψ/memory/learnings/plain.md', '# Plain\n\npebbles');
    await reindex(); // the old build: no row said whose it was yet, so the parts became default's
    expect(found('gammaword', 'default').length).toBeGreaterThan(0);
    seed({ id, sourceFile: fileOf(id), createdBy: 'oracle_learn', content: read(fileOf(id)) });
    own(id, 'relic');
    oldCopies(id, fileOf(id), 'cedar', 'oracle_learn', 2);
    oldCopies(id, fileOf(id), 'relic', 'indexer', 1); // the space's own run
    await runWithTenant(undefined, () => runOracleReindex({ repoRoot, backup: false, append: mode === 'append' } as never));
    expect(found('gammaword', 'default')).toEqual([]);
    expect(found('gammaword', 'cedar')).toEqual([]);
    expect(found('gammaword', 'relic')).toEqual([id, `relic:${id}_0`]);
    expect(found('pebbles', 'default')).toHaveLength(1);
  });
}

test('copies whose private file is gone, and copies left by a run that was cut short, go with the next move', () => {
  const gone = 'learning_2026-12-04_gone', cut = 'learning_2026-12-05_cut';
  oldNote(gone); oldNote(cut);
  oldCopies(gone, fileOf(gone), 'default', 'oracle_learn', 2);
  dbMod.sqlite.prepare('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run('ψ/memory/learnings/2026-12-04_gone.md', gone);
  require('node:fs').unlinkSync(`${repoRoot}/${fileOf(gone)}`);
  expect(count()).toMatchObject({ missing: 1, copies: 2 });
  expect(move()).toMatchObject({ moved: 1, copies: 2 });
  oldCopies(cut, fileOf(cut), 'default', 'oracle_learn', 2, 'text'); // an index run of the old build, after the move
  expect(count()).toMatchObject({ copies: 2 });
  expect(move().copies).toBe(2);
  expect(plan().stale).toEqual([]);
});

test("a file an old run read for a private space before any other (rows without its prefix): default's run leaves it out, and it is counted", async () => {
  const file = 'ψ/memory/learnings/harbourlight.md';
  write(file, `# Harbour\n\n${longText('harbourlight')}`);
  for (const id of ['learning_harbourlight_0', 'learning_harbourlight', 'ψ-odd-row']) { seed({ id, sourceFile: file, createdBy: 'indexer', content: 'x' }); own(id, 'relic'); }
  dbMod.sqlite.exec("DELETE FROM oracle_documents WHERE id = 'learning_harbourlight_0'"); // or its id is taken
  await reindex();
  expect([found('harbourlight', 'default'), plan().left]).toEqual([[], [file]]); // who had it first decides, where only index runs know a file
});

test("a private note that points at, or shares its name or words with, a file default had before does not hide it", async () => {
  const file = 'ψ/memory/learnings/keelhaul.md', text = `# Keel\n\n${longText('keelhaul')}`;
  write(file, text);
  const old = new Date(Date.now() - 86_400_000);
  require('node:fs').utimesSync(`${repoRoot}/${file}`, old, old);
  await reindex();
  const before = found('keelhaul', 'default');
  const add = (id: string, sourceFile: string, by: string, content: string) => { seed({ id, sourceFile, createdBy: by, content }); own(id, 'relic'); dbMod.sqlite.prepare('UPDATE oracle_documents SET created_at = ? WHERE id = ?').run(Date.now(), id); };
  add('learning_keelhaul', 'ψ/tenants/relic/memory/learnings/2026-12-01_aa.md', 'oracle_learn', 'unrelated');
  add('relic-odd', file, 'oracle_learn', 'unrelated too');
  add('relic-import', file, 'import-obsidian', text);
  add('relic-words', 'ψ/tenants/relic/memory/learnings/2026-12-01_bb.md', 'oracle_learn', text);
  write('ψ/memory/learnings/tidewrack.md', `# Keel\n\n${longText('tidewrack')}`); // written after a private document with these words
  add('relic-saved', 'ψ/tenants/relic/memory/learnings/saved.md', 'import-obsidian', `# Keel\n\n${longText('tidewrack')}`);
  await reindex();
  expect(found('tidewrack', 'default').length).toBeGreaterThan(1);
  expect(found('keelhaul', 'default')).toEqual(before);
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
  expect(exists(file)).toBe(true);
});
