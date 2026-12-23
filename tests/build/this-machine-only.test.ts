// Every test file runs with tests/preload-this-machine-only.ts: it asks no other machine, not the live port, and not the tailscale program.
import { afterEach, expect, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { discoverHubs, probeHub } from '@/arra/discover.ts';
import { isTailscale, notOurs, refusals } from '../preload-this-machine-only.ts';

const ROOT = resolve(import.meta.dir, '../..');
const seen = () => refusals.splice(0); // what this file provokes on purpose does not end it red
afterEach(() => { expect(seen()).toEqual([]); });

test('a fetch to another machine or to the live port is refused and remembered', async () => {
  for (const url of ['http://box.tailnet-name.ts.net:47778/x', 'http://100.64.0.7/', 'http://localhost:47778/api/health', 'http://127.0.0.1:47778/', 'http://[::1]:47778/']) {
    expect(notOurs(url)).toContain(url.includes(':47778') ? 'the live port' : 'another machine');
    await expect(fetch(url)).rejects.toThrow('refused in a test');
  }
  expect(seen()).toHaveLength(5);
});

test('the tailscale program is refused, by name or by path', () => {
  for (const bin of ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale']) {
    expect(isTailscale([bin])).toBe(true);
    expect(() => Bun.spawnSync([bin, 'status'])).toThrow('refused in a test');
    expect(() => Bun.spawn([bin, 'status'])).toThrow('refused in a test');
  }
  expect(seen()).toHaveLength(4);
});

test("a test's own server and other programs are let through", async () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response('own') });
  try { expect(await (await fetch(`http://127.0.0.1:${server.port}`)).text()).toBe('own'); } finally { server.stop(true); }
  expect(Bun.spawnSync(['true']).exitCode).toBe(0);
});

test('discover: under test nobody is listed or asked, also not a host given by name', async () => {
  expect(await discoverHubs()).toMatchObject({ probed: 0, hubs: [] });
  expect(await discoverHubs({ hosts: 'box.tailnet-name.ts.net' })).toMatchObject({ probed: 1, hubs: [] });
  expect(await probeHub('localhost:47778')).toBeNull();
});

test('discover: a network given from outside is asked, and who names no hub is left out', async () => {
  const asked: string[] = [];
  const net = { hosts: () => ['zz-hub', 'zz-none'], ask: async (url: string) => { asked.push(url); return Response.json(url.includes('zz-hub') ? { hub: 'zz', nodes: 2 } : {}); } };
  expect(await discoverHubs({ port: 5 }, net)).toEqual({ port: 5, probed: 2, hubs: [{ hub: 'zz', url: 'http://zz-hub:5', nodes: 2, sha: null }] });
  expect(asked).toEqual(['http://zz-hub:5/api/v1/federation/hub', 'http://zz-none:5/api/v1/federation/hub']);
});

test('each folder that has its own bunfig starts its tests the same way', async () => {
  const listed = Bun.spawnSync(['git', 'ls-files', '-co', '--exclude-standard', 'bunfig.toml', '*/bunfig.toml'], { cwd: ROOT, env: { ...process.env } }).stdout.toString().trim().split('\n');
  expect(listed).toEqual(expect.arrayContaining(['bunfig.toml', 'cli/bunfig.toml', 'frontend/bunfig.toml', 'tests/bunfig.toml', 'tools/maw-plugin/bunfig.toml', 'workers/mcp/bunfig.toml']));
  for (const file of listed) {
    const { test: config } = Bun.TOML.parse(await Bun.file(join(ROOT, file)).text()) as { test: { preload: string[] } };
    expect([file, config.preload.map((path) => resolve(ROOT, file, '..', path))]).toEqual([file, expect.arrayContaining([join(ROOT, 'tests/preload-this-machine-only.ts')])]);
  }
});
