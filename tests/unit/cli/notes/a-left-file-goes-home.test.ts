// The move leaves the file of an older private note when its words, its time or its name speak against it. The way out the docs give (private-spaces.md, step 3)
// has an end: a person who has looked types two lines into its head, and the move takes it home with its own row, id and tier. Two proofs, a tool's
// row of the space for this very file and the word of somebody who has the files in hand; the word alone moves nothing.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { oneFileForTwoSpellings } from '@tests/_support/disk.ts';
import { clear, count, dbMod, exists, fileOf, move, oldNote, oldTrace, own, OWN_TIERS, plan, read, repoRoot, seed, SHARED_TIERS, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { short } from '@tests/_support/run-command.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { run } from '@tests/_support/rebuild-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { vectorsRemoved } from '@/indexer/vectors-to-remove.ts';
import { NAMED_BY_CALLER } from '@/server/indexed-source.ts';

const { sqlite } = dbMod, HOUR = 3_600_000, WORD = 'quillmark', PRIVATE = process.env.ORACLE_PRIVATE_SPACES;
const at = (file: string) => path.join(repoRoot, file), note = (kind: string) => `learning_2026-12-02_${kind}`;
const words = (kind: string) => `# Note ${kind}\n\nthe ${WORD} words of ${kind}, enough of them to know the note by, a line of its own\n`;
const EDIT = 'and quite another ending that somebody typed into it by hand, long enough to count\n';
const FINDING = 'ψ/memory/learnings/2026-12-02_trace-owl-count.md';
const setTimes = (id: string, hours: number) => sqlite.query('UPDATE oracle_documents SET created_at = ?1, indexed_at = ?1, updated_at = ?1 WHERE id = ?2').run(Date.now() - hours * HOUR, id);

const otherCase = (file: string) => fs.renameSync(at(file), at(file.replace('Case', 'case')));
/** How a note comes to be left: what became of its file. */
const KINDS: Record<string, (file: string) => void> = {
  older: (file) => { fs.utimesSync(at(file), new Date(Date.now() - 48 * HOUR), new Date(Date.now() - 48 * HOUR)); },
  edited: (file) => { write(file, read(file) + EDIT); },
  headed: (file) => { write(file, `---\ntitle: t\n---\n\n${read(file)}${EDIT}`); },
  another: (file) => { write(file, `nothing of the note is in here any more, the ${WORD} file was used for a list of birds\n`); },
  empty: (file) => { write(file, ''); },
  ...(oneFileForTwoSpellings ? { Case: (file: string) => otherCase(file) } : {}),
  before: (file) => { write(file, read(file) + EDIT); }, // and the default space had it in its index first
};
const NAMES = Object.keys(KINDS), IDS = NAMES.map(note), FILES = IDS.map(fileOf);
/** The two lines, typed by hand at the top of a file. */
function typeInto(file: string, lines = 'arra_space: relic\narra_private: true\n'): void {
  const text = read(file);
  write(file, text.startsWith('---\n') ? text.replace('---\n', `---\n${lines}`) : `---\n${lines}---\n${text ? `\n${text}` : ''}`);
}
const left = () => { const { copies, files, unsure, quotes, handoffs } = countPrivateLeft(sqlite, repoRoot); return { copies, files, unsure, quotes, handoffs }; };
const NOTHING = { copies: 0, files: 0, unsure: 0, quotes: 0, handoffs: 0 };
const rows = (space: string) => (sqlite.query('SELECT id FROM oracle_documents WHERE tenant_id = ? ORDER BY id').all(space) as Array<{ id: string }>).map(({ id }) => id);

beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic,blue'; });
afterEach(() => { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; });

for (const when of ['before the first move', 'after it'] as const) test(`two lines typed ${when}: each note goes home with its row, its id and its tier, and nothing is left to look at`, async () => {
  seed({ id: `${note('before')}_0`, sourceFile: fileOf(note('before')), createdBy: 'indexer', content: words('before') }); setTimes(`${note('before')}_0`, 72);
  for (const kind of NAMES) { oldNote(note(kind), words(kind)); setTimes(note(kind), 1); KINDS[kind]!(fileOf(note(kind))); }
  oldTrace('owls', 'relic', [FINDING], { writes: FINDING, text: `the ${WORD} owls` });
  write(FINDING, read(FINDING).replace(/^trace_query: .*\n/m, '')); // a finding of a trace, and its question is edited away
  write(SHARED_TIERS, JSON.stringify(Object.fromEntries(FILES.map((file) => [file, 'hot']))));
  expect([plan().files, plan().left.sort(), left()]).toEqual([[], [...FILES, FINDING].sort(), { ...NOTHING, unsure: FILES.length + 1 }]); // each file once
  if (when === 'after it') expect(move()).toMatchObject({ moved: 0, rows: 0 });
  const texts = new Map<string, string>();
  for (const file of [...FILES, FINDING]) { typeInto(file); texts.set(file, read(file)); }
  expect([plan().files.map(({ from }) => from).sort(), plan().left]).toEqual([[...FILES, FINDING].sort(), []]);
  expect(move()).toMatchObject({ moved: FILES.length + 1, left: 0, failed: [], copies: 1 });
  vectorsRemoved(sqlite, []); // the last step of the command
  const homes = IDS.map((id) => sourceOf(id)!), found = JSON.parse((sqlite.query("SELECT found_learnings AS f FROM trace_log WHERE trace_id = 'owls'").get() as { f: string }).f) as string[];
  for (const [i, home] of [...homes, found[0]!].entries()) {
    expect(home).toMatch(/^ψ\/tenants\/relic\/memory\/learnings\/2026-12-02_[0-9a-f]{12}\.md$/);
    expect([read(home), exists([...FILES, FINDING][i]!)]).toEqual([texts.get([...FILES, FINDING][i]!)!, false]);
  }
  expect([JSON.parse(read(OWN_TIERS)), JSON.parse(read(SHARED_TIERS))]).toEqual([Object.fromEntries(homes.map((home) => [home, 'hot'])), {}]);
  expect([left(), rows('relic'), rows('default')]).toEqual([NOTHING, [...IDS].sort(), []]);
  for (const space of [undefined, 'relic', 'cedar', undefined, 'relic']) expect((await run(space)).filter((line) => /mv -n|do not lie in its folder/.test(line))).toEqual([]);
  const mine = rows('relic').filter((id) => !IDS.includes(id));
  expect([left(), mine.length, rows('default'), rows('cedar'), IDS.map((id) => sourceOf(id))]).toEqual([NOTHING, 1, [], [], homes]); // one row more: the finding, read in her folder for the first time
  for (const who of [undefined, 'default', 'cedar']) for (const file of [...FILES, FINDING, ...homes]) expect([who, file, await shownTo(who, file, IDS, WORD)]).toEqual([who, file, []]);
}, 60_000);

const ID = note('edited'), FILE = fileOf(ID);
const edited = () => { oldNote(ID, words('edited')); setTimes(ID, 1); write(FILE, words('edited') + EDIT); };
for (const [what, lines] of [['another private space', 'arra_space: blue\narra_private: true\n'], ['two spaces', 'arra_space: relic\narra_space: blue\n'], ['a private one, and not which', 'arra_private: true\n'], ['the default space', 'arra_space: default\n']] as const) {
  test(`the lines name ${what}: it stays where it is, and is counted`, () => {
    edited(); typeInto(FILE, lines);
    expect([plan().files, plan().left, left()]).toEqual([[], [FILE], { ...NOTHING, unsure: 1 }]);
    const text = read(FILE);
    expect([move().moved, read(FILE), sourceOf(ID)]).toEqual([0, text, FILE]);
  });
}

/** Somebody typed the lines into a file that no tool of the space stored a note for. */
const NO_NOTE: Record<string, () => void> = {
  'no row names it': () => {},
  'an index run for the space read it': () => { seed({ id: 'relic:learning_2026-12-02_edited_0', sourceFile: FILE, createdBy: 'indexer', content: words('edited') }); own('relic:learning_2026-12-02_edited_0'); },
  'a tool of the default space wrote it': () => { seed({ id: ID, sourceFile: FILE, createdBy: 'oracle_learn', content: words('edited') }); },
  'the space has a row without a file on it': () => { seed({ id: 'noted-by-hand', sourceFile: FILE, createdBy: NAMED_BY_CALLER, content: 'an edge' }); own('noted-by-hand'); },
};
for (const [what, make] of Object.entries(NO_NOTE)) test(`${what}: a head alone moves nothing`, () => {
  write(FILE, words('edited')); make(); typeInto(FILE);
  const text = read(FILE);
  expect([plan().files, plan().rowsOnly, move().moved, read(FILE)]).toEqual([[], [], 0, text]);
});

test('a tool of the default space has a note on it as well, or it lies in the ground of another private space: it stays, and is counted', () => {
  edited(); typeInto(FILE);
  seed({ id: 'their-own', sourceFile: FILE, createdBy: 'oracle_learn', content: 'a note of theirs' });
  const there = 'github.com/acme/blue/ψ/memory/learnings/2026-12-02_edited.md';
  seed({ id: 'in-their-project', sourceFile: there, createdBy: 'oracle_learn', content: words('edited') }); own('in-their-project'); write(there, words('edited') + EDIT); typeInto(there);
  expect([plan().files, plan().left.sort(), count().unsure]).toEqual([[], [there, FILE].sort(), 2]);
});

test.skipIf(!oneFileForTwoSpellings)('a file left under another spelling of its name, and no lines typed: a run for the space does not send the default space after it', async () => {
  oldNote(note('Case'), words('Case')); otherCase(fileOf(note('Case')));
  write('ψ/memory/learnings/2026-12-01_open.md', 'a page of the default space, long enough to be one\n');
  const last = async (space?: string) => (await run(space)).filter((line) => line.startsWith('In no index yet')).map(short);
  expect([await last(), await last('relic'), plan().left]).toEqual([[], [], [fileOf(note('Case'))]]);
  write('ψ/memory/learnings/2026-12-05_new.md', 'a new page of the default space, long enough to be one\n');
  expect(await last('relic')).toEqual(['In no index yet: default 1. Still to run: bun run index']); // that one is new to it
});

test('what a run for the space says: the move for a file with a note or a finding of it, the mv for one without', async () => {
  edited(); typeInto(FILE);
  if (oneFileForTwoSpellings) { oldNote(note('Case'), words('Case')); otherCase(fileOf(note('Case'))); typeInto(fileOf(note('Case')).replace('Case', 'case')); }
  oldNote(note('whole'), words('whole')); typeInto(fileOf(note('whole'))); // the note word for word: hers in the wrong place, and not another space's
  oldTrace('owls', 'relic', [FINDING], { writes: FINDING, text: `the ${WORD} owls` }); typeInto(FINDING); // no row says so, only her trace
  const loose = 'ψ/memory/learnings/2026-12-02_loose.md';
  write(loose, `a ${WORD} page nobody stored\n`); typeInto(loose);
  const said = (await run('relic')).flatMap((line) => line.split('\n'));
  expect(said.filter((line) => line.includes('move-private-files'))).toEqual([expect.stringContaining(`${oneFileForTwoSpellings ? 4 : 3} file(s) say that they are a note of relic`)]);
  expect(said.filter((line) => line.includes('mv -n'))).toEqual([expect.stringContaining('2026-12-02_loose.md')]);
  expect(said.join('\n')).not.toContain('another space\'s');
});
