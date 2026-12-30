// A plugin serving a private space calls this server back: a call that names no space, or another one, is never sent.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { servingOwnSpace } from '@/plugins/own-space-fetch.ts';
import { invoke } from '@/plugins/unified-invoke.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import fs from 'node:fs';
import path from 'node:path';

const saved = { priv: process.env.ORACLE_PRIVATE_SPACES, port: process.env.ORACLE_PORT, fetch: globalThis.fetch };
const sent: string[] = [];
beforeAll(() => {
  Object.assign(process.env, { ORACLE_PRIVATE_SPACES: 'relic', ORACLE_PORT: '45991' });
  globalThis.fetch = (async (input: unknown) => { sent.push(input instanceof Request ? input.url : String(input)); return new Response('ok'); }) as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = saved.fetch;
  for (const [name, value] of [['ORACLE_PRIVATE_SPACES', saved.priv], ['ORACLE_PORT', saved.port]] as const) if (value === undefined) delete process.env[name]; else process.env[name] = value;
});
const BASE = 'http://127.0.0.1:45991/api/traces';
const from = (space: string | undefined, url: string | Request, init?: RequestInit) => runWithTenant(space, () => servingOwnSpace('dig', async () => { await Bun.sleep(1); return fetch(url, init); }));

test('no space named, or another: refused before it is sent', async () => {
  for (const headers of [undefined, { 'x-oracle-tenant': 'default' }, { 'X-Oracle-Tenant': 'cedar' }]) {
    await expect(from('relic', BASE, { method: 'POST', headers })).rejects.toThrow('without naming the space');
    await expect(from('relic', new Request('http://localhost:45991/api/traces', { headers }))).rejects.toThrow('without naming the space');
  }
  expect(sent).toEqual([]);
});

test('its own space, another service, and a plugin serving any other space pass', async () => {
  await from('relic', BASE, { headers: { 'x-oracle-tenant': 'Relic' } });
  await from('relic', 'http://127.0.0.1:11434/api/embed');
  await from('cedar', BASE);
  await from(undefined, BASE);
  await fetch(BASE);
  expect(sent).toHaveLength(5);
});

test('a loaded plugin\'s handler is held to it, a caught refusal stores nothing', async () => {
  const dir = tempDir('own-space-plugin-');
  const entryPath = path.join(dir, 'index.ts');
  fs.writeFileSync(entryPath, `export async function dig() { const r = await fetch('${BASE}', { method: 'POST', body: '{}' }); return { ok: r.ok }; }`);
  const plugin = { dir, entryPath, manifest: { name: 'dig', version: '1.0.0' } } as never;
  sent.length = 0;
  const run = (space?: string) => runWithTenant(space, () => invoke(plugin, 'dig', { source: 'mcp', plugin: 'dig' }, 5000)) as Promise<{ ok: boolean; error?: string }>;
  expect((await run('relic')).ok).toBe(false);
  expect(sent).toEqual([]);
  expect((await run()).ok).toBe(true);
  expect(sent).toEqual([BASE]);
});

test('this server under its other names is this server', async () => {
  sent.length = 0;
  for (const host of ['0.0.0.0', 'localhost.', '[::]', '[::1]', '[::ffff:127.0.0.1]', '[::ffff:0.0.0.0]', 'box.localhost']) {
    await expect(from('relic', `http://${host}:45991/api/traces`)).rejects.toThrow('without naming the space');
  }
  await from('relic', 'http://[::ffff:10.0.0.1]:45991/x');
  expect(sent).toHaveLength(1);
});

test('a plugin that kept fetch in a constant when it was loaded keeps the guarded one', () => {
  const code = `import { invoke } from '@/plugins/unified-invoke.ts'; import { servingOwnSpace } from '@/plugins/own-space-fetch.ts'; import { runWithTenant } from '@/middleware/tenant.ts';
    const kept = globalThis.fetch; void invoke;
    await runWithTenant('relic', () => servingOwnSpace('dig', () => kept('${BASE}'))).then(() => console.log('sent'), (e) => console.log(e.message));`;
  const child = Bun.spawnSync([process.execPath, '-e', code], { cwd: path.resolve(import.meta.dir, '../../..'), env: { ...process.env, ORACLE_PRIVATE_SPACES: 'relic', ORACLE_PORT: '45991', ORACLE_DB_PATH: path.join(tempDir('own-space-kept-'), 'oracle.db') } });
  expect(child.stdout.toString()).toContain('without naming the space');
});
