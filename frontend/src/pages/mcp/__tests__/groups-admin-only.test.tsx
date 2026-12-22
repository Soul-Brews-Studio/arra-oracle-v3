/** #3388: the MCP tool switches write PUT /api/settings/tools (admin only): a non-admin sees which tools are served, with no switch or group button. */
import { expect, test } from 'bun:test';
import { render } from '../../../plugins/__tests__/deps-kit';
import { McpGroups } from '../McpGroups';
import type { ToolConfig } from '../../tools-config/toolsConfigModel';

const tools = [{ name: 'oracle_search', description: 'find', group: 'knowledge', source: 'core' }];
const config = { groups: [{ group: 'knowledge', tools: [{ name: 'oracle_search' }] }], enabled_tools: ['oracle_search'], disabled_tools: [], always_on_tools: [], config_path: '', config_exists: false, env_override: false } as unknown as ToolConfig;
const draw = (admin: boolean) => render(<McpGroups tools={tools} config={config} busy={false} admin={admin} onSubmit={() => {}} />);

test('an admin sees the group button and the tool switch', () => {
  const markup = draw(true);
  expect(markup).toContain('Stop all knowledge');
  expect(markup).toContain('role="switch"');
});

test('anyone else sees the tools and no switch', () => {
  const markup = draw(false);
  expect(markup).toContain('oracle_search');
  expect(markup).not.toContain('Stop all');
  expect(markup).not.toContain('role="switch"');
});
