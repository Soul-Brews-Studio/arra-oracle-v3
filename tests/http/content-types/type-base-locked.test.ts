import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { json, put, tierHarness } from '../tiers/_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => { h = await tierHarness('cthttp-base'); app = (await import('@/routes/content-types/routes.gen.ts')).default; });
afterAll(() => h.restore());

test('the base type memory can never be switched off: 400 with the reason, nothing written', async () => {
  const res = await app.handle(put('http://local/api/content-types/memory', { enabled: false }));
  expect(res.status).toBe(400);
  expect(await json(res)).toEqual({ error: 'invalid content type', errors: ['memory: the base type of every type cannot be switched off'] });
  expect(existsSync(`${h.root}/content-types/memory.json`)).toBe(false);
  const got = await json(await app.handle(new Request('http://local/api/content-types/memory')));
  expect(got.enabled).toBe(true);
});

test('a hand-written memory.json with enabled:false is dropped with the same reason; memory stays on', async () => {
  const { ownerType } = await import('@tests/unit/content-types/_kit.ts');
  ownerType(h.root, 'memory', { key: 'memory', enabled: false });
  const got = await json(await app.handle(new Request('http://local/api/content-types/memory')));
  expect(got.enabled).toBe(true);
  expect(got.errors.map((e: any) => e.message)).toEqual(['memory: the base type of every type cannot be switched off']);
});
