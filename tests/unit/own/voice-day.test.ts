/** The day of a note as a person says it, by the clock on the wall. */
import { expect, test } from 'bun:test';
import { said } from '@/own/voice.ts';

const now = new Date(2026, 6, 14, 10, 30).getTime();
const rows: Array<[day: Date, words: string]> = [
  [new Date(2026, 6, 14, 9, 5), 'today at 09:05'],
  [new Date(2026, 6, 14), 'today'], // the name of a file has a day and no clock
  [new Date(2026, 6, 13, 23, 59), 'yesterday'],
  [new Date(2026, 6, 13), 'yesterday'],
  [new Date(2026, 6, 12, 18, 0), 'on 12 July'],
  [new Date(2026, 0, 1), 'on 1 January'],
  [new Date(2025, 6, 12), 'on 12 July 2025'],
  [new Date(2026, 6, 15), 'on 15 July'], // an appointment that lies ahead
];
test.each(rows)('%p', (day, words) => expect(said(day.getTime(), now)).toBe(words));

test('on New Year\'s Day the last day of the old year is yesterday, and the one before it has its year', () => {
  const morning = new Date(2027, 0, 1, 8).getTime();
  expect(said(new Date(2026, 11, 31).getTime(), morning)).toBe('yesterday');
  expect(said(new Date(2026, 11, 30).getTime(), morning)).toBe('on 30 December 2026');
});
