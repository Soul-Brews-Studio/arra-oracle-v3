import { expect, test } from 'bun:test';
import { getDisabledTools, getEnabledToolNames, type ToolGroupConfig } from '@/config/tool-groups.ts';

test('oracle_tools stays on when every group is off (it is in knowledge AND always on); explicit disabled_tools still wins', () => {
  const allOff: ToolGroupConfig = { search: false, knowledge: false, session: false, forum: false, oracle: false, trace: false, standalone: false };
  expect(getEnabledToolNames(allOff)).toContain('oracle_tools');
  expect(getEnabledToolNames(allOff)).not.toContain('oracle_plugin_set');
  expect(getDisabledTools(allOff).has('oracle_tools')).toBe(false);
  expect(getDisabledTools(allOff).has('oracle_plugin_set')).toBe(true);
  expect(getEnabledToolNames({ ...allOff, disabled_tools: ['oracle_tools'] })).not.toContain('oracle_tools');
});
