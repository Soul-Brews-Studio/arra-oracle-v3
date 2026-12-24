/**
 * set = "only these on": the always-on tools stay on even when the list leaves them out, and the answer names them
 * (kept_on). Until 2026-12-09 this refused the whole set, so "keep only the settings tools" failed unless the caller
 * already knew to name oracle_mcp_list_tools and oracle_mcp_call.
 */
import { afterAll, expect, test } from 'bun:test';
import { ALWAYS_ON_TOOLS } from '@/config/tool-groups.ts';
import { handleTools } from '@/tools/tool-switch.ts';
import { toolConfigFixture, parse } from './fixture.ts';

const fx = toolConfigFixture();
afterAll(fx.cleanup);

test('set that leaves out the always-on tools keeps them on and says so', async () => {
  const res = await handleTools({ action: 'set', tools: ['oracle_search'] });
  expect(res.isError).toBeUndefined();
  const answer = parse(res);
  expect(answer.kept_on).toEqual(ALWAYS_ON_TOOLS.filter((name) => name !== 'oracle_search'));
  expect(answer.kept_on_note).toBe('not in your list, but always on');
  expect(new Set(answer.enabled_tools)).toEqual(new Set(['oracle_search', ...ALWAYS_ON_TOOLS]));
});

test('set that already names them reports nothing kept', async () => {
  const res = await handleTools({ action: 'set', tools: ['oracle_search', ...ALWAYS_ON_TOOLS] });
  expect(parse(res).kept_on).toBeUndefined();
});
