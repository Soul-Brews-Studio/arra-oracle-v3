// Closing a LanceDB handle while it works ends bun with a segfault: the server's own version cleanup runs on after a write,
// and a store is closed at shutdown, after an index job, on a switch and on delete. Real LanceDB, child processes, made-up rows.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = path.resolve(import.meta.dir, '../../..');
const child = path.join(root, 'tests/_support/lance-close-child.ts');

/** Runs `rounds` rounds, starting a new process after each crash, and returns how many there were. */
async function crashes(mode: string, rounds: number): Promise<number> {
  const dir = tempDir('lance-close-');
  let next = 0, lost = 0, busy = 0;
  const end = Date.now() + 120_000;
  while (next < rounds && Date.now() < end) {
    const run = Bun.spawn([process.execPath, child, dir, mode, String(next), String(rounds)], { cwd: root, env: { ...process.env }, stdout: 'pipe', stderr: 'ignore', timeout: 90_000 }); // a close that never returns
    const said = [...(await new Response(run.stdout).text()).matchAll(/^alive \d+ (busy|idle)$/gm)];
    const alive = said.length;
    busy += said.filter((line) => line[1] === 'busy').length;
    const code = await run.exited;
    next += alive;
    if (next < rounds || code !== 0) { lost++; next++; }
  }
  expect(next).toBeGreaterThanOrEqual(rounds); // out of time is not a result
  console.log(`[lance-close] ${mode}: ${lost} crash(es) in ${rounds} rounds, a cleanup still running at ${busy} of the closes survived`);
  // a test that closed idle handles would prove nothing
  if (mode === 'close' && lost === 0) expect(busy).toBeGreaterThan(30);
  return lost;
}

for (const [mode, rounds, what] of [
  ['close', 100, 'closed during a running cleanup'],
  ['drop', 20, 'dropped and closed during a running cleanup'],
  ['read', 20, 'closed during a count'],
  ['chain', 3000, 'closed during the first of three calls in a row, none loses its handle'],
  ['store', 200, 'closed while four searchers read the read store'],
] as const) test(`${rounds} times ${what}: no crash`, async () => {
  expect(await crashes(mode, rounds)).toBe(0);
}, 300_000);

test('a process that ends with a cleanup still running exits cleanly: the shutdown after a passed limit', async () => {
  const dir = tempDir('lance-close-');
  let busy = 0;
  for (let round = 0; round < 20; round++) {
    const run = Bun.spawn([process.execPath, child, dir, 'exit', String(round), String(round + 1)], { cwd: root, env: { ...process.env }, stdout: 'pipe', stderr: 'ignore' });
    if (/^alive \d+ busy$/m.test(await new Response(run.stdout).text())) busy++;
    expect(await run.exited).toBe(0);
  }
  console.log(`[lance-close] exit: clean in 20 rounds, a cleanup still running at ${busy}`);
  expect(busy).toBeGreaterThan(5);
}, 300_000);
