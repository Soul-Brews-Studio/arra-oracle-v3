/**
 * "No backup, we rebuild from the markdown": the database is lost, only the note files are there, and one index run per space
 * has to give every note back to the space that wrote it, as it was, a replaced one still replaced. A file says whose it is by
 * its folder, else by the words the server wrote into its head (src/indexer/whose-file.ts), so it holds for a new machine too, where nobody has
 * written down yet which spaces are private. A word in a head can only close a file: it opens none and moves none.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, read, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { call, READERS, relOf, WRITERS } from '@tests/_support/space-files-kit.ts';
import { emptyDatabase, everyRow, headers, learn, privateList, run, sow, SPACES, spacesWith, WORD, type Known } from '@tests/_support/rebuild-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';

const SECRET = WORD.quokka;
beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });
afterEach(() => privateList('quokka'));

const fileOf = (id: string) => (dbMod.sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string }).f;
const edit = (file: string, from: RegExp | string, to: string) => { const text = read(file); expect(text).toMatch(from); write(file, text.replace(from, to)); };
const claim = (file: string, line: string) => edit(file, /^---\n/, `---\n${line}\n`);
/** The callers without a token, by path: none of them may see the text. */
const readable = async (file: string, word: string) => (await Promise.all([undefined, 'blue', '*'].flatMap((who) => (['oracle_read by path', 'GET /api/file'] as const).map(async (reader) =>
  ((await READERS[reader]!(who, file)).includes(word) ? `${who ?? 'nobody'}: ${reader}` : ''))))).filter(Boolean);
const hersByPath = async (file: string) => JSON.stringify((await call('GET', `/api/file?path=${file}`, undefined, headers('quokka'))).body).includes(SECRET);

test('one run per space gives every note back: its space, type, tier, who said it, what replaced it and why', async () => {
  for (const space of SPACES) await sow(space);
  const before = everyRow();
  expect(before).toHaveLength(6 * SPACES.length);
  emptyDatabase();
  for (const space of SPACES) await run(space);
  const writer = new Map(before.map((row) => [row.file, row.space]));
  const after = everyRow(), at = (rows: Known[], of: string) => rows.filter((row) => writer.get(row.file) === of);
  expect(at(after, 'quokka')).toEqual(at(before, 'quokka')); // and no other space has a row on a file of hers
  expect(at(after, 'blue')).toEqual(at(before, 'blue'));
  // A named space's run reads the default space's shared notes too, as it always did; the marks are the same there.
  expect(at(after, 'default').filter((row) => row.space === 'default')).toEqual(at(before, 'default'));
  expect(at(after, 'default').filter((row) => row.space === 'blue').map(({ file, reason, replaced }) => ({ file, reason, replaced }))).toEqual(at(before, 'default').map(({ file, reason, replaced }) => ({ file, reason, replaced })));
  expect(spacesWith(SECRET)).toEqual(['quokka']);
});

test('the order of the runs does not matter for whose a note is, and a second round changes nothing', async () => {
  for (const space of SPACES) await sow(space);
  emptyDatabase();
  for (const space of ['default', 'quokka', 'blue', 'default', 'blue', 'quokka']) await run(space);
  expect(spacesWith(SECRET)).toEqual(['quokka']);
  expect(spacesWith(WORD.blue)).toEqual(['blue']);
  const marks = everyRow().filter((row) => row.by && !(row.space === 'blue' && !row.file.includes(WORD.blue)));
  expect(marks.map((row) => row.space).sort()).toEqual(['blue', 'blue', 'default', 'default', 'quokka', 'quokka']);
});

test('hand-offs and findings of traces come back too, and an old one that names no space stays closed', async () => {
  const OLD = ['ψ/inbox/handoff/2026-01-05_10-30_old.md', 'ψ/memory/learnings/2026-01-05_trace-old.md'], open: string[] = [];
  for (const file of OLD) write(file, `# Old\n\nthe ${SECRET} of somebody, long enough to be a note of its own\n`);
  const since = new Date(Date.now() - 2 * 86_400_000), SINCE = 'ψ/tenants/.private-since';
  write(SINCE, `${since.toISOString()}\n`); fs.utimesSync(path.join(repoRoot, SINCE), since, since); // this build has run since the day before yesterday: from then on a private space writes into its own folder
  refreshClosed(dbMod.sqlite, repoRoot);
  open.push((await call('POST', '/api/handoff', { content: `the ${WORD.default} over http` })).body.file);
  for (const space of SPACES) for (const door of ['oracle_handoff', 'a trace learning']) { const { file } = await WRITERS[door]!(space, `the ${WORD[space]} by ${door === 'oracle_handoff' ? 'hand' : 'trace'}`); if (space === 'default') open.push(relOf(file)); }
  const runs = async () => { const said: string[] = []; for (const space of SPACES) said.push((await run(space)).join('\n')); return said; };
  const look = async () => ({ rows: everyRow(), open: await Promise.all(open.map((file) => readable(file, WORD.default))), inbox: await READERS['GET /api/inbox']!(undefined, ''), old: await Promise.all(OLD.map((file) => readable(file, SECRET))) });
  await runs();
  const before = await look();
  expect([open.length, before.rows.filter((row) => row.space === 'default').map((row) => row.file).sort()]).toEqual([3, [...open].sort()]);
  expect([before.old, before.inbox.includes('old')]).toEqual([[[], []], false]);
  for (const files of before.open) expect(files).toContain('nobody: GET /api/file');
  emptyDatabase();
  const [said] = await runs();
  expect(await look()).toEqual(before);
  expect(said).toMatch(/\b2 hand-off\(s\).*name no space/);
  emptyDatabase(); privateList(); await runs(); // on a new machine nobody has written the list down yet: then nothing says of the old ones that they are closed
  privateList('quokka'); await runs();
  const after = await look(), ids = (dbMod.sqlite.query(`SELECT id FROM oracle_documents WHERE source_file IN (?, ?)`).all(...OLD as [string, string]) as Array<{ id: string }>).map(({ id }) => id);
  const copied = (row: Known) => row.space === 'quokka' && !row.file.startsWith('ψ/tenants/quokka/'); // as an open space she read the shared folder, as blue does
  expect({ ...after, rows: after.rows.filter((row) => !OLD.includes(row.file) && !copied(row)) }).toEqual(before);
  expect([...closedAmong(dbMod.sqlite, ids)].sort()).toEqual(ids.sort());
});

