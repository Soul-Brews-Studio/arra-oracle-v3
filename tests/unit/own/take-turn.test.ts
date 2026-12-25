import { expect, test } from 'bun:test';
import { takeTurn } from '@/own/at-work.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ASK = `
import { takeTurn } from '@/own/at-work.ts';
const dir = process.argv[1], rounds = Number(process.argv[2]);
for (let i = 0, start = Number(process.argv[3]); i < rounds; i++, start += 6) {
  while (performance.timeOrigin + performance.now() < start) { /* at one moment */ }
  let end; try { end = takeTurn(dir); } catch { console.log(i, 'no'); continue; }
  console.log(i, 'yes'); while (performance.timeOrigin + performance.now() < start + 3) { /* at work */ } end();
}`;

test('of two that ask at one moment one gets the turn, never none', async () => {
  const dir = tempDir('own-turn-'), rounds = 150;
  const start = String(Date.now() + 700);
  const said = await Promise.all([1, 2].map(async () => {
    const run = Bun.spawn([process.execPath, '-e', ASK, dir, String(rounds), start], { cwd: import.meta.dir, env: process.env, stdout: 'pipe', stderr: 'pipe' });
    return (await new Response(run.stdout).text()).trim().split('\n');
  }));
  const got = said.map((lines) => lines.filter((line) => line.endsWith('yes')).map((line) => line.split(' ')[0]));
  expect(said.map((lines) => lines.length)).toEqual([rounds, rounds]);
  expect(new Set(got.flat()).size).toBe(rounds);
});

test('while one has the turn another is refused, and gets it afterwards', () => {
  const dir = tempDir('own-turn-'), end = takeTurn(dir);
  expect(() => takeTurn(dir)).toThrow('Another start-over is at work just now.');
  end();
  takeTurn(dir)();
});
