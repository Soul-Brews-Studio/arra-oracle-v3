// Any tier with its own verb gets its own tool with no code change (#3432), and writes into its own tier.
import { afterAll, expect, test } from 'bun:test';
import { decisionTier, mcpSession, restoreEnv, row, saveTierList } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('oracle_decide appears on the next list and writes on tier decision', async () => {
  const session = await mcpSession();
  expect(await session.names()).not.toContain('oracle_decide');
  saveTierList((tiers) => [...tiers, decisionTier]);
  expect((await session.names()).filter((n) => n === 'oracle_decide' || n === 'oracle_remember').sort()).toEqual(['oracle_decide', 'oracle_remember']);
  const saved = await session.call('oracle_decide', { text: 'we keep sqlite', said_by: 'ann' });
  expect(row(JSON.parse(saved.content[0].text).id).tier).toBe('decision');
  await session.close();
});
