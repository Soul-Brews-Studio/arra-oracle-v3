// A tier-made tool belongs to group knowledge (#3432): switching the group or the name off hides it.
import { afterAll, expect, test } from 'bun:test';
import { mcpSession, restoreEnv } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);
const groups = { search: true, knowledge: true, session: true, oracle: true, trace: true, standalone: true };

test('hidden and refused with the group off, or when disabled by name', async () => {
  for (const toolGroups of [{ ...groups, knowledge: false }, { ...groups, disabled_tools: ['oracle_remember'] }]) {
    const session = await mcpSession({ toolGroups });
    expect(await session.names()).not.toContain('oracle_remember');
    expect((await session.call('oracle_remember', { text: 'x', said_by: 'ann' })).content[0].text).toContain('disabled by tool group');
    await session.close();
  }
});
