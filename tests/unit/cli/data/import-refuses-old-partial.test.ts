import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('an old .partial is not overwritten', async () => {
  const { out, to } = await exported('partial-old');
  fs.mkdirSync(`${to}.partial`);
  expect(() => runImport({ exportDir: out, to })).toThrow(/already exists/);
  expect(fs.existsSync(to)).toBe(false);
});
