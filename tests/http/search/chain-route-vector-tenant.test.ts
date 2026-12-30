// #3388: the vector hops of POST /api/v1/search/chain, through the real tenant-fetch layer and a fake vector factory
// whose store answers for EVERY space. Hop 0 is checked by vectorSearch; the later hops (queryById) only by the scoped store.
import { expect, spyOn, test } from 'bun:test';
import { Elysia } from 'elysia';
import { CEDAR, RELIC_TEXT, ROWS, store } from '@tests/_support/vector-tenant-kit.ts';

const factory = await import('@/vector/factory.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
const chain = (await import('@/routes/search/chain.ts')).default;

const everyRow = () => ({
  ids: ROWS.map((r) => r.id), distances: ROWS.map(() => 0.1), documents: ROWS.map((r) => r.text),
  metadatas: ROWS.map((r) => ({ type: 'learning', source_file: `${r.id}.md`, ...r.meta })),
});
spyOn(factory, 'ensureVectorStoreConnected').mockResolvedValue({ ...store, queryById: async () => everyRow() } as never);
const handler = FETCH_WRAPS['tenant-fetch']((request) => new Elysia().use(chain).handle(request));

async function ask(headers: Record<string, string>) {
  const res = await handler(new Request('http://local/api/v1/search/chain', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ query: 'note', maxHops: 3, breadth: 10, minScore: 0 }),
  }));
  const text = await res.text();
  return { status: res.status, text, ids: (JSON.parse(text).results as Array<{ id: string }> ?? []).map((r) => r.id) };
}

test('named tenant: every hop returns cedar-owned notes only', async () => {
  const res = await ask(CEDAR);
  expect(res.status).toBe(200);
  expect(res.ids).toEqual(['cedar-1']);
  expect(res.text).not.toContain(RELIC_TEXT);
});

test('no header: a later hop never brings in another space or the private one', async () => {
  const res = await ask({});
  expect(res.ids).toContain('def-1');
  expect(res.ids).not.toContain('cedar-1');
  expect(res.ids).not.toContain('relic-1');
  expect(res.text).not.toContain(RELIC_TEXT);
});
