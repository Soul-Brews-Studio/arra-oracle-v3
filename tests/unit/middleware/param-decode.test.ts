import { expect, test } from 'bun:test';
import { decodeReservedEscapes } from '@/middleware/param-decode.ts';

test('%2F becomes a slash and %3F a question mark', () => {
  expect(decodeReservedEscapes('a%2Fb')).toBe('a/b');
  expect(decodeReservedEscapes('a%2fb%3Fc')).toBe('a/b?c');
});

test('every reserved escape decodeURI keeps is decoded', () => {
  expect(decodeReservedEscapes('%23%3A%40%26%3D%2B%24%2C%3B')).toBe('#:@&=+$,;');
});

test('psi and an already decoded slash are unchanged', () => {
  expect(decodeReservedEscapes('x/ψ_0__chunk_0')).toBe('x/ψ_0__chunk_0');
});

test('a literal percent that is not a reserved escape is unchanged and does not throw', () => {
  expect(decodeReservedEscapes('50%off')).toBe('50%off');
  expect(decodeReservedEscapes('100%')).toBe('100%');
  expect(decodeReservedEscapes('a%25b')).toBe('a%25b');
});
