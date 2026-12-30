/** The title of a note, as it stands before its words when the notes are ordered. */
import { expect, test } from 'bun:test';
import { titleOf } from '@/own/title.ts';

const TITLES: Array<[what: string, source: string, head: string, title: string]> = [
  ['folders, file and heading', 'mine/notes/boat/2026-03_paint-list.md', '# What to buy #\n\nBlue.', 'boat 2026 03 paint list What to buy'],
  ['no heading', 'mine/notes/boat/paint.md', 'Blue, two tins.\n#not a heading', 'boat paint'],
  ['a heading further down', 'mine/notes/paint.md', 'Blue.\n\n## Tins\n', 'paint Tins'],
  ['a Thai name, also as a Mac writes it', 'mine/บันทึก/เรือ/ซื้อ\u0E19\u0E49\u0E33สี.md'.normalize('NFD'), '# ของที่ต้องซื้อ', 'เรือ ซื้อน้ำสี ของที่ต้องซื้อ'],
  ['what would end the title for the model', 'mine/notes/a|b.txt', '# c | d', 'a b c d'],
];
test.each(TITLES)('%s', (_, source, head, title) => { expect(titleOf(source, head)).toBe(title); });

test('it is never longer than 160 letters, and of a very long path the end stays', () => {
  const long = titleOf(`mine/notes/${'far/'.repeat(300)}boat/paint.md`, `# ${'very '.repeat(100)}`);
  expect([...long].length).toBeLessThanOrEqual(160);
  expect(long).toContain('far boat paint very very');
  const thai = titleOf(`mine/notes/${'ไกลมาก/'.repeat(200)}เรือ.md`, '');
  expect([[...thai].length <= 160, thai.endsWith('เรือ')]).toEqual([true, true]);
});
