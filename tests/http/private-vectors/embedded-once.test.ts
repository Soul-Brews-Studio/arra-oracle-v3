// One question is embedded once: for both reads of a search, and however often the store is asked wider (#3436).
import { afterAll, expect, test } from 'bun:test';
import { ask, KEYS, learn, local, sqlite } from '@tests/_support/private-live-kit.ts';
import { reindex, remove } from '@tests/_support/private-live-notes.ts';
import { runAsOpenedPrivateSpace } from '@/middleware/private-token-mark.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { privateVectorHits } from '@/vector/private-search.ts';

afterAll(local.stop);

test('a hybrid search over HTTP embeds its question once, and the next search embeds it again', async () => {
  const id = await learn('relic', 'A made-up note about amber');
  local.asked.length = 0;
  for (const asked of [1, 2]) {
    const { body } = await ask('relic', 'GET', '/api/search?mode=hybrid&limit=2&q=amber');
    expect([body.vectorAvailable, body.results.map((hit: { id: string }) => hit.id)]).toEqual([true, [id]]);
    expect(local.asked).toHaveLength(asked);
  }
});

test('hits of removed notes make the store be asked wider, not the embedder', async () => {
  const notes = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`dew-${String(i).padStart(2, '0')}`, `made-up text ${i} dew`]));
  await reindex('relic', notes);
  await ask('relic', 'GET', '/api/tiers');
  await remove('relic', Object.keys(notes).slice(0, 29));
  local.asked.length = 0;
  const hits = await runAsOpenedPrivateSpace('relic', KEYS.relic!, () => privateVectorHits(sqlite, 'zzz dew', NO_FILTERS, 1));
  expect(hits.map((hit) => hit.id)).toEqual(['dew-29']);
  expect(local.asked).toHaveLength(1);
});
