import { expect, test } from 'bun:test';
import { runExport } from '@/cli/commands/data-export.ts';
import { readManifest } from '@/cli/data/manifest.ts';
import { dataDir, files, sandbox } from './fixture.ts';

test('secrets are listed without a hash by default', () => {
  const { src, out } = sandbox('secrets');
  dataDir(src);
  runExport({ outDir: out, from: src });
  const m = readManifest(out);
  for (const p of ['mcp-http-token', 'tenants/acme.token']) {
    const f = m.files.find((x) => x.path === p)!;
    expect(f.secret).toBe(true);
    expect(f.sha256).toBeUndefined();
  }
});

test('--no-secrets drops them from the copy and the manifest', () => {
  const { src, out } = sandbox('nosecrets');
  dataDir(src);
  runExport({ outDir: out, from: src, noSecrets: true });
  expect(files(out)).not.toContain('mcp-http-token');
  expect(files(out)).not.toContain('tenants/acme.token');
  expect(readManifest(out).files.some((f) => f.secret)).toBe(false);
});
