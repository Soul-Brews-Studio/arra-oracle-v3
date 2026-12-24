// Health answers within its own limit whatever the store does: it waits for no busy store, also not to close its own handle.
import { expect, test } from 'bun:test';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { generateDefaultConfig } from '@/vector/config.ts';
import { inspectCollection } from '@/routes/vector/config-api-utils.ts';

test('a store whose count never ends: health says down within its limit', async () => {
  const count = LanceDBAdapter.prototype.getStatsStrict, limit = process.env.ORACLE_VECTOR_HEALTH_TIMEOUT;
  let release!: () => void;
  const stuck = new Promise<void>((resolve) => { release = resolve; });
  LanceDBAdapter.prototype.getStatsStrict = async () => { await stuck; return { count: 0 }; };
  process.env.ORACLE_VECTOR_HEALTH_TIMEOUT = '300';
  try {
    const config = generateDefaultConfig();
    config.enabled = true;
    config.dataPath = tempDir('lance-health-');
    config.collections = { one: { collection: 'one_rows', model: 'made-up', provider: 'none', adapter: 'lancedb' } };
    const started = performance.now();
    const answer = inspectCollection('one', config.collections.one!, config, { allowMissingLocalIndex: true });
    const health = await Promise.race([answer, Bun.sleep(3000).then(() => 'still waiting')]);
    expect(health).toMatchObject({ ok: false, status: 'down' });
    expect(performance.now() - started).toBeLessThan(1500);
  } finally {
    release();
    LanceDBAdapter.prototype.getStatsStrict = count;
    if (limit === undefined) delete process.env.ORACLE_VECTOR_HEALTH_TIMEOUT; else process.env.ORACLE_VECTOR_HEALTH_TIMEOUT = limit;
  }
});
