// A tier-made tool is a write tool (#3432): a read-only server neither lists nor runs it.
import { afterAll, expect, test } from 'bun:test';
import { mcpSession, noteFiles, restoreEnv } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('not listed and refused', async () => {
  const session = await mcpSession({ readOnly: true });
  expect(await session.names()).not.toContain('oracle_remember');
  const refused = await session.call('oracle_remember', { text: 'nope', said_by: 'ann' });
  expect([refused.isError, refused.content[0].text]).toEqual([true, expect.stringContaining('read-only')]);
  expect(noteFiles()).toEqual([]);
  await session.close();
});
