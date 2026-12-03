// The cache rule for counts shown by /api/health: never count on the server thread when a worker can.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backgroundCached } from '../../src/db/background-count.ts';

const fileDb = new Database(join(mkdtempSync(join(tmpdir(), 'bg-count-')), 'x.db'));
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function harness(sqlite: Database) {
  const cache = new Map<string, { at: number; value: string; refreshing?: boolean }>();
  let here = 0, there = 0, fail = false;
  const read = (now: number) => backgroundCached({
    cache, key: 'k', ttlMs: 1000, now, sqlite, pending: 'pending',
    countHere: () => `here-${++here}`,
    countThere: async () => { there++; if (fail) throw new Error('worker down'); return `there-${there}`; },
  });
  return { read, counts: () => ({ here, there }), failNext: (f: boolean) => { fail = f; } };
}

test('with a worker: the first read is pending, then the worker count; nothing counted here', async () => {
  const h = harness(fileDb);
  expect(h.read(0)).toBe('pending');
  expect(h.read(1)).toBe('pending'); // one count in flight, not one per request
  await tick();
  expect(h.read(2)).toBe('there-1');
  expect(h.counts()).toEqual({ here: 0, there: 1 });
});

test('stale: the old value now, one recount on the worker', async () => {
  const h = harness(fileDb);
  h.read(0); await tick();
  const fresh = h.read(1);
  expect(h.read(Date.now() + 2000)).toBe(fresh);
  expect(h.read(Date.now() + 2001)).toBe(fresh);
  await tick();
  expect(h.counts().there).toBe(2);
});

test('a failed worker count is retried on the next read', async () => {
  const h = harness(fileDb);
  h.failNext(true);
  expect(h.read(0)).toBe('pending');
  await tick();
  h.failNext(false);
  expect(h.read(1)).toBe('pending');
  await tick();
  expect(h.read(2)).toBe('there-2');
});

test('in-memory database (no file to share): counted here, cached for the TTL', () => {
  const h = harness(new Database(':memory:'));
  expect(h.read(0)).toBe('here-1');
  expect(h.read(500)).toBe('here-1');
  expect(h.read(1500)).toBe('here-2');
  expect(h.counts().there).toBe(0);
});
