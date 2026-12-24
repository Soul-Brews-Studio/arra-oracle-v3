// The remote proxy (#3432): the list comes from the owning server, the call runs there, and no tier travels.
import { afterAll, expect, test } from 'bun:test';
import { decisionTier, httpApp, mcpSession, noteFiles, restoreEnv, row, saveTierList } from '@tests/_support/tier-tool-kit.ts';

const handler = await httpApp();
const server = Bun.serve({ port: 0, fetch: handler });
process.env.ORACLE_HTTP_URL = `http://127.0.0.1:${server.port}`;
process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
afterAll(async () => { delete process.env.ORACLE_MCP_AUTOSTART_HTTP; await server.stop(true); restoreEnv(); });

test('listed from the server\'s tiers; a call saves there with who said it, whatever tier was sent', async () => {
  saveTierList((tiers) => [...tiers, decisionTier]);
  const session = await mcpSession();
  expect(await session.names()).toContain('oracle_decide');
  const res = await session.call('oracle_remember', { text: 'the echidna eats ants', tier: 'dream', said_by: 'ann', posted_by: 'codex@m5', room: 'den', said_at: '2026-12-22' });
  expect(res.isError).toBeUndefined();
  const { id } = JSON.parse(res.content[0].text);
  expect(row(id)).toMatchObject({ tier: 'memory', said_by: 'ann', posted_by: 'codex@m5', room: 'den', said_at: '2026-12-22' });
  await session.close();
});

test('the server\'s refusals come back clear, nothing written', async () => {
  const session = await mcpSession();
  const before = noteFiles().length;
  const nameless = await session.call('oracle_remember', { text: 'x' });
  expect([nameless.isError, nameless.content[0].text]).toEqual([true, expect.stringContaining('said_by')]);
  for (const [change, why] of [['disabled', 'switched off'], ['missing', 'is missing from this server']]) {
    saveTierList((tiers) => (change === 'missing' ? tiers.filter((t) => t.key !== 'memory') : tiers.map((t) => (t.key === 'memory' ? { ...t, enabled: false } : t))));
    expect(await session.names()).not.toContain('oracle_remember');
    const refused = await session.call('oracle_remember', { text: 'x', said_by: 'ann' });
    expect([refused.isError, refused.content[0].text]).toEqual([true, expect.stringContaining(why)]);
  }
  expect(noteFiles().length).toBe(before);
  await session.close();
});
