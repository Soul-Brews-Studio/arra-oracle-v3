// The button on the Vaults page brings the pages of a project from the project's own folder: `ψ/...` with the project in its column, or with the project before the name.
// Then a tool stores a note that names the same project. An index run of the notes folder reads that note, so it speaks of the project too, and finds none of its pages
// there: their files lie in the folder of the project, or on another machine. The same with an inbox, a crew's folder and the notes on a repo: a page of the notes folder there has the
// project `inbox`, like those of every project. Anybody may leave a hand-off here that names a project. So a run takes out only what a run of the same folder made (src/indexer/read-here.ts).
import { beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, seed, toolContext, write } from '@tests/_support/note-writers-kit.ts';

const { runOracleReindex } = await import('@/indexer/runner.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { handleLearn } = await import('@/tools/learn.ts');

const ALL = path.join(root, 'data/all-vaults'), P = 'github.com/acme/site', page = (name: string) => `ψ/memory/learnings/${name}.md`, at = (name: string) => path.join(ALL, P, page(name));
const NAMES = ['mossgate', 'quilmar', 'tidewall', 'lanthorn'];
const run = () => runWithTenant(undefined, () => runOracleReindex({ repoRoot, backup: false }));
beforeEach(() => { for (const table of ['oracle_fts', 'oracle_documents']) dbMod.sqlite.exec(`DELETE FROM ${table}`); dbMod.sqlite.exec("DELETE FROM settings WHERE key LIKE 'index_read_here:%'"); for (const dir of [ALL, path.join(repoRoot, 'ψ'), path.join(repoRoot, 'github.com')]) fs.rmSync(dir, { recursive: true, force: true }); });
const pages = () => (dbMod.sqlite.query("SELECT id FROM oracle_documents WHERE project = ? AND created_by = 'indexer' ORDER BY id").all(P) as Array<{ id: string }>).map(({ id }) => id);

test('an index run of the notes folder keeps the pages of a project a tool named, as long as their files lie in the folder of the project', async () => {
  for (let i = 0; i < 12; i += 1) write(page(`own-${i}`), `# Own ${i}\n\nthe words of page ${i}, long enough to be a note of its own\n`);
  for (const [i, name] of NAMES.entries()) {
    fs.mkdirSync(path.dirname(at(name)), { recursive: true });
    fs.writeFileSync(at(name), `# Note learning_${name}\n\nThe body of learning_${name}.\n`);
    seed({ id: `learning_${name}`, sourceFile: i < 2 ? page(name) : `${P}/${page(name)}`, createdBy: 'indexer', project: P });
  }
  await run();
  expect(pages()).toEqual(NAMES.map((name) => `learning_${name}`).sort());

  await runWithTenant(undefined, () => handleLearn(toolContext(), { pattern: 'a note about the site, long enough to be one', project: P } as never));
  await run();
  expect(pages()).toEqual(NAMES.map((name) => `learning_${name}`).sort());

  // One whose file is gone there too: no run of the notes folder ever read it.
  fs.renameSync(at('quilmar'), path.join(root, 'taken-away.md'));
  await run();
  expect(pages()).toEqual(NAMES.map((name) => `learning_${name}`).sort());
});

const text = (word: string, head = '') => `${head}# ${word}\n\nthe words of the page about ${word}, long enough to be a page of its own\n`;
const put = (dir: string, name: string, body: string) => { const file = path.join(dir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); return file; };
const readProject = () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, P), append: true, backup: false }));
const has = (name: string) => (dbMod.sqlite.query("SELECT 1 FROM oracle_documents WHERE source_file = ? AND created_by = 'indexer'").all(name)).length > 0;

/** In the first five the path says the project of a page. A page in one of the others names it in its head. */
const BY_PATH = { 'the inbox': 'ψ/inbox', 'the hand-offs': 'ψ/inbox/handoff', 'the inbox of an agent': 'ψ/inbox/omar', 'the notes on a repo': 'ψ/learn/acme/three', 'the folder of a crew': 'ψ/crew/omar/notes' };
const AREAS = { ...BY_PATH, 'the learnings': 'ψ/memory/learnings', 'the retrospectives': 'ψ/memory/retrospectives/2026-12/05', 'the resonance': 'ψ/memory/resonance', 'the distillations': 'ψ/memory/distillations', 'the outbox': 'ψ/outbox' };
for (const [where, area] of Object.entries(AREAS)) test(`the notes folder and a project have pages in ${where}: a page that is gone from one of them goes with a whole run of that folder, and with no run of the other, and not while the other one has a page of its name`, async () => {
  const head = where in BY_PATH ? '' : `---\nproject: ${P}\n---\n\n`, [first, second, theirs, other] = ['first', 'second', 'theirs', 'other'].map((name) => `${area}/2026-12-05_${name}.md`) as [string, string, string, string];
  for (let i = 0; i < 12; i += 1) { write(page(`own-${i}`), text(`own ${i}`)); put(path.join(ALL, P), page(`site-${i}`), text(`site ${i}`)); }
  const file = put(path.join(ALL, P), theirs, text('tidewall')); put(path.join(ALL, P), other, text('gravel')); await readProject();
  for (const name of [first, second]) write(name, text(path.basename(name), head));
  const both = `${area}/2026-12-05_both.md`; write(both, text('both here', head)); await run(); const copy = put(path.join(ALL, P), both, text('both here', head)); await readProject();
  fs.unlinkSync(path.join(repoRoot, both)); await run(); expect(has(both)).toBe(true);
  fs.unlinkSync(copy);
  const is = () => [first, second, theirs, other].map(has);
  await run(); expect(is()).toEqual([true, true, true, true]);
  fs.unlinkSync(path.join(repoRoot, first)); fs.writeFileSync(file, text('lanthorn')); // edited since it was read
  await run(); expect(is()).toEqual([false, true, true, true]);
  fs.unlinkSync(file); await run(); expect(is()).toEqual([false, true, true, true]);
  await runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, P), backup: false })); // a whole run of the project's folder: every row that names this project counts for its own, as before
  expect(is()).toEqual([false, where in BY_PATH, false, true]);
});

