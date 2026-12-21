import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('a failed check leaves no target, keeps the .partial and names it in the error', async () => {
  const { out, to } = await exported('partial-fail');
  const f = path.join(out, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  m.files.find((x: { path: string }) => x.path === 'oracle.db').rows = { notes: 999 };
  fs.writeFileSync(f, JSON.stringify(m));
  expect(() => runImport({ exportDir: out, to })).toThrow(new RegExp(`row count mismatch.*${to}\\.partial`, 's'));
  expect(fs.existsSync(to)).toBe(false);
  expect(fs.existsSync(path.join(`${to}.partial`, 'oracle.db'))).toBe(true);
});

test('a good import renames the .partial to the target', async () => {
  const { out, to } = await exported('partial-ok');
  runImport({ exportDir: out, to });
  expect(fs.existsSync(to)).toBe(true);
  expect(fs.existsSync(`${to}.partial`)).toBe(false);
});

test('an old .partial is not overwritten', async () => {
  const { out, to } = await exported('partial-old');
  fs.mkdirSync(`${to}.partial`);
  expect(() => runImport({ exportDir: out, to })).toThrow(/already exists/);
  expect(fs.existsSync(to)).toBe(false);
});
