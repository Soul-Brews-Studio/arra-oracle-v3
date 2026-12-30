// The name of a learned note is its day and its first line, so two notes of one day about one thing have one name. A page with a file of its own is judged by its words, like a
// page under any other name: open with nothing but the title of the private note, open and counted when it quotes from it, closed when it has all of it, also of a short one.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, repoRoot, root, runWithTenant, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/app', LEARNED = 'ψ/memory/learnings';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`);
const FIRST = 'What the keeper of the lighthouse said about the tide tables', NOTE = [FIRST, ...lines('harbour', 20)], OWN = lines('garden', 6), SHORT = 'the code is 4711';
const LONG = `${FIRST} in the week before the winter storms came over the northern pier`, AFTER = 'Nobody has seen the second of the two books since that evening';
/** As a learn tool writes it. */
const learned = (...text: string[]) => `# ${text[0]!.slice(0, 80)}\n\n${text.join('\n')}\n\n---\n*Added via Oracle Learn*\n`;
const CASES: Record<string, { note: string[]; page: string; is: 'open' | 'a quote' | 'closed'; word?: string }> = {
  'the first line and nothing else': { note: NOTE, page: learned(FIRST, ...OWN), is: 'open' },
  'the first line and one more': { note: NOTE, page: learned(FIRST, ...OWN, NOTE[4]!), is: 'open' },
  'twelve of twenty lines': { note: NOTE, page: learned(FIRST, ...OWN, ...NOTE.slice(1, 13)), is: 'a quote' },
  'a first line longer than a title, which is most of the note': { note: [LONG, AFTER], page: learned(LONG, ...OWN), is: 'a quote' }, // the title says it a second time
  'every line': { note: NOTE, page: learned(...NOTE), is: 'closed', word: 'harbour' },
  'every line and one of the owner': { note: NOTE, page: learned(...NOTE, OWN[0]!), is: 'closed', word: 'harbour' },
  'all of a short note': { note: [SHORT], page: learned(SHORT), is: 'closed', word: '4711' },
  'all of a short note and a few words of the owner': { note: [SHORT], page: `${SHORT}\nso they say\n`, is: 'closed', word: 'say' },
  'the words of a short note alone': { note: [SHORT], page: `${SHORT}\n`, is: 'closed', word: '4711' },
  'a short note, and more words of the owner': { note: [SHORT], page: learned(SHORT, ...OWN), is: 'a quote' }, // less than 40 letters are anybody's
  'a note of one line, and more words of the owner': { note: [FIRST], page: learned(FIRST, ...OWN), is: 'closed', word: 'garden' },
  'another short note': { note: [SHORT], page: learned('the code is 0815'), is: 'open' },
};
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const PLACES = {
  'a project, which the row has in a column': { dir: path.join(ALL, PROJECT, LEARNED), row: LEARNED, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project, which the row has in the path': { dir: path.join(ALL, PROJECT, LEARNED), row: `${PROJECT}/${LEARNED}`, run: () => runOn(ALL) },
  'another folder of the notes root': { dir: path.join(repoRoot, LEARNED, 'app'), row: `${LEARNED}/app`, run: () => reindex() },
} as const;
const rows = (file: string) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(file) as Array<{ id: string }>).map(({ id }) => id);
const without = async (run: () => Promise<unknown>) => { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } };

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); write(`${LEARNED}/2026-12-01_bread.md`, 'a bread recipe\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

for (const [where, place] of Object.entries(PLACES)) for (const [what, { note, page, is, word }] of Object.entries(CASES)) for (const age of ['an old note', 'a note of today'] as const)
  test(`a page in ${where} with the name of ${age}, and ${what}: ${is}`, async () => {
    const id = await learnIn('relic', note.join('\n')), name = path.basename(sourceOf(id)!), file = `${place.row}/${name}`;
    if (age === 'an old note') asBefore(id, `${LEARNED}/${name}`);
    fs.mkdirSync(place.dir, { recursive: true }); fs.writeFileSync(path.join(place.dir, name), page);
    await without(place.run); // an older build read it
    const made = rows(file);
    if (is !== 'closed') expect(made.length).toBeGreaterThan(0); // that build left out the text of another space's note
    for (const next of [countPrivateNotes, place.run, () => reindex(), () => move(), place.run, countPrivateNotes]) {
      await next();
      if (is === 'closed') { expect([closedAmong(sqlite, rows(file)).size, await shownTo(undefined, file, rows(file), word!)]).toEqual([rows(file).length, []]); continue; }
      expect([rows(file), closedAmong(sqlite, made).size]).toEqual([made, 0]);
      if (is === 'a quote') expect(countPrivateLeft(sqlite, repoRoot).quotes).toBeGreaterThan(0);
    }
  });
