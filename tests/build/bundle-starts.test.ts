/**
 * The bundled server (what the Docker image runs: `bun build src/server.ts`, then `bun dist/server.js`) starts.
 *
 * The bundle runs modules in one order and has broken three times in ways no in-process test saw
 * (2026-12-04: a lost runtime file, tsyringe before reflect-metadata, and a route built at load before the class
 * it uses). The README Docker test catches these but skips without Docker. This one needs only bun: build to
 * a temp dir, start it on a free port with an empty data dir, wait for "listening" or an early exit.
 */
import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');

test('bun build src/server.ts starts and listens', async () => {
  // Both temp dirs are removed whatever happens: every run left a full bundle behind (hundreds of dirs, ~40 GB).
  const out = mkdtempSync(join(tmpdir(), 'arra-bundle-'));
  let data: string | undefined;
  let proc: ReturnType<typeof Bun.spawn> | undefined;
  try {
    const build = Bun.spawnSync(['bun', 'build', 'src/server.ts', '--target', 'bun', '--outdir', out], { cwd: ROOT, env: { ...process.env } });
    expect(build.exitCode, build.stderr.toString()).toBe(0);

    data = mkdtempSync(join(tmpdir(), 'arra-bundle-data-'));
    const port = String(40000 + Math.floor(Math.random() * 9000));
    proc = Bun.spawn(['bun', join(out, 'server.js')], {
      cwd: out,
      env: { ...process.env, ORACLE_DATA_DIR: data, ORACLE_DB_PATH: join(data, 'oracle.db'), ORACLE_PORT: port, HOME: data },
      stdout: 'pipe', stderr: 'pipe',
    });
    let log = '';
    const read = async (stream: ReadableStream<Uint8Array>) => {
      for await (const chunk of stream) log += new TextDecoder().decode(chunk);
    };
    void read(proc.stdout); void read(proc.stderr);
    const started = Date.now();
    while (!log.includes('listening') && proc.exitCode === null && Date.now() - started < 45_000) await Bun.sleep(200);
    proc.kill();
    await proc.exited;
    expect(log, log.slice(-2000)).toContain('listening');
  } finally {
    if (proc && proc.exitCode === null) { proc.kill(); await proc.exited; }
    rmSync(out, { recursive: true, force: true });
    if (data) rmSync(data, { recursive: true, force: true });
  }
}, 60_000);
