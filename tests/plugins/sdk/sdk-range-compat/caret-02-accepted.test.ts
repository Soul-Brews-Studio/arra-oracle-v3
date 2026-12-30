import { expect, test } from 'bun:test';
import { sdkRangeProblem } from '@/plugins/sdk/version.ts';

test('on 0.3.x a caret ^0.2.N (N <= 9) is accepted: the plugins pinned in the wild keep loading', () => {
  for (let n = 0; n <= 9; n++) expect(sdkRangeProblem('p', `^0.2.${n}`)).toBeUndefined();
  expect(sdkRangeProblem('p', ' ^0.2.9 ')).toBeUndefined();
  expect(sdkRangeProblem('p', '^0.2.9', '0.3.7')).toBeUndefined();
});
