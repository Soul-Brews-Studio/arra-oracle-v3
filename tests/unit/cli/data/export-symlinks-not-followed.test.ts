import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { readManifest } from '@/cli/data/manifest.ts';
import { sandbox, tmp } from './fixture.ts';

test('a symlink is recorded in the manifest with its target and nothing behind it is copied', () => {
  const { src, out } = sandbox('links');
  const elsewhere = tmp('elsewhere');
  fs.writeFileSync(path.join(elsewhere, 'private.txt'), 'not ours');
  fs.mkdirSync(src);
  fs.symlinkSync(elsewhere, path.join(src, 'linked-dir'));
  fs.symlinkSync(path.join(elsewhere, 'private.txt'), path.join(src, 'linked-file'));
  runExport({ outDir: out, from: src });
  const m = readManifest(out);
  expect(m.files.find((f) => f.path === 'linked-dir')).toMatchObject({ kind: 'symlink', target: elsewhere });
  expect(m.files.find((f) => f.path === 'linked-file')).toMatchObject({ kind: 'symlink' });
  expect(fs.readdirSync(out)).toEqual(['manifest.json']);
});
