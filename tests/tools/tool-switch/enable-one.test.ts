import { afterAll, expect, test } from 'bun:test';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture({ disabled_tools: ['oracle_search'] });
afterAll(fx.cleanup);

test('enable switches one tool on and leaves every other tool as it was', async () => {
  const before = parse(await handleTools({ action: 'list' })).enabled_tools as string[];
  expect(before).not.toContain('oracle_search');

  const answer = parse(await handleTools({ action: 'enable', tools: ['arra_search'] }));
  expect(answer.changed).toEqual({ enabled: ['oracle_search'], disabled: [] });
  expect(new Set(answer.enabled_tools)).toEqual(new Set([...before, 'oracle_search']));
  expect(fx.json().disabled_tools).not.toContain('oracle_search');
});
