// Switching off or deleting the tier, or taking its tool away, removes the MCP tool (#3432).
import { afterAll, expect, test } from 'bun:test';
import { decisionTier, mcpSession, noteFiles, restoreEnv, saveTierList } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('gone from the next tools/list, and a call writes nothing', async () => {
  const session = await mcpSession();
  const changes: Array<[string, Array<Record<string, unknown>>]> = [
    ['disabled', [{ ...decisionTier, enabled: false }]],
    ['deleted', []],
    ['tool removed', [{ ...decisionTier, tool: undefined }]],
  ];
  for (const [what, extra] of changes) {
    saveTierList((tiers) => [...tiers, decisionTier]);
    expect(await session.names()).toContain('oracle_decide');
    saveTierList((tiers) => [...tiers, ...extra]);
    expect([what, (await session.names()).includes('oracle_decide')]).toEqual([what, false]);
    const refused = await session.call('oracle_decide', { text: 'x', said_by: 'ann' });
    expect([what, refused.isError]).toEqual([what, true]);
  }
  expect(noteFiles()).toEqual([]);
  await session.close();
});
