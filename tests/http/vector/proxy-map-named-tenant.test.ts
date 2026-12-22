// #3388: GET /api/map through VECTOR_URL forwards the remote's whole map; it is cut to the caller's space.
import { expect, test } from 'bun:test';
import { ask, CEDAR } from '@tests/_support/vector-proxy-kit.ts';

test('named tenant: only cedar documents, total recounted', async () => {
  const res = await ask('/api/map', CEDAR);
  expect(res.status).toBe(200);
  expect(res.json.documents.map((d: { id: string }) => d.id)).toEqual(['cedar-1']);
  expect(res.json.total).toBe(1);
});

test('no header: default documents only, never cedar or the private space', async () => {
  const res = await ask('/api/map');
  const ids = res.json.documents.map((d: { id: string }) => d.id);
  expect(ids).toContain('def-1');
  expect(ids).not.toContain('cedar-1');
  expect(ids).not.toContain('relic-1');
  expect(res.json.total).toBe(ids.length);
});
