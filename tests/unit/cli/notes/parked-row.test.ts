// A caller points an older row of his at a path that has no file yet (PUT /api/learn/:id takes a sourceFile). A private space's
// note comes to lie there later. That row is older than every row of the note, and is no proof of anything; the note closes it to nobody.
import { beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learnIn, oldRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, oldTrace, plan, repoRoot, runWithTenant, sourceOf, write, withoutId } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { notesCommand } from '@/cli/commands/notes.ts';
import { closedAmong, closedFiles, refreshClosed, storeClosed } from '@/indexer/closed-notes.ts';
import { filesOfOtherSpaces } from '@/indexer/other-space-notes.ts';
import { madeOfItsFile } from '@/indexer/true-to-file.ts';
import { writtenBy } from '@/vault/private-copies.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const { sqlite } = dbMod, FILE = 'ψ/memory/learnings/by-hand.md', TEXT = '# By hand\n\nthe thistledown words, written into the shared folder by hand and long enough\n';
const { createLearning, updateLearning } = await import('@/routes/learn/crud.ts');
const park = (id: string, sourceFile = FILE) => { expect(runWithTenant('default', () => updateLearning(id, { sourceFile } as never)).status).toBe(200); expect(sourceOf(id)).toBe(sourceFile); };
const shownTo = async (who: string | undefined) => { const out: string[] = []; for (const [name, ask] of Object.entries(READERS)) if ((await ask(who, FILE)).includes('thistledown')) out.push(name); return out; };
const relicRows = () => (sqlite.query("SELECT count(*) AS n FROM oracle_documents WHERE source_file = ? AND tenant_id = 'relic'").get(FILE) as { n: number }).n;
beforeEach(clear);

