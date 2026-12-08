import { afterAll, expect, test } from 'bun:test';
import { alive, cleanup, createFixture, firstRecorded, gone, spawnArra } from './_harness.ts';

// #3155, path 2: SIGTERM to the real server. registerGracefulShutdown ran only the first registered close step, so the plugin
// servers were never stopped; the guard is the second line, this asserts the first one works.
const fx = createFixture('sigterm', '.maw/plugins');
afterAll(() => cleanup(fx));

test('SIGTERM to arra stops the plugin server it started', async () => {
  const { proc } = await spawnArra(fx);
  const { pid, ppid } = await firstRecorded(fx);
  expect(alive(pid)).toBe(true);
  proc.kill('SIGTERM');
  expect(await proc.exited).toBe(0);
  expect(await gone([pid, ppid], 5000)).toBe(true);
}, 60_000);
