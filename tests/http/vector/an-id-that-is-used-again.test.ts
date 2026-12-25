// A run took out a copy of a private note, or the list closed it, and its vector stays in the store with the text. Then a note gets the id
// again. The old text is found by nobody, by no route and with no header, and the note is found as soon as its own vector is there.
import { beforeEach, expect, test } from 'bun:test';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, longText, oldNote, write } from '@tests/_support/move-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { guardSharedStore } from '@/vector/shared-vector-guard.ts';

const { Elysia } = await import('elysia'), { createTenantFetch } = await import('@/middleware/tenant.ts');
const route = async (file: string) => (await import(`@/routes/${file}.ts`)).default;
const { sqlite } = dbMod, OLD = 'mossgate', NEW = 'harborlight', PAGE = 'ψ/memory/learnings/2026-12-05_harborlight.md', POSTED = 'imported/x.md';
/** The first two are the ones the page is for; to everything (`*`) these routes give no answer. */
const WHO: Array<Record<string, string>> = [{}, { 'x-oracle-tenant': 'default' }, { 'x-oracle-tenant': '*' }, { 'x-oracle-tenant': 'cedar' }];

let vectors: Array<{ id: string; text: string; beside?: Record<string, string> }> = [];
const answer = (limit = 100) => { const hits = vectors.slice(0, limit); return { ids: hits.map((v) => v.id), documents: hits.map((v) => v.text), distances: hits.map(() => 0.1), embeddings: hits.map(() => [1]), metadatas: hits.map((v) => v.beside ?? { type: 'learning', tenant_id: 'default' }) }; };
const store = guardSharedStore({
  name: 'made-up', connect: async () => {}, ensureCollection: async () => {}, close: async () => {}, getStats: async () => ({ count: vectors.length }),
  query: async (_: string, limit?: number) => answer(limit), queryById: async (_: string, limit?: number) => answer(limit), getAllEmbeddings: async (limit?: number) => answer(limit),
});
const deps = { getStore: () => store, getModels: () => ({ primary: { collection: 'p' } }), createStore: () => store, connect: async () => store } as never;
const app = new Elysia().use(await route('files/doc-create'))
  .use((await route('vector/search')).with(deps)).use((await route('vector/documents')).with(deps)).use((await route('vector/entity-search')).with(deps)).use((await route('vector/export')).with(deps));
const fetch = createTenantFetch((request) => (app as never as { handle(r: Request): Promise<Response> }).handle(request));
const ROUTES = ['vector/search?q=harbor&collection=primary&limit=50', 'vector/documents?collection=primary&limit=50', 'vector/entities/search?q=harbor&model=primary&limit=50', 'vector/export?collection=primary&format=json'];
/** How often each route says the word, for each caller. */
const said = (word: string) => Promise.all(WHO.map((headers) => Promise.all(ROUTES.map(async (path) => (await (await fetch(new Request(`http://local/api/${path}`, { headers }))).text()).split(word).length - 1))));
const none = WHO.map(() => ROUTES.map(() => 0));
const rowsOf = () => (sqlite.query('SELECT d.id, f.content AS text FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id WHERE d.source_file IN (?, ?) ORDER BY d.id').all(PAGE, POSTED) as Array<{ id: string; text: string }>);

