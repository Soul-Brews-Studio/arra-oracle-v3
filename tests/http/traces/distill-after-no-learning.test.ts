// A distill with promoteToLearning:false writes no learning, so a later distill still writes one (#3369 distill once).
import { expect, test } from 'bun:test';
import { ask, learningCount } from '@tests/_support/traces-kit.ts';

const BLUE = { 'x-oracle-tenant': 'blue-river' };

test('promoteToLearning:false, then a plain distill, gives exactly one learning', async () => {
  const before = learningCount();
  const first = await ask('/api/traces/blue-river-root/distill', BLUE, 'POST', { awakening: 'Kept on the trace only.', promoteToLearning: false });
  expect(first.body).toMatchObject({ success: true, status: 'distilled' });
  expect(first.body.learningId).toBeUndefined();
  expect(learningCount()).toBe(before);
  const second = await ask('/api/traces/blue-river-root/distill', BLUE, 'POST', { awakening: 'Now as a learning.' });
  expect(second.body.learningId).toBeTruthy();
  expect(second.body.alreadyDistilled).toBeUndefined();
  expect(learningCount()).toBe(before + 1);
});
