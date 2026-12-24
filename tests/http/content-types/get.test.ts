import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from '../tiers/_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => { h = await tierHarness('cthttp-get'); app = (await import('@/routes/content-types/routes.gen.ts')).default; });
afterAll(() => h.restore());

test('GET /api/content-types/:key returns one resolved type with inherited fields marked', async () => {
  const res = await app.handle(new Request('http://local/api/content-types/decision'));
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(Object.keys(body)).toEqual(['key', 'label', 'extends', 'default_tier', 'from', 'owner', 'feed', 'enabled', 'origin', 'source', 'node_count', 'fields', 'errors']);
  expect(body.fields.filter((f: any) => !f.inherited).map((f: any) => f.name)).toEqual(['decided_by', 'status', 'replaces']);
  expect(body.fields.filter((f: any) => f.inherited && f.declared_in === 'memory')).toHaveLength(16);
  expect(body.fields.find((f: any) => f.name === 'said_by')).toMatchObject({ kind: 'ref', to: 'person', required: true, inherited: true, declared_in: 'memory' });
  expect(body.fields.find((f: any) => f.name === 'status')).toMatchObject({ vocabulary: 'decision-status' });
  expect(body.errors).toEqual([]);
});

test('an unknown key is a 404 that lists the known types', async () => {
  const res = await app.handle(new Request('http://local/api/content-types/nope'));
  expect(res.status).toBe(404);
  expect(await json(res)).toEqual({ error: 'no content type "nope"', known: ['memory', 'learning', 'retro', 'principle', 'decision'] });
});
