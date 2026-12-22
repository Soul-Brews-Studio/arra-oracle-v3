// #3388: GET /api/similar through VECTOR_URL forwards without a tenant: the answer is narrowed to the caller's space.
import { afterAll, expect, test } from 'bun:test';
import { ask, CEDAR, remoteCalls, RELIC_TEXT, stopRemote } from '@tests/_support/vector-proxy-kit.ts';

afterAll(() => stopRemote());

test('named tenant: the remote neighbours are cut to cedar-owned ids, no private text', async () => {
  const res = await ask('/api/similar?id=cedar-1', CEDAR);
  expect(res.status).toBe(200);
  expect(res.json.results.map((r: { id: string }) => r.id)).toEqual(['cedar-1']);
  expect(res.text).not.toContain(RELIC_TEXT);
});

test('named tenant asking for a doc it does not own: nothing, and the remote is not asked', async () => {
  const before = remoteCalls.length;
  const res = await ask('/api/similar?id=def-1', CEDAR);
  expect(res.json.results).toEqual([]);
  expect(remoteCalls.length).toBe(before);
});

test('no header: another space and the private space never answer', async () => {
  const res = await ask('/api/similar?id=def-1');
  const ids = res.json.results.map((r: { id: string }) => r.id);
  expect(ids).toContain('def-1');
  expect(ids).not.toContain('cedar-1');
  expect(ids).not.toContain('relic-1');
  expect(res.text).not.toContain(RELIC_TEXT);
});
