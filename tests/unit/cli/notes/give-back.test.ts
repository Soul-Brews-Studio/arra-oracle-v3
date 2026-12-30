// The owner looked into a file nothing proves any more and gives it back to the default space. One entry, one file; it lasts through
// runs in both directions; every reason to refuse is asked again at every read; what cannot be read is not given back.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, dbPath, oldNote, oldTrace, plan, read, repoRoot, root, runWithTenant, write, withoutId } from '@tests/_support/move-notes-kit.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { readGivenBack } from '@/indexer/given-back.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const { sqlite } = dbMod, { createLearning, updateLearning } = await import('@/routes/learn/crud.ts');
const give = (file: string, over: object = {}) => giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true, ...over });
const why = (file: string, over: object = {}) => { try { give(file, over); return 'given'; } catch (error) { return (error as Error).message; } };
const addRow = (id: string, space: string, file: string, by = 'indexer') => sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1, ?)").run(id, space, file, by);
const words = (id: string, text: string) => sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, text);
let n = 0;
/** Default's own note from before its file named the id, with an old private index row on it, after an edit: closed for default too. */
function unproved(word = 'thistledown'): { id: string; file: string } {
  const { id, file } = runWithTenant('default', () => createLearning({ pattern: `about the ${word} ferry ${n += 1}, which default wrote itself` } as never)).body as { id: string; file: string };
  addRow(`relic:${id}`, 'relic', file); withoutId(file);
  expect(runWithTenant('default', () => updateLearning(id, { pattern: 'other words' } as never)).status).toBe(200);
  refreshClosed(sqlite, repoRoot);
  return { id, file };
}
const opens = async (file: string) => (await READERS['GET /api/file']!('default', file)).includes('ferry');
beforeEach(() => { clear(); sqlite.exec("DELETE FROM settings WHERE key = 'private_given_back'"); });

test('without apply it says what it would do; with it the file is default\'s again, and the numbers say so', async () => {
  const { id, file } = unproved(), before = [read(file), sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all()];
  expect(await opens(file)).toBe(false);
  expect(give(file, { apply: false })).toStartWith('Dry run');
  expect([readGivenBack(sqlite).entries, await opens(file)]).toEqual([[], false]);
  give(file, { now: 77 });
  expect(readGivenBack(sqlite)).toEqual({ broken: 0, entries: [{ path: fs.realpathSync.native(path.join(repoRoot, file)), at: 77, by: 'ann' }] });
  expect([await opens(file), [...closedAmong(sqlite, [id])]]).toEqual([true, []]);
  expect(plan()).toMatchObject({ unproved: [], left: [], givenBack: { open: 1, closed: 0, broken: 0 } });
  expect(countPrivateLeft(sqlite, repoRoot).unsure).toBe(0);
  expect([read(file), sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all()]).toEqual(before); // no note's row, no file
});

test('it lasts through runs for either space, and another edit; undo closes it again and keeps the entry', async () => {
  const { id, file } = unproved(); give(file);
  for (const space of [undefined, 'relic', undefined, 'relic']) { await reindex(space); expect([space, await opens(file)]).toEqual([space, true]); }
  expect(runWithTenant('default', () => updateLearning(id, { pattern: 'words of a third kind' } as never)).status).toBe(200);
  refreshClosed(sqlite, repoRoot);
  expect(await opens(file)).toBe(true);
  give(file, { undo: true, now: 99 });
  expect(await opens(file)).toBe(false);
  expect(readGivenBack(sqlite).entries).toMatchObject([{ by: 'ann', undone: { at: 99, by: 'ann' } }]);
  expect(why(file, { undo: true })).toContain('not given back now');
  give(file); // and again: a second entry
  expect([readGivenBack(sqlite).entries.length, await opens(file)]).toEqual([2, true]);
});

test('refused, each with its reason, and nothing is written', () => {
  const { file } = unproved(), L = 'ψ/memory/learnings', at = (name: string) => path.join(repoRoot, name);
  const make: Record<string, () => string> = {
    'folder or project of the private space relic': () => { const f = 'ψ/tenants/relic/memory/a.md'; write(f, 'ferry'); addRow('a', 'default', f); return f; },
    'A private space learned it': () => { oldNote('learning_2026-12-05_hers', 'her own ferry words, long enough to be compared with others'); return `${L}/2026-12-05_hers.md`; },
    'A trace of a private space names it': () => { const f = `${L}/2026-12-04_trace-hers.md`; oldTrace('t', 'relic', [f], { writes: f }); addRow('t0', 'default', f); return f; },
    'had it in its index first': () => { const f = `${L}/first.md`; write(f, 'the ferry'); addRow('relic:f0', 'relic', f); addRow('f0', 'default', f); return f; },
    'words of a private note': () => {
      oldNote('learning_2026-12-06_lamp', 'the lamp by the mossgate is lit at nine and nobody says who does it');
      const f = `${L}/quoted.md`; write(f, '# Mine\n\nI heard this and that.\n\nthe lamp by the mossgate is lit at nine and nobody says who does it\n'); addRow('q0', 'default', f); addRow('relic:q0', 'relic', f); return f;
    },
    'nothing to give back': () => { const f = `${L}/plain.md`; write(f, 'plain'); addRow('p0', 'default', f); return f; },
    'That is a folder': () => L,
    'No such file': () => `${L}/*.md`,
    'No such file. ': () => `${L}/gone.md`,
    'That is a link': () => { fs.symlinkSync(at(file), at(`${L}/link.md`)); return `${L}/link.md`; },
    'as the dry run lists it': () => at(file),
    'as the dry run lists it, ': () => `${L}/../learnings/${path.basename(file)}`,
  };
  for (const [reason, put] of Object.entries(make)) expect([reason, why(put())]).toEqual([reason, expect.stringContaining(reason.trim())]);
  const other = file.toUpperCase().replace('.MD', '.md').replace('Ψ/MEMORY/LEARNINGS', L);
  if (other !== file) expect(why(other)).toMatch(/not spelled as on the disk|No such file/);
  expect(readGivenBack(sqlite).entries).toEqual([]);
});

