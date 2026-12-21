import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from '../tiers/_harness.ts';
import { ownerType } from '@tests/unit/content-types/_kit.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => { h = await tierHarness('cthttp-list'); app = (await import('@/routes/content-types/routes.gen.ts')).default; });
afterAll(() => h.restore());

test('GET /api/content-types lists the built-ins with resolved fields, node counts, owner and source', async () => {
  h.addDoc({ id: 'd1', sourceFile: 'a.md', type: 'decision' });
  h.addDoc({ id: 'd2', sourceFile: 'b.md', type: 'decision' });
  h.addDoc({ id: 'l1', sourceFile: 'c.md', type: 'learning' });
  const res = await app.handle(new Request('http://local/api/content-types'));
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(Object.keys(body).sort()).toEqual(['dir', 'errors', 'total', 'types']);
  expect(body.types.map((t: any) => t.key)).toEqual(['memory', 'learning', 'retro', 'principle', 'decision']);
  expect(body.total).toBe(5);
  expect(body.errors).toEqual([]);
  expect(body.dir).toBe(`${h.root}/content-types`);
  const decision = body.types.find((t: any) => t.key === 'decision');
  expect(Object.keys(decision)).toEqual(['key', 'label', 'extends', 'default_tier', 'from', 'owner', 'feed', 'enabled', 'origin', 'source', 'node_count', 'fields']);
  expect(decision).toMatchObject({ label: { en: 'Decision', th: 'การตัดสินใจ' }, extends: 'memory', default_tier: 'resonance', owner: 'core', origin: 'builtin', source: null, node_count: 2 });
  expect(body.types.find((t: any) => t.key === 'learning').node_count).toBe(1);
  expect(body.types.find((t: any) => t.key === 'retro').node_count).toBe(0);
  expect(decision.fields.find((f: any) => f.name === 'decided_by')).toEqual({
    name: 'decided_by', kind: 'ref', to: 'person', vocabulary: null, required: true, many: true, index: ['filter'], auto: false, declared_in: 'decision', inherited: false,
  });
});

test('owner types and the errors of owner files that did not load show up in the list', async () => {
  ownerType(h.root, 'meeting', { key: 'meeting', extends: 'memory', fields: { agenda: { kind: 'text' } } });
  ownerType(h.root, 'bad', { key: 'bad', extends: 'ghost' });
  const body = await json(await app.handle(new Request('http://local/api/content-types')));
  expect(body.types.find((t: any) => t.key === 'meeting')).toMatchObject({ origin: 'owner', source: `${h.root}/content-types/meeting.json` });
  expect(body.errors).toEqual([{ key: 'bad', source: `${h.root}/content-types/bad.json`, message: 'extends "ghost", which is not a known type' }]);
});
