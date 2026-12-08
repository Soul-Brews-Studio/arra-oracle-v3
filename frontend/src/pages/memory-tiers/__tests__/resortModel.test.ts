import { describe, expect, test } from 'bun:test';
import type { ResolveResult } from '../../../api/tiers';
import { runResort } from '../resortModel';

/** A fake /api/tiers/resolve: records every call, answers a preview or an apply. */
function fake(answer: Partial<ResolveResult> | Error) {
  const calls: boolean[] = [];
  return { calls, client: { resolve: async (dryRun: boolean): Promise<ResolveResult> => { calls.push(dryRun); if (answer instanceof Error) throw answer; return { moves: [], ...answer }; } } };
}

describe('re-sort bar', () => {
  test('Preview asks with dry_run true and keeps the moves; nothing is applied', async () => {
    const { calls, client } = fake({ moves: [{ from: 'learning', to: 'inbox', count: 120 }] });
    expect(await runResort(client, true)).toEqual({ step: 'preview', moves: [{ from: 'learning', to: 'inbox', count: 120 }] });
    expect(calls).toEqual([true]);
  });
  test('Apply asks with dry_run false and reports the count the server says, else the sum of the moves', async () => {
    expect(await runResort(fake({ moves: [], applied: 7 }).client, false)).toEqual({ step: 'done', count: 7 });
    expect(await runResort(fake({ moves: [{ from: 'a', to: 'b', count: 2 }, { from: 'c', to: 'd', count: 3 }] }).client, false)).toEqual({ step: 'done', count: 5 });
    expect(fake({}).calls).toEqual([]);
  });
  test('a failed call becomes an error state, never a thrown error', async () => {
    expect(await runResort(fake(new Error('/api/tiers/resolve returned 500: boom')).client, true)).toEqual({ step: 'error', why: '/api/tiers/resolve returned 500: boom' });
  });
});
