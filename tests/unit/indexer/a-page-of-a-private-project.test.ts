// A project of a private space's name is that space's, and so is every page in its folder (docs/private-spaces.md). An older build read such a folder for everybody: the button on the Vaults page
// stored `ψ/...` with the project in a column of its own, and in an inbox, a crew's folder or the notes on a repo with a project made from the path. These rows are closed and counted, wherever
// the page is by now. A page about that project, which lies in the notes folder or in the folder of another project, stays open.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn, longText, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { toolContext } from '@tests/_support/note-writers-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, move, plan, repoRoot, root } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { storedText } from '@/indexer/note-words.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { handleLearn } from '@/tools/learn.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), THEIRS = 'github.com/acme/relic', ONE = path.join(ALL, 'github.com/acme/one'), HILL = longText('hillmark'), NAME = '2026-12-03_hill.md';
const run = (folder: string, space?: string) => runWithTenant(space, () => runOracleReindex({ repoRoot: folder, append: true, backup: false }));
const put = (dir: string, name: string, text = `${HILL}\n`) => { const file = path.join(dir, name), old = new Date(Date.now() - 86_400_000); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, old, old); return file; }; // older than any note
const rows = (space = 'default') => sqlite.query('SELECT id, source_file, project FROM oracle_documents WHERE tenant_id = ? ORDER BY id').all(space) as Array<{ id: string; source_file: string; project: string }>;
const closed = () => { refreshClosed(sqlite, repoRoot); return closedAmong(sqlite, rows().map(({ id }) => id)).size; };
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); fs.rmSync(path.join(repoRoot, 'ψ/learn'), { recursive: true, force: true }); delete process.env.ORACLE_PRIVATE_SPACES; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

const AREAS = { 'its learnings': 'ψ/memory/learnings', 'its retrospectives': 'ψ/memory/retrospectives/2026-12/03', 'its inbox': 'ψ/inbox', 'its notes on a repo': 'ψ/learn/acme/three', 'the folder of a crew': 'ψ/crew/omar/notes' };
const SINCE: Record<string, (file: string) => unknown> = {
  'the page is there': () => {}, 'the space learned its words': async () => asBefore(await learnIn('relic', HILL)), 'the space read it too': () => run(path.join(ALL, THEIRS), 'relic'),
  'it was edited': (file) => fs.writeFileSync(file, `${longText('othermark')}\n`), 'it is gone': (file) => fs.unlinkSync(file),
};
for (const [where, area] of Object.entries(AREAS)) for (const [what, then] of Object.entries(SINCE)) {
  const isInName = /learnings|retrospectives/.test(area); // the project it names is the one it lies in
  if (!isInName && /edited|gone/.test(what)) continue; // nothing says where such a row is from
  test(`an older build read a page in ${where} for everybody, and ${what}: its rows are closed and counted, also after the move`, async () => {
    const name = `${area}/${NAME}`, file = put(path.join(ALL, THEIRS), name); await run(path.join(ALL, THEIRS)); const made = rows();
    process.env.ORACLE_PRIVATE_SPACES = 'relic'; await then(file);
    expect([made.length > 0, made[0]!.source_file, closed(), countPrivateLeft(sqlite, repoRoot).unsure]).toEqual([true, name, made.length, 1]);
    for (const who of ['default', undefined]) expect(await shownTo(who, name, made.map(({ id }) => id), 'hillmark')).toEqual([]);
    move(); expect([rows(), closed(), plan().left]).toEqual([made, made.length, [name]]);
  });
}

for (const [where, area] of Object.entries(AREAS)) for (const [what, then] of Object.entries({ 'is there': SINCE['the page is there']!, 'was edited': SINCE['it was edited']!, 'is gone': SINCE['it is gone']! })) for (const copy of [false, true])
  test(`an older build read a page in ${where} for the space itself, and it ${what}${copy ? ', and another project has a copy of it' : ''}: its rows stay open to it, and to nobody else`, async () => {
    const name = `${area}/${NAME}`, file = put(path.join(ALL, THEIRS), name); await run(path.join(ALL, THEIRS), 'relic'); if (copy) { put(ONE, name); await run(ONE); }
    process.env.ORACLE_PRIVATE_SPACES = 'relic'; await then(file); const all = rows('relic').map(({ id }) => id);
    expect([all.length > 0, closed(), closedAmong(sqlite, all).size, plan().stale]).toEqual([true, 0, 0, []]);
    expect([(await shownTo('relic', name, all, 'hillmark')).filter((how) => /search|list/.test(how)), copy ? [] : await shownTo('default', name, all, 'hillmark')]).toEqual([['search', 'list'], []]);
  });

