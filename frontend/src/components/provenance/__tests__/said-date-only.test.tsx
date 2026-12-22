// A date with no time is shown as that date in every time zone (#3432).
import { expect, test } from 'bun:test';
import { parseProvenance } from '../../../api/content-types';
import { saidMs } from '../provenanceModel';

test('the text is kept and read as that calendar day here', () => {
  expect(parseProvenance({ id: 'x', said_at: '2026-12-22' }).said_at).toBe('2026-12-22');
  const day = new Date(saidMs('2026-12-22')!);
  expect([day.getFullYear(), day.getMonth() + 1, day.getDate(), day.getHours()]).toEqual([2026, 12, 22, 0]);
  expect(saidMs(5)).toBe(5);
});
