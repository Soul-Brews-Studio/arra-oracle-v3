// Plain oracle_learn is as it was (#3432): only a tier-made tool requires said_by.
import { afterAll, expect, test } from 'bun:test';
import { ctx, parse, restoreEnv, row } from '@tests/_support/tier-tool-kit.ts';
import { handleLearn } from '@/tools/learn.ts';

afterAll(restoreEnv);

test('saved without who or when, with no warning', async () => {
  const answer = parse(await handleLearn(ctx, { pattern: 'the ibis steals chips' }));
  expect(Object.keys(answer).sort()).toEqual(['embedding', 'file', 'id', 'message', 'success']);
  expect(row(answer.id)).toMatchObject({ said_by: null, said_at: null });
});
