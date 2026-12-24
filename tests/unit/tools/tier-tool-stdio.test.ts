// stdio MCP (#3432): the generated tool is listed once, saves, and refuses a call without said_by.
import { afterAll, expect, test } from 'bun:test';
import { mcpSession, noteFiles, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('listed exactly once with said_by required; a call saves on tier memory', async () => {
  const session = await mcpSession();
  const tools = (await session.client.listTools()).tools.filter((t) => t.name === 'oracle_remember');
  expect(tools).toHaveLength(1);
  expect(tools[0].inputSchema.required).toEqual(['text', 'said_by']);
  expect(tools[0].description).toContain('จำไว้');
  const refused = await session.call('oracle_remember', { text: 'no name' });
  expect([refused.isError, refused.content[0].text]).toEqual([true, expect.stringContaining('said_by')]);
  expect(noteFiles()).toEqual([]);
  const saved = await session.call('oracle_remember', { text: 'the dunnart is tiny', said_by: 'ann', tier: 'dream' });
  expect(row(JSON.parse(saved.content[0].text).id).tier).toBe('memory');
  await session.close();
});