test('a page of its learnings says in its head that it is a private note of another space: the rows it had of that page are closed to it too', async () => {
  const name = `ψ/memory/learnings/${NAME}`, file = put(path.join(ALL, THEIRS), name); await run(path.join(ALL, THEIRS), 'relic'); const all = rows('relic').map(({ id }) => id); process.env.ORACLE_PRIVATE_SPACES = 'amber,relic';
  const shut = () => { refreshClosed(sqlite, repoRoot); return closedAmong(sqlite, all).size; };
  expect([all.length > 0, shut()]).toEqual([true, 0]); fs.writeFileSync(file, `---\narra_space: amber\narra_private: true\n---\n\n${HILL}\n`); expect(shut()).toBe(all.length);
});

for (const open of ['github.com/acme/one', 'github.com/acme/zoo']) test(`a page in its inbox lies in the folder of ${open} too: its words are everybody's there, and the row stays open`, async () => {
  const name = `ψ/inbox/${NAME}`; put(path.join(ALL, THEIRS), name); await run(path.join(ALL, THEIRS)); put(path.join(ALL, open), name);
  process.env.ORACLE_PRIVATE_SPACES = 'relic'; expect([rows().length > 0, closed()]).toEqual([true, 0]);
  fs.unlinkSync(path.join(ALL, open, name)); expect(closed()).toBe(rows().length);
});

/** Pages of everybody about that project. */
const ABOUT: Record<string, { dir: string; name: string; head?: string }> = {
  'a page of the notes folder names the project': { dir: repoRoot, name: `ψ/memory/learnings/${NAME}`, head: `---\nproject: ${THEIRS}\n---\n\n` },
  'the notes folder has notes on its repo': { dir: repoRoot, name: `ψ/learn/acme/relic/${NAME}` },
  'another project has notes on its repo': { dir: ONE, name: `ψ/learn/acme/relic/${NAME}` },
  'a page of another project names it': { dir: ONE, name: `ψ/memory/learnings/${NAME}`, head: `---\nproject: ${THEIRS}\n---\n\n` },
};
/** What the private space puts into the folder of its project under the same name. It can have a copy of what everybody reads. */
const BESIDE: Record<string, string | null> = { 'nothing': null, 'a page with other words': `${longText('othermark')}\n`, 'a copy of it': `${HILL}\n`, 'a copy with its name in the head': `---\narra_space: relic\narra_private: true\nproject: ${THEIRS}\n---\n\n${HILL}\n`, 'a copy with two names in the head': `---\narra_space: amber\narra_private: true\n---\n\n${HILL}\n` };
for (const [what, { dir, name, head = '' }] of Object.entries(ABOUT)) for (const [beside, theirs] of Object.entries(BESIDE)) test(`${what}, and that project has ${beside} under the same name: its rows stay open, also when it was edited since and no page has their words`, async () => {
  put(dir, name, `${head}${HILL}\n`); await run(dir); const made = rows(), look = () => [closed(), countPrivateLeft(sqlite, repoRoot).unsure]; if (theirs) put(path.join(ALL, THEIRS), name, theirs);
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  expect([made.length > 0, made[0]!.project, look()]).toEqual([true, THEIRS, [0, 0]]);
  asBefore(await learnIn('relic', HILL)); if (theirs) fs.writeFileSync(path.join(ALL, THEIRS, name), theirs); // the space learned its words, and has its copy from today: the page was there before that note
  expect([look(), plan().stale]).toEqual([[0, 0], []]);
  put(dir, name, `${head}${longText('newmark')}\n`); const isCopy = beside.includes('copy');
  expect(look()).toEqual(isCopy ? [made.length, 1] : [0, 0]); // nobody can say then which page they are of
  await run(dir); expect(look()).toEqual([0, 0]);
});

for (const gone of [false, true]) test(`a tool stored a note about that project for everybody, the project has a copy of it, and its file is ${gone ? 'gone' : 'there'}: no run read it in that folder, so it stays open`, async () => {
  await runWithTenant(undefined, () => handleLearn(toolContext(), { pattern: HILL, project: THEIRS } as never)); const [{ source_file: name, project }] = rows() as [ReturnType<typeof rows>[0]], at = path.join(repoRoot, name);
  put(path.join(ALL, THEIRS), name, fs.readFileSync(at, 'utf-8')); if (gone) fs.unlinkSync(at);
  process.env.ORACLE_PRIVATE_SPACES = 'relic'; expect([project, closed()]).toEqual([THEIRS, 0]);
});

const OTHER = `${longText('othermark')}\n`;
for (const near of [repoRoot, ONE]) for (const [what, then] of Object.entries({ edited: SINCE['it was edited']!, gone: SINCE['it is gone']! })) test(`a page of its learnings was read for everybody and is ${what} by now, and ${near === ONE ? 'another project' : 'the notes folder'} has its own page of that name: that one says nothing of the rows, they are closed`, async () => {
  const name = `ψ/memory/learnings/${NAME}`, file = put(path.join(ALL, THEIRS), name); await run(path.join(ALL, THEIRS)); await then(file); put(near, name, OTHER);
  process.env.ORACLE_PRIVATE_SPACES = 'relic'; expect(closed()).toBe(rows().length);
});

