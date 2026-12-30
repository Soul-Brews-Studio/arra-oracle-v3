import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('a changed file fails the sha256 check before anything is written', async () => {
  const { out, to } = await exported('hash');
  fs.appendFileSync(path.join(out, 'plugin-index-cache.json'), ' tampered');
  expect(() => runImport({ exportDir: out, to })).toThrow(/sha256 mismatch for plugin-index-cache.json/);
  expect(fs.existsSync(to)).toBe(false);
  expect(fs.existsSync(`${to}.partial`)).toBe(false);
});
