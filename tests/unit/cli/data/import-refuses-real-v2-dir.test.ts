import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('the real-home v2 dir is refused (path string only, never created)', async () => {
  const { out } = await exported('real-v2');
  const real = path.join(os.userInfo().homedir, '.arra-oracle-v2');
  expect(() => runImport({ exportDir: out, to: real, dryRun: true })).toThrow(/live data dir/);
  expect(() => runImport({ exportDir: out, to: path.join(real, 'x'), dryRun: true })).toThrow(/live data dir/);
});
