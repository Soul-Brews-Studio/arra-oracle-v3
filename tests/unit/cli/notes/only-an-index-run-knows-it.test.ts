// A file in the shared folder that only index runs know. The space that had it in its index first is the one it is likely to be:
// a private space first = not certain, closed and counted; the default space first = its own, and a private run leaves it alone.
// A private space's row on such a file is from an older build: a run of today makes none (tests/unit/indexer/a-private-run-before-default.test.ts).
import { beforeEach, expect, test } from 'bun:test';
import { oldRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { clear, count, dbMod, exists, move, oldNote, oldTrace, plan, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const { sqlite } = dbMod, FILE = 'ψ/memory/learnings/by-hand.md', TEXT = '# By hand\n\nthe thistledown words, written into the shared folder by hand and long enough\n';
const rows = (space: string, file = FILE) => (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = ?').all(file, space) as Array<{ id: string }>).map((row) => row.id);
const byIndexer = (id: string, space: string) => { sqlite.query("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES (?1, ?2, 'learning', ?3, '[]', 1, 1, 1, 'indexer')").run(id, space, FILE); sqlite.query("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, '')").run(id, TEXT); };
const shownTo = async (who: string | undefined) => { const out: string[] = []; for (const [name, read] of Object.entries(READERS)) if ((await read(who, FILE)).includes('thistledown')) out.push(name); return out; };
const older = () => sqlite.exec("DELETE FROM settings WHERE key = 'private_closed_notes'");
beforeEach(clear);

test('only the private space has an indexer\'s row: a run for default leaves it out, nobody else reads it, it is counted', async () => {
  write(FILE, TEXT); await oldRun('relic');
  expect(rows('relic').length).toBeGreaterThan(0);
  for (const space of [undefined, 'cedar']) { await reindex(space); expect(rows(space ?? 'default')).toEqual([]); }
  for (const who of ['default', undefined, '*', 'cedar']) expect([who, await shownTo(who)]).toEqual([who, []]);
  expect(await shownTo('relic')).toContain('GET /api/file');
  expect(count()).toMatchObject({ unsure: 1, indexed: 0 });
  expect(countPrivateLeft(sqlite, repoRoot)).toMatchObject({ unsure: 1, files: 0, copies: 0 });
  move();
  expect([exists(FILE), rows('relic').length > 0]).toEqual([true, true]);
});

test('both have indexer\'s rows and the private one is older: default\'s are closed, counted and still there', async () => {
  write(FILE, TEXT); byIndexer('relic:hand_0', 'relic'); byIndexer('hand_0', 'default'); older();
  expect([...closedAmong(sqlite, ['hand_0'])]).toEqual(['hand_0']);
  for (const who of ['default', undefined, '*']) expect([who, await shownTo(who)]).toEqual([who, []]);
  expect(countPrivateLeft(sqlite, repoRoot).unsure).toBe(1);
  await reindex();
  expect(rows('default')).toContain('hand_0');
  expect(plan().left).toEqual([FILE]);
});

test('default had it first: its own, open before and after a run for the private space, which makes no row of it', async () => {
  write(FILE, TEXT); await reindex(); await reindex('relic');
  expect(rows('relic')).toEqual([]);
  byIndexer('relic:hand_0', 'relic'); refreshClosed(sqlite, repoRoot); // as an older build's run for the private space did
  expect(await shownTo('default')).toContain('GET /api/file');
  expect(rows('default').length).toBeGreaterThan(0);
  expect([...closedAmong(sqlite, rows('default'))]).toEqual([]);
  expect(countPrivateLeft(sqlite, repoRoot).unsure).toBe(0);
});

test('a run for the private space makes no rows of what a tool or a trace of default wrote, and does of its own', async () => {
  oldNote('learning_2026-12-04_open', '# Open\n\nthe thistledown note of default, long enough to be kept\n', 'default');
  const trace = 'ψ/memory/learnings/2026-12-04_trace-open.md', own = 'ψ/memory/learnings/2026-12-04_trace-own.md';
  oldTrace('o', 'default', [trace], { writes: trace, text: 'the thistledown finding of default, long enough to be kept' });
  oldTrace('r', 'relic', [own], { writes: own, text: 'the thistledown finding of relic, long enough to be kept' });
  await reindex('relic');
  expect([rows('relic', 'ψ/memory/learnings/2026-12-04_open.md'), rows('relic', trace)]).toEqual([[], []]);
  expect(rows('relic', own).length).toBeGreaterThan(0);
});

test('a file with the head of a learned note: the copy a run made for default has the same id and says oracle_learn, and is no proof', async () => {
  const id = 'learning_by-hand', head = `---\narra_id: ${id}\ningested_by: oracle_learn\n---\n\n`;
  write(FILE, head + TEXT); await oldRun('relic');
  byIndexer(id, 'default'); sqlite.query("UPDATE oracle_documents SET created_by = 'oracle_learn' WHERE id = ?").run(id); older();
  expect([...closedAmong(sqlite, [id])]).toEqual([id]);
  for (const who of ['default', undefined, '*']) expect([who, await shownTo(who)]).toEqual([who, []]);
  expect(await shownTo('relic')).toContain('GET /api/file');
  expect(countPrivateLeft(sqlite, repoRoot).unsure).toBe(1);
  sqlite.query("INSERT INTO learn_log (document_id, tenant_id, created_at) VALUES (?, 'default', 1)").run(id); // a tool of default did store it
  refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, [id])]).toEqual([]); // the row is open; the file by its path is not: relic's copied row reads like a tool's, and the id does not name the file
  expect(await shownTo('default')).not.toContain('GET /api/file');
});

test('a section of a private note with an id of its own choice: the copied writer does not make it default\'s', async () => {
  const id = 'plugin-note-7', other = 'github.com/acme/app/ψ/memory/session-summaries/week.md';
  oldNote(id, '# Week\n\nthe thistledown week, first part, long enough to be compared\n');
  byIndexer(`${id}_0`, 'default');
  sqlite.query("UPDATE oracle_documents SET created_by = 'oracle_learn', source_file = ?, created_at = ?, indexed_at = ? WHERE id = ?").run(other, Date.now(), Date.now(), `${id}_0`); older();
  expect([...closedAmong(sqlite, [`${id}_0`, id])]).toEqual([`${id}_0`]);
  const { copies, unsure } = countPrivateLeft(sqlite, repoRoot);
  expect(copies + unsure).toBe(1);
  sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(`ψ/memory/learnings/${id}.md`, `${id}_0`); older(); // on the note's own file
  for (const who of ['default', undefined, '*']) expect([who, (await READERS['GET /api/file']!(who, `ψ/memory/learnings/${id}.md`)).includes('thistledown')]).toEqual([who, false]);
  expect([...closedAmong(sqlite, [`${id}_0`])]).toEqual([`${id}_0`]);
});
