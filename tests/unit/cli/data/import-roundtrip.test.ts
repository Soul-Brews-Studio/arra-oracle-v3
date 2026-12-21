import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { integrityCheck, rowCounts } from '@/cli/data/copy-db.ts';
import { sha256File } from '@/cli/data/manifest.ts';
import { exported } from './fixture.ts';

test('export then import: same databases, same hashes, secrets kept at 0600, links not recreated', async () => {
  const { out, to, src } = await exported('roundtrip');
  const srcBefore = sha256File(path.join(src, 'plugin-index-cache.json'));
  const r = runImport({ exportDir: out, to });
  expect(r.copied).toBeGreaterThan(0);
  expect(integrityCheck(path.join(to, 'oracle.db'))).toBe('ok');
  expect(rowCounts(path.join(to, 'oracle.db'))).toEqual({ notes: 3 });
  expect(rowCounts(path.join(to, 'tenants', 'acme', 'oracle.db'))).toEqual({ notes: 1 });
  expect(sha256File(path.join(to, 'plugin-index-cache.json'))).toBe(srcBefore);
  expect(fs.readFileSync(path.join(to, 'mcp-http-token'), 'utf8')).toBe('secret-token\n');
  expect(fs.statSync(path.join(to, 'mcp-http-token')).mode & 0o777).toBe(0o600);
  expect(fs.existsSync(path.join(to, 'linked-out'))).toBe(false);
  expect(fs.existsSync(path.join(to, 'serve.sh'))).toBe(false);
});
