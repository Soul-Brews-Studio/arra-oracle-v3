// A tier-made tool takes no tier (#3432): a caller's `tier` or any other key changes nothing.
import { afterAll, expect, test } from 'bun:test';
import { parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { tierToolDef } from '@/tools/tier-tool.ts';
import { defaultTiers } from '@/tiers/defaults.ts';

afterAll(restoreEnv);

test('a sent tier, pattern or id is dropped', async () => {
  const memory = defaultTiers().find((t) => t.key === 'memory')!;
  expect(Object.keys(tierToolDef(memory as never).inputSchema.properties)).not.toContain('tier');
  const answer = parse(await remember({ text: 'the numbat likes mornings', said_by: 'ann', tier: 'resonance', pattern: 'else', id: 'mine' }));
  expect(answer).toMatchObject({ success: true, tier: 'memory' });
  expect(answer.id).not.toBe('mine');
  expect(row(answer.id)).toMatchObject({ tier: 'memory', type: 'learning' });
});
