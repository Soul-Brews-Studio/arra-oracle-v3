import { createElement } from 'react';
import { expect, test } from 'bun:test';
import { draw } from '../../__tests__/mode-kit';
import { TotalsStrip } from '../TotalsStrip';

test('the strip names how many spaces it adds up, only when it is a sum', () => {
  const sum = draw(createElement(TotalsStrip, { stats: { total: 5 }, spaces: 7 }));
  expect(sum).toContain('All 7 spaces');
  expect(draw(createElement(TotalsStrip, { stats: { total: 5 } }))).not.toContain('data-totals-spaces');
});