/** The entry stands, and the file is closed without the list being made by anybody. */
const LATER: Record<string, (note: { id: string; file: string }) => void> = {
  'a private tool stores a note on it': ({ file }) => { addRow('hers', 'relic', file, 'oracle_learn'); words('hers', 'her words'); },
  'a private trace names it': ({ file }) => oldTrace('late', 'relic', [file]),
  'its folder comes to lie in private ground': ({ file }) => {
    const dir = path.join(repoRoot, path.dirname(file)), to = path.join(repoRoot, 'ψ/tenants/relic/learnings');
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(dir, to); fs.symlinkSync(to, dir);
  },
  'a link lies there now': ({ file }) => { const at = path.join(repoRoot, file), away = path.join(root, `away-${n}.md`); fs.renameSync(at, away); fs.symlinkSync(away, at); },
};
for (const [what, happen] of Object.entries(LATER)) test(`given back, and then ${what}: closed at the next read, counted, and the entry stays`, async () => {
  let note = unproved();
  if (what.includes('trace')) { // only such a name is a trace's; an older date would make it a file of a lost trace
    const file = 'ψ/memory/learnings/2099-01-01_trace-ferry.md'; fs.renameSync(path.join(repoRoot, note.file), path.join(repoRoot, file));
    sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE source_file = ?').run(file, note.file); note = { ...note, file }; refreshClosed(sqlite, repoRoot);
  }
  give(note.file);
  expect([...closedAmong(sqlite, [note.id])]).toEqual([]);
  happen(note);
  expect(await opens(note.file)).toBe(false);
  // A private trace that names the file closes the file; default's learned row holds only words default itself put into it. Any other claim closes both.
  expect([...closedAmong(sqlite, [note.id])]).toEqual(what === 'a private trace names it' ? [] : [note.id]);
  expect(readGivenBack(sqlite).entries).toHaveLength(1);
  expect(plan().givenBack).toEqual({ open: 0, closed: 1, broken: 0 });
});

test('given back, and then words of a private note are written into the file: closed at the next read, also with the old time and size put back', async () => {
  oldNote('learning_2026-12-06_lamp', 'the lamp by the mossgate is lit at nine and nobody says who does it');
  for (const how of ['a longer file', 'the same size and time'] as const) {
    const { id, file } = unproved(), at = path.join(repoRoot, file), hers = '\n\nthe lamp by the mossgate is lit at nine and nobody says who does it\n';
    if (how !== 'a longer file') fs.appendFileSync(at, `\n\n${'x'.repeat(hers.length - 3)}\n`);
    give(file);
    expect([how, [...closedAmong(sqlite, [id])]]).toEqual([how, []]);
    const { atime, mtime, size } = fs.statSync(at), text = read(file);
    fs.writeFileSync(at, how === 'a longer file' ? text + hers : text.slice(0, -hers.length) + hers);
    if (how !== 'a longer file') { fs.utimesSync(at, atime, mtime); expect(fs.statSync(at).size).toBe(size); }
    expect([how, [...closedAmong(sqlite, [id])], await opens(file)]).toEqual([how, [id], false]);
  }
});

test('an edit with words of its own leaves it given back', async () => {
  const { id, file } = unproved(); give(file);
  fs.appendFileSync(path.join(repoRoot, file), '\nand a line about bread by hand\n');
  expect([[...closedAmong(sqlite, [id])], await opens(file)]).toEqual([[], true]);
});

test('an entry nobody can read is none: closed, said, and never written over', async () => {
  const { file } = unproved(), set = (value: string) => sqlite.query("UPDATE settings SET value = ? WHERE key = 'private_given_back'").run(value);
  give(file);
  const [entry] = readGivenBack(sqlite).entries;
  for (const [value, broken] of [['{ not json', -1], ['{}', -1], [JSON.stringify([{ ...entry, at: 'x' }]), 1], [JSON.stringify([{ ...entry, path: file }]), 1], [JSON.stringify([{ ...entry, undone: true }]), 1]] as const) {
    set(value);
    expect([value, await opens(file), plan().givenBack.broken]).toEqual([value, false, broken]);
    expect(why(file)).toContain('cannot be read whole');
    expect(sqlite.query("SELECT value FROM settings WHERE key = 'private_given_back'").get()).toEqual({ value });
  }
});

test('many calls at once lose no entry', async () => {
  const files = Array.from({ length: 4 }, () => unproved().file);
  const calls = files.map((file) => {
    const child = Bun.spawn([process.execPath, 'run', path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), 'notes', 'give-back', file, '--apply'],
      { env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath, ORACLE_REPO_ROOT: repoRoot, ORACLE_MCP_HTTP_TOKEN: 'made-up-master' }, stdin: new Blob(['made-up-master\n']), stdout: 'pipe', stderr: 'pipe' });
    return (async () => [await child.exited, await new Response(child.stderr).text()])();
  });
  expect((await Promise.all(calls)).map(([code]) => code)).toEqual([0, 0, 0, 0]);
  expect(readGivenBack(sqlite).entries.map((entry) => path.basename(entry.path)).sort()).toEqual(files.map((file) => path.basename(file)).sort());
}, 60_000);
