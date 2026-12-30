// A trace's "found learnings" may name a file another trace wrote. Naming it takes nothing: not from a reader, not from an
// index run, with or without a private space on the server. And a read by id gives no more than the row the caller holds.
import { beforeEach, expect, test } from 'bun:test';
import { found, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, oldNote, oldTrace, plan, readIn, repoRoot, runWithTenant, seed, write } from '@tests/_support/move-notes-kit.ts';
import { READERS, call } from '@tests/_support/space-files-kit.ts';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { handleTrace } from '@/tools/trace.ts';
import { createTrace } from '@/trace/store.ts';

const PRIVATE = process.env.ORACLE_PRIVATE_SPACES!;
beforeEach(() => { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; clear(); });
const FILE = 'ψ/memory/learnings/2026-12-05_trace-lantern.md';
const readers = ['oracle_read by path', 'GET /api/file'];
/** What the traces of a space list as learnings. */
const namedBy = (space: string) => (dbMod.sqlite.query('SELECT found_learnings AS f FROM trace_log WHERE tenant_id = ?').all(space) as Array<{ f: string | null }>).flatMap(({ f }) => JSON.parse(f ?? '[]') as string[]);

for (const spaces of ['', 'relic']) for (const citer of ['cedar', 'relic']) {
  test(`default keeps its trace file when a trace of ${citer} names it (private spaces: "${spaces}")`, async () => {
    process.env.ORACLE_PRIVATE_SPACES = spaces;
    oldTrace('cites', citer, [FILE], { createdAt: 500 }); // even one with an earlier date
    oldTrace('wrote', 'default', [FILE], { writes: FILE, text: 'lanternword' });
    for (const reader of readers) expect(await READERS[reader]!(undefined, FILE)).toContain('lanternword');
    await reindex();
    expect(found('lanternword', 'default').length).toBe(1);
  });
}

// Anybody can read the name of a finding. Written behind the private space's own name it is still not that space's file.
const BEHIND = ['github.com/x/relic/', 'gitlab.com/relic/x/', 'relic.example.org/relic/x/', '/home/ann/github.com/relic/x/', 'ψ/tenants/relic/', 'ψ/tenants/relic/memory/', 'Ψ/Tenants/RELIC/'];
const SENT: Record<string, (name: string) => Promise<unknown>> = {
  'POST /api/traces': (name) => call('POST', '/api/traces', { query: 'where', foundLearnings: [name] }, headersOf('relic')),
  'oracle_trace': (name) => runWithTenant('relic', () => handleTrace({ query: 'where', foundLearnings: [name] } as never)),
};
for (const [door, send] of Object.entries(SENT)) for (const front of BEHIND) for (const indexed of [true, false]) test(`${door} names a finding of default behind ${front}: the finding stays open (${indexed ? '' : 'not '}indexed)`, async () => {
  const file = (await call('POST', '/api/traces', { query: 'the lamps', foundLearnings: ['the lanternword finding'] })).body.trace_id && namedBy('default')[0]!;
  if (indexed) await reindex();
  const see = () => shownTo('default', file, [], 'lanternword'), before = await see();
  expect(before).toEqual(expect.arrayContaining(['oracle_read by path', 'GET /api/file', ...(indexed ? ['search', 'list'] : [])]));
  await send(`${front}${file}`);
  refreshClosed(dbMod.sqlite, repoRoot);
  expect(await see()).toEqual(before);
  expect([...closedFiles(dbMod.sqlite, [file], 'default')]).toEqual([]);
  expect([plan().files, plan().left, plan().alike, plan().counts.map(({ vault, missing, unsure }) => vault + missing + unsure)]).toEqual([[], [], [], [0]]); // nothing to move, so the count can end
  expect(namedBy('relic')).toEqual([]); // the trace has it as a file it found
  expect(dbMod.sqlite.query("SELECT found_files AS f FROM trace_log WHERE tenant_id = 'relic'").get()).toEqual({ f: JSON.stringify([{ path: `${front}${file}`, type: 'learning', matchReason: 'named as a learning' }]) });
  await reindex();
  expect(await see()).toEqual(expect.arrayContaining(['oracle_read by path', 'GET /api/file', 'search', 'list']));
});

