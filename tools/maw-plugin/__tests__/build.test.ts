import { afterAll, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPlugin } from '../scripts/build.ts';
import { verifyMawPluginBuild } from '../scripts/verify-build.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-maw-plugin-build-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

test('maw plugin build emits dist manifest, tgz, sha, and plugins.lock', async () => {
  const result = await buildPlugin({ root: join(import.meta.dir, '..'), outDir: tmp });
  const entry = join(tmp, 'index.js');
  const manifest = JSON.parse(readFileSync(result.manifestPath, 'utf8')) as {
    entry: string;
    server?: { args?: string[] };
    artifact: { path: string; sha256: string };
  };
  const lock = JSON.parse(readFileSync(result.lockPath, 'utf8')) as {
    plugins: { arra: { version: string; package: string; packageSha256: string; artifact: { sha256: string }; pinned: boolean } };
  };
  const sha256 = createHash('sha256').update(readFileSync(entry)).digest('hex');
  const packageSha256 = createHash('sha256').update(readFileSync(result.tgzPath)).digest('hex');

  expect(manifest.entry).toBe('./index.js');
  expect(manifest.server?.args).toEqual(['server.js']);
  expect(manifest.artifact).toEqual({ path: './index.js', sha256 });
  expect(result.sha256).toBe(sha256);
  expect(result.packageSha256).toBe(packageSha256);
  expect(existsSync(result.tgzPath)).toBe(true);
  expect(existsSync(join(tmp, 'server.js'))).toBe(true);
  expect(lock.plugins.arra).toMatchObject({ version: '1.0.0', package: 'arra-1.0.0.tgz', pinned: true });
  expect(lock.plugins.arra.artifact.sha256).toBe(sha256);
  expect(lock.plugins.arra.packageSha256).toBe(packageSha256);
});

// The external `maw` on PATH must offer `plugin build`; many installs (e.g. "maw dev") only have ls|install|update|info|check.
const mawHasPluginBuild = (() => {
  const probe = spawnSync('maw', ['plugin'], { encoding: 'utf8', timeout: 5000 });
  if (probe.error) return false; // ENOENT: no maw installed
  return /\bbuild\b/.test(`${probe.stdout}${probe.stderr}`);
})();

test.skipIf(!mawHasPluginBuild)('actual maw plugin build emits verifiable artifact and install records plugins.lock', () => {
  const result = verifyMawPluginBuild({ root: join(import.meta.dir, '..') });

  expect(result.artifactSha256).toStartWith('sha256:');
  expect(result.packageSha256).toStartWith('sha256:');
  expect(result.lockSha256).toBe(result.artifactSha256);
});
