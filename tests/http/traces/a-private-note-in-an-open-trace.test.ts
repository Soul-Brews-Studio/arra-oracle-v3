// A trace of an open space holds what its searches and agents found: id, path, title and the first 200 characters. Found through the copy an older
// index run made of a private note, or before the space was private, such an entry would show the note to everybody who reads the trace. It is left out
// of every answer that gives what a trace found; the rest of the trace is there, and the stored row is not touched by a read.
import { beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { as, call } from '@tests/_support/space-files-kit.ts';
import { headersOf, learnIn } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, longText, move, oldNote, own, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { toolJson } from '@tests/_support/note-writers-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { handleTraceChain, handleTraceGet, handleTraceLink, handleTraceList } from '@/tools/trace.ts';
import { searchHitsToFiles } from '@/trace/from-search.ts';

const { sqlite, db, traceLog } = dbMod, WORD = 'quillmark', NOTE = `learning_2026-12-01_${WORD}`, ALONE = `learning_2026-12-02_${WORD}-alone`, OPEN = 'learning_2026-12-03_harbor', CEDAR = 'learning_2026-12-04_cedar-harbor';
const hit = (id: string, source_file: string, words: string, tenant?: string) => ({ id, type: 'learning', source_file, content: `# ${words}\n\nabout ${words}`, score: 0.9, tenant });
let hers = '';
/** What a search and an agent of an open space stored. `true`: it may be shown. */
const found = (): Array<[string, object | string, boolean]> => [
  ['a hit on the copy an index run made', hit(`${NOTE}_0`, fileOf(NOTE), `the ${WORD} copy`), false],
  ['a hit on the copy in cedar', hit(`cedar:${NOTE}_0`, `github.com/acme/app/${fileOf(NOTE)}`, `the ${WORD} copy of cedar`), false],
  ['a hit on a part of the copy', hit(`${NOTE}_0__chunk_1`, 'a page', `the ${WORD} part`), false],
  ['a hit on the note itself, from before the space was private', hit(ALONE, fileOf(ALONE), `the ${WORD} note`), false],
  ['a part of the same, and the entry names no file of it', hit(`${ALONE}__chunk_3`, 'an old page', `the ${WORD} note`), false],
  ['a hit of a search over all spaces, and the note is gone since', hit('learning_gone', 'a page', `the ${WORD} that was`, 'relic'), false],
  ['a note in her folder', hit('x', hers, `the ${WORD} of today`), false],
  ['its own note', hit(OPEN, fileOf(OPEN), 'an open harbor'), true],
  ['a note of another open space, from a search over all spaces', hit(CEDAR, sourceOf(CEDAR)!, 'an open cedar harbor', 'cedar'), true],
  ['a page of the project', hit('page-1', 'src/index.ts', 'a page of the project'), true],
];
/** A hand-off from before the private spaces had folders, and nobody knows whose; a page of a private space's project that is no note. */
const HANDOFF = `ψ/inbox/handoff/2026-11-01_10-00_${WORD}.md`, PROJECT = `github.com/acme/relic/docs/${WORD}.md`;
const PATHS = (): Array<[string, boolean]> => [[fileOf(NOTE), false], [path.join(repoRoot, fileOf(ALONE)), false], [hers, false], [HANDOFF, false], [path.join(repoRoot, HANDOFF), false], [PROJECT, false], [fileOf(OPEN), true], ['docs/guide.md', true]];
const stored = () => JSON.stringify(sqlite.query('SELECT * FROM trace_log ORDER BY trace_id').all());

beforeEach(async () => {
  clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic';
  write(HANDOFF, `# Hand-off\n\nthe ${WORD} is next\n`);
  oldNote(NOTE, longText(WORD)); oldNote(ALONE, `the ${WORD} note that nobody else has a row of\n`);
  for (const [id, space, file] of [[`${NOTE}_0`, 'default', fileOf(NOTE)], [`cedar:${NOTE}_0`, 'cedar', `github.com/acme/app/${fileOf(NOTE)}`]] as const) { seed({ id, sourceFile: file, createdBy: 'indexer', content: `The ${WORD} lantern lesson` }); own(id, space); }
  hers = sourceOf(await learnIn('relic', `the ${WORD} of today`))!;
  seed({ id: OPEN, sourceFile: fileOf(OPEN), createdBy: 'oracle_learn', content: 'an open harbor', file: true });
  seed({ id: CEDAR, sourceFile: 'ψ/tenants/cedar/memory/learnings/2026-12-04_cedar-harbor.md', createdBy: 'oracle_learn', content: 'an open cedar harbor' }); own(CEDAR, 'cedar');
  const files = JSON.stringify(searchHitsToFiles(found().map(([, entry]) => entry))), paths = JSON.stringify(PATHS().map(([file]) => file));
  for (const [traceId, tenantId] of [['t-open', 'default'], ['t-next', 'default'], ['t-cedar', 'cedar'], ['t-hers', 'relic']] as const) {
    db.insert(traceLog).values({ traceId, tenantId, query: 'what was found', foundFiles: files, foundLearnings: paths, foundRetrospectives: paths, foundResonance: paths, createdAt: 1, updatedAt: 1, ...(traceId === 't-open' ? { childTraceIds: '["t-next"]' } : {}) }).run();
  }
  refreshClosed(sqlite, repoRoot);
});

const LEFT = { files: () => found().filter(([, , open]) => open).map(([, entry]) => (entry as { id: string }).id), paths: () => PATHS().filter(([, open]) => open).map(([file]) => file) };
const listsOf = (trace: Record<string, any>) => [trace.foundFiles.map((entry: { id: string }) => entry.id), trace.foundLearnings, trace.foundRetrospectives, trace.foundResonance];

for (const [who, id, headers] of [['nobody', 't-open', {}], ['default', 't-open', { 'x-oracle-tenant': 'default' }], ['cedar', 't-cedar', { 'x-oracle-tenant': 'cedar' }]] as const) test(`${who}, over HTTP: the trace shows what is open, whole, and nothing of the private notes`, async () => {
  const before = stored(), get = async (route: string) => (await call('GET', route, undefined, headers)).body;
  const trace = await get(`/api/traces/${id}`);
  expect(listsOf(trace)).toEqual([LEFT.files(), LEFT.paths(), LEFT.paths(), LEFT.paths()]);
  expect(trace.foundFiles[0]).toEqual(searchHitsToFiles([found()[7]![1]])[0]);
  expect(listsOf((await get(`/api/traces/${id}/linked-chain`)).chain[0])).toEqual(listsOf(trace));
  expect((await get(`/api/traces/${id}/doc-ids`)).ids).toEqual(who === 'cedar' ? { [sourceOf(CEDAR)!]: CEDAR } : { [fileOf(OPEN)]: OPEN });
  for (const route of ['/api/traces', `/api/traces/${id}`, `/api/traces/${id}/chain`, `/api/traces/${id}/linked-chain`, `/api/traces/${id}/doc-ids`]) expect([route, JSON.stringify(await get(route)).includes(WORD)]).toEqual([route, false]);
  expect(stored()).toBe(before);
});

test('a link answers with both traces, and what it wrote is the link alone', async () => {
  const lists = () => sqlite.query('SELECT found_files, found_learnings, found_retrospectives, found_resonance FROM trace_log ORDER BY trace_id').all(), before = lists();
  const { status, body } = await call('POST', '/api/traces/t-open/link', { nextId: 't-next' });
  expect([status, body.success, JSON.stringify(body).includes(WORD), listsOf(body.prevTrace)[0]]).toEqual([200, true, false, LEFT.files()]);
  expect(lists()).toEqual(before);
});

for (const who of [undefined, 'default', '*'] as const) test(`${who ?? 'nobody'}, over MCP: the same`, async () => {
  const ask = async (run: () => Promise<unknown>) => (await as(who, async () => toolJson(await run() as never))).out;
  const trace = await ask(() => handleTraceGet({ traceId: 't-open', includeChain: true } as never));
  expect([trace.found_files.map((entry: { id: string }) => entry.id), trace.found_learnings, trace.found_retrospectives, trace.found_resonance]).toEqual([LEFT.files(), LEFT.paths(), LEFT.paths(), LEFT.paths()]);
  const all = [trace, await ask(() => handleTraceList({})), await ask(() => handleTraceChain({ traceId: 't-open' }))];
  if (who !== '*') all.push(await ask(() => handleTraceLink({ prevTraceId: 't-open', nextTraceId: 't-next' })));
  expect(JSON.stringify(all)).not.toContain(WORD);
});

test('the private space reads its own trace: its notes are there, a copy another space has is not', async () => {
  const trace = (await call('GET', '/api/traces/t-hers', undefined, headersOf('relic'))).body;
  expect(trace.foundFiles.map((entry: { id: string }) => entry.id)).toEqual([ALONE, `${ALONE}__chunk_3`, 'learning_gone', 'x', ...LEFT.files()]);
  expect(trace.foundLearnings).toEqual(PATHS().map(([file]) => file).filter((file) => !file.endsWith(HANDOFF))); // closed to her too until somebody has looked
});

test('a server with no private space gives the trace as it is stored', async () => {
  process.env.ORACLE_PRIVATE_SPACES = '';
  try { expect((await call('GET', '/api/traces/t-open')).body.foundFiles).toHaveLength(found().length); } finally { process.env.ORACLE_PRIVATE_SPACES = 'relic'; }
});

test('the move takes the entries out of the stored rows of others, by the name of the file and by the id of the copy', async () => {
  write(fileOf(NOTE), longText(WORD));
  move();
  const files = (id: string) => (JSON.parse((sqlite.query('SELECT found_files AS f FROM trace_log WHERE trace_id = ?').get(id) as { f: string }).f) as Array<{ id: string }>).map((entry) => entry.id);
  expect(files('t-hers')).toHaveLength(found().length);
  for (const id of ['t-open', 't-cedar']) for (const gone of [`${NOTE}_0`, `cedar:${NOTE}_0`]) expect([id, gone, files(id).includes(gone)]).toEqual([id, gone, false]);
  expect(JSON.stringify((await call('GET', '/api/traces/t-open')).body)).not.toContain(WORD);
});
