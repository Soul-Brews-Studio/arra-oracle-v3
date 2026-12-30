import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('a non-empty target is refused and left alone', async () => {
  const { out, to } = await exported('nonempty-to');
  fs.mkdirSync(to);
  fs.writeFileSync(path.join(to, 'mine.txt'), 'keep');
  expect(() => runImport({ exportDir: out, to })).toThrow(/not empty/);
  expect(fs.readdirSync(to)).toEqual(['mine.txt']);
  expect(fs.existsSync(`${to}.partial`)).toBe(false);
});
