/**
 * What an index run says at its end (src/indexer/left-for.ts): how many files it left out and for whom, what a person has to do about a file that
 * is in no index, and, last, the command of every space that is still to run. Nobody takes a rebuild for whole while a space is missing.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, read, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { emptyDatabase, learn, privateList, replace, run, spacesWith, WORD } from '@tests/_support/rebuild-kit.ts';
import { short } from '@tests/_support/run-command.ts';

beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });
afterEach(() => privateList('quokka'));

const fileOf = (id: string) => (dbMod.sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string }).f;
const line = (said: string[], has: RegExp) => said.filter((text) => has.test(text));
/** What a shell does with the lines a run printed for a person to copy. */
const inShell = (lines: string[]) => Bun.spawnSync(['/bin/sh', '-c', lines.join('\n')], { cwd: '/' });

test('the last line names the command of every space that has files in no index yet, and is gone when they ran', async () => {
  await learn('default', `a ${WORD.default}`);
  for (const text of ['one', 'two']) await learn('blue', `a ${WORD.blue} ${text}`);
  await learn('quokka', `a ${WORD.quokka}`);
  emptyDatabase();
  expect(short((await run()).at(-1))).toBe('In no index yet: blue 2, quokka 1. Still to run: ORACLE_TENANT_ID=blue bun run index; ORACLE_TENANT_ID=quokka bun run index');
  expect(short((await run('quokka')).at(-1))).toBe('In no index yet: blue 2. Still to run: ORACLE_TENANT_ID=blue bun run index');
  for (const space of ['blue', undefined, 'quokka']) expect(line(await run(space), /still to run|in no index/i)).toEqual([]);
  expect(line(await run(), /^Left for/)).toEqual(['Left for blue: 2, quokka: 1: another space\'s, by their folder or their head']);
});

test('a file without a word in it, and what a client of the default space wrote into the folder of its name, are nobody\'s to run', async () => {
  await learn('blue', `a ${WORD.blue}`); await learn('default', `a ${WORD.default}`);
  write('ψ/tenants/blue/memory/learnings/2026-12-01_blank.md', '\n'); write('ψ/tenants/default/inbox/handoff/2026-12-01_10-00_a.md', 'a hand-off no run reads\n');
  emptyDatabase();
  expect(line(await run(), /no index yet/).map(short)).toEqual(['In no index yet: blue 1. Still to run: ORACLE_TENANT_ID=blue bun run index']);
  const said = await run('blue');
  expect(line(said, /no index yet|default/)).toEqual([]);
});

test('a run before the default space\'s says that this one is still to run; a private space\'s took nothing of the shared folder', async () => {
  await learn('default', `a ${WORD.default}`); await learn('blue', `a ${WORD.blue}`); await learn('quokka', `a ${WORD.quokka}`);
  emptyDatabase();
  const said = await run('quokka');
  expect(line(said, /say nothing of themselves/)).toEqual(['1 new file(s) of the shared folder say nothing of themselves: left to the default space. A note for quokka goes into its own folder, or through a tool']);
  expect(short(said.at(-1))).toBe('In no index yet: blue 1, default 1. Still to run: ORACLE_TENANT_ID=blue bun run index; bun run index');
  expect(spacesWith(WORD.default)).toEqual([]);
  emptyDatabase();
  expect(short((await run('blue')).at(-1))).toBe('In no index yet: default 1, quokka 1. Still to run: bun run index; ORACLE_TENANT_ID=quokka bun run index');
  for (const space of [undefined, 'quokka', 'blue']) expect(line(await run(space), /say nothing of themselves|default 1/)).toEqual([]);
});

test('a note whose successor is in no file keeps its mark and is counted; when the file is back it points to it', async () => {
  const old = await learn('default', 'the old lamp'), by = await learn('default', 'the new lamp');
  await replace('default', old, by, 'brighter');
  const mark = () => dbMod.sqlite.query('SELECT superseded_by AS "by", superseded_at IS NOT NULL AS "at", superseded_reason AS reason FROM oracle_documents WHERE id = ?').get(old);
  const file = path.join(repoRoot, fileOf(by));
  fs.renameSync(file, `${file}.away`);
  emptyDatabase();
  for (const _ of [1, 2]) {
    expect(line(await run(), /replaced by one that is not here/)).toEqual(['1 note(s) replaced by one that is not here: they keep the mark']);
    expect(mark()).toEqual({ by, at: 1, reason: 'brighter' });
  }
  fs.renameSync(`${file}.away`, file);
  expect(line(await run(), /not here/)).toEqual([]);
  expect(mark()).toEqual({ by, at: 1, reason: 'brighter' });
});

test('the printed command puts a file that says it is hers into her folder, whatever its name is, and her next run takes it', async () => {
  const files = ['ψ/memory/learnings/2026-12-01_o\'clock $HOME.md', 'ψ/memory/retrospectives/2026-12/01/carried.md', 'ψ/inbox/handoff/2026-12-01_10-00_carried.md'];
  for (const [i, file] of files.entries()) write(file, `---\narra_space: quokka\narra_private: true\n---\n\n# Carried ${i}\n\nthe ${WORD.quokka} number ${i}\n`);
  await learn('default', `a ${WORD.default}`);
  await run();
  const said = await run('quokka');
  expect(line(said, /do not lie in its folder/)).toHaveLength(1);
  expect(spacesWith(WORD.quokka)).toEqual([]);
  const commands = line(said, /^ {2}mkdir -p/);
  expect(commands).toHaveLength(files.length);
  expect(inShell(commands).exitCode).toBe(0);
  for (const file of files) expect([file, fs.existsSync(path.join(repoRoot, file)), read(file.replace('ψ/', 'ψ/tenants/quokka/')).includes(WORD.quokka)]).toEqual([file, false, true]);
  expect(line(await run('quokka'), /do not lie in its folder/)).toEqual([]);
  expect(spacesWith(WORD.quokka)).toEqual(['quokka']);
});

test('a file nobody can place is named for a person, and no command is given for it', async () => {
  write('ψ/memory/learnings/2026-12-01_two.md', '---\narra_space: blue\narra_space: quokka\narra_private: true\n---\n\ntwo names\n');
  write('ψ/memory/learnings/2026-12-01_none.md', '---\narra_private: true\n---\n\nno name\n');
  await learn('default', `a ${WORD.default}`);
  const said = line(await run(), /not clearly whose/);
  expect(said).toHaveLength(1);
  expect(said[0]).toContain('2 file(s)');
  expect(said[0]).toContain('2026-12-01_two.md (blue or quokka)');
  expect(said[0]).toContain('2026-12-01_none.md (it names no space)');
  expect(dbMod.sqlite.query("SELECT COUNT(*) AS n FROM oracle_documents WHERE source_file LIKE '%2026-12-01_%'").get()).toEqual({ n: 0 });
});

test('the setting that is printed for a new machine holds the spaces it knows and the ones it does not', async () => {
  for (const space of ['quokka', 'numbat']) write(`ψ/tenants/${space}/memory/learnings/2026-12-01_a.md`, `---\narra_space: ${space}\narra_private: true\n---\n\nthe words of ${space}\n`);
  await learn('default', `a ${WORD.default}`);
  const said = line(await run(), /and a token for each/);
  expect(said).toHaveLength(1);
  expect(said[0]).toMatch(/^1 file.*\(numbat: 1\).*ORACLE_PRIVATE_SPACES=quokka,numbat and a token for each .*then: ORACLE_PRIVATE_SPACES=quokka,numbat .*ORACLE_TENANT_ID=numbat bun run index$/);
});
