/** Places are shown short, and can be typed again as they stand there. */
import { afterAll, expect, test } from 'bun:test';
import { at, count, dayWords, line, typed } from '@/own/say.ts';

const { HOME } = process.env;
process.env.HOME = '/home/ann';
afterAll(() => { process.env.HOME = HOME; });

test('a place in the home is shown with ~, another one whole', () => {
  expect(['/home/ann', '/home/ann/notes', '/home/anna/notes', '/srv/notes'].map(at)).toEqual(['~', '~/notes', '/home/anna/notes', '/srv/notes']);
});

test('a place can be typed as it is shown: a shell gives the same place back', () => {
  expect(['/home/ann/notes', '/home/ann/บันทึก', '/home/ann/my notes'].map(typed)).toEqual(['~/notes', '~/บันทึก', '"/home/ann/my notes"']);
  const places = ['/home/ann/notes', "/home/ann/Ann's notes", '/srv/a&b (old)', '/srv/$HOME `date`', '/srv/say "hi"!', "/srv/it's $5"];
  const shell = Bun.spawnSync(['bash', '-c', `printf '%s\\n' ${places.map(typed).join(' ')}`], { env: { HOME: '/home/ann' } });
  expect(shell.stdout.toString().trimEnd().split('\n')).toEqual(places);
});

test('what can be typed stands in one column, and a long one does not run into what comes of it', () => {
  expect(line('arra ~/notes', '2 notes')).toBe('   arra ~/notes               2 notes');
  expect(line('arra ~/a-folder-with-a-long-name', '2 notes')).toBe('   arra ~/a-folder-with-a-long-name  2 notes');
});

test('numbers and days as people write them', () => {
  expect([count(1, 'note'), count(1200, 'note'), count(2, 'folder')]).toEqual(['1 note', '1,200 notes', '2 folders']);
  expect(dayWords('2026-03-05')).toBe('5 Mar 2026');
});
