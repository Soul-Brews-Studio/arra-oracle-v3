// #3388: GET /api/compare through VECTOR_URL forwards the remote's whole answer (text included); it is cut to the caller's space.
import { afterAll, expect, test } from 'bun:test';
import { ask, CEDAR, RELIC_TEXT, stopRemote } from '@tests/_support/vector-proxy-kit.ts';

afterAll(() => stopRemote());

test('named tenant: only cedar hits in every model, agreement recomputed, an error entry kept', async () => {
  const res = await ask('/api/compare?q=note', CEDAR);
  expect(res.status).toBe(200);
  for (const model of ['bge-m3', 'm2']) expect(res.json.byModel[model].results.map((r: { id: string }) => r.id)).toEqual(['cedar-1']);
  expect(res.json.byModel.bad).toEqual({ error: 'x' });
  expect(res.json.agreement.shared_ids).toEqual(['cedar-1']);
  expect(res.text).not.toContain(RELIC_TEXT);
  expect(res.text).not.toContain('rowless vector text');
});

test('no header: private space text never leaves', async () => {
  const res = await ask('/api/compare?q=note');
  expect(res.text).not.toContain(RELIC_TEXT);
  expect(res.json.byModel['bge-m3'].results.map((r: { id: string }) => r.id)).toContain('def-1');
});
