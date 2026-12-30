/**
 * The bundled server (what the Docker image runs: `bun build src/server.ts`, then `bun dist/server.js`) starts.
 *
 * The bundle runs modules in one order and has broken three times in ways no in-process test saw
 * (2026-12-04: a lost runtime file, tsyringe before reflect-metadata, and a route built at load before the class
 * it uses). The README Docker test catches these but skips without Docker. This one needs only bun: build to
 * a temp dir, start it on port 0 with an empty data dir, wait until it listens and /api/health is ok.
 */
import { expect, test } from 'bun:test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '@tests/_support/started-server.ts';

const ROOT = join(import.meta.dir, '..', '..');

test('bun build src/server.ts starts and listens', async () => {
  // Both temp dirs are removed whatever happens: every run left a full bundle behind (hundreds of dirs, ~40 GB).
  const out = mkdtempSync(join(tmpdir(), 'arra-bundle-'));
  let data: string | undefined;
  try {
    const build = Bun.spawnSync(['bun', 'build', 'src/server.ts', '--target', 'bun', '--outdir', join(out, 'dist')], { cwd: ROOT, env: { ...process.env } });
    expect(build.exitCode, build.stderr.toString()).toBe(0);

    cpSync(join(ROOT, 'src/db/migrations'), join(out, 'db/migrations'), { recursive: true }); // beside dist, as the Dockerfile has it
    data = mkdtempSync(join(tmpdir(), 'arra-bundle-data-'));
    const server = await startServer({
      cmd: ['bun', join(out, 'dist/server.js')], cwd: out, timeoutMs: 45_000,
      env: { ORACLE_DATA_DIR: data, ORACLE_DB_PATH: join(data, 'oracle.db'), HOME: data },
    });
    const script = await fetch(`${server.baseUrl}/api/v1/docs/swagger-ui.js`); // a file the bundler copied beside the server
    expect([script.status, (await script.text()).length > 1_000_000]).toEqual([200, true]);
    await server.stop();
    expect(server.output()).toContain('listening');
  } finally {
    rmSync(out, { recursive: true, force: true });
    if (data) rmSync(data, { recursive: true, force: true });
  }
}, 60_000);
