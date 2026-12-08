import { afterAll, expect, test } from 'bun:test';
import { cleanup, createFixture, firstRecorded, gone, spawnParent } from './_harness.ts';

// #3155, path 1: the parent stops its servers (runtime.stop) and ends. The plugin and its guard are gone afterwards.
const fx = createFixture('clean');
afterAll(() => cleanup(fx));

test('a clean stop ends the plugin server and its guard', async () => {
  const parent = await spawnParent(fx, 'stop');
  const { pid, ppid } = await firstRecorded(fx);
  expect(await parent.exited).toBe(0);
  expect(await gone([pid, ppid])).toBe(true);
}, 30_000);
