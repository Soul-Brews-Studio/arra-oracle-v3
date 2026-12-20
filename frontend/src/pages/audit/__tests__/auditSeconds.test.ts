/** secondsOf shows only the seconds. */
import { expect, test } from 'bun:test';
import { secondsOf } from '../auditMinutes';

test('5 s reads :05', () => {
  expect(secondsOf(new Date(2026, 11, 20, 23, 38, 5).getTime())).toBe(':05');
  expect(secondsOf(new Date(2026, 11, 20, 23, 38, 23).getTime())).toBe(':23');
});
