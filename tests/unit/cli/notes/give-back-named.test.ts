// A tool of a private space has a row on a file the default space had before. The server cannot prove whose the file is, so it is closed to
// everybody but that space. The dry run has such files as a group of their own, says which space closes how much, and the owner of the
// server gives one back with the master token: against the rows he saw, not against one that comes later.
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, oldTrace, own, plan, repoRoot, runWithTenant, seed } from '@tests/_support/move-notes-kit.ts';
import { giveBackCommand } from '@/cli/commands/notes-give-back.ts';
import { notesCommand } from '@/cli/commands/notes.ts';
import { closedBy } from '@/cli/notes/closed-by.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { mintMemberToken } from '@/connect/store.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { readGivenBack } from '@/indexer/given-back.ts';

const { sqlite } = dbMod, { createLearning, updateLearning } = await import('@/routes/learn/crud.ts');
const MASTER = 'made-up-master-token', KEYS = ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ORACLE_TENANT_TOKENS', 'ORACLE_PRIVATE_SPACES'] as const, was = new Map(KEYS.map((key) => [key, process.env[key]]));
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; process.env.ORACLE_MCP_HTTP_TOKEN = MASTER; });
afterEach(() => { for (const [key, value] of was) if (value === undefined) delete process.env[key]; else process.env[key] = value; });

const give = (file: string, over: object = {}) => giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true, ...over });
const why = (file: string) => { try { give(file); return 'given'; } catch (error) { return (error as Error).message; } };
/** As an older build let it: a private tool's row on a file that is there. */
const names = (id: string, file: string, content = 'a remark on it', space = 'relic') => { seed({ id, sourceFile: file, createdBy: 'plugin:x', content }); own(id, space); refreshClosed(sqlite, repoRoot); };
const HOW = { mcp: (words: string) => learnIn('default', words), rest: async (words: string) => (runWithTenant('default', () => createLearning({ pattern: words } as never)).body as { id: string }).id };
async function note(how: keyof typeof HOW = 'mcp', words = 'the thistledown ferry of default') {
  const id = await HOW[how](words);
  return { id, file: (sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string }).f };
}
const seen = (who: string | undefined, { id, file }: { id: string; file: string }) => shownTo(who, file, [id], 'thistledown');
const ALL = ['oracle_read by path', 'GET /api/file', 'read by id', 'search', 'list'];

for (const how of ['mcp', 'rest'] as const) test(`${how}: a group of its own; given back it is open in every way of reading, through runs and edits, and another private row closes it again`, async () => {
  const mine = await note(how); names('plugin-note', mine.file);
  expect([await seen('default', mine), plan()]).toEqual([[], expect.objectContaining({ named: [mine.file], unproved: [], left: [mine.file] })]);
  const { files, unsure } = countPrivateLeft(sqlite, repoRoot);
  expect([files, unsure]).toEqual([0, 1]); // once, not twice
  const before = sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all();

  expect(give(mine.file, { apply: false })).toStartWith('Dry run');
  expect(await seen('default', mine)).toEqual([]);
  give(mine.file);
  expect(sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all()).toEqual(before);
  for (const who of ['default', undefined]) expect([who, await seen(who, mine)]).toEqual([who, expect.arrayContaining(ALL)]);
  expect(plan()).toMatchObject({ named: [], left: [], givenBack: { open: 1, closed: 0, broken: 0 } });
  for (const space of [undefined, 'relic', undefined]) { await reindex(space); expect([space, await seen('default', mine)]).toEqual([space, expect.arrayContaining(ALL)]); }
  expect(runWithTenant('default', () => updateLearning(mine.id, { concepts: ['ferry'] } as never)).status).toBe(200);
  fs.appendFileSync(path.join(repoRoot, mine.file), '\n## Later\n\na thistledown section put in by hand, long enough to be a part of its own\n');
  await reindex();
  expect(await seen('default', mine)).toEqual(expect.arrayContaining(ALL));

  names('one-more', mine.file, 'another remark');
  expect([await seen('default', mine), readGivenBack(sqlite).entries.length]).toEqual([[], 1]);
  expect(plan()).toMatchObject({ named: [mine.file], givenBack: { open: 0, closed: 1 } });
  give(mine.file, { undo: true }); give(mine.file);
  expect(await seen('default', mine)).toEqual(expect.arrayContaining(ALL));
});

test('not given back: the private row has the words of the file, was there first, traced it, or the file lies in private ground', async () => {
  const words = 'the thistledown ferry leaves at nine and nobody but her knows who steers it';
  const quoted = await note('mcp', words); names('hers', quoted.file, words);
  expect(why(quoted.file)).toContain('words of a private note');
  clear();
  const late = await note(); names('early', late.file);
  sqlite.query("UPDATE oracle_documents SET rowid = 1000000 WHERE id = ?").run(late.id); refreshClosed(sqlite, repoRoot);
  expect(why(late.file)).toContain('A private space learned it');
  expect(plan()).toMatchObject({ named: [], left: [late.file] }); // closed and counted all the same
  clear();
  const traced = await note(), file = 'ψ/memory/learnings/2099-01-01_trace-ferry.md';
  fs.renameSync(path.join(repoRoot, traced.file), path.join(repoRoot, file)); sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(file, traced.id);
  oldTrace('t', 'relic', [file]); names('hers', file);
  expect(why(file)).toContain('A trace of a private space names it');
  expect(readGivenBack(sqlite).entries).toEqual([]);
});

