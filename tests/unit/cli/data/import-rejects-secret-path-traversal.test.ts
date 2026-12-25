import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('a secret manifest entry (no sha256) with ".." is refused before anything is written outside the target', async () => {
  const { root, out, to } = await exported('traversal');
  fs.writeFileSync(path.join(root, 'evil-src'), 'evil');
  const f = path.join(out, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  m.files.push({ path: '../evil-src', kind: 'file', size: 4, secret: true });
  fs.writeFileSync(f, JSON.stringify(m));
  expect(() => runImport({ exportDir: out, to })).toThrow(/escapes the export/);
  expect(fs.existsSync(path.join(root, 'evil-src'))).toBe(true);
  expect(fs.existsSync(`${to}.partial`)).toBe(false);
  expect(fs.existsSync(path.join(path.dirname(to), 'evil-src'))).toBe(true);
  expect(fs.readFileSync(path.join(root, 'evil-src'), 'utf8')).toBe('evil');
  expect(fs.existsSync(to)).toBe(false);
});
