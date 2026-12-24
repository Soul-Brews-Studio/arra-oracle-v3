/** How places, numbers and days are shown. (A place that is to be typed again: typed-again.test.ts.) */
import { afterAll, expect, test } from 'bun:test';
import { at, count, dayWords, line } from '@/own/say.ts';

const { HOME } = process.env;
process.env.HOME = '/home/ann';
afterAll(() => { process.env.HOME = HOME; });

test('a place in the home is shown with ~, another one whole', () => {
  expect(['/home/ann', '/home/ann/notes', '/home/anna/notes', '/srv/notes'].map(at)).toEqual(['~', '~/notes', '/home/anna/notes', '/srv/notes']);
});

test('what can be typed stands in one column, and a long one does not run into what comes of it', () => {
  expect(line('arra ~/notes', '2 notes')).toBe('   arra ~/notes               2 notes');
  expect(line('arra ~/a-folder-with-a-long-name', '2 notes')).toBe('   arra ~/a-folder-with-a-long-name  2 notes');
});

test('numbers and days as people write them', () => {
  expect([count(1, 'note'), count(1200, 'note'), count(2, 'folder')]).toEqual(['1 note', '1,200 notes', '2 folders']);
  expect(dayWords('2026-03-05')).toBe('5 Mar 2026');
});
