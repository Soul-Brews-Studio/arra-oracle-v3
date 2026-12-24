import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { dataDir, files, sandbox } from './fixture.ts';

test('outDir equal to the source, or a symlink alias into it, is refused and the source is unchanged', () => {
  const { root, src } = sandbox('alias');
  dataDir(src);
  const before = files(src);
  const alias = path.join(root, 'alias');
  fs.symlinkSync(src, alias);
  expect(() => runExport({ outDir: src, from: src })).toThrow(/inside it|source/);
  expect(() => runExport({ outDir: path.join(alias, 'x'), from: src })).toThrow(/inside it|source/);
  expect(files(src)).toEqual(before);
});
