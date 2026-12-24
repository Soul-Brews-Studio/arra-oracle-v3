/**
 * A file somebody puts into the shared folder by hand says nothing of itself, and whichever run reads it first would have it. The run of a private
 * space leaves it to the default space, on any day and in any order: in the shared folder it reads only what it has a row or a trace on.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, longText, oldNote, oldTrace, plan, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { emptyDatabase, learn, privateList, run } from '@tests/_support/rebuild-kit.ts';
import { short } from '@tests/_support/run-command.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';

const { sqlite } = dbMod, WORD = 'thistledown', SPACES = [undefined, 'quokka', 'blue'];
const empty = () => {
  clear(); emptyDatabase();
  for (const dir of ['writing', 'lab', 'learn']) fs.rmSync(path.join(repoRoot, 'ψ', dir), { recursive: true, force: true });
  privateList('quokka');
  dbMod.setSetting('private_handoffs_before', String(Date.parse('2026-11-15'))); // so a hand-off of December names no space because it is the default space's
};
beforeEach(empty);
afterEach(empty);
const NEW = ['ψ/memory/retrospectives/2026-12/04/10.00_kelp.md', 'ψ/memory/learnings/2026-12-04_kelp.md', 'ψ/memory/resonance/kelp.md', 'ψ/inbox/kelp-list.md', 'ψ/inbox/handoff/2026-12-04_10-00_kelp.md', 'ψ/writing/kelp.md', 'ψ/lab/kelp.md', 'ψ/learn/acme/kelp/notes.md'];
const byHand = () => { for (const [i, file] of NEW.entries()) write(file, `# Kelp ${i}\n\n### List\n\nthe ${WORD} list number ${i}, a line that is long enough to be known again\n`); };
const rowsOn = (file: string) => (sqlite.query('SELECT DISTINCT tenant_id AS t FROM oracle_documents WHERE source_file = ? ORDER BY 1').all(file) as Array<{ t: string }>).map(({ t }) => t);
/** What the default space's own run takes of these files when no private space is there. */
async function taken(): Promise<string[]> { privateList(); byHand(); await run(); const files = NEW.filter((file) => rowsOn(file).length); empty(); return files; }

test('new files by hand, and the private space runs first: they stay the default space\'s, and the last line says that its run is due', async () => {
  const indexed = await taken();
  expect(indexed.length).toBeGreaterThan(4);
  for (const space of ['default', 'blue', 'quokka'] as const) await learn(space, `a first note of ${space}`);
  for (const space of SPACES) await run(space);
  byHand();
  const said = await run('quokka');
  expect(NEW.map(rowsOn)).toEqual(NEW.map(() => []));
  expect(said.filter((line) => /left to the default space/.test(line))).toEqual([expect.stringMatching(new RegExp(`^${indexed.length} new file\\(s\\) of the shared folder .* A note for quokka goes into its own folder, or through a tool$`))]);
  expect(short(said.at(-1))).toBe(`In no index yet: default ${indexed.length}. Still to run: bun run index`);
  const seen = async (who: string | undefined) => { const out: string[] = []; for (const file of indexed) if (!(await shownTo(who, file, [], WORD)).includes('GET /api/file')) out.push(file); return out; };
  expect([await seen('default'), await seen(undefined), plan().left]).toEqual([[], [], []]);
  await run();
  expect(indexed.map(rowsOn)).toEqual(indexed.map(() => ['default']));
  for (const file of indexed) expect([file, await shownTo('default', file, [], WORD)]).toEqual([file, expect.arrayContaining(['GET /api/file', 'search', 'list'])]);
  expect((await run('quokka')).filter((line) => /left to the default space|Still to run/.test(line))).toEqual([]); // everything has a place now
  expect(indexed.map(rowsOn)).toEqual(indexed.map(() => ['default']));
});

