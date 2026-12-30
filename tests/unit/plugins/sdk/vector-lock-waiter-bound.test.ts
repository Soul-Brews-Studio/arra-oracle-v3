// #3388: a write that never returns keeps the lock (its write may still land), but those waiting behind it do not hang: each
// gives up after its bound with a clear error, and the lock is whole again once the stuck write ends.
import { expect, test } from 'bun:test';
import { withStoreLock } from '@/plugins/sdk/vector-lock.ts';

test('a waiter behind a stuck write fails after its bound; a later waiter still waits for the stuck write, never beside it', async () => {
  const log: string[] = [];
  let finish!: () => void;
  const stuck = withStoreLock('w', () => new Promise<void>((resolve) => { finish = () => { log.push('stuck ends'); resolve(); }; }));
  await expect(withStoreLock('w', async () => { log.push('second ran'); }, 20)).rejects.toThrow(/busy with another write.*nothing was done/);
  const third = withStoreLock('w', async () => { log.push('third ran'); }, 2000);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(log).toEqual([]); // the one that gave up did not hand the lock on
  finish();
  await Promise.all([stuck, third]);
  expect(log).toEqual(['stuck ends', 'third ran']);
  expect(await withStoreLock('w', async () => 'free', 20)).toBe('free');
});
