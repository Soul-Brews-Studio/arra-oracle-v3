import { afterAll, beforeAll, expect, test } from 'bun:test';
import { registerGracefulShutdown } from '@/lifecycle/shutdown.ts';

// #3155: every registerGracefulShutdown call used to install its own signal handler, all sharing one `shuttingDown` flag, so on a
// signal only the FIRST registered close step ran. src/server.ts registers three; the one that stops the plugin servers is the third.
const saved = { term: process.listeners('SIGTERM'), int: process.listeners('SIGINT') };
beforeAll(() => { process.removeAllListeners('SIGTERM'); process.removeAllListeners('SIGINT'); });
afterAll(() => {
  process.removeAllListeners('SIGTERM'); process.removeAllListeners('SIGINT');
  for (const fn of saved.term) process.on('SIGTERM', fn as () => void);
  for (const fn of saved.int) process.on('SIGINT', fn as () => void);
});

test('one signal runs every registered close step, in registration order, even when one throws', async () => {
  const order: string[] = [];
  const exited = new Promise<number>((resolve) => {
    const exit = ((code: number) => { resolve(code); return undefined as never; });
    const log = () => {};
    registerGracefulShutdown({ close: async () => { order.push('jobs'); }, timeoutMs: 100, minDrainMs: 0, log, exit });
    registerGracefulShutdown({ close: async () => { order.push('listeners'); throw new Error('boom'); } });
    registerGracefulShutdown({ close: async () => { order.push('servers'); } });
  });
  const errors = console.error;
  console.error = () => {};
  try {
    process.emit('SIGTERM');
    expect(await exited).toBe(1); // one step failed: exit 1, but only after all three ran
  } finally { console.error = errors; }
  expect(order).toEqual(['jobs', 'listeners', 'servers']);
});
