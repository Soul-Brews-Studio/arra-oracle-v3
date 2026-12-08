import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { ALWAYS_ON_TOOLS } from '@/config/tool-groups.ts';
import putRoute from '@/routes/settings/tools-update.ts';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture } from './fixture.ts';

const fx = toolConfigFixture({ disabled_tools: [], theme: 'keep-me' });
afterAll(fx.cleanup);

const selection = ['oracle_search', 'oracle_read', 'oracle_reflect', ...ALWAYS_ON_TOOLS];

test('the MCP tool (set, and enable/disable that end at the same selection) writes the same file as PUT', async () => {
  const put = await new Elysia().use(putRoute).handle(new Request('http://arra.local/api/settings/tools', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled_tools: selection }),
  }));
  expect(put.status).toBe(200);
  const viaPut = fx.raw();
  expect(JSON.parse(viaPut).theme).toBe('keep-me');

  fx.reset({ disabled_tools: [], theme: 'keep-me' });
  expect((await handleTools({ action: 'set', tools: selection })).isError).toBeUndefined();
  expect(fx.raw()).toBe(viaPut);

  fx.reset({ disabled_tools: [], theme: 'keep-me' });
  await handleTools({ action: 'set', tools: [...selection, 'oracle_learn'] });
  await handleTools({ action: 'disable', tools: ['oracle_learn'] });
  expect(fx.raw()).toBe(viaPut);
});
