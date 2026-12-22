/** LanceDBAdapter.compact() (#3185): optimize() on the live table, fragment counts read around it. */
import { describe, expect, test } from 'bun:test';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

describe('LanceDBAdapter.compact', () => {
  test('runs table.optimize() and reports the fragment count before and after', async () => {
    const adapter = new LanceDBAdapter('c', tempDir('lance-compact-'), { embed: async () => [], name: 'x', dimensions: 1 } as never);
    let fragments = 4935; const order: string[] = [];
    // A connected adapter has both handles; checkoutLatest() returns early without `db` (the guard is older than this test).
    (adapter as unknown as { db: unknown }).db = {};
    (adapter as unknown as { table: unknown }).table = {
      checkoutLatest: async () => { order.push('checkout'); },
      stats: async () => { order.push('stats'); return { fragmentStats: { numFragments: fragments } }; },
      optimize: async () => { order.push('optimize'); fragments = 1; return {}; },
    };
    expect(await adapter.compact()).toEqual({ before: 4935, after: 1 });
    expect(order).toEqual(['checkout', 'stats', 'optimize', 'stats']);
  });
});
