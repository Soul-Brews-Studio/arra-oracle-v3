// #3388: GET /api/vector/stats through VECTOR_URL: a named space is told its own count, the default space the whole one.
import { expect, test } from 'bun:test';
import { ask, CEDAR } from '@tests/_support/vector-proxy-kit.ts';

test('named tenant: its own count (one document), not the whole store', async () => {
  const res = await ask('/api/vector/stats', CEDAR);
  expect(res.status).toBe(200);
  expect(res.json.vector.count).toBe(1);
  expect(res.json.vectors[0].count).toBe(1);
});

test('no header: the whole count stays', async () => {
  const res = await ask('/api/vector/stats');
  expect(res.json.vector.count).toBe(5);
  expect(res.json.vectors[0].count).toBe(5);
});
