// The Studio app shell and its assets must not leak "active connections". The SPA middleware answers them in its
// onRequest hook, so they never reach onAfterHandle or onError, where metrics ends a request. With metrics before
// spa in the chain, every page load added its HTML and every asset to the in-flight count for good: Summary read
// 240 "active connections" on an idle server (2026-12-08). Metrics now comes after spa: what the shell serves is
// neither begun nor ended, and API requests are counted as before.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dist = mkdtempSync(join(tmpdir(), 'spa-metrics-'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
mkdirSync(join(dist, 'assets'));
writeFileSync(join(dist, 'assets', 'app.js'), 'export {};');
const saved = process.env.ORACLE_FRONTEND_DIST;
process.env.ORACLE_FRONTEND_DIST = dist;
afterAll(() => {
  if (saved === undefined) delete process.env.ORACLE_FRONTEND_DIST; else process.env.ORACLE_FRONTEND_DIST = saved;
  rmSync(dist, { recursive: true, force: true });
});

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;

test('app shell and asset responses leave the in-flight count where it was; API requests still count', async () => {
  const { createApp } = await import('../../../src/server.ts');
  const { serverMetrics } = await import('../../../src/routes/metrics/metrics.ts');
  const app = createApp({ unifiedPlugins: runtime() }) as unknown as { handle(r: Request): Promise<Response> };
  const before = serverMetrics.snapshot();

  const html = await app.handle(new Request('http://local/settings', { headers: { accept: 'text/html' } }));
  const js = await app.handle(new Request('http://local/assets/app.js'));
  expect(html.headers.get('content-type')).toContain('text/html');
  expect(await js.text()).toBe('export {};');
  expect(serverMetrics.snapshot().activeConnections).toBe(before.activeConnections);

  await app.handle(new Request('http://local/api/health'));
  const after = serverMetrics.snapshot();
  expect(after.activeConnections).toBe(before.activeConnections);
  expect(after.requestCount).toBe(before.requestCount + 1);
});
