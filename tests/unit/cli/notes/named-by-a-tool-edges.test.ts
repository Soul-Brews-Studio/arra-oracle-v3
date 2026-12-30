// Edges of "a private tool's row names the file" and of giving one back: other spellings, private ground, a longer note of several parts,
// a row posted by the owner, another caller, an entry that is gone, and a run for the private space over a file that was given back.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, longText, oldNote, own, plan, repoRoot, root, runWithTenant, seed, withoutId, write } from '@tests/_support/move-notes-kit.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { strayCopies } from '@/cli/notes/strays.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { privateSpaceOwns } from '@/tools/file-owner.ts';
import { NAMED_BY_OWNER } from '@/server/indexed-source.ts';

const { sqlite } = dbMod, L = 'ψ/memory/learnings/', { createLearning, updateLearning } = await import('@/routes/learn/crud.ts');
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = 'relic'; clear(); });
const at = (file: string) => fs.realpathSync.native(path.join(repoRoot, file));
const give = (file: string) => giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true });
const names = (id: string, file: string, space = 'relic', by = 'plugin:x') => { seed({ id, sourceFile: file, createdBy: by, content: 'a remark on it' }); own(id, space); refreshClosed(sqlite, repoRoot); };
const mine = (id: string, file: string) => seed({ id, sourceFile: file, createdBy: 'oracle_learn', content: 'the thistledown words of default\n', file: true });
const ids = () => (sqlite.query("SELECT id FROM oracle_documents WHERE tenant_id = 'default' ORDER BY id").all() as Array<{ id: string }>).map(({ id }) => id);

test.each([['letter case', 'Elm.md', 'elm.md'], ['an accent in two spellings', 'caf\u00e9.md', 'cafe\u0301.md']])('the private row spells the name another way (%s): closed where the disk has one file for both, and only there', (_what, theirs, ours) => {
  mine('learning_ours', L + ours); names('hers', L + theirs);
  const oneFile = fs.existsSync(path.join(repoRoot, L + theirs));
  expect([[...closedAmong(sqlite, ['learning_ours'])], plan().named]).toEqual(oneFile ? [['learning_ours'], [L + ours]] : [[], []]);
});

test('a file in private ground is not in the group: it is not to be given back', () => {
  const file = 'ψ/tenants/relic/memory/learnings/a.md';
  mine('learning_a', file); names('hers', file);
  expect([[...closedAmong(sqlite, ['learning_a'])], plan().named]).toEqual([['learning_a'], []]);
  expect(() => give(file)).toThrow('folder or project of the private space');
});

test('a longer note of the default space keeps every part it had, when a private row that is only a remark names it', async () => {
  write(`${L}long.md`, `# Ferry\n\n${longText('thistledown')}`); await reindex();
  const before = ids();
  expect(before.length).toBeGreaterThan(1);
  names('hers', `${L}long.md`);
  fs.appendFileSync(path.join(repoRoot, `${L}long.md`), '\nan edit by hand\n');
  for (const space of [undefined, 'relic', undefined]) { await reindex(space); expect([space, before.filter((id) => !ids().includes(id))]).toEqual([space, []]); }
  give(`${L}long.md`); await reindex();
  expect(found('thistledown', 'default').length).toBeGreaterThan(1);
});

test('the same for parts an older build made, which nothing proves: they stay in the index, closed', async () => {
  write(`${L}long.md`, `# Ferry\n\n${longText('thistledown')}`); await reindex();
  sqlite.exec("UPDATE oracle_documents SET index_hash = NULL"); fs.appendFileSync(path.join(repoRoot, `${L}long.md`), '\nan edit by hand\n');
  const before = ids(); names('hers', `${L}long.md`);
  await reindex();
  expect(ids()).toEqual(before);
});

test('a file that was given back grows: its new sections are the default space\'s, also after the next run', async () => {
  write(`${L}long.md`, `# Ferry\n\n${longText('thistledown')}`); await reindex();
  names('hers', `${L}long.md`); give(`${L}long.md`);
  fs.appendFileSync(path.join(repoRoot, `${L}long.md`), `\n## Later\n\n${longText('pennywort')}`);
  for (const _ of [1, 2]) { await reindex(); expect([found('pennywort', 'default').length > 0, ...closedAmong(sqlite, ids())]).toEqual([true]); }
});

test('but where the file is the private note itself, a later row of the default space is a copy of it, though it had the file first', () => {
  const file = `${L}g.md`, words = `# Lamp\n\n${longText('thistledown')}`;
  seed({ id: 'learning_g', sourceFile: file, createdBy: 'indexer', content: words, file: true });
  seed({ id: 'hers', sourceFile: file, createdBy: 'plugin:x', content: words }); own('hers', 'relic');
  seed({ id: 'learning_g_7', sourceFile: file, createdBy: 'indexer', content: 'other words a run made of it' });
  const ask = { root: repoRoot, traces: new Map(), give: [], doubt: new Set<string>() };
  expect(strayCopies(sqlite, ask).sure.map(({ row }) => row.id)).toEqual(['learning_g_7']);
});

