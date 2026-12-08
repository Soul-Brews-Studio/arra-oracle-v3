import { expect, test } from 'bun:test';
import { createEmbedderHealth } from '@/vector/embedder-health.ts';
import type { RegisteredEmbedder } from '@/vector/embedder-registry.ts';

const gpu: RegisteredEmbedder = { name: 'gpu', endpoint: 'http://127.0.0.1:1', enabled: true };

/** A probe whose answers the test controls, and a clock it moves. */
function rig(entries: RegisteredEmbedder[], answers: boolean[]) {
  let at = 1_000_000;
  const probed: string[] = [];
  const health = createEmbedderHealth({
    list: () => entries,
    ttlMs: 30_000,
    now: () => at,
    probe: async (entry) => { probed.push(entry.name); return answers.shift() ?? false; },
  });
  return { health, probed, advance: (ms: number) => { at += ms; } };
}
const settle = () => Bun.sleep(0);

test('a service nobody probed yet reads unknown with no time, then up with the probe time', async () => {
  const { health } = rig([gpu], [true]);
  expect(health.read()).toEqual([{ name: 'gpu', enabled: true, status: 'unknown' }]);
  await settle();
  expect(health.read()).toEqual([{ name: 'gpu', enabled: true, status: 'up', checkedAt: new Date(1_000_000).toISOString() }]);
});

test('inside the TTL the cached answer is served and nothing is probed again; after it the old answer is served while one probe runs', async () => {
  const { health, probed, advance } = rig([gpu], [true, false]);
  health.read();
  await settle();
  advance(29_000);
  health.read();
  health.read();
  expect(probed).toEqual(['gpu']);
  advance(2_000);
  expect(health.read()[0].status).toBe('up');
  expect(probed).toEqual(['gpu', 'gpu']);
  await settle();
  expect(health.read()[0]).toMatchObject({ status: 'down', checkedAt: new Date(1_031_000).toISOString() });
});

test('a probe that throws reads down, a disabled service is never probed, and the plugin name is kept', async () => {
  const plugin: RegisteredEmbedder = { name: 'embed:ane', endpoint: 'http://127.0.0.1:2', plugin: 'ane', enabled: true };
  const off: RegisteredEmbedder = { name: 'off', endpoint: 'http://127.0.0.1:3', enabled: false };
  const probed: string[] = [];
  const health = createEmbedderHealth({ list: () => [plugin, off], probe: async (entry) => { probed.push(entry.name); throw new Error('boom'); } });
  health.read();
  await settle();
  const rows = health.read();
  expect(rows.find((row) => row.name === 'embed:ane')).toMatchObject({ plugin: 'ane', enabled: true, status: 'down' });
  expect(rows.find((row) => row.name === 'off')).toEqual({ name: 'off', enabled: false, status: 'unknown' });
  expect(probed).toEqual(['embed:ane']);
});

test('a changed endpoint drops the old answer, and an unregistered service leaves no entry behind', async () => {
  let entries = [gpu];
  const health = createEmbedderHealth({ list: () => entries, probe: async () => true });
  health.read();
  await settle();
  expect(health.read()[0].status).toBe('up');
  entries = [{ ...gpu, endpoint: 'http://127.0.0.1:9' }];
  expect(health.read()[0].status).toBe('unknown');
  entries = [];
  expect(health.read()).toEqual([]);
});

test('a registry that cannot be read is an empty list, not a failed health call', () => {
  const health = createEmbedderHealth({ list: () => { throw new Error('config unreadable'); } });
  expect(health.read()).toEqual([]);
});
