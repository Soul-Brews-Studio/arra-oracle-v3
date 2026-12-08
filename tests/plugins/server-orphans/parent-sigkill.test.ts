import { afterAll, expect, test } from 'bun:test';
import { alive, cleanup, createFixture, firstRecorded, gone, spawnParent } from './_harness.ts';

// #3155, path 3: SIGKILL cannot be caught, so the shutdown hook never runs. The plugin has to notice by itself.
const fx = createFixture('kill');
afterAll(() => cleanup(fx));

test('after SIGKILL of the parent the plugin server and its guard end by themselves', async () => {
  const parent = await spawnParent(fx, 'hang');
  const { pid, ppid } = await firstRecorded(fx);
  expect(alive(pid)).toBe(true);
  parent.kill('SIGKILL');
  await parent.exited;
  expect(await gone([pid, ppid])).toBe(true);
}, 30_000);