const NAMED: Record<string, () => Promise<unknown>> = {
  'a tool stores a note that names the project': () => runWithTenant(undefined, () => handleLearn(toolContext(), { pattern: 'a note about the site, long enough to be one', project: P } as never)),
  'somebody leaves a hand-off whose head names the project': async () => { write('ψ/inbox/handoff/2026-12-24_x.md', text('anything', `---\nproject: ${P}\n---\n\n`)); },
};
for (const [who, name] of Object.entries(NAMED)) for (const [how, folder, row] of [['in a column', P, page('quay')], ['before the name', '', `${P}/${page('quay')}`]] as const) for (const copy of [false, true])
  test(`${who} (${how}), and its pages are ${copy ? 'not in the copy of its vault that is here' : 'on another machine'}: an index run of the notes folder leaves their rows, and says so`, async () => {
    for (let i = 0; i < 12; i += 1) write(page(`own-${i}`), text(`own ${i}`));
    const elsewhere = path.join(root, 'another-machine'); put(elsewhere, `${P}/${page('quay')}`, text('quaymark')); if (copy) put(path.join(ALL, P), page('older'), text('older'));
    await runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(elsewhere, folder), append: true, backup: false }));
    await run(); expect(has(row)).toBe(true);
    const said = spyOn(console, 'warn').mockImplementation(() => {});
    try { await name(); await run(); expect([has(row), said.mock.calls.filter(([line]) => /kept \d+ docs of other projects whose page is not here/.test(String(line))).length]).toEqual([true, 1]); } finally { said.mockRestore(); }
    process.env.ORACLE_FORCE_REINDEX = '1'; // whoever sets it means it, as before
    try { await run(); expect(has(row)).toBe(false); } finally { delete process.env.ORACLE_FORCE_REINDEX; }
  });

const lists = () => (dbMod.sqlite.query("SELECT value FROM settings WHERE key LIKE 'index_read_here:%'").all() as Array<{ value: string }>).map(({ value }) => (JSON.parse(value) as string[]).length);
const own = (dir = repoRoot) => { for (let i = 0; i < 12; i += 1) put(dir, page(`own-${i}`), text(`own ${i}`)); };

test('the vault of a project lies below the notes folder: its page that is gone goes with the next whole run, whatever letters the folder is written with, also when an older build read it', async () => {
  const V = 'github.com/Acme/Site', names = ['one', 'two', 'three'].map((name) => `${V}/${page(name)}`); own(); for (const name of names) write(name, text(name));
  await run(); expect([names.map(has), lists()]).toEqual([[true, true, true], []]); // the name says where the page is: nothing is written down
  fs.unlinkSync(path.join(repoRoot, names[0]!)); await run(); expect(names.map(has)).toEqual([false, true, true]);
});

test('the folder of a project is read by itself, whatever letters it is written with: every page is its own, and one that is gone goes', async () => {
  const folder = path.join(root, 'ghq/github.com/Acme/Quay'); own(folder); put(folder, page('hull'), text('hull', '---\nproject: github.com/ACME/Quay\n---\n\n')); const file = put(folder, page('hill'), text('hill')), whole = () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: folder, backup: false }));
  await whole(); expect([has(page('hill')), lists()]).toEqual([true, []]);
  fs.unlinkSync(file); await whole(); expect(has(page('hill'))).toBe(false);
});

test('a page of the inbox that a run read stays known to a run of single files, and is forgotten by a whole run once it is gone: one of that name in a project is another page then', async () => {
  own(); const [here, more] = ['ψ/inbox/2026-12-05_here.md', 'ψ/inbox/2026-12-05_more.md']; for (const name of [here, more]) write(name, text(name));
  await run(); expect(lists()).toEqual([2]);
  await runWithTenant(undefined, () => runOracleReindex({ repoRoot, append: true, backup: false, onlyFiles: (file) => file === more }));
  fs.unlinkSync(path.join(repoRoot, here)); await run(); expect([has(here), has(more), lists()]).toEqual([false, true, [1]]);
  const file = put(path.join(ALL, P), here, text('of the project')); await readProject(); fs.unlinkSync(file);
  await run(); expect([has(here), has(more)]).toEqual([true, true]);
});

test('anybody may choose an id that ends like a section of a page of a project, and names of its folders: the page is not of the notes folder for that', async () => {
  own(); const file = put(path.join(ALL, P), page('hill'), text('hill')); await readProject(); fs.unlinkSync(file); const [id] = pages() as [string];
  for (const [i, chosen] of [`${id}_7`, `${id}__chunk_3`, `${id}_7__chunk_3`].entries()) write(`ψ/memory/learnings/${P}/2026-12-05_mole-${i}.md`, `---\nid: ${chosen}\n---\n\n${text(`mole ${i}`)}`);
  await run(); await run(); expect([pages().includes(id), pages().length, lists()]).toEqual([true, 4, [3]]);
});
