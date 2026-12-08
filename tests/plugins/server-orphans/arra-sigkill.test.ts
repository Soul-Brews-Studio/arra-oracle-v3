import { afterAll, expect, test } from 'bun:test';
import { alive, cleanup, createFixture, firstRecorded, gone, spawnArra } from './_harness.ts';

// #3155, path 3 against the real server: kill -9 leaves no hook to run; the plugin server still goes.
const fx = createFixture('sigkill', '.maw/plugins');
afterAll(() => cleanup(fx));

test('after SIGKILL of arra the plugin server ends by itself', async () => {
  const { proc } = await spawnArra(fx);
  const { pid, ppid } = await firstRecorded(fx);
  expect(alive(pid)).toBe(true);
  proc.kill('SIGKILL');
  await proc.exited;
  expect(await gone([pid, ppid])).toBe(true);
}, 60_000);
