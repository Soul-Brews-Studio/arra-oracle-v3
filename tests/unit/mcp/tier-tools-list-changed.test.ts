// A connected MCP client is told when a tier-made tool appears, changes or goes (#3432), and not for other tier edits.
import { afterAll, expect, test } from 'bun:test';
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { mcpSession, restoreEnv } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('add, change, switch off, switch on and remove each send tools/list_changed; a label edit sends none', async () => {
  const session = await mcpSession();
  let told = 0;
  session.client.setNotificationHandler(ToolListChangedNotificationSchema, () => { told += 1; });
  expect(session.client.getServerCapabilities()?.tools?.listChanged).toBe(true);
  const after = async (args: Record<string, unknown>) => {
    const before = told;
    expect((await session.call('oracle_tier_set', args)).isError).toBeFalsy();
    await Bun.sleep(10);
    return told - before;
  };
  expect(await after({ key: 'retro', tool: { verb: 'recall_week', description: 'Keep a week.' } })).toBe(1);
  expect(await after({ key: 'retro', tool: { verb: 'recall_week', description: 'Keep one week.' } })).toBe(1);
  expect(await after({ key: 'retro', label: 'Looking back' })).toBe(0);
  expect(await after({ key: 'retro', enabled: false })).toBe(1);
  expect(await after({ key: 'retro', enabled: true })).toBe(1);
  expect(await after({ key: 'retro', tool: null })).toBe(1);
  await session.close();
});
