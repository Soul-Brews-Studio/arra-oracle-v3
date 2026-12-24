// The head of a note's file names the tool that wrote it, and an index run writes that name into the rows it makes of a copy. In the learnings the id tells such a row from the tool's own;
// a retrospective, a page of resonance, the inbox and the rest have ids of other forms. A private note copied into one of these folders, head and all, is closed there as well, and a page
// of the owner's with such a head stays his. An old private note that got an id of such a form by somebody's choice is still a note.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, longText, move, oldNote, plan, read, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { emptyDatabase, run } from '@tests/_support/rebuild-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { NAMED_BY_OWNER } from '@/server/indexed-source.ts';

const { sqlite } = dbMod, WORD = 'thistledown', TEXT = longText(WORD), OWN = longText('hillmark');
const FOLDERS = {
  'a retrospective': 'ψ/memory/retrospectives/2026-12/04/10.00_kelp.md', resonance: 'ψ/memory/resonance/kelp.md', 'a distillation': 'ψ/memory/distillations/2026-12-04_kelp.md', 'the inbox': 'ψ/inbox/kelp-list.md',
  'the outbox': 'ψ/outbox/kelp.md', 'the writings': 'ψ/writing/kelp.md', 'the lab': 'ψ/lab/kelp.md', 'what was learned of a repo': 'ψ/learn/acme/kelp/notes.md', 'a learning': 'ψ/memory/learnings/2026-12-04_kelp.md',
};
const empty = () => { clear(); emptyDatabase(); for (const dir of ['writing', 'lab', 'learn', 'outbox']) fs.rmSync(path.join(repoRoot, 'ψ', dir), { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic'; };
beforeEach(empty); afterEach(empty);
const rowsOf = (file: string) => sqlite.query('SELECT id, created_by AS by_ FROM oracle_documents WHERE source_file = ?').all(file) as Array<{ id: string; by_: string | null }>;
const shown = async (file: string, word: string) => { const out: unknown[] = []; for (const who of [undefined, 'default', '*', 'cedar']) out.push(await shownTo(who, file, rowsOf(file).map(({ id }) => id), word)); return out; };
/** The file of an old private note as a build before the private spaces wrote it: its head names the tool. */
const note = async () => read(sourceOf(asBefore(await learnIn('relic', TEXT)))!);
const COPIES: Record<string, (file: string) => string> = {
  'the whole file': (file) => file, 'without the id': (file) => file.replace(/^arra_id: .*\n/m, ''), 'without any line of the space': (file) => file.replace(/^arra_\w+: .*\n/gm, ''), 'only the words': () => `# Kelp\n\n${TEXT}\n`,
};

/** An index run from before the private spaces: it gave the default space a row of everything that lay there. */
const oldRun = async () => { delete process.env.ORACLE_PRIVATE_SPACES; await run(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; refreshClosed(sqlite, repoRoot); };
for (const [where, file] of Object.entries(FOLDERS)) for (const [how, copy] of Object.entries(COPIES)) for (const [when, first] of Object.entries({ 'an older build': oldRun, 'this one': run })) test(`a private note copied into ${where}, ${how}, and a run of ${when} read it: nobody else is shown a word, at once and after the next run`, async () => {
  write(file, copy(await note())); await first();
  expect(await shown(file, WORD)).toEqual([[], [], [], []]);
  await run();
  expect(await shown(file, WORD)).toEqual([[], [], [], []]);
  expect(plan().files.map(({ from }) => from)).not.toContain(file); // its words may stand there for a reason: it is counted, the note's own file moves
});

for (const [where, file] of Object.entries(FOLDERS)) test(`the owner's own page in ${where} has such a head and words of his own: it is open; when he writes into it that it is private, it is closed`, async () => {
  await note(); write(file, `---\ntitle: Kelp\ntags: [kelp]\ncreated: 2026-12-04\nsource: Oracle Learn\ningested_by: oracle_learn\n---\n\n# Kelp\n\n${OWN}\n`); await run();
  if (rowsOf(file).length) expect(rowsOf(file).map(({ by_ }) => by_)).toEqual(rowsOf(file).map(() => 'oracle_learn')); // the premise: the run took the name of the tool
  const seen = async () => [closedFiles(sqlite, [file], 'default').size, ...(await shown(file, 'hillmark')).slice(0, 3).map((doors) => (doors as string[]).includes('GET /api/file'))];
  expect(await seen()).toEqual([0, true, true, true]);
  write(file, read(file).replace('---\n', '---\narra_space: relic\narra_private: true\n')); await run();
  expect(await shown(file, 'hillmark')).toEqual([[], [], [], []]);
});

for (const id of ['retro_kelp', 'resonance_kelp', 'learning_vault_extra_kelp']) test(`an old private note with the chosen id ${id} is a note: closed to others, and the move takes it`, async () => {
  const file = `ψ/memory/learnings/2026-11-01_${id}.md`;
  oldNote(id, TEXT); sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(file, id);
  for (const dir of [`ψ/memory/learnings/${id}.md`, `ψ/memory/learnings/${id.replace('learning_', '')}.md`]) if (fs.existsSync(path.join(repoRoot, dir))) fs.renameSync(path.join(repoRoot, dir), path.join(repoRoot, file));
  await run();
  expect(await shown(file, WORD)).toEqual([[], [], [], []]);
  expect(plan().files.map(({ from }) => from)).toEqual([file]);
  move();
  expect([sourceOf(id)!.startsWith('ψ/tenants/relic/'), fs.existsSync(path.join(repoRoot, file))]).toEqual([true, false]);
});

test('a document the owner posted under the path of an old private note, with an id of such a form, is no copy a run made: the move leaves the file and the row, and says so', async () => {
  const file = `ψ/memory/resonance/2026-11-01_kelp.md`, id = 'learning_2026-11-01_kelp';
  oldNote(id, TEXT); fs.mkdirSync(path.join(repoRoot, path.dirname(file)), { recursive: true }); fs.renameSync(path.join(repoRoot, sourceOf(id)!), path.join(repoRoot, file));
  sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(file, id);
  expect(plan().files.map(({ from }) => from)).toEqual([file]);
  seed({ id: 'resonance_kelp', sourceFile: file, createdBy: NAMED_BY_OWNER, content: OWN });
  expect([plan().files, plan().stale, plan().left]).toEqual([[], [], [file]]);
});
