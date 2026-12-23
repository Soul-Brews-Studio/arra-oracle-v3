import { Elysia } from 'elysia';
import type { UnifiedServerManifest } from './unified-manifest.ts';
import { pluginServersEnabled, serverCommand } from './server-guard.ts';
import { health, waitForHealth, type HealthResult } from './server-health.ts';
import { notFoundResponse } from '../middleware/not-found.ts';
import { retryableRequestBody } from '../middleware/retry.ts';
import { badUpstreamPath, pluginProcessEnv, upstreamHeaders, upstreamUrl } from './upstream.ts';
import { PrivateSpaceSharedVectorRefused, requestNamesPrivateSpace } from '@/vector/shared-vector-guard.ts';
import { inNoSpace } from '../middleware/server-work.ts';

export { sweepLeftoverPluginServers } from './server-sweep.ts';

type Spawned = ReturnType<typeof Bun.spawn>;

export interface UnifiedPluginServer extends UnifiedServerManifest {
  plugin: string;
  dir: string;
  routePrefix: string;
  /** An embedder or vector plugin (servesVectorSide): no private space reaches its server route. */
  vectorSide?: boolean;
}

interface RunningServer {
  config: UnifiedPluginServer;
  process: Spawned;
  baseUrl: string;
  port: number;
  startedAt: string;
  guarded: boolean;
}

interface ServerFailure {
  ok: false;
  status: number;
  error: string;
  plugin: string;
}

interface ServerSuccess {
  ok: true;
  running: RunningServer;
  health: HealthResult;
}

export interface UnifiedServerRuntime {
  started: number;
  stop: () => Promise<void>;
}

const running = new Map<string, RunningServer>();
const starting = new Map<string, Promise<ServerSuccess | ServerFailure>>(); // one spawn per plugin, however many requests arrive at once
let locked = false; // set when this process is shutting down: nothing starts a server any more

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const shouldAutostart = (server: UnifiedPluginServer) => server.autostart !== false;

const sameConfig = (a: UnifiedPluginServer, b: UnifiedPluginServer) =>
  JSON.stringify([a.dir, a.command, a.args, a.env, a.healthPath]) === JSON.stringify([b.dir, b.command, b.args, b.env, b.healthPath]);

function failure(plugin: string, status: number, error: string): ServerFailure {
  return { ok: false, plugin, status, error };
}

function serverMap(servers: UnifiedPluginServer[]) {
  return new Map(servers.map((server) => [server.plugin, server]));
}

function childEnv(server: UnifiedPluginServer, port: number) {
  return {
    ...pluginProcessEnv(server.plugin),
    ...(server.env ?? {}),
    ARRA_PLUGIN_NAME: server.plugin,
    ARRA_PLUGIN_PORT: String(port),
    ARRA_PARENT_PID: String(process.pid), // plugins that start their own workers can watch this pid too
    PORT: String(port),
  };
}

async function allocatePort(): Promise<number> {
  const reservation = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response('reserved'),
  });
  const { port } = reservation;
  await reservation.stop(true);
  if (!port) throw new Error('failed to allocate plugin server port');
  return port;
}

async function spawnServer(config: UnifiedPluginServer): Promise<RunningServer> {
  const port = await allocatePort();
  const { cmd, env, guarded } = serverCommand(config);
  const process = Bun.spawn(cmd, {
    cwd: config.dir,
    env: { ...childEnv(config, port), ...env },
    stdin: guarded ? 'pipe' : 'ignore', // the guard ends the plugin when this pipe closes, which the kernel does when we die (server-guard.ts)
    stdout: 'ignore',
    stderr: 'ignore',
  });
  const r: RunningServer = {
    config,
    process,
    port,
    guarded,
    baseUrl: `http://127.0.0.1:${port}`,
    startedAt: new Date().toISOString(),
  };
  process.exited.finally(() => {
    if (running.get(config.plugin)?.process === process) running.delete(config.plugin);
  });
  return r;
}

async function startServer(config: UnifiedPluginServer): Promise<ServerSuccess | ServerFailure> {
  try {
    const r = await spawnServer(config);
    running.set(config.plugin, r);
    const result = await waitForHealth(r);
    if (result.healthy) return { ok: true, running: r, health: result };
    r.process.kill();
    if (running.get(config.plugin) === r) running.delete(config.plugin);
    return failure(config.plugin, 502, result.error ?? 'plugin server health check failed');
  } catch (error) {
    return failure(config.plugin, 500, error instanceof Error ? error.message : String(error));
  }
}

async function ensureServer(config: UnifiedPluginServer): Promise<ServerSuccess | ServerFailure> {
  if (!pluginServersEnabled()) return failure(config.plugin, 503, 'plugin servers are switched off (ARRA_PLUGIN_SERVERS=off)');
  if (locked) return failure(config.plugin, 503, 'server is shutting down');
  const existing = running.get(config.plugin);
  if (existing && sameConfig(existing.config, config)) return { ok: true, running: existing, health: await health(existing) };
  if (existing) await stopServer(config.plugin); // a late request of a replaced runtime started it with the old manifest: do not reuse that
  // Two requests at once used to spawn two processes and keep only the second in `running`: the first was never stopped (#3155).
  const pending = starting.get(config.plugin);
  if (pending) return pending;
  const start = inNoSpace(() => startServer(config)).finally(() => { starting.delete(config.plugin); });
  starting.set(config.plugin, start);
  return start;
}

