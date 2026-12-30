import { expect, test } from 'bun:test';
import { sdkRangeProblem } from '@/plugins/sdk/version.ts';

test('the carry-over is only the caret: an explicit cap, a tilde, N above 9, other majors and other servers are refused', () => {
  for (const range of ['>=0.2.0 <0.3.0', '~0.2.0', '^0.2.10', '^0.2', '^0.1.0', '0.2.9', '<0.3.0', '^0.2.0 || ^0.1.0', '^9.0.0']) expect(sdkRangeProblem('p', range)).toContain('asks for SDK');
  expect(sdkRangeProblem('p', '^0.2.9', '0.4.0')).toContain('asks for SDK'); // a later minor does not inherit the rule
  expect(sdkRangeProblem('p', '^0.2.9', '1.0.0')).toContain('asks for SDK');
});
