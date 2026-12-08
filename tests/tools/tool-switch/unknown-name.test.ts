import { afterAll, expect, test } from 'bun:test';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('unknown names are refused with the list, a retired alias with its notice; nothing is written', async () => {
  const before = fx.raw();
  const res = await handleTools({ action: 'enable', tools: ['oracle_search', 'not_a_tool', 'muninn_search'] });
  expect(res.isError).toBe(true);
  const answer = parse(res);
  expect(answer.error).toBe('Unknown MCP tools');
  expect(answer.unknown).toEqual(['not_a_tool', 'muninn_search']);
  expect(answer.notices.join(' ')).toContain('oracle_search');
  expect(fx.raw()).toBe(before);
});
