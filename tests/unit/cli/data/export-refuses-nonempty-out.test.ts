import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { dataDir, sandbox } from './fixture.ts';

test('a non-empty outDir is refused and left as it was', () => {
  const { src, out } = sandbox('nonempty');
  dataDir(src);
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'keep.txt'), 'mine');
  expect(() => runExport({ outDir: out, from: src })).toThrow(/not empty/);
  expect(fs.readdirSync(out)).toEqual(['keep.txt']);
});

test('an outDir inside the source dir is refused', () => {
  const { src } = sandbox('inside');
  dataDir(src);
  expect(() => runExport({ outDir: path.join(src, 'export'), from: src })).toThrow(/inside it/);
  expect(fs.existsSync(path.join(src, 'export'))).toBe(false);
});
