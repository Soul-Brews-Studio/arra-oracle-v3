import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { localJournalEntries, readManifest, sha256File } from '@/cli/data/manifest.ts';
import { dataDir, sandbox } from './fixture.ts';

test('manifest.json records format, source, version, journal and a sha256 per non-secret file', () => {
  const { src, out } = sandbox('manifest');
  dataDir(src);
  runExport({ outDir: out, from: src });
  const m = readManifest(out);
  expect(m.format).toBe(1);
  expect(m.source).toBe(src);
  expect(m.journalEntries).toBe(localJournalEntries());
  expect(m.journalEntries).toBeGreaterThan(0);
  expect(typeof m.packageVersion).toBe('string');
  expect(Number.isNaN(Date.parse(m.createdAt))).toBe(false);
  const db = m.files.find((f) => f.path === 'oracle.db')!;
  expect(db.sha256).toBe(sha256File(path.join(out, 'oracle.db')));
  expect(db.size).toBe(fs.statSync(path.join(out, 'oracle.db')).size);
  expect(db.rows).toEqual({ notes: 3 });
  expect(fs.statSync(out).mode & 0o777).toBe(0o700);
});
