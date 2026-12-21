import { expect, test } from 'bun:test';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('--to is required: there is no default target', async () => {
  const { out } = await exported('req-to');
  expect(() => runImport({ exportDir: out })).toThrow(/--to .* required/);
});
