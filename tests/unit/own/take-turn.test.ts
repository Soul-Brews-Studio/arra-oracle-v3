import { expect, test } from 'bun:test';
import { takeTurn } from '@/own/at-work.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ASK = `
import { takeTurn } from '@/own/at-work.ts';
const [, dir, rounds, start] = process.argv, now = () => performance.timeOrigin + performance.now(), said = [];
for (let i = 0; i < Number(rounds); i++) {
  const at = Number(start) + i * 6;
  while (now() < at) { /* at one moment */ }
  const from = now();
  let end = null; try { end = takeTurn(dir); } catch { /* another one has it */ }
  if (end) { while (now() < at + 3) { /* at work */ } end(); }
  said.push({ got: end !== null, from, to: now() });
}
console.log(JSON.stringify(said));`;

/** On a busy machine one of the two comes late, and is refused by the turn of another round. That is right; to be refused while nobody has the turn is not. */
test('of two that ask at one moment one gets the turn: nobody is refused while no one has it', async () => {
  const dir = tempDir('own-turn-'), rounds = 150, start = String(Date.now() + 700);
  const said = await Promise.all([1, 2].map(async () => {
    const run = Bun.spawn([process.execPath, '-e', ASK, dir, String(rounds), start], { cwd: import.meta.dir, env: process.env, stdout: 'pipe', stderr: 'pipe' });
    return JSON.parse(await new Response(run.stdout).text()) as Array<{ got: boolean; from: number; to: number }>;
  }));
  expect(said.map((all) => all.length)).toEqual([rounds, rounds]);
  expect(said.flat().filter(({ got }) => !got).length).toBeGreaterThan(0); // they did meet
  const clocks = 0.5; // ms that the clocks of two processes may differ
  const forNothing = said.flatMap((all, n) => all.filter((one) => !one.got && !said[1 - n]!.some(({ got, from, to }) => got && from <= one.to + clocks && to >= one.from - clocks)));
  expect(forNothing).toEqual([]);
});

test('while one has the turn another is refused, and gets it afterwards', () => {
  const dir = tempDir('own-turn-'), end = takeTurn(dir);
  expect(() => takeTurn(dir)).toThrow('Another start-over is at work just now.');
  end();
  takeTurn(dir)();
});
