/**
 * Shared pieces for the #3155 tests: a fixture `server` plugin that records its own pid and its parent's, a parent process that
 * starts it (the real `bun src/server.ts`, or the tiny parent.ts), and pid helpers. Every process the tests start is recorded
 * and ended by pid in `cleanup()`; nothing is ever killed by name.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const REPO_ROOT = new URL('../../../', import.meta.url).pathname.replace(/\/$/, '');
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type Spawned = ReturnType<typeof Bun.spawn>;
export interface Pids { pid: number; ppid: number }

const started = new Set<number>();

export function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/** Resolves true when every pid is gone within `ms`, false otherwise. */
export async function gone(pids: number[], ms = 8000): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (pids.every((pid) => !alive(pid))) return true;
    await sleep(100);
  }
  return pids.every((pid) => !alive(pid));
}

export async function waitFor<T>(what: string, read: () => T | undefined | Promise<T | undefined>, ms = 15_000): Promise<T> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const value = await read();
    if (value !== undefined) return value;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

export interface Fixture {
  root: string;
  home: string;
  pluginsDir: string;
  pluginDir: string;
  pluginName: string;
  pidsFile: string;
}

/** A plugin whose server records `{ pid, ppid }` in pids.json, then answers /health. */
export function createFixture(label: string, pluginsDirName = 'plugins', autostart = true): Fixture {
  const root = mkdtempSync(join(tmpdir(), `arra-orphans-${label}-`));
  const home = join(root, 'home');
  const pluginsDir = pluginsDirName === 'plugins' ? join(root, 'plugins') : join(home, ...pluginsDirName.split('/'));
  const pluginName = `orphan-fixture-${label}`;
  const pluginDir = join(pluginsDir, pluginName);
  mkdirSync(pluginDir, { recursive: true });
  writeFileSync(join(pluginDir, 'plugin.json'), JSON.stringify({
    name: pluginName, version: '1.0.0', entry: './index.ts',
    server: { command: 'bun', args: ['server.ts'], healthPath: '/health', autostart },
  }));
  writeFileSync(join(pluginDir, 'index.ts'), 'export function noop() { return { ok: true }; }\n');
  writeFileSync(join(pluginDir, 'server.ts'), `import { appendFileSync } from 'node:fs';
appendFileSync('pids.jsonl', JSON.stringify({ pid: process.pid, ppid: process.ppid }) + '\\n');
Bun.serve({ hostname: '127.0.0.1', port: Number(process.env.ARRA_PLUGIN_PORT), fetch: () => Response.json({ ok: true }) });
`);
  return { root, home, pluginsDir, pluginDir, pluginName, pidsFile: join(pluginDir, 'pids.jsonl') };
}

/** Every `{ pid, ppid }` the fixture server has recorded, oldest first. */
export function recorded(fx: Fixture): Pids[] {
  if (!existsSync(fx.pidsFile)) return [];
  return readFileSync(fx.pidsFile, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Pids);
}

export async function firstRecorded(fx: Fixture): Promise<Pids> {
  return waitFor('the fixture server to record its pid', () => recorded(fx)[0]);
}

export function track(proc: Spawned): Spawned {
  started.add(proc.pid);
  return proc;
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => (address && typeof address !== 'string' ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

/** `bun tests/plugins/server-orphans/parent.ts <pluginsDir> <mode>`; resolves once it printed READY. */
export async function spawnParent(fx: Fixture, mode: 'stop' | 'exit' | 'hang'): Promise<Spawned> {
  const proc = track(Bun.spawn(['bun', join(REPO_ROOT, 'tests/plugins/server-orphans/parent.ts'), fx.pluginsDir, mode], {
    cwd: REPO_ROOT, env: { ...process.env, ARRA_PLUGIN_SERVERS: 'on' }, stdout: 'pipe', stderr: 'pipe',
  }));
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let seen = '';
  const deadline = Date.now() + 20_000;
  while (!seen.includes('READY')) {
    if (Date.now() > deadline) throw new Error(`parent never printed READY: ${seen}`);
    const { done, value } = await reader.read();
    if (done) throw new Error(`parent ended before READY: ${seen} ${await new Response(proc.stderr).text()}`);
    seen += decoder.decode(value);
  }
  reader.releaseLock();
  return proc;
}

/** The real server: `bun src/server.ts` with HOME = the fixture's home, so the plugin is found where a user's plugins live. */
export async function spawnArra(fx: Fixture): Promise<{ proc: Spawned; baseUrl: string }> {
  const dataDir = join(fx.root, 'data');
  const repoRoot = join(fx.root, 'repo');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(repoRoot, { recursive: true });
  const port = await freePort();
  const proc = track(Bun.spawn(['bun', 'src/server.ts'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env, HOME: fx.home, ORACLE_PORT: String(port), ORACLE_DATA_DIR: dataDir, ORACLE_DB_PATH: join(dataDir, 'oracle.db'),
      ORACLE_REPO_ROOT: repoRoot, ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_HEALTH_TIMEOUT: '50', ARRA_SHUTDOWN_MIN_DRAIN_MS: '300',
      ARRA_PLUGIN_SERVERS: 'on',
    },
    stdout: 'ignore', stderr: 'ignore',
  }));
  const baseUrl = `http://127.0.0.1:${port}`;
  await waitFor('arra to answer /api/health', async () => {
    if (proc.exitCode !== null) throw new Error('arra exited before it was healthy');
    try { return (await fetch(`${baseUrl}/api/health`)).ok ? true : undefined; } catch { return undefined; }
  }, 30_000);
  return { proc, baseUrl };
}

/** End, by pid, everything this file started and everything the fixture recorded; then drop the fixture. */
export function cleanup(fx: Fixture | undefined, extra: number[] = []): void {
  const pids = new Set<number>([...started, ...extra]);
  for (const row of fx ? recorded(fx) : []) { pids.add(row.pid); if (row.ppid > 1) pids.add(row.ppid); }
  for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
  started.clear();
  if (fx) rmSync(fx.root, { recursive: true, force: true });
}
