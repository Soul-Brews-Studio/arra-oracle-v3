import { afterAll, expect, test } from 'bun:test';
import { cleanup, createFixture, firstRecorded, gone, spawnParent } from './_harness.ts';

// #3155, path 4: a test process (or any tool) that boots the servers and ends without stopping them.
const fx = createFixture('exit');
afterAll(() => cleanup(fx));

test('a parent that exits without stopping leaves no plugin server behind', async () => {
  const parent = await spawnParent(fx, 'exit');
  const { pid, ppid } = await firstRecorded(fx);
  expect(await parent.exited).toBe(0);
  expect(await gone([pid, ppid])).toBe(true);
}, 30_000);
