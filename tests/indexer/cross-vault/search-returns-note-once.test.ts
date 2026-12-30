import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { handleSearch } from '@/server/handlers.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { applyTierSearch, planTierSearch } from '@/tiers/search.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('a search returns the note once, from the first copy, carrying the marked copy in its chain', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");

  const { sqlite } = await import('@/db/index.ts');
  const pool = (await handleSearch('copied second vault', 'all', 20, 0, 'fts')).results;
  expect(pool.map((r) => r.id).sort()).toEqual([first.id, copy.id].sort()); // the index holds both rows

  const shown = applyTierSearch(sqlite as unknown as Database, pool, planTierSearch(defaultTiers())) as Array<{ id: string; chain?: Array<{ id: string }> }>;
  expect(shown.map((r) => r.id)).toEqual([first.id]);
  expect(shown[0].chain?.map((l) => l.id)).toContain(copy.id);
}, 60_000);
