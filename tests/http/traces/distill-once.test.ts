// POST /api/traces/<id>/distill twice writes one learning: the second answer carries the first id (#3369).
import { expect, test } from 'bun:test';
import { ask, learningCount } from '@tests/_support/traces-kit.ts';

const CEDAR = { 'x-oracle-tenant': 'cedar' };

test('a second distill returns the first learningId / distilledToId and writes no second learning', async () => {
  const first = await ask('/api/traces/cedar-root/distill', CEDAR, 'POST', { awakening: 'The first lesson.' });
  expect(first.status).toBe(200);
  expect(first.body.learningId).toBeTruthy();
  expect(first.body.distilledToId).toBe(first.body.learningId);
  const before = learningCount();
  const second = await ask('/api/traces/cedar-root/distill', CEDAR, 'POST', { awakening: 'A different second lesson.' });
  expect(second.status).toBe(200);
  expect(second.body).toMatchObject({ success: true, learningId: first.body.learningId, distilledToId: first.body.learningId, alreadyDistilled: true });
  expect(learningCount()).toBe(before);
  expect((await ask('/api/traces/cedar-root', CEDAR)).body.distilledToId).toBe(first.body.learningId);
});