beforeEach(() => {
  clear(); vectors = [];
  oldNote('learning_2026-12-01_moss', longText(OLD));
  for (const n of [1, 2, 3, 4, 5, 6]) write(`ψ/memory/learnings/2026-11-0${n}_bread.md`, `# Bread ${n}\n\n${longText(`bread${n}`)}\n`);
});
/** An older build indexed a page of the shared folder with the private note's words in it, and embedded it. */
async function embedded(): Promise<string[]> {
  write(PAGE, `${longText(OLD)}\n`);
  const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES;
  try { await reindex(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  const ids = rowsOf().map(({ id }) => id);
  vectors = rowsOf().flatMap(({ id, text }) => [{ id, text }, { id: `${id}:entity:0`, text: OLD }]);
  sqlite.exec("UPDATE indexing_jobs SET status = 'done'");
  refreshClosed(sqlite); // this build starts: the rows are closed
  return ids;
}
const takenOut = async () => { const ids = await embedded(); await reindex(); expect([rowsOf(), vectorsToRemove(sqlite).sort()]).toEqual([[], ids]); return ids; };
/** Anybody may choose an id nobody has. */
async function posted(id: string, content: string, concepts: string[] = []): Promise<void> {
  const body = JSON.stringify({ id, type: 'learning', content, concepts, source_file: POSTED });
  expect((await fetch(new Request('http://local/api/doc', { method: 'POST', headers: { 'content-type': 'application/json' }, body }))).status).toBe(200);
}
const cleaned = async () => { write(PAGE, `# Harbor\n\n${longText(NEW)}\n`); await reindex(); };
const AGAIN: Record<string, () => Promise<string[]>> = {
  'a run took the copy out, and somebody without a token stores a note under its id': async () => {
    const [id, ...rest] = await takenOut();
    await posted(id!, `my own words about ${NEW} and butter`);
    return [id!, ...rest];
  },
  'a run took the page out, and its owner writes it anew and runs the index': async () => { const ids = await takenOut(); await cleaned(); return ids; },
  'the list closed the page, and its owner writes it anew before any run took it out': async () => { const ids = await embedded(); await cleaned(); return ids; },
};
for (const [how, again] of Object.entries(AGAIN)) test(`${how}: nobody finds the old text, and the note is found once it is embedded`, async () => {
  const ids = await again(), now = rowsOf(), hits = now.filter(({ id }) => ids.includes(id)).length;
  expect([ids.length > 1, hits > 0, await said(OLD), await said(NEW)]).toEqual([true, true, none, none]);
  const waiting = new Set((sqlite.query("SELECT doc_id AS id FROM indexing_jobs WHERE status = 'pending'").all() as Array<{ id: string }>).map(({ id }) => id));
  expect(now.filter(({ id }) => waiting.has(id)).length).toBe(how.endsWith('under its id') ? 0 : now.length); // POST /api/doc makes no job
  vectors = [...vectors.filter(({ id }) => !now.some((row) => id === row.id || id === `${row.id}:entity:0`)), ...now.flatMap(({ id, text }) => [{ id, text }, { id: `${id}:entity:0`, text: NEW }])];
  const found = await said(NEW);
  expect(await said(OLD)).toEqual(none);
  expect(found.map((routes) => routes.map((n) => n > 0))).toEqual(WHO.map((_, who) => ROUTES.map(() => who < 2)));
});

test('an old vector whose words the note has too, as a line that ends every page: it is found, and beside it stands what the note says now, not the file, the tags and the project it was made from', async () => {
  const LINE = 'see the list of the month, and who to ask for butter', [id] = await takenOut();
  await posted(id!, `my own words about ${NEW}. ${LINE}`, ['butter']);
  vectors = [
    { id: id!, text: LINE, beside: { type: 'retro', tenant_id: 'default', source_file: `ψ/memory/learnings/2026-12-01_${OLD}-ledger.md`, concepts: JSON.stringify([`${OLD}-tag`]), project: `github.com/acme/${OLD}`, title: OLD } },
    { id: `${id}:entity:butter`, text: 'butter', beside: { type: 'entity', tenant_id: 'default', entity: OLD, source_doc_id: `${OLD}_0` } },
  ];
  const found = await said('butter'), all = await (await fetch(new Request('http://local/api/vector/documents?collection=primary'))).json() as { items: Array<{ id: string; metadata: unknown }> };
  expect(await said(OLD)).toEqual(none);
  expect(found.map((routes) => routes.map((n) => n > 0))).toEqual(WHO.map((_, who) => ROUTES.map(() => who < 2)));
  expect(all.items.map(({ id, metadata }) => [id, metadata])).toEqual([
    [id!, { type: 'learning', tenant_id: 'default', source_file: POSTED, concepts: '["butter"]' }],
    [`${id}:entity:butter`, { type: 'entity', tenant_id: 'default', entity: 'butter', source_doc_id: id! }],
  ]);
});
