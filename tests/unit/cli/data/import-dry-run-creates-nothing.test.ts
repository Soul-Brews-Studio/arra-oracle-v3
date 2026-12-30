import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { dataImportCommand, runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

test('--dry-run creates neither the target nor a .partial, and lists files holding the old path', async () => {
  const { out, to, src } = await exported('import-dry');
  const r = runImport({ exportDir: out, to, dryRun: true });
  expect(fs.existsSync(to)).toBe(false);
  expect(fs.existsSync(`${to}.partial`)).toBe(false);
  expect(r.oldPathFiles).toEqual(['plugin-index-cache.json']);
  expect(r.manifest.source).toBe(src);
});

test('the next step is printed as text only', async () => {
  const { out, to } = await exported('import-text');
  const lines: string[] = [];
  expect(await dataImportCommand([out, '--to', to, '--dry-run'], (m) => lines.push(m))).toBe(0);
  expect(lines.join('\n')).toContain('set ORACLE_DATA_DIR');
  expect(fs.existsSync(to)).toBe(false);
});
