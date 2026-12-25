/** What is shown of a note: it reads like an answer, whatever the note looks like, and is at most about 220 letters long. */
import { describe, expect, test } from 'bun:test';
import { heldOf, passagesOf } from '@/own/best-line.ts';
import { ROOM } from '@/own/read-out.ts';
import { wordStems } from '@/own/small-words.ts';

const TALK = 'We talked about the weather and about the harvest and nobody wanted to go home before the rain had stopped, which took a while. ';
/** The passage with most of the question's words, as without an embedder. */
function shown(note: string, question: string): string {
  const asked = wordStems(question);
  return passagesOf(note, asked).reduce((best, one) => (heldOf(one.words, asked) > heldOf(best.words, asked) ? one : best)).text;
}

describe('what is shown of', () => {
  test('a row of a table: with the names of its columns', () => {
    const rows = '| Thing | Where |\n|---|---|\n| Ladder | At Ton\'s house |\n| Spare key | With Auntie Muai, next door |\n';
    const table = `# Where things are\n\n${TALK}\n\n${rows}`;
    expect(shown(table, 'where is the spare key')).toBe('Thing: Spare key, Where: With Auntie Muai, next door');
  });

  test('a list with check boxes: a done thing can be told from an open one', () => {
    const list = `# This week\n\n- [ ] call the plumber about the kitchen tap that drips all night\n- [x] pay the school for the second term, 4,200 baht\n`
      + '- [ ] buy rice, eggs and the small light bulbs for the lamp in the hall\n- [ ] ask Nid whether she still has the drill\n';
    expect(shown(list, 'did I pay the school')).toBe('[x] pay the school for the second term, 4,200 baht');
    expect(shown('- [ ] call the plumber\n- [x] pay the school\n', 'plumber')).toBe('[ ] call the plumber, [x] pay the school');
  });

  test('a line of code: as it was typed', () => {
    const note = `${TALK}\n\n\`\`\`bash\ncd ~/shop && bun run serve --port 3000 --name my_shop_2\n\`\`\`\n\n${TALK}`;
    expect(shown(note, 'serve port')).toBe('cd ~/shop && bun run serve --port 3000 --name my_shop_2');
    expect(shown('Run `python __main__.py` with 2*3*4 and *wait*.', 'python')).toBe('Run `python __main__.py` with 2*3*4 and wait.');
  });

  test('a long note that was cut inside a piece of code: what stands below the code is no code', () => {
    const lines = ['The door of the shop is opened by a program of its own, and without it the lock', 'at the back answers nobody.'];
    const piece = `cd ~/shop\nbun run serve\n\`\`\`\n\n${lines.join('\n')}\n\n\`\`\`\nbun run stop\n\`\`\`\n\n${TALK}`;
    expect(shown(piece, 'what does the lock at the back do')).toBe(lines.join(' '));
    expect(shown(piece, 'run stop')).toBe('bun run stop');
  });

  test('a heading alone: its words. A heading with text: both', () => {
    expect(shown('# The spare key is with Auntie Muai\n', 'spare key')).toBe('The spare key is with Auntie Muai');
    const note = `# House\n\n${TALK}\n\n## Spare key\n\nWith Auntie Muai, next door. She is up early.\n\n## Garden\n\n${TALK}`;
    expect(shown(note, 'where is the spare key')).toBe('Spare key: With Auntie Muai, next door. She is up early.');
  });

  test('a note in capitals, and one with links', () => {
    expect(shown('THE GATE CODE IS 4471. DO NOT TELL THE NEIGHBOURS.\n', 'gate code')).toBe('THE GATE CODE IS 4471. DO NOT TELL THE NEIGHBOURS.');
    const links = 'Book at [the clinic](https://clinic.example/book?id=12). See [my notes](./clinic.md) and [[Muai|the aunt]].';
    expect(shown(links, 'clinic')).toBe('Book at the clinic (https://clinic.example/book?id=12). See my notes and the aunt.');
  });

  test('lines an editor has wrapped: the whole sentence', () => {
    const lines = ['We went to the house by the sea on Saturday, and because the spare', 'key is with Auntie Muai now, we had to wait until', 'she came home.'];
    expect(shown(`${lines.join('\n')}\n\n${TALK}${TALK}`, 'spare key')).toBe(lines.join(' '));
  });

  test('a line that ends with a colon: with the list below it', () => {
    const note = `${TALK}\n\nThese have a spare key:\n- Auntie Muai\n- Ton\n\n${TALK}`;
    expect(shown(note, 'who has a spare key')).toBe('These have a spare key: Auntie Muai, Ton');
  });

  test('what an agent stored: without the title and the line below that the tool wrote', () => {
    expect(shown('# The gate code is 4471\n\nThe gate code is 4471\n\n---\n*Added via Oracle Learn*', 'gate code')).toBe('The gate code is 4471');
  });
});

describe('one line of 3,000 letters', () => {
  const thai = 'วันนี้ไปตลาดเช้ากับแม่ซื้อผักหลายอย่างแล้วแวะกินก๋วยเตี๋ยวร้านเดิมหน้าวัด';
  const dentist = 'นัดหมอฟันวันอังคารสิบโมงเช้าอย่าลืมเอาฟิล์มเก่าไปด้วย';
  const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
  const wordsOf = (text: string) => [...segmenter.segment(text)].map(({ segment }) => segment);

  test('is shown around the words that were asked for, and no word is cut', () => {
    const line = `${TALK.repeat(11)}the dentist is on Tuesday at ten and he wants the old picture back ${TALK.repeat(11)}`.replaceAll('. ', ' ');
    const text = shown(line, 'when is the dentist'), known = new Set(line.split(' '));
    expect(text).toContain('the dentist is on Tuesday at ten and he wants the old picture back');
    expect(text.length).toBeLessThanOrEqual(ROOM + 4); // with "… " and " …"
    expect(text.replace(/^… | …$/g, '').split(' ').filter((word) => !known.has(word))).toEqual([]);
  });

  test('in Thai, which has no spaces, too', () => {
    const text = shown(`${thai.repeat(19)}${dentist}${thai.repeat(19)}`, 'หมอฟันวันไหน'), known = new Set([...wordsOf(thai), ...wordsOf(dentist)]);
    expect(text).toContain(dentist);
    expect(text.length).toBeLessThanOrEqual(ROOM + 4);
    expect(wordsOf(text.replace(/^… | …$/g, '')).filter((word) => !known.has(word))).toEqual([]);
  });

  test('without any space (a key, a picture in letters) it is cut all the same', () => {
    expect(shown('a8f3'.repeat(300), 'key').length).toBeLessThanOrEqual(ROOM + 4);
  });
});

test('no passage of a long note is longer than there is room, and every sentence is in one', () => {
  const sentences = Array.from({ length: 30 }, (_, n) => `Sentence ${n} speaks of thing${n} and of nothing else that anybody would ask for.`);
  const all = passagesOf(sentences.join(' '), new Set());
  expect(Math.max(...all.map(({ text }) => text.length))).toBeLessThanOrEqual(ROOM);
  for (const sentence of sentences) expect(all.some(({ text }) => text.includes(sentence))).toBe(true);
});
