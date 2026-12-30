// Under "Everything" a save would land in the default space, so the button is off and says why.
import { expect, test } from 'bun:test';
import { draw, tEn } from './kit';

test('everything: the button is disabled and the hint is shown', () => {
  const markup = draw({ status: 'idle' }, true);
  expect(markup).toMatch(/<button[^>]*disabled/);
  expect(markup).toContain('data-trace-everything');
  expect(markup).toContain(tEn('search.trace.everythingHint'));
});
