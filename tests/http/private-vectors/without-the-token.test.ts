// Runs without the token write and remove notes; the store is brought in line by the next call that shows it (#3436).
import { afterAll, expect, test } from 'bun:test';
import { ask, filesWith, KEYS, learn, local, meaning, stored, todo } from '@tests/_support/private-live-kit.ts';
import { reindex, remove } from '@tests/_support/private-live-notes.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { VectorStoreUnavailable } from '@/vector/store-unavailable.ts';
import { privateVectorHits } from '@/vector/private-search.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { sqlite } from '@tests/_support/private-live-kit.ts';

afterAll(local.stop);

test('an index run without the token lists its notes and reaches no embedder; the next call with it writes them', async () => {
  await reindex('relic', Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`run-${i}`, `made-up indexed text ${i} word${i}`])));
  expect(todo()).toHaveLength(40);
  expect(local.asked).toEqual([]);
  await ask('relic', 'GET', '/api/tiers');
  expect(todo()).toEqual([]);
  expect(await stored('relic')).toHaveLength(40);
  expect(await meaning('relic', 'zzz word7')).toEqual(['run-7']);
  await reindex('relic', { 'run-7': 'made-up indexed text changed to amber' });
  expect(todo().map((row) => row.id)).toEqual(['run-7']);
  await ask('relic', 'GET', '/api/tiers');
  expect(await meaning('relic', 'zzz amber')).toEqual(['run-7']);
});

test('a removed note is hidden at once, though its vector is still there; the next call removes it, from the disk too', async () => {
  const keep = await learn('relic', 'A made-up note about dew');
  await reindex('relic', { 'gone-made-up-id': 'made-up text about dew' });
  await ask('relic', 'GET', '/api/tiers');
  await remove('relic', ['gone-made-up-id']);
  expect(todo().map((row) => row.id)).toEqual(['gone-made-up-id']);
  expect((await stored('relic')).map((row) => row.id)).toContain('gone-made-up-id');
  expect(await meaning('relic', 'zzz dew')).toEqual([keep]); // this call answered before the job it starts
  expect(todo()).toEqual([]);
  expect((await stored('relic')).map((row) => row.id)).not.toContain('gone-made-up-id');
  expect(filesWith('relic', 'gone-made-up-id')).toBe(0);
  expect(filesWith('relic', keep)).toBeGreaterThan(0);
});

test('a note deleted over HTTP goes the same way', async () => {
  const id = await learn('relic', 'A made-up note about elm');
  expect((await ask('relic', 'DELETE', `/api/learn/${id}`)).status).toBe(200);
  expect((await stored('relic')).map((row) => row.id)).not.toContain(id);
  expect(await meaning('relic', 'zzz elm')).toEqual([]);
});

test('a wrong token or none: refused, no store is opened, nothing is worked off', async () => {
  await reindex('relic', { waiting: 'made-up text about fern' });
  local.asked.length = 0;
  for (const key of ['', 'wrong', KEYS.cedar]) expect((await ask('relic', 'GET', '/api/search?q=fern', undefined, key)).status).toBe(400);
  expect(await runWithTenant('relic', () => privateVectorHits(sqlite, 'fern', NO_FILTERS, 5)).catch((error) => error)).toBeInstanceOf(VectorStoreUnavailable);
  expect(todo().map((row) => row.id)).toEqual(['waiting']);
  expect(local.asked).toEqual([]);
});
