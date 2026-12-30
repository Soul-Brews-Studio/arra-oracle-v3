/** The Plugins list shows "1 MCP tool" on a plugin that adds one, and nothing on one that adds none. */
import { afterEach, expect, test } from 'bun:test';
import { render } from '../../../plugins/__tests__/deps-kit';
import { hangUp, plugin, seed, text } from './detail-kit';
import { Plugins } from '../../Plugins';

afterEach(hangUp);

test('count chip only when mcpTools is non-empty', async () => {
  await seed(plugin('library', { mcpTools: [{ name: 'oracle_library' }] }), plugin('solo'), plugin('wide', { mcpTools: [{ name: 'a' }, { name: 'b' }] }));
  const html = render(<Plugins />);
  expect(text(html)).toContain('1 MCP tool');
  expect(text(html)).toContain('2 MCP tools');
  expect(html.match(/data-mcp-count/g)?.length).toBe(2);
});
