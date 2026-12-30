import { expect, test } from 'bun:test';
import { byIdNatural } from '@/trace/doc-ids.ts';

test('a found file links to its first section: _2 sorts before _10', () => {
  const ids = ['learning_x_10', 'learning_x_2', 'learning_x_1'].map((id) => ({ id }));
  expect(ids.sort(byIdNatural).map((r) => r.id)).toEqual(['learning_x_1', 'learning_x_2', 'learning_x_10']);
});
