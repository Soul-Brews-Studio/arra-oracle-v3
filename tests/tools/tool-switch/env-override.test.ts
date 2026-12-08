import { afterAll, expect, test } from 'bun:test';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('enable / disable are refused while ORACLE_DISABLED_TOOLS is set: env beats the file, so it would bake env state in', async () => {
  process.env.ORACLE_DISABLED_TOOLS = 'oracle_reflect';
  const before = fx.raw();
  const res = await handleTools({ action: 'disable', tools: ['oracle_learn'] });
  expect(res.isError).toBe(true);
  expect(parse(res).error).toContain('ORACLE_DISABLED_TOOLS');
  expect(fx.raw()).toBe(before);
});
