// A private space's vectors never travel with a data export (#3436): they are made again from the notes.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { dataDir, files, sandbox, tmp } from './fixture.ts';

test.each(['a folder', 'a link'])('private-vectors as %s is skipped; the same name deeper down is not', (kind) => {
  const { src, out } = sandbox('private-vectors');
  dataDir(src);
  const store = kind === 'a link' ? tmp('store') : path.join(src, 'private-vectors');
  fs.mkdirSync(path.join(store, 'relic'), { recursive: true });
  fs.writeFileSync(path.join(store, 'relic', 'made-up.txt'), 'made up');
  if (kind === 'a link') fs.symlinkSync(store, path.join(src, 'private-vectors'));
  fs.mkdirSync(path.join(src, 'notes', 'private-vectors'), { recursive: true });
  fs.writeFileSync(path.join(src, 'notes', 'private-vectors', 'about.md'), 'made up');
  runExport({ outDir: out, from: src });
  expect(files(out).filter((file) => file.includes('private-vectors'))).toEqual(['notes/private-vectors', 'notes/private-vectors/about.md']);
  expect(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')).not.toContain('relic');
});
