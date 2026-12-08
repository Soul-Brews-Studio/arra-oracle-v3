import { afterAll, expect, test } from 'bun:test';
import { TOOL_GROUPS } from '@/config/tool-groups.ts';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('a group name switches the whole group off and back on; other groups stay', async () => {
  const before = parse(await handleTools({ action: 'list' })).enabled_tools as string[];
  const off = parse(await handleTools({ action: 'disable', tools: ['trace'] }));
  expect(new Set(off.changed.disabled)).toEqual(new Set(TOOL_GROUPS.trace));
  expect(off.enabled_tools).toEqual(before.filter((name) => !(TOOL_GROUPS.trace as readonly string[]).includes(name)));

  const on = parse(await handleTools({ action: 'enable', tools: ['trace'] }));
  expect(new Set(on.changed.enabled)).toEqual(new Set(TOOL_GROUPS.trace));
  expect(new Set(on.enabled_tools)).toEqual(new Set(before));
});
