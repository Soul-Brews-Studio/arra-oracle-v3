import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { runExport } from '@/cli/commands/data-export.ts';
import { dataDir, files, sandbox } from './fixture.ts';

test('--dry-run lists the plan and creates no out dir and no file', () => {
  const { src, out } = sandbox('dry');
  dataDir(src);
  const before = files(src);
  const r = runExport({ outDir: out, from: src, dryRun: true });
  expect(r.plan.entries.length).toBeGreaterThan(0);
  expect(r.manifest).toBeUndefined();
  expect(fs.existsSync(out)).toBe(false);
  expect(files(src)).toEqual(before);
});
