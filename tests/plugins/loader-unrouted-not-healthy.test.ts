import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// #2913: http and subprocess plugins are spawned but no request path talks to them,
// so the loader must not call them 'healthy'.
const base = mkdtempSync(join(tmpdir(), 'plugins-2913-'));
function write(name: string, manifest: object) {
  mkdirSync(join(base, name));
  writeFileSync(join(base, name, 'plugin.json'), JSON.stringify(manifest));
}
const server = Bun.serve({ port: 0, fetch: () => new Response('ok') });
write('sub', { name: 'sub', version: '1.0.0', type: 'subprocess', command: 'sleep', args: ['30'] });
write('web', { name: 'web', version: '1.0.0', type: 'http', port: server.port, routes: [{ prefix: '/web' }] });
process.env.ORACLE_PLUGIN_DIRS = base;
const { loadPlugins, UNROUTED_HTTP, UNBRIDGED_SUBPROCESS } = await import('../../src/plugins/loader');
const registry = await loadPlugins();

afterAll(() => {
  server.stop(true);
  const pid = registry.getByName('sub')?.pid;
  if (pid) try { process.kill(pid); } catch {}
});

test('spawned subprocess plugin is not reported healthy', () => {
  const p = registry.getByName('sub')!;
  expect(p.pid).toBeGreaterThan(0);
  expect(p.status).not.toBe('healthy');
  expect(p.error).toBe(UNBRIDGED_SUBPROCESS);
});

test('http plugin answering /health is not reported healthy while unrouted', () => {
  const p = registry.getByName('web')!;
  expect(p.status).not.toBe('healthy');
  expect(p.error).toBe(UNROUTED_HTTP);
});