test('closed, it loses nothing: runs for either space take no row of the default space that is older than the private one', async () => {
  const mine = await note(); await reindex();
  fs.appendFileSync(path.join(repoRoot, mine.file), '\nedited by hand, a line nobody else has\n');
  const ids = () => (sqlite.query("SELECT id FROM oracle_documents WHERE tenant_id = 'default' ORDER BY id").all() as Array<{ id: string }>).map(({ id }) => id), before = ids();
  names('plugin-note', mine.file);
  for (const space of [undefined, 'relic', undefined]) { await reindex(space); expect([space, ids().filter((id) => before.includes(id)), await seen('default', mine)]).toEqual([space, before, []]); }
  give(mine.file); await reindex();
  expect(await seen('default', mine)).toEqual(expect.arrayContaining(ALL));
});

const said: string[] = [];
async function command(run: () => Promise<number>): Promise<[number, string]> {
  said.length = 0;
  const keep = (line: unknown) => { said.push(String(line)); }, spies = [spyOn(console, 'log').mockImplementation(keep), spyOn(console, 'error').mockImplementation(keep)];
  try { return [await run(), said.join('\n')]; } finally { for (const spy of spies) spy.mockRestore(); }
}

test("only the server's master token gives it back: not the private space's, a member's, an admin's login, the token for every space, or none", async () => {
  const mine = await note(); names('plugin-note', mine.file);
  process.env.ARRA_ADMIN_LOGINS = 'boss@acme.test'; process.env.ORACLE_TENANT_TOKENS = 'relic=relic-test-token,vesper=vesper-test-token,default=default-test-token,*=star-test-token';
  const member = (tenantId: string) => mintMemberToken({ login: 'boss@acme.test', displayName: 'Boss', tenantId, scope: 'write', createdBy: 'test' }).token;
  const TOKENS: Record<string, string> = { none: '', "the private space's": 'relic-test-token', "the default space's": 'default-test-token', 'the one for every space': 'star-test-token',
    "a member's of the private space": member('relic'), "a member's of default": member('default'), "an admin's login": 'boss@acme.test' };
  for (const [whose, token] of Object.entries(TOKENS)) for (const more of [['--apply'], ['--undo', '--apply']]) {
    const [code, text] = await command(() => giveBackCommand([mine.file, ...more], async () => token));
    expect([whose, code, text.includes('master token'), readGivenBack(sqlite).entries, await seen('default', mine)]).toEqual([whose, 1, true, [], []]);
  }
  expect((await command(() => giveBackCommand([mine.file, '--apply'], async () => MASTER)))[0]).toBe(0);
  process.env.ORACLE_TENANT_TOKENS = was.get('ORACLE_TENANT_TOKENS'); // a reader without the default space's token
  refreshClosed(sqlite, repoRoot);
  expect(await seen('default', mine)).toEqual(expect.arrayContaining(ALL));
});

test('the dry run: the group with its number always, names only with --names, and how much each private space closes', async () => {
  const none = await command(() => notesCommand(['move-private-files']));
  expect(none[1]).toContain("CLOSED BY A PRIVATE TOOL'S ROW: 0 file(s)");
  expect(none[1]).toContain('Closed now because of relic: 0 file name(s)');
  const notes = [await note('mcp', 'the first thistledown ferry'), await note('mcp', 'the second thistledown ferry'), await note('rest', 'the third thistledown ferry')];
  names('r1', notes[0]!.file); names('r2', notes[1]!.file); names('v1', notes[2]!.file, 'a remark', 'vesper');
  const [code, text] = await command(() => notesCommand(['move-private-files']));
  expect([code, notes.some(({ file }) => text.includes(file))]).toEqual([0, false]);
  expect(text).toContain("CLOSED BY A PRIVATE TOOL'S ROW: 3 file(s)");
  expect(text).toContain("Closed now because of relic: 2 file name(s), 2 of them with a row of another space: 2 a tool's row names, 0 an index run read");
  expect(text).toContain("Closed now because of vesper: 1 file name(s), 1 of them with a row of another space: 1 a tool's row names");
  expect(text).toContain('Closed now with no space certain: 0 file name(s)');
  const named = (await command(() => notesCommand(['move-private-files', '--names'])))[1];
  expect(notes.every(({ file }) => named.includes(`  ${file}`))).toBe(true);
});

test('each closing counts under the rule that makes it, and under the space', () => {
  seed({ id: 'a', sourceFile: 'ψ/memory/learnings/a.md', createdBy: 'indexer', content: 'read by a run', file: true }); own('a');
  seed({ id: 'b', sourceFile: 'ψ/tenants/vesper/memory/b.md', createdBy: 'indexer', content: 'in her folder', file: true });
  const by = new Map(closedBy(sqlite, { root: repoRoot }).map((count) => [count.space, count]));
  expect(by.get('relic')).toEqual({ space: 'relic', files: 1, others: 0, tools: 0, runs: 1, ground: 0, rest: 0 });
  expect(by.get('vesper')).toEqual({ space: 'vesper', files: 1, others: 1, tools: 0, runs: 0, ground: 1, rest: 0 });
});
