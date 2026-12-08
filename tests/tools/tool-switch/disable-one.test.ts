import { afterAll, expect, test } from 'bun:test';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('disable switches one tool off and leaves every other tool as it was', async () => {
  const before = parse(await handleTools({ action: 'list' })).enabled_tools as string[];
  expect(before).toContain('oracle_learn');

  const answer = parse(await handleTools({ action: 'disable', tools: ['oracle_learn'] }));
  expect(answer.changed).toEqual({ enabled: [], disabled: ['oracle_learn'] });
  expect(answer.enabled_tools).toEqual(before.filter((name) => name !== 'oracle_learn'));
  expect(fx.json().disabled_tools).toEqual(answer.disabled_tools);
  expect(fx.json().enabled_tools).toEqual(answer.enabled_tools);
});
