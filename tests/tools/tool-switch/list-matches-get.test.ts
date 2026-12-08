import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import getRoute from '@/routes/settings/tools-get.ts';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture({ disabled_tools: ['oracle_reflect'] });
afterAll(fx.cleanup);

test('list answers the same data as GET /api/settings/tools', async () => {
  const http = await new Elysia().use(getRoute).handle(new Request('http://arra.local/api/settings/tools')).then((r) => r.json());
  const listed = parse(await handleTools({ action: 'list' }));
  expect(listed).toEqual(http);
  const standalone = listed.groups.find((g: { group: string }) => g.group === 'standalone');
  expect(standalone.tools).toContainEqual({ name: 'oracle_reflect', enabled: false });
  expect(standalone.tools).toContainEqual({ name: 'oracle_verify', enabled: true });
});
