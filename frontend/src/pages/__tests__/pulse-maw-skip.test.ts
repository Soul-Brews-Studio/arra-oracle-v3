// Pulse does not ask maw when the request can only fail (https page, no override).
import { expect, test } from 'bun:test';
import { mawSessionsUrl } from '../pulseMawBase';

const store = (v: string | null) => ({ getItem: () => v });

test('https with no override: null', () => {
  expect(mawSessionsUrl({ protocol: 'https:', hostname: 'h' }, store(null))).toBeNull();
});
test('http: the :3456 sessions url', () => {
  expect(mawSessionsUrl({ protocol: 'http:', hostname: 'h' }, store(null))).toBe('http://h:3456/api/sessions');
});
test('https with an https override: the override plus /api/sessions', () => {
  expect(mawSessionsUrl({ protocol: 'https:', hostname: 'h' }, store('https://maw.example/'))).toBe('https://maw.example/api/sessions');
});
