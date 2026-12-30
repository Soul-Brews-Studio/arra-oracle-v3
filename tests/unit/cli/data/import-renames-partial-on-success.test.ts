import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('a good import renames the .partial to the target', async () => {
  const { out, to } = await exported('partial-ok');
  runImport({ exportDir: out, to });
  expect(fs.existsSync(to)).toBe(true);
  expect(fs.existsSync(`${to}.partial`)).toBe(false);
});
