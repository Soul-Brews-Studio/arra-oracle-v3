/** The hub plugin announces, core writes (#3140 B1, B2): through the real loader, with plugins named `hub` and `evil`. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { startCoreListeners, type CoreListeners } from '@/plugins/core-listeners.ts';
import { doorListeners } from '@/arra/door-listeners.ts';
import { doorLog, resetDoorLog } from '@/arra/door-log.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let vaultDir = '';
let outside = '';
let listeners: CoreListeners;
beforeAll(async () => {
  env = await openSdkTestDb();
  vaultDir = path.join(env.root, 'vault');
  outside = path.join(env.root, 'elsewhere');
  for (const dir of [vaultDir, outside]) fs.mkdirSync(path.join(dir, 'ψ/memory/shared'), { recursive: true });
  fs.writeFileSync(path.join(vaultDir, 'ψ/memory/shared/kiln.md'), '---\ntitle: Kiln schedule\nshared_by: node-b\n---\nBisque at 1000C, glaze at 1240C.\n');
  fs.writeFileSync(path.join(outside, 'ψ/memory/shared/secret.md'), '---\ntitle: Not a vault\n---\nNever indexed.\n');
  const { writeConfig } = await import('@/arra/state.ts');
  writeConfig({ version: 1, name: 'hub-box', createdAt: new Date().toISOString(), vaults: [{ name: 'org', path: vaultDir }], hub: { name: 'org', vault: 'org' } });
  listeners = startCoreListeners(doorListeners);
});
afterAll(async () => { await listeners.stop(); env.close(); });

const docs = (prefix: string) => env.dbMod.sqlite.prepare('SELECT id, origin FROM oracle_documents WHERE id LIKE ?').all(`${prefix}%`) as Array<{ id: string; origin: string }>;
const searchable = (word: string) => (env.dbMod.sqlite.prepare('SELECT id FROM oracle_fts WHERE oracle_fts MATCH ?').all(word) as Array<{ id: string }>).map((r) => r.id);

/** A plugin that emits what the test hands it from init (an event emitted while the runtime starts reaches core's listeners). */
async function run(name: string, emits: Array<[string, unknown]>) {
  const dir = path.join(env.root, `plugins-${name}-${Math.random().toString(16).slice(2)}`);
  (globalThis as { __doorEmit?: unknown }).__doorEmit = emits;
  pluginDir(dir, name, { sdk: '^0.2.0', host: { needs: ['events'] }, lifecycle: { init: 'init' } },
    `export async function init(ctx) { for (const [topic, payload] of globalThis.__doorEmit) await ctx.host.events.emit(topic, payload); return { ok: true }; }\n`);
  const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
  await runtime.init();
  await listeners.flush();
  await runtime.stop();
}

describe('hub:vault-changed', () => {
  test('the hub plugin announcing a change makes the note searchable with no `arra sync`', async () => {
    expect(docs('hub:org:')).toEqual([]);
    await run('hub', [['hub:vault-changed', { vault: 'org', path: vaultDir, sha: 'abc', rel: 'ψ/memory/shared/kiln.md', by: 'node-b' }]]);
    expect(docs('hub:org:')).toEqual([{ id: 'hub:org:ψ/memory/shared/kiln.md', origin: 'hub:org' }]);
    expect(searchable('bisque')).toEqual(['hub:org:ψ/memory/shared/kiln.md']);
  });

  test('a burst of shares is one sync', async () => {
    fs.writeFileSync(path.join(vaultDir, 'ψ/memory/shared/two.md'), '---\ntitle: Second\n---\nPorcelain cone ten.\n');
    const sqlite = env.dbMod.sqlite as unknown as { transaction: (fn: () => void) => () => void };
    const real = sqlite.transaction.bind(sqlite);
    let syncs = 0;
    sqlite.transaction = (fn) => { syncs += 1; return real(fn); }; // indexVaultFiles opens one transaction per sync
    try {
      const payload = { vault: 'org', path: vaultDir, sha: 's', rel: 'x', by: 'b' };
      await run('hub', Array.from({ length: 5 }, () => ['hub:vault-changed', payload] as [string, unknown]));
    } finally { sqlite.transaction = real as never; }
    expect(syncs).toBe(1);
    expect(searchable('porcelain')).toEqual(['hub:org:ψ/memory/shared/two.md']);
  });

  test('another plugin cannot trigger it (its topic is its own: evil:hub:vault-changed)', async () => {
    fs.writeFileSync(path.join(vaultDir, 'ψ/memory/shared/three.md'), '---\ntitle: Third\n---\nStoneware wedging.\n');
    await run('evil', [['hub:vault-changed', { vault: 'org' }]]);
    expect(searchable('stoneware')).toEqual([]);
    await run('hub', [['hub:vault-changed', { vault: 'org' }]]);
    expect(searchable('stoneware')).toEqual(['hub:org:ψ/memory/shared/three.md']);
  });

  test('only a vault this hub is configured with is synced, and at core\'s own path, never the payload\'s', async () => {
    await run('hub', [
      ['hub:vault-changed', { vault: 'not-configured', path: outside }],
      ['hub:vault-changed', { vault: 'org', path: outside }], // right name, someone else's directory
      ['hub:vault-changed', { vault: 7 }], ['hub:vault-changed', 'text'], ['hub:vault-changed', null],
    ]);
    expect(searchable('indexed')).toEqual([]);
    expect(docs('hub:not-configured')).toEqual([]);
    expect(docs('hub:org:').map((d) => d.id)).not.toContain('hub:org:ψ/memory/shared/secret.md');
  });
});

describe('hub:knock', () => {
  test('refusals reach the Topology counters: strangers, outside, and refused per node', async () => {
    resetDoorLog();
    await run('hub', [
      ['hub:knock', { kind: 'stranger', nodeId: null, at: 'now' }], ['hub:knock', { kind: 'stranger' }],
      ['hub:knock', { kind: 'outside' }],
      ['hub:knock', { kind: 'refused', nodeId: 'node-7', at: 'now' }], ['hub:knock', { kind: 'refused', nodeId: 'node-7' }],
    ]);
    const log = doorLog();
    expect([log.strangers.count, log.outside.count, log.refused['node-7']?.count]).toEqual([2, 1, 2]);
  });

  test('a malformed knock, a refusal with no node, and a knock from another plugin count for nothing', async () => {
    resetDoorLog();
    await run('hub', [['hub:knock', { kind: 'refused' }], ['hub:knock', { kind: 'banana' }], ['hub:knock', 'stranger'], ['hub:knock', undefined]]);
    await run('evil', [['hub:knock', { kind: 'stranger' }], ['knock', { kind: 'outside' }]]);
    const log = doorLog();
    expect([log.strangers.count, log.outside.count, Object.keys(log.refused)]).toEqual([0, 0, []]);
  });
});