test('an older trace that lists such a name closes nothing either: a trace gives its own finding one name', async () => {
  oldTrace('wrote', 'default', [FILE], { writes: FILE, text: 'lanternword' });
  await reindex();
  const before = await shownTo('default', FILE, [], 'lanternword');
  expect(before).toContain('list');
  oldTrace('cites', 'relic', BEHIND.map((front) => `${front}${FILE}`));
  refreshClosed(dbMod.sqlite, repoRoot);
  expect(await shownTo('default', FILE, [], 'lanternword')).toEqual(before);
  expect([plan().files, plan().left, plan().counts.map(({ vault, missing, unsure }) => vault + missing + unsure)]).toEqual([[], [], [0]]);
});

test('default does not get a private trace file by naming it, before or after', async () => {
  oldTrace('wrote', 'relic', [FILE], { writes: FILE, text: 'lanternword' });
  oldTrace('cites', 'default', [FILE], { createdAt: 1 });
  for (const who of [undefined, 'default', '*', 'cedar']) for (const reader of readers) expect(await READERS[reader]!(who, FILE)).not.toContain('lanternword');
  await reindex();
  expect(found('lanternword', 'default')).toEqual([]);
});

test('the id of an old copy does not open the private file as it is now', async () => {
  const id = 'learning_2026-12-06_versions', file = oldNote(id, '# V\n\nfirst version');
  seed({ id: `${id}_0`, sourceFile: file, createdBy: 'oracle_learn', content: 'first version' });
  write(file, '# V\n\nsecond version');
  for (const who of ['default', undefined]) expect(await readIn(who, `${id}_0`)).toBe('');
  expect(await readIn('relic', id)).toContain('second version');
});

test('a document may not name the file of another space, nor a private one a shared file', async () => {
  const file = oldNote('learning_2026-12-07_taken', 'taken', 'cedar');
  const body = (source_file: string) => ({ type: 'learning', content: 'c', source_file });
  expect((await call('POST', '/api/doc', body(file), {})).status).toBe(400);
  const mine = await call('POST', '/api/doc', body('ψ/memory/learnings/hand-made.md'), headersOf('relic'));
  expect(mine.status).toBe(400);
  expect(mine.body.error).toContain('own folder');
  expect((await call('POST', '/api/doc', body('ψ/tenants/relic/memory/x.md'), headersOf('relic'))).status).toBe(403);
  expect((await call('POST', '/api/doc', body('ψ/memory/learnings/open.md'), {})).status).toBe(200);
  expect(fileOf('learning_x')).toBe('ψ/memory/learnings/x.md');
});

for (const head of ['with its question', 'without one']) for (const at of [1, Date.now()]) test(`a private trace file ${head}: another space that asks the same question, dated ${at === 1 ? 'before it' : 'now'}, does not open it`, async () => {
  oldTrace('wrote', 'relic', [FILE], { writes: FILE, text: 'lanternword' });
  if (head !== 'with its question') write(FILE, '# T\n\nlanternword\n');
  const { query } = dbMod.sqlite.query("SELECT query FROM trace_log WHERE trace_id = 'wrote'").get() as { query: string };
  for (const space of ['default', 'cedar']) runWithTenant(space, () => createTrace({ query, foundLearnings: [FILE], createdAt: at }));
  for (const who of [undefined, 'default', '*', 'cedar']) for (const reader of readers) expect([who, await READERS[reader]!(who, FILE)]).toEqual([who, expect.not.stringContaining('lanternword')]);
  for (const reader of readers) expect(await READERS[reader]!('relic', FILE)).toContain('lanternword');
  for (const space of [undefined, 'cedar']) { await reindex(space); expect([space, found('lanternword', space ?? 'default')]).toEqual([space, []]); }
  expect(plan().left.length + plan().files.length).toBe(1); // counted
});