async function stopServer(plugin: string): Promise<void> {
  await starting.get(plugin)?.catch(() => undefined); // a spawn in flight finishes first, so it is in `running` and gets stopped
  const r = running.get(plugin);
  if (!r) return;
  running.delete(plugin);
  try {
    r.process.kill();
    // the guard gives the plugin 2 s to leave on SIGTERM before it kills the group (server-guard.ts)
    await Promise.race([r.process.exited.catch(() => undefined), sleep(r.guarded ? 2500 : 500)]);
  } catch {
    // best effort shutdown
  }
}

/** Last resort: when this process exits without having stopped its servers (a test that forgot, process.exit), stop them now. */
process.on('exit', () => {
  for (const r of running.values()) {
    try { r.process.kill(); } catch { /* already gone */ }
  }
});

/** The process is going down: nothing starts a server any more (a request still in flight must not start one behind the shutdown),
 *  and every server still running goes, whether or not the current plugin set lists it (a reload may have dropped its plugin). */
export function closePluginServers(): Promise<void> {
  locked = true;
  return stopUnifiedPluginServers();
}

function sendFailure(set: { status?: number | string }, result: ServerFailure) {
  set.status = result.status;
  return { ok: false, plugin: result.plugin, error: result.error };
}

export async function startUnifiedPluginServers(
  servers: UnifiedPluginServer[],
  warn: (message: string) => void = console.warn,
): Promise<UnifiedServerRuntime> {
  let started = 0;
  if (!pluginServersEnabled()) return { started, stop: () => stopUnifiedPluginServers(servers) };
  for (const server of servers.filter(shouldAutostart)) {
    const result = await ensureServer(server);
    if (result.ok) started += 1;
    else warn(`[unified-plugin] server ${server.plugin} skipped: ${result.error}`);
  }
  return { started, stop: () => stopUnifiedPluginServers(servers) };
}

export async function stopUnifiedPluginServers(servers?: UnifiedPluginServer[]): Promise<void> {
  const names = servers?.map((server) => server.plugin) ?? [...new Set([...running.keys(), ...starting.keys()])];
  await Promise.all(names.map((name) => stopServer(name)));
}

export function unifiedPluginServerRoutes(servers: UnifiedPluginServer[], isOn: (plugin: string) => boolean = () => true) {
  const configs = serverMap(servers);
  return new Elysia({ name: 'unified:plugin-server-routes' })
    .get('/api/plugins/:name/server/health', async ({ params, set }) => {
      const config = configs.get(params.name);
      if (!config) return sendFailure(set, failure(params.name, 404, 'plugin server not found'));
      const result = await ensureServer(config);
      if (!result.ok) return sendFailure(set, result);
      if (!result.health.healthy) set.status = 502;
      return {
        ok: result.health.healthy,
        plugin: result.running.config.plugin,
        healthy: result.health.healthy,
        status: result.health.status,
        healthPath: result.health.healthPath,
        routePrefix: result.running.config.routePrefix,
        startedAt: result.running.startedAt,
      };
    })
    .all('/api/plugins/:name/server/*', async ({ params, request, set }) => {
      const p = params as { name: string; '*': string };
      const config = configs.get(p.name);
      if (!config) return sendFailure(set, failure(p.name, 404, 'plugin server not found'));
      if (config.vectorSide && requestNamesPrivateSpace(request)) { // before the spawn: nothing is started, nothing is sent (#3436)
        const refused = new PrivateSpaceSharedVectorRefused('plugin server');
        set.status = refused.status;
        return { ok: false, plugin: p.name, error: refused.message, code: refused.code };
      }
      const body = await retryableRequestBody(request); // read here, not streamed through: until it is all in, the plugin can still be switched off
      if (!isOn(config.plugin)) return Response.json(notFoundResponse(request), { status: 404 });
      const result = await ensureServer(config);
      if (!result.ok) return sendFailure(set, result);

      const source = new URL(request.url);
      const target = upstreamUrl(result.running.baseUrl, source.pathname.split('/').slice(5).join('/'), source.search); // after /api/plugins/<name>/server/, as it was sent
      if (!target) return badUpstreamPath();
      const headers = upstreamHeaders(request, config.plugin);
      headers.set('x-arra-plugin-name', result.running.config.plugin);
      try {
        return await fetch(target, {
          method: request.method,
          headers,
          body,
          redirect: 'manual',
        });
      } catch (error) {
        return Response.json(
          { ok: false, error: error instanceof Error ? error.message : String(error) },
          { status: 502 },
        );
      }
    });
}
