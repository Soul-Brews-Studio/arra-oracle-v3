import { expect, test } from 'bun:test';
import { SDK_VERSION, sdkRangeProblem } from '@/plugins/sdk/version.ts';

test('a plugin that uses a 0.3.0 member pins ^0.3.0: accepted here, refused by a 0.2.x server', () => {
  expect(SDK_VERSION).toBe('0.3.0');
  expect(sdkRangeProblem('p', '^0.3.0')).toBeUndefined();
  expect(sdkRangeProblem('p', '^0.3.0', '0.2.9')).toContain('asks for SDK ^0.3.0 but this server has 0.2.9');
});
