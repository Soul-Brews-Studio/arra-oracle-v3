// The answer of a tier-made tool echoes what was stored (#3432): tier, type, said_by, said_at.
import { afterAll, expect, test } from 'bun:test';
import { parse, remember, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';

afterAll(restoreEnv);

test('the echo is the row, beside the oracle_learn answer', async () => {
  const answer = parse(await remember({ text: 'the galah is loud', said_by: '  Ann \n Lee ', said_at: '2026-12-22' }));
  expect(answer).toMatchObject({ success: true, embedding: 'enqueued', tier: 'memory', type: 'learning', said_by: 'Ann Lee', said_at: '2026-12-22' });
  expect(answer.file).toEndWith('.md');
  expect(row(answer.id).said_by).toBe(answer.said_by);
});
