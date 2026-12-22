// #3388: the vector write lock holds for one call, per collection; it is released on a throw and between the calls of a run.
import { expect, test } from 'bun:test';
import { withStoreLock } from '@/plugins/sdk/vector-lock.ts';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';

const tick = (ms = 2) => new Promise((resolve) => setTimeout(resolve, ms));

test('calls on one collection run one at a time, in the order they came', async () => {
  const log: string[] = [];
  const call = (name: string, ms: number) => withStoreLock('c', async () => { log.push(`${name}+`); await tick(ms); log.push(`${name}-`); return name; });
  expect(await Promise.all([call('a', 8), call('b', 1), call('c', 1)])).toEqual(['a', 'b', 'c']);
  expect(log).toEqual(['a+', 'a-', 'b+', 'b-', 'c+', 'c-']);
});

test('another collection is not held back', async () => {
  const log: string[] = [];
  await Promise.all([
    withStoreLock('slow', async () => { await tick(10); log.push('slow'); }),
    withStoreLock('fast', async () => { log.push('fast'); }),
  ]);
  expect(log).toEqual(['fast', 'slow']);
});

test('a call that throws releases the lock', async () => {
  await expect(withStoreLock('c', async () => { throw new Error('refused'); })).rejects.toThrow('refused');
  expect(await withStoreLock('c', async () => 'next')).toBe('next');
});

test('a bulk run takes the lock per batch: another writer gets in between two batches', async () => {
  const log: string[] = [];
  const run = (async () => { for (let i = 0; i < 3; i++) await withStoreLock('c', async () => { await tick(); log.push(`batch${i}`); }); })();
  await tick(1);
  const other = withStoreLock('c', async () => { log.push('other'); });
  await Promise.all([run, other]);
  expect(log.indexOf('other')).toBeLessThan(log.indexOf('batch2'));
});

test('the waiting call still runs as its own space', async () => {
  const first = withStoreLock('c', () => tick(5));
  const seen = runWithTenant('cedar', () => withStoreLock('c', async () => { await tick(); return currentTenantId(); }));
  const host = withStoreLock('c', async () => currentTenantId());
  await first;
  expect([await seen, await host]).toEqual(['cedar', undefined]);
});
