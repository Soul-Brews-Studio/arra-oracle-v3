// Pulse never asks http from an https page (Mixed Content blocked it on m6).
import { expect, test } from 'bun:test';
import { mawBase } from '../pulseMawBase';

const store = (v: string | null) => ({ getItem: () => v });

test('an https page gets an https base', () => {
  expect(mawBase({ protocol: 'https:', hostname: 'm6.ts.net' }, store(null))).toBe('https://m6.ts.net:3456');
});
test('an http page keeps http', () => {
  expect(mawBase({ protocol: 'http:', hostname: 'localhost' }, store(null))).toBe('http://localhost:3456');
});
test('arra:maw-base overrides, but an http override is ignored on an https page', () => {
  expect(mawBase({ protocol: 'https:', hostname: 'a' }, store('https://maw.example/'))).toBe('https://maw.example');
  expect(mawBase({ protocol: 'https:', hostname: 'a' }, store('http://maw.example'))).toBe('https://a:3456');
});
