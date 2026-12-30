import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { BODY, newId, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { applyTierSearch, planTierSearch } from '@/tiers/search.ts';

test('a search that hits the old row and the new row returns one result: the new row, carrying the old one in its chain', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0) });
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });

  const sqlite = new Database(sb.dbPath, { readonly: true });
  try {
    const hits = [{ id: oldId(0), score: 0.9 }, { id: newId('one', 0), score: 0.7 }];
    const out = applyTierSearch(sqlite, hits, planTierSearch(defaultTiers())) as Array<{ id: string; score: number; chain?: Array<{ id: string }> }>;
    expect(out.map((r) => r.id)).toEqual([newId('one', 0)]);
    expect(out[0].score).toBe(0.9);
    expect(out[0].chain!.map((c) => c.id)).toEqual([oldId(0)]);
  } finally { sqlite.close(); }
}, 60_000);
