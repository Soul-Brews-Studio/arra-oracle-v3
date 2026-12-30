/** The index cuts a long note into pieces, in the middle of a word when a line is long. What is shown of it has whole words all the same. */
import { expect, test } from 'bun:test';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('cut-line');
/** Fills up to exactly so many letters. */
const talk = (letters: number) => `${'nobody wanted to go home before the rain had stopped '.repeat(40).slice(0, letters - 1)} `;

test('a line that is cut inside a word of the answer', async () => {
  const start = 'the dentist wants to see Ton on Tue'; // the 800th letter is the "e"
  const line = `${start}sday at ten and he wants the old picture back`;
  here.put('notes/2026-03-22.md', `${talk(800 - start.length)}${line} ${talk(900)}\n`);
  await here.arra(['notes']);
  expect((await here.arra(['when does the dentist want to see Ton'])).out).toContain(line);
});

test('a paragraph that is cut between two of its lines', async () => {
  const talked = Array.from({ length: 7 }, () => `${talk(99).trimEnd()}.`).join('\n');
  const lines = ['The surveyor promised to measure the bridge again on the day after', 'the Loy Krathong feast, before the river is high.'];
  here.put('notes/2026-04-01.md', `${[talked, ...lines, talked].join('\n')}\n`);
  await here.arra(['notes']);
  expect((await here.arra(['when will the surveyor measure'])).out).toContain(lines.join(' '));
});
