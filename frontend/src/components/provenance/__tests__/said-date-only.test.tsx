// A date with no time is shown as that date in every time zone (#3432).
import { expect, test } from 'bun:test';
import { parseProvenance } from '../../../api/content-types';
import { saidMs } from '../provenanceModel';

// the server's shape: the facts sit under `provenance` (src/content-types/api.ts)
const said = (said_at: unknown) => parseProvenance({ success: true, data: { id: 'x', type: 'decision', provenance: { said_at }, fields: {} } }).said_at;

test('the text is kept and read as that calendar day here', () => {
  expect(said('2026-12-22')).toBe('2026-12-22');
  expect(said('2026-12-22T02:14:00.000Z')).toBe(Date.parse('2026-12-22T02:14:00.000Z'));
  const day = new Date(saidMs('2026-12-22')!);
  expect([day.getFullYear(), day.getMonth() + 1, day.getDate(), day.getHours()]).toEqual([2026, 12, 22, 0]);
  expect(saidMs(5)).toBe(5);
});