test('a page of it that names another repo in its head was read for everybody: its rows are closed. A copy of a page of that repo, which is not here, is only a copy: they stay open', async () => {
  const [said, plain] = ['said', 'plain'].map((one) => `ψ/memory/learnings/2026-12-03_${one}.md`) as [string, string], BARN = `${longText('barnmark')}\n`;
  put(path.join(ALL, THEIRS), said, `---\nproject: github.com/acme/one\n---\n\n${HILL}\n`); await run(path.join(ALL, THEIRS));
  const its = put(ONE, plain, BARN); await run(ONE); fs.unlinkSync(its); put(path.join(ALL, THEIRS), plain, BARN);
  process.env.ORACLE_PRIVATE_SPACES = 'relic'; closed();
  const open = (name: string) => { const ids = rows().filter((row) => row.source_file === name).map(({ id }) => id); return [new Set(rows().map(({ project }) => project)).size, ids.length > 0, closedAmong(sqlite, ids).size === 0]; };
  expect([open(said), open(plain)]).toEqual([[1, true, false], [1, true, true]]);
});

test('its owner put a page of the notes folder into the folder of that project by hand: the rows of the old one are closed, and counted for that space', async () => {
  const name = `ψ/memory/learnings/${NAME}`, file = put(repoRoot, name); await run(repoRoot); fs.mkdirSync(path.join(ALL, THEIRS, 'ψ/memory/learnings'), { recursive: true }); fs.renameSync(file, path.join(ALL, THEIRS, name));
  process.env.ORACLE_PRIVATE_SPACES = 'amber,relic'; expect([rows()[0]!.project, closed(), plan().counts.map(({ space, unsure }) => [space, unsure])]).toEqual([null, rows().length, [['amber', 0], ['relic', 1]]]);
});

for (const [what, { dir, name, head = '' }] of Object.entries(ABOUT)) for (const theirs of ['a copy of it', 'a copy with two names in the head']) test(`${what}, that project has ${theirs}, and a caller gives the rows other words: they stay open to everybody`, async () => {
  put(dir, name, `${head}${HILL}\n`); await run(dir); put(path.join(ALL, THEIRS), name, BESIDE[theirs]!); process.env.ORACLE_PRIVATE_SPACES = 'relic'; closed();
  for (const { id } of rows()) expect((await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { pattern: `${longText('callermark')}` })).status).toBe(200);
  expect(closed()).toBe(0);
});

test('a row whose project a caller had changed before the update is open while its page has its words, and stays open when it gets others; the letters of a project do not count', async () => {
  const name = `ψ/memory/learnings/${NAME}`; put(repoRoot, name); put(ONE, `ψ/memory/learnings/2026-12-03_barn.md`, `---\nproject: ${THEIRS}\n---\n\n${longText('barnmark')}\n`); await run(repoRoot);
  const ids = rows().map(({ id }) => id); await run(ONE); sqlite.query("UPDATE oracle_documents SET project = 'github.com/Acme/Relic'").run(); put(ONE, `ψ/memory/learnings/2026-12-03_barn.md`, `---\nproject: ${THEIRS}\n---\n\n${OTHER}`);
  process.env.ORACLE_PRIVATE_SPACES = 'relic'; expect([ids.length > 0, rows().length > ids.length, closed()]).toEqual([true, true, 0]);
  for (const id of ids) expect((await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { pattern: OTHER })).status).toBe(200);
  expect(closed()).toBe(0);
});

test('a caller gives a row the words of a page there: it is not of that page, and closes to nobody', async () => {
  const name = `ψ/inbox/${NAME}`; put(repoRoot, name); await run(repoRoot); const [{ id }] = rows() as [{ id: string }]; process.env.ORACLE_PRIVATE_SPACES = 'relic';
  expect((await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { pattern: OTHER })).status).toBe(200);
  put(path.join(ALL, THEIRS), name, storedText(sqlite, id)!); fs.unlinkSync(path.join(repoRoot, name)); expect(closed()).toBe(0); // with the head a tool writes above them
});

test('notes on its repo whose page is not here say nothing of the folder they were read in: they stay open', async () => {
  const file = put(ONE, `ψ/learn/acme/relic/${NAME}`); await run(ONE); fs.unlinkSync(file);
  process.env.ORACLE_PRIVATE_SPACES = 'relic'; expect([rows().length > 0, closed()]).toEqual([true, 0]);
});
