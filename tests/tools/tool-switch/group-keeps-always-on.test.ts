import { afterAll, expect, test } from 'bun:test';
import { TOOL_GROUPS } from '@/config/tool-groups.ts';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('disabling the knowledge group (which lists oracle_tools) switches the rest off but keeps oracle_tools on', async () => {
  const answer = parse(await handleTools({ action: 'disable', tools: ['knowledge'] }));
  expect(answer.kept_on).toEqual(['oracle_tools']);
  expect(answer.enabled_tools).toContain('oracle_tools');
  expect(new Set(answer.changed.disabled)).toEqual(new Set(TOOL_GROUPS.knowledge.filter((name) => name !== 'oracle_tools')));
  expect(fx.json().disabled_tools).not.toContain('oracle_tools');
});
