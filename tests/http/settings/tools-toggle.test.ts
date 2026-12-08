import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import toggleRoute from '@/routes/settings/tools-toggle.ts';
import { toolConfigFixture } from '@tests/tools/tool-switch/fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);
const app = new Elysia().use(toggleRoute);
const post = (body: unknown) => app.handle(new Request('http://arra.local/api/settings/tools/toggle', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}));

test('POST /api/settings/tools/toggle disables and re-enables a tool; the rest stay', async () => {
  const off = await post({ disable: ['oracle_learn'] });
  expect(off.status).toBe(200);
  const offBody = await off.json() as { changed: unknown; enabled_tools: string[]; hot_reload: boolean };
  expect(offBody.changed).toEqual({ enabled: [], disabled: ['oracle_learn'] });
  expect(offBody.enabled_tools).toContain('oracle_search');
  expect(fx.json().disabled_tools).toEqual(['oracle_learn']);

  const on = await post({ enable: ['oracle_learn'] });
  expect((await on.json() as { changed: unknown }).changed).toEqual({ enabled: ['oracle_learn'], disabled: [] });
  expect(fx.json().disabled_tools).toEqual([]);
});

test('POST /api/settings/tools/toggle refuses oracle_tools (400), unknown names (400) and an empty request (400)', async () => {
  const before = fx.raw();
  const locked = await post({ disable: ['oracle_tools'] });
  expect(locked.status).toBe(400);
  expect((await locked.json() as { locked: string[] }).locked).toEqual(['oracle_tools']);
  const unknown = await post({ enable: ['nope'] });
  expect(unknown.status).toBe(400);
  expect((await unknown.json() as { unknown: string[] }).unknown).toEqual(['nope']);
  expect((await post({})).status).toBe(400);
  expect(fx.raw()).toBe(before);
});
