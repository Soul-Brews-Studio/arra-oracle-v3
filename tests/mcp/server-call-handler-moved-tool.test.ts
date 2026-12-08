// #3135: a tool that moved to a plugin, called while the plugin is not installed, names the plugin and its repo.
import { expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { callToolHandler, withProxyServer } from './support/server.ts';

const ENTRY = { zzmoved: { repo: 'Soul-Brews-Studio/arra-zzmoved', paths: ['/api/zz-moved'], tools: ['oracle_zz_moved'] } };

test('a moved tool answers an error naming the plugin, the repo and the install step', () => withMoved(ENTRY, async () => {
  const server = withProxyServer();
  try {
    const response = await callToolHandler(server)({ params: { name: 'oracle_zz_moved', arguments: {} } });
    expect(response.isError).toBe(true);
    const text = response.content[0].text as string;
    expect(text).toContain('"zzmoved"');
    expect(text).toContain('Soul-Brews-Studio/arra-zzmoved');
    expect(text).toContain('/api/plugins/install');
  } finally {
    await server.cleanup();
  }
}));

test('a tool nobody moved keeps the plain unknown-tool error', () => withMoved(ENTRY, async () => {
  const server = withProxyServer();
  try {
    const response = await callToolHandler(server)({ params: { name: 'oracle_missing', arguments: {} } });
    expect(response.content[0].text).toBe('Error: Unknown tool: oracle_missing');
  } finally {
    await server.cleanup();
  }
}));
