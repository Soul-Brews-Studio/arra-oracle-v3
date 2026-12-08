import { afterAll, expect, test } from 'bun:test';
import { ALWAYS_ON_TOOLS } from '@/config/tool-groups.ts';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('oracle_tools and every always-on tool refuse to be disabled, and nothing is written', async () => {
  const before = fx.raw();
  expect(ALWAYS_ON_TOOLS).toContain('oracle_tools');
  for (const name of ['oracle_tools', ...ALWAYS_ON_TOOLS]) {
    const res = await handleTools({ action: 'disable', tools: ['oracle_search', name] });
    expect(res.isError).toBe(true);
    const answer = parse(res);
    expect(answer.locked).toEqual([name]);
    expect(answer.error).toContain('can never be disabled');
  }
  expect(fx.raw()).toBe(before);
});

test('set that leaves out an always-on tool is refused too', async () => {
  const before = fx.raw();
  const res = await handleTools({ action: 'set', tools: ['oracle_search'] });
  expect(res.isError).toBe(true);
  expect(parse(res).locked).toEqual([...ALWAYS_ON_TOOLS]);
  expect(fx.raw()).toBe(before);
});
