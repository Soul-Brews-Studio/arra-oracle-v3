import { afterAll, expect, test } from 'bun:test';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('the answer says it takes effect on the next tools/list, and says when a restart is needed instead', async () => {
  const hot = parse(await handleTools({ action: 'disable', tools: ['oracle_learn'] }));
  expect(hot).toMatchObject({ hot_reload: true, restart_needed: false });
  expect(hot.note).toContain('next tools/list');

  process.env.ORACLE_TOOL_GROUPS_HOT_RELOAD = '0';
  const cold = parse(await handleTools({ action: 'enable', tools: ['oracle_learn'] }));
  expect(cold).toMatchObject({ hot_reload: false, restart_needed: true });
  expect(cold.note).toContain('restart');
});
