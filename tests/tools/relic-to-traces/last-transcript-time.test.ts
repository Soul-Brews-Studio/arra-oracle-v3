import { expect, test } from 'bun:test';
import { lastTranscriptTime } from '@tools/relic-to-traces/lead.ts';

test('transcript headers are GMT+7 and the last one is the session end', () => {
  const text = '── 2026-08-20T18:15 m5        user      Add it  437c23d0\n/model sonnet\n\n'
    + '── 2026-12-22T00:41 m5        assistant Add it  437c23d0\ndone\n';
  expect(lastTranscriptTime(text)).toBe(Date.parse('2026-12-21T17:41:00Z'));
  expect(lastTranscriptTime('no headers')).toBeNull();
});
