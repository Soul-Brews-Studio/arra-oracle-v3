// The shared job loop: no start when disabled, never two runs at once, a failed run is logged and the
// next one still happens, stop clears the timer and says so.
import { expect, test } from 'bun:test';
import { intervalJob } from '../../src/extensions/job.ts';

test('disabled: start does nothing', () => {
  const job = intervalJob({ name: 'x', config: () => ({ enabled: false, intervalMs: 10 }), run: async () => 1 });
  job.start();
  expect(job.isRunning()).toBe(false);
});

test('a run while one is going shares it instead of starting a second', async () => {
  let runs = 0, release!: () => void;
  const job = intervalJob({ name: 'x', config: () => ({ enabled: true, intervalMs: 1000 }),
    run: () => { runs++; return new Promise<number>((r) => { release = () => r(runs); }); } });
  const a = job.runOnce(), b = job.runOnce();
  release();
  expect(await a).toBe(1);
  expect(await b).toBe(1);
  expect(runs).toBe(1);
  job.runOnce(); release();
  expect(runs).toBe(2);
});

test('errors are logged and the loop keeps going; stop says it stopped', async () => {
  const errors: unknown[] = [], running: boolean[] = [];
  let runs = 0;
  const job = intervalJob({ name: 'x', config: () => ({ enabled: true, intervalMs: 5 }), firstRunAfterMs: 0,
    run: async () => { runs++; throw new Error('boom'); }, logger: { error: (...a: unknown[]) => errors.push(a) },
    onRunning: (r) => running.push(r) });
  job.start();
  await new Promise((r) => setTimeout(r, 40));
  job.stop();
  expect(runs).toBeGreaterThanOrEqual(2);
  expect(errors.length).toBe(runs);
  expect(running).toEqual([true, false]);
  expect(job.isRunning()).toBe(false);
});
