// A tier may say tool.said_by "optional" (#3432): a call without it is saved, with no name filled in.
import { afterAll, expect, test } from 'bun:test';
import { ctx, decisionTier, handleTierTool, parse, restoreEnv, row, saveTierList } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('an optional said_by may be left out', async () => {
  saveTierList((tiers) => [...tiers, { ...decisionTier, tool: { ...decisionTier.tool, said_by: 'optional' } }]);
  const said = await handleTierTool(ctx, 'decide', { text: 'we ship on Friday' });
  expect(said.isError).toBeUndefined();
  expect(row(parse(said).id)).toMatchObject({ tier: 'decision', said_by: null });
});
