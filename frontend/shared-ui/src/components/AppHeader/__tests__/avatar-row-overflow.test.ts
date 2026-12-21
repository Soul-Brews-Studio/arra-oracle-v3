/** More than seven spaces: seven avatars after Everything, the rest behind "+N"; the chosen space always keeps a seat. */
import { expect, test } from 'bun:test';
import { avatarRow } from '../space-options';
import { many, options } from './space-kit';

test('9 organisations + this machine = 10 spaces: 7 shown, 3 behind +N', () => {
  const { shown, hidden } = avatarRow(options(many(9)), 'all');
  expect(shown.map((s) => s.id)).toEqual(['all', 'self', 'tenant:org0', 'tenant:org1', 'tenant:org2', 'tenant:org3', 'tenant:org4', 'tenant:org5']);
  expect(hidden.map((s) => s.id)).toEqual(['tenant:org6', 'tenant:org7', 'tenant:org8']);
});

test('a chosen space past the seventh takes the last seat, the one it displaced goes behind +N', () => {
  const { shown, hidden } = avatarRow(options(many(9)), 'tenant:org8');
  expect(shown.at(-1)?.id).toBe('tenant:org8');
  expect(shown.length).toBe(8);
  expect(hidden.map((s) => s.id)).toEqual(['tenant:org5', 'tenant:org6', 'tenant:org7']);
});

test('seven spaces or fewer: no +N', () => {
  expect(avatarRow(options(many(6)), 'all').hidden).toEqual([]);
});
