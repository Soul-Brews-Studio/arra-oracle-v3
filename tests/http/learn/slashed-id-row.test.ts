// A project-memory note stored by the indexer has an id with slashes in it (`learning_<host>/<owner>/<repo>/ψ/memory/
// learnings/<name>`). GET and PUT /api/learn/:id take one path segment as the id, so such a row is not reached by its
// id here: written as it is, the path matches no route; with the slashes percent-encoded, the id is not found. This
// file pins the answers as they are; the row itself is untouched by both.
import { expect, test } from 'bun:test';
import { SLASHED, row, seed } from '@tests/_support/note-writers-kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));
seed(SLASHED);
const before = row(SLASHED.id);
const send = async (method: string, id: string) => {
  const init = method === 'GET' ? { method } : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ concepts: ['edited'] }) };
  const res = await handler(new Request(`http://local/api/learn/${id}`, init));
  return { status: res.status, text: await res.text() };
};

test.each(['GET', 'PUT'])('%s with the id written as it is matches no route: 404 NOT_FOUND', async (method) => {
  expect(await send(method, encodeURI(SLASHED.id))).toEqual({ status: 404, text: 'NOT_FOUND' });
  expect(row(SLASHED.id)).toEqual(before);
});

test.each(['GET', 'PUT'])('%s with the slashes percent-encoded answers 404 Learning not found', async (method) => {
  const res = await send(method, encodeURIComponent(SLASHED.id));
  expect(res.status).toBe(404);
  expect(JSON.parse(res.text)).toEqual({ error: 'Learning not found' });
  expect(row(SLASHED.id)).toEqual(before);
});
