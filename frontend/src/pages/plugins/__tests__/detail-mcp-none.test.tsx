/** A plugin with no MCP tools says so. */
import { afterEach, expect, test } from 'bun:test';
import { detail, hangUp, plugin, seed, text } from './detail-kit';

afterEach(hangUp);

test('empty state', async () => {
  await seed(plugin('solo'));
  const html = detail('solo');
  expect(text(html)).toContain('This plugin adds no MCP tools.');
  expect(html).not.toContain('data-mcp-tool');
});