test('a row the owner of the server posted on the file is not a tool of the private space', () => {
  mine('learning_b', `${L}b.md`); names('posted', `${L}b.md`, 'relic', NAMED_BY_OWNER);
  expect([[...closedAmong(sqlite, ['learning_b'])], plan().named]).toEqual([[], []]);
});

test('given back to the default space is not given to another one', async () => {
  const file = `${L}c.md`; mine('learning_c', file); seed({ id: 'learning_c_2', sourceFile: file, createdBy: 'oracle_learn', content: 'the thistledown words of default\n' }); own('learning_c_2', 'cedar'); // as good a row as default's own
  names('hers', file);
  give(file);
  const shut = (caller: string | undefined) => privateSpaceOwns(sqlite, file, at(file), [repoRoot], caller);
  expect([shut('default'), shut(undefined), shut('cedar')]).toEqual([false, false, true]);
});

test('given back, and then its owner gives the note other words or another project, where the folder of its project has a page of that name: the file stays his', () => {
  const file = `${L}e.md`, project = 'github.com/acme/one', page = path.join(root, 'data/all-vaults', project, file); fs.mkdirSync(path.dirname(page), { recursive: true }); fs.writeFileSync(page, '# Elm\n\nanother page of that name\n');
  mine('learning_e', file); sqlite.query("UPDATE oracle_documents SET project = ? WHERE id = 'learning_e'").run(project); names('hers', file); give(file);
  const shut = () => { refreshClosed(sqlite, repoRoot); return [[...closedAmong(sqlite, ['learning_e'])], privateSpaceOwns(sqlite, file, at(file), [repoRoot], 'default')]; };
  expect(shut()).toEqual([[], false]);
  for (const body of [{ pattern: 'other words of his' }, { project: 'github.com/acme/two' }]) { expect(runWithTenant('default', () => updateLearning('learning_e', body as never)).status).toBe(200); expect([body, ...shut()]).toEqual([body, [], false]); }
  fs.rmSync(path.join(root, 'data/all-vaults', project), { recursive: true });
});

test('an entry that is gone from the settings opens nothing at the next read', () => {
  const file = `${L}d.md`; mine('learning_d', file); names('hers', file); give(file);
  expect([...closedAmong(sqlite, ['learning_d'])]).toEqual([]);
  sqlite.exec("DELETE FROM settings WHERE key = 'private_given_back'");
  expect([...closedAmong(sqlite, ['learning_d'])]).toEqual(['learning_d']);
});

test('words of a private note put into a given-back file, with its size and a time in whole seconds put back: closed', () => {
  oldNote('learning_2026-12-06_lamp', 'the lamp by the mossgate is lit at nine and nobody says who does it');
  const hers = '\n\nthe lamp by the mossgate is lit at nine and nobody says who does it\n', file = `${L}f.md`, when = new Date(1_700_000_000_000);
  mine('learning_f', file); fs.appendFileSync(path.join(repoRoot, file), `\n\n${'x'.repeat(hers.length - 3)}\n`); fs.utimesSync(at(file), when, when);
  names('hers', file); give(file);
  expect([...closedAmong(sqlite, ['learning_f'])]).toEqual([]);
  const { size, ino } = fs.statSync(at(file)), text = fs.readFileSync(at(file), 'utf-8');
  fs.writeFileSync(at(file), text.slice(0, -hers.length) + hers); fs.utimesSync(at(file), when, when);
  const now = fs.statSync(at(file));
  expect([now.size, now.ino, now.mtimeMs]).toEqual([size, ino, when.getTime()]);
  expect([...closedAmong(sqlite, ['learning_f'])]).toEqual(['learning_f']);
});

test('a run for the private space reads nothing of a file that was given back', async () => {
  const { id, file } = runWithTenant('default', () => createLearning({ pattern: 'the thistledown ferry, which default wrote itself' } as never)).body as { id: string; file: string };
  names(`relic:${id}`, file, 'relic', 'indexer'); withoutId(file); // a file from before it named its note
  expect(runWithTenant('default', () => updateLearning(id, { pattern: 'the pennywort words of later' } as never)).status).toBe(200);
  refreshClosed(sqlite, repoRoot); give(file);
  await reindex('relic');
  expect([found('thistledown', 'relic'), found('pennywort', 'default').length > 0]).toEqual([[], true]);
});