test('(a) nobody has written down yet that quokka is private: not a row of its text anywhere, and the run says how many files and which setting', async () => {
  for (const space of SPACES) await sow(space);
  emptyDatabase();
  privateList();
  const said = { default: await run(), blue: await run('blue'), quokka: await run('quokka') };
  expect(spacesWith(SECRET)).toEqual([]);
  expect(spacesWith(WORD.blue)).toEqual(['blue']);
  for (const lines of [said.default, said.quokka]) expect(lines.join('\n')).toMatch(/\b6\b.*ORACLE_PRIVATE_SPACES=quokka/);
  const file = `ψ/tenants/quokka/memory/learnings/${fs.readdirSync(path.join(repoRoot, 'ψ/tenants/quokka/memory/learnings')).find((name) => name.endsWith('.md') && read(`ψ/tenants/quokka/memory/learnings/${name}`).includes(SECRET))}`;
  expect(await readable(file, SECRET)).toEqual([]);
  expect(await hersByPath(file)).toBe(false); // anybody may call himself quokka on this server
  privateList('quokka');
  await run('quokka');
  expect(spacesWith(SECRET)).toEqual(['quokka']);
});

for (const list of ['quokka', undefined]) {
  test(`(b) a file of quokka that was carried into the shared folder stays closed (list: ${list ?? 'empty'})`, async () => {
    const file = fileOf(await learn('quokka', `the ${SECRET} was carried off`)), carried = 'ψ/memory/learnings/2026-12-01_carried.md';
    emptyDatabase();
    write(carried, read(file));
    fs.renameSync(path.join(repoRoot, file), path.join(repoRoot, `${file}.gone`));
    privateList(list);
    const said = (await run()).join('\n');
    expect(spacesWith(SECRET)).toEqual([]);
    expect(said).toMatch(/quokka/);
    expect(await readable(carried, SECRET)).toEqual([]);
    const hers = (await run('quokka')).join('\n'); // the word alone moves nothing into a space either
    expect(spacesWith(SECRET)).toEqual([]);
    expect(hers).toContain(list ? carried : 'ORACLE_PRIVATE_SPACES=quokka');
  });
}

test('(c) without the words in its head a file in her folder is still hers', async () => {
  const file = fileOf(await learn('quokka', `the ${SECRET} says nothing`));
  edit(file, /^arra_(space|private):.*\n/gm, '');
  expect(read(file)).not.toContain('quokka');
  emptyDatabase();
  await run();
  expect(spacesWith(SECRET)).toEqual([]);
  expect(await readable(file, SECRET)).toEqual([]);
  await run('quokka');
  expect(spacesWith(SECRET)).toEqual(['quokka']);
  expect(await hersByPath(file)).toBe(true);
});

test('a claim written by hand into a note of the default space gives quokka nothing, and takes nothing from default', async () => {
  const id = await learn('default', `a ${WORD.default} for everybody`), file = fileOf(id);
  const before = everyRow(), open = await readable(file, WORD.default);
  expect(open).toContain('nobody: GET /api/file');
  claim(file, 'arra_space: quokka\narra_private: true');
  await run('quokka');
  expect(spacesWith(WORD.default)).toEqual(['default']);
  const said = (await run()).join('\n');
  expect(everyRow()).toEqual(before);
  expect(said).toContain(file); // the head says otherwise than the row: counted, with its name
  expect(await readable(file, WORD.default)).toEqual(open);
});

// What a hand can type into the head of a file in her folder: the folder has the last word, and a word in the head can only close.
const FALSE_WORDS = [
  ['that it is default\'s', { arra_space: 'default' }, ['quokka', undefined], true],
  ['an open space\'s name, and not that it is private', { arra_space: 'blue', arra_private: null }, ['quokka'], true],
  ['that it is not private', { arra_private: 'false' }, ['quokka', undefined], true],
  ['that it is private, in another space', { arra_space: 'blue' }, ['quokka', undefined], false], // it may be that one's secret: in no index, hers neither
] as const;
for (const [what, words, lists, hers] of FALSE_WORDS) for (const list of lists) {
  test(`a file in her folder says ${what}: it stays closed (list: ${list ?? 'empty'})`, async () => {
    const file = fileOf(await learn('quokka', `the ${SECRET} under a false word`));
    for (const [name, value] of Object.entries(words)) edit(file, new RegExp(`^${name}:.*\\n`, 'm'), value === null ? '' : `${name}: ${value}\n`);
    emptyDatabase();
    privateList(list);
    for (const space of [undefined, 'blue']) await run(space);
    expect(spacesWith(SECRET)).toEqual([]);
    expect(await readable(file, SECRET)).toEqual([]);
    await run('quokka');
    expect(spacesWith(SECRET)).toEqual(list && hers ? ['quokka'] : []); // on a server that does not know her as private anybody could be quokka
    expect(await hersByPath(file)).toBe(!!list && hers);
  });
}
