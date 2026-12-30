/** A plugin's page lists the MCP tools it adds, with the actions of an `action` enum as chips. */
import { afterEach, expect, test } from 'bun:test';
import { detail, hangUp, plugin, seed, text } from './detail-kit';

afterEach(hangUp);

const library = {
  name: 'oracle_library', group: 'library', description: 'Read the library. Second sentence is cut.',
  inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['books', 'book', 'chapter', 'add_book', 'search'] } } },
};

test('the tool name links to its MCP page, with group, first sentence and action chips', async () => {
  await seed(plugin('library', { mcpTools: [library] }));
  const html = detail('library');
  expect(html).toContain('href="/tools/mcp/oracle_library"');
  expect(text(html)).toContain('Read the library.');
  expect(text(html)).not.toContain('Second sentence');
  for (const a of ['books', 'book', 'chapter', 'add_book', 'search']) expect(html).toContain(`data-action="${a}"`);
  expect(text(html)).not.toContain('adds no MCP tools');
});
