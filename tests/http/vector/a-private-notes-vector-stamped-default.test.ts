// A private note's vector stamped `default` in the store: an index run of an older build, for the default space or another one, embedded the shared folder
// and stamped what it read with its own name. The stamp says which run made a vector, not whose note it is, so every vector route asks the rows and the
// list of closed notes too, for a caller without a header as for one that names an open space.
import { beforeAll, expect, test } from 'bun:test';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, longText, oldNote, repoRoot, seed } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';

const { Elysia } = await import('elysia');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const search = (await import('@/routes/vector/search.ts')).default, documents = (await import('@/routes/vector/documents.ts')).default, entities = (await import('@/routes/vector/entity-search.ts')).default;

const WORD = 'quillmark', NOTE = 'learning_2026-12-01_quill';
/** Row id, the space it is stamped with, what it says. `rowless`: a vector of a space whose row was never here. */
const VECTORS: Array<[string, string, string]> = [
  [NOTE, 'default', `the ${WORD} note itself`], [NOTE, 'cedar', `the ${WORD} note itself`],
  [`${NOTE}_0`, 'default', `the ${WORD} copy of default`], [`cedar:${NOTE}_0`, 'cedar', `the ${WORD} copy of cedar`],
  ['learning_harbor', 'default', 'an open harbor of default'], ['learning_cedar-harbor', 'cedar', 'an open harbor of cedar'],
  ['remote_default', 'default', 'an open page of default from elsewhere'], ['remote_cedar', 'cedar', 'an open page of cedar from elsewhere'],
];
type Where = { tenant_id?: string } | undefined;
const answer = (where: Where, limit = 100) => {
  const hits = VECTORS.filter(([, stamp]) => !where?.tenant_id || where.tenant_id === stamp).slice(0, limit);
  return {
    ids: hits.map(([id, stamp]) => `${id}`), documents: hits.map(([, , text]) => text), distances: hits.map(() => 0.1),
    metadatas: hits.map(([id, stamp, text]) => ({ type: 'learning', tenant_id: stamp, source_file: 'ψ/memory/learnings/x.md', source_doc_id: id, entity: text })),
  };
};
const store = {
  connect: async () => {}, ensureCollection: async () => {}, close: async () => {}, getStats: async () => ({ count: VECTORS.length }),
  query: async (_: string, limit: number, where: Where) => answer(where, limit), getAllEmbeddings: async (limit: number) => ({ ...answer(undefined, limit), embeddings: [] }),
};
const deps = { getStore: () => store as never, getModels: () => ({ primary: { collection: 'p' } }) as never };
const app = new Elysia().use(search.with(deps as never)).use(documents.with(deps as never)).use(entities.with({ getModels: deps.getModels, createStore: () => store as never } as never));
const fetch = createTenantFetch((request) => (app as never as { handle(r: Request): Promise<Response> }).handle(request));
const ROUTES = ['/api/vector/search?q=harbor&collection=primary&limit=50', '/api/vector/documents?collection=primary&limit=50', '/api/vector/entities/search?q=harbor&model=primary&limit=50'];

beforeAll(() => {
  clear();
  oldNote(NOTE, longText(WORD)); // the note's own row, of the private space 'relic'
  for (const [id, space] of [[`${NOTE}_0`, 'default'], [`cedar:${NOTE}_0`, 'cedar']] as const) { // what an older run made of its file, for others
    seed({ id, sourceFile: `ψ/memory/learnings/2026-12-01_quill.md`, createdBy: 'indexer', content: `The ${WORD} lantern lesson` });
    dbMod.sqlite.query('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run(space, id);
  }
  seed({ id: 'learning_harbor', sourceFile: 'ψ/memory/learnings/harbor.md', createdBy: 'oracle_learn', content: 'an open harbor of default' });
  seed({ id: 'learning_cedar-harbor', sourceFile: 'ψ/tenants/cedar/memory/learnings/harbor.md', createdBy: 'oracle_learn', content: 'an open harbor of cedar' });
  dbMod.sqlite.query("UPDATE oracle_documents SET tenant_id = 'cedar' WHERE id = 'learning_cedar-harbor'").run();
  refreshClosed(dbMod.sqlite, repoRoot);
  expect([...closedAmong(dbMod.sqlite, VECTORS.map(([id]) => id))].sort()).toEqual([`cedar:${NOTE}_0`, `${NOTE}_0`].sort()); // the copies are on the list, the note's own row is the private space's
});

const CALLERS: Array<[string, Record<string, string>, string]> = [['nobody, without a header', {}, 'default'], ['X-Oracle-Tenant: default', { 'x-oracle-tenant': 'default' }, 'default'], ['X-Oracle-Tenant: cedar', { 'x-oracle-tenant': 'cedar' }, 'cedar']];
for (const [who, headers, space] of CALLERS) test.each(ROUTES)(`${who}: %s gives nothing of the private note, and its own as before`, async (route) => {
  const response = await fetch(new Request(`http://local${route}`, { headers })), text = await response.text();
  expect([response.status, text.includes(WORD)]).toEqual([200, false]);
  expect([text.includes(`an open harbor of ${space}`), text.includes(`an open page of ${space} from elsewhere`), text.includes(`of ${space === 'default' ? 'cedar' : 'default'}`)]).toEqual([true, true, false]);
  expect(text).not.toContain(NOTE);
});

test('the private space itself gets nothing that others were given either: its vectors lie in a store of its own', async () => {
  for (const route of ROUTES) expect((await (await fetch(new Request(`http://local${route}`, { headers: headersOf('relic') }))).text()).includes(`copy of`)).toBe(false);
});