/** Default's older row of each kind; the id. */
const OLDER: Record<string, () => Promise<string>> = {
  'learned over MCP': () => learnIn('default', 'about bread, flour, water and salt'),
  'learned over REST, so it is in the learn log': async () => (runWithTenant('default', () => createLearning({ pattern: 'about bread, flour, water and salt' } as never)).body as { id: string }).id,
  'made by an index run of another file': async () => {
    write('ψ/memory/learnings/bread.md', '# Bread\n\nabout bread, flour, water and salt\n'); await reindex();
    const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE source_file = 'ψ/memory/learnings/bread.md'").get() as { id: string };
    expect(madeOfItsFile(sqlite, id)).toBe(true);
    return id;
  },
};
for (const [kind, make] of Object.entries(OLDER)) test(`a row ${kind}, pointed at the path before the note is there`, async () => {
  const id = await make(), left = sourceOf(id)!; park(id);
  expect(madeOfItsFile(sqlite, id)).toBe(false);
  write(FILE, TEXT); await reindex('relic');
  expect(relicRows()).toBe(0); // today a private run takes no file of the shared folder it has no row on
  await oldRun('relic');
  expect(relicRows()).toBeGreaterThan(0);
  refreshClosed(sqlite, repoRoot); // default's older row is no proof that the note is its own
  for (const who of ['default', undefined, '*']) expect([who, await shownTo(who)]).toEqual([who, []]);
  // The file the row came from has no row of default's any more: the private run had that one first too, so it is closed and counted as well.
  expect([plan().openFirst, plan().left.sort(), plan().unproved, closedAmong(sqlite, [id]).size]).toEqual([[], [FILE, left].sort(), [], 0]);
  expect(countPrivateLeft(sqlite, repoRoot).unsure).toBe(2);
  await reindex(); // and a run for default makes no row of it
  expect((sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default'").all(FILE) as Array<{ id: string }>).map((row) => row.id)).toEqual([id]);
});

test('a trace of default that only names the path is no proof either', async () => {
  const file = 'ψ/memory/learnings/2026-12-04_trace-hers.md';
  oldTrace('o', 'default', [file]);
  write(file, `---\ntitle: t\ntrace_query: "another question"\n---\n\n${TEXT}`); await oldRun('relic');
  expect((sqlite.query("SELECT count(*) AS n FROM oracle_documents WHERE source_file = ? AND tenant_id = 'relic'").get(file) as { n: number }).n).toBeGreaterThan(0);
  expect(plan().left).toEqual([file]);
});

test('a closed file, an old handoff and a vault file are not opened by it', async () => {
  const id = await learnIn('default', 'about bread, flour, water and salt'); park(id);
  write(FILE, TEXT);
  storeClosed(sqlite, { rows: [], files: { [FILE]: 'relic' } });
  expect([...closedFiles(sqlite, [FILE], 'default')]).toEqual([FILE]);
  expect([...writtenBy(sqlite, 'default', [FILE], new Map([[FILE, path.join(repoRoot, FILE)]]))]).toEqual([]);
  const handoff = 'ψ/inbox/handoff/2026-01-02_old.md';
  sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(handoff, id);
  write(handoff, TEXT);
  expect(plan().handoffs).toEqual([path.join(repoRoot, handoff)]);
});

test('a private note that changed by hand stays closed, though a parked row is older than its row', async () => {
  const id = await learnIn('default', 'about bread, flour, water and salt'); park(id);
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES ('her-note', 'relic', 'learning', ?, '[]', 1, 1, 1, 'oracle_learn')").run(FILE);
  write(FILE, TEXT);
  expect([...filesOfOtherSpaces(sqlite, [{ id: FILE, source_file: FILE }], 'default', { root: repoRoot })]).toEqual([FILE]);
});

test('default\'s own note, learned or indexed, is true to its file, also when its owner edits it', async () => {
  const id = await learnIn('default', 'about the lighthouse, which default wrote itself'), file = sourceOf(id)!;
  storeClosed(sqlite, { rows: [], files: { [file]: 'relic' } });
  expect([...closedFiles(sqlite, [file], 'default')]).toEqual([]);
  fs.appendFileSync(path.join(repoRoot, file), '\nand a line by hand\n');
  expect([...closedFiles(sqlite, [file], 'default')]).toEqual([]);
  refreshClosed(sqlite, repoRoot); await reindex('relic');
  expect((sqlite.query("SELECT count(*) AS n FROM oracle_documents WHERE source_file = ? AND tenant_id = 'relic'").get(file) as { n: number }).n).toBe(0);
});

test('default\'s own note from before its file named the id, edited, with an old private index row on it: closed for default too, and in a list of its own by name', async () => {
  const { id, file } = runWithTenant('default', () => createLearning({ pattern: 'about the ferry, which default wrote itself' } as never)).body as { id: string; file: string };
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES ('relic:ferry_0', 'relic', 'learning', ?, '[]', 1, 1, 1, 'indexer')").run(file);
  expect(plan()).toMatchObject({ unproved: [], left: [] });
  expect(runWithTenant('default', () => updateLearning(id, { pattern: 'other words' } as never)).status).toBe(200);
  expect(plan()).toMatchObject({ unproved: [], left: [] }); // its file names its id
  withoutId(file);
  expect(plan()).toMatchObject({ unproved: [file], left: [file], openFirst: [] });
  expect(countPrivateLeft(sqlite, repoRoot).unsure).toBe(1); // once, not twice
  expect(JSON.stringify(countPrivateLeft(sqlite, repoRoot))).not.toContain('ferry');

  const said: string[] = [], log = spyOn(console, 'log').mockImplementation((line: string) => { said.push(line); }), tty = process.stdout.isTTY;
  try {
    process.stdout.isTTY = false; // a log
    await notesCommand(['move-private-files']);
    expect([said.join('\n').includes('CLOSED FOR THE DEFAULT SPACE TOO: 1'), said.join('\n').includes('ferry')]).toEqual([true, false]);
    said.length = 0; await notesCommand(['move-private-files', '--names']);
    expect(said.join('\n').split(file).length).toBe(2);
  } finally { log.mockRestore(); process.stdout.isTTY = tty; }
});

test('a file the private space had first is not in that list', async () => {
  write(FILE, TEXT); await oldRun('relic');
  park(await learnIn('default', 'about bread, flour, water and salt'), 'ψ/memory/learnings/elsewhere.md');
  sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES ('hand_0', 'default', 'learning', ?, '[]', 1, 1, 1, 'indexer')").run(FILE);
  expect(plan()).toMatchObject({ unproved: [], left: [FILE] });
});
