#!/usr/bin/env bun
// What each global middleware costs per request, two ways, in process (no port, no network):
//   1. A/B: the same cheap request through the app with every middleware on, then with one switched off
//      (ORACLE_DISABLE_MIDDLEWARE), then with every optional one off. The difference is that layer's cost.
//   2. Elysia's own trace ({ as: 'global' }): the time of every lifecycle hook, by function name.
// Usage: bun scripts/bench-middleware.ts [--path /api] [--n 3000] [--json out.json]
import { MIDDLEWARE } from '../src/middleware/switches.ts';
import type { UnifiedRuntime } from '../src/plugins/unified-loader.ts';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const PATH = opt('--path') ?? '/api', N = Number(opt('--n') ?? 3000);
const optional = MIDDLEWARE.filter((m) => !m.required && m.layer === 'app').map((m) => m.name);

const runtime = (): UnifiedRuntime => ({
  pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {},
});
const { createApp } = await import('../src/server.ts');
const request = () => new Request(`http://localhost${PATH}`, { headers: { accept: 'application/json', 'accept-encoding': 'gzip, br' } });

async function measure(disabled: string[]): Promise<{ p50: number; p95: number; status: number }> {
  process.env.ORACLE_DISABLE_MIDDLEWARE = disabled.join(',');
  const app = createApp({ unifiedPlugins: runtime() });
  let status = 0;
  for (let i = 0; i < 200; i++) status = (await app.handle(request())).status; // compile + warm
  const us: number[] = [];
  for (let i = 0; i < N; i++) { const t = Bun.nanoseconds(); await (await app.handle(request())).arrayBuffer(); us.push((Bun.nanoseconds() - t) / 1000); }
  us.sort((a, b) => a - b);
  return { p50: us[Math.floor(N / 2)], p95: us[Math.floor(N * 0.95)], status };
}

const r = (x: number) => Math.round(x * 10) / 10;
const base = await measure([]);
const none = await measure(optional);
console.log(`GET ${PATH} x${N}: all on p50 ${r(base.p50)} us (status ${base.status}); every optional one off p50 ${r(none.p50)} us`);
const rows: Array<{ name: string; p50: number; saved: number }> = [];
for (const name of optional) {
  const m = await measure([name]);
  rows.push({ name, p50: r(m.p50), saved: r(base.p50 - m.p50) });
  console.error(`  off ${name.padEnd(20)} p50 ${r(m.p50)} us  saves ${r(base.p50 - m.p50)} us`);
}

// 2 ── Elysia trace: each hook's time, by name, averaged over the same requests
process.env.ORACLE_DISABLE_MIDDLEWARE = '';
const traced = createApp({ unifiedPlugins: runtime() }) as any;
const hooks = new Map<string, number[]>();
traced.trace({ as: 'global' }, (ev: Record<string, any>) => {
  for (const phase of ['onRequest', 'onParse', 'onTransform', 'onBeforeHandle', 'onHandle', 'onAfterHandle', 'onMapResponse', 'onAfterResponse']) {
    ev[phase]?.(({ onEvent, onStop }: any) => {
      onStop(({ elapsed }: any) => (hooks.get(`${phase} (total)`) ?? hooks.set(`${phase} (total)`, []).get(`${phase} (total)`)!).push(elapsed));
      onEvent?.(({ name, onStop: stop }: any) => stop(({ elapsed }: any) => {
        const key = `${phase} > ${name || 'anonymous'}`;
        (hooks.get(key) ?? hooks.set(key, []).get(key)!).push(elapsed);
      }));
    });
  }
});
for (let i = 0; i < 1000; i++) await (await traced.handle(request())).arrayBuffer();
const hookRows = [...hooks].map(([name, ms]) => ({ name, avgUs: r((ms.reduce((a, b) => a + b, 0) / ms.length) * 1000), n: ms.length }))
  .sort((a, b) => b.avgUs - a.avgUs);

console.log('\n| switched off | p50 us | saves us |\n|---|---:|---:|');
for (const x of rows.sort((a, b) => b.saved - a.saved)) console.log(`| ${x.name} | ${x.p50} | ${x.saved} |`);
console.log(`| (none: all on) | ${r(base.p50)} | 0 |\n| (every optional one) | ${r(none.p50)} | ${r(base.p50 - none.p50)} |`);
console.log('\n| hook (Elysia trace) | avg us | calls |\n|---|---:|---:|');
for (const h of hookRows.slice(0, 30)) console.log(`| ${h.name} | ${h.avgUs} | ${h.n} |`);
if (opt('--json')) await Bun.write(opt('--json')!, JSON.stringify({ at: new Date().toISOString(), path: PATH, n: N, base, none, rows, hooks: hookRows }, null, 2));
process.exit(0);