/** A note of the default space in a file, and what `ids` its rows have. */
const NOTES: Record<string, () => Promise<string>> = {
  'a note with an id in its head': async () => { const file = 'ψ/memory/learnings/2026-12-04_plan.md'; write(file, `---\nid: plan-x\n---\n\n# Plan\n\nthe ${WORD} plan, a line that is long enough to be known again\n`); return file; },
  'one with sections': async () => { const file = 'ψ/memory/learnings/2026-12-04_plan.md'; write(file, `---\nid: plan-x\n---\n\n# Plan\n\n## One\n\nthe ${WORD} plan, a line that is long enough to be known again\n\n## Two\n\nand the rest of the ${WORD} plan\n`); return file; },
  'a learned note': async () => (sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(await learn('default', `the ${WORD} plan, a line that is long enough to be known again`)) as { f: string }).f,
};
for (const [what, make] of Object.entries(NOTES)) test(`${what} lies there twice, and the default space's run gave the copy no row: a private run leaves it alone, and it is there when the first file is gone`, async () => {
  const file = await make(), copy = `ψ/memory/learnings/2026-12/${path.basename(file)}`, at = (name: string) => path.join(repoRoot, name);
  for (let i = 0; i < 4; i += 1) write(`ψ/memory/learnings/2026-12-01_other-${i}.md`, `# Other ${i}\n\nanother note of the default space, long enough to be one\n`);
  await run();
  fs.mkdirSync(path.dirname(at(copy)), { recursive: true }); fs.copyFileSync(at(file), at(copy));
  await run();
  const one = [file, copy].filter((name) => rowsOn(name).length); // two files, one id: one of them has the row
  expect(one).toHaveLength(1);
  const [first, second] = one[0] === file ? [file, copy] : [copy, file];
  for (const when of ['at once', 'and again']) {
    const said = await run('quokka');
    expect([when, rowsOn(first), rowsOn(second), said.filter((line) => /left to the default space|Still to run/.test(line))]).toEqual([when, ['default'], [], []]);
    for (const who of ['default', undefined]) expect([when, who, await shownTo(who, second, [], WORD)]).toEqual([when, who, expect.arrayContaining(['oracle_read by path', 'GET /api/file'])]);
  }
  fs.unlinkSync(at(first));
  await run('quokka');
  await run();
  const ids = (sqlite.query("SELECT d.id FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id WHERE oracle_fts MATCH ? AND d.tenant_id = 'default'").all(WORD) as Array<{ id: string }>).map(({ id }) => id);
  expect([ids.length > 0, what === 'a learned note' || rowsOn(second)[0] === 'default']).toEqual([true, true]); // the row of a learned note is the tool's: it stays as it is
  for (const who of ['default', undefined]) expect([who, await shownTo(who, second, ids, WORD)]).toEqual([who, expect.arrayContaining(['oracle_read by path', 'GET /api/file', 'read by id', 'search', 'list'])]);
});

test('another named space has the id of a new file from a note of its own: the default space\'s run is due all the same', async () => {
  await learn('default', 'a first note of default');
  const file = await NOTES['a note with an id in its head']!();
  await run();
  sqlite.query("UPDATE oracle_documents SET tenant_id = 'blue', source_file = 'ψ/memory/learnings/2026-12-03_of-blue.md' WHERE source_file = ?").run(file);
  expect(short((await run('quokka')).at(-1))).toBe('In no index yet: default 1. Still to run: bun run index');
});

test('its own folder it reads, and in the shared one a file it has a row or a trace on', async () => {
  const own = 'ψ/tenants/quokka/memory/learnings/2026-12-02_by-hand.md';
  write(own, `# Mine\n\na note about ${WORD} that a person put into her folder\n`);
  const old = oldNote('learning_2026-11-01_mole', longText('mole'), 'quokka'), trace = 'ψ/memory/learnings/2026-11-02_trace-mole.md';
  oldTrace('t1', 'quokka', [trace], { writes: trace, text: 'what the trace found about a mole' });
  expect((await run('quokka')).filter((line) => /left to the default space|Still to run/.test(line))).toEqual([]); // the default space has nothing in its index, and nothing here is its
  expect([rowsOn(own), rowsOn(old), rowsOn(trace)]).toEqual([['quokka'], ['quokka'], ['quokka']]);
  await run();
  refreshClosed(sqlite, repoRoot);
  for (const file of [own, old, trace]) for (const word of ['mole', WORD]) expect([file, rowsOn(file), await shownTo('default', file, [], word)]).toEqual([file, ['quokka'], []]);
});

test('a named space that is not private reads the shared folder as before, and the default space after it', async () => {
  const indexed = await taken();
  byHand();
  await run('blue');
  expect(indexed.map(rowsOn)).toEqual(indexed.map(() => ['blue']));
  await run();
  expect(indexed.map(rowsOn)).toEqual(indexed.map(() => ['blue', 'default']));
});
