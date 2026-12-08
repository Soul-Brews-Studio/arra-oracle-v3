/** host.events: namespaced topics, contained listeners; core:plugin-loaded / core:plugin-destroyed (and the plugin:* pair) really fire. */
import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHostEvents, dropPluginSubscriptions, emitCoreEvent } from '@/plugins/sdk/events.ts';
import { pluginEventBus } from '@/plugins/event-bus.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '../_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-events-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
beforeEach(() => { dropPluginSubscriptions('a'); dropPluginSubscriptions('b'); });

describe('host.events namespacing', () => {
  test('emit puts the plugin name in front; another plugin hears it by the full name, the emitter by the bare one', async () => {
    const a = createHostEvents('a'); const b = createHostEvents('b');
    const heard: string[] = [];
    b.on('a:ready', (p) => { heard.push(`b:${JSON.stringify(p)}`); });
    a.on('ready', (p) => { heard.push(`a:${JSON.stringify(p)}`); });
    expect(await a.emit('ready', 1)).toBe(2);
    expect(heard).toEqual(['b:1', 'a:1']);
  });

  test('a plugin cannot emit core:* and cannot speak as another plugin', async () => {
    const a = createHostEvents('a'); const b = createHostEvents('b');
    expect(() => a.emit('core:plugin-loaded', {})).toThrow('cannot emit core:*');
    const heard: unknown[] = [];
    b.on('b:x', (p) => { heard.push(p); });
    expect(await a.emit('b:x', 1)).toBe(0); // goes out as a:b:x
    expect(heard).toEqual([]);
  });

  test('listeners run in order; one that throws does not stop the others; unsubscribe works', async () => {
    const a = createHostEvents('a');
    const order: number[] = [];
    const quiet = console.error; console.error = () => {};
    try {
      a.on('t', () => { order.push(1); });
      a.on('t', () => { order.push(2); throw new Error('boom'); });
      const off = a.on('t', () => { order.push(3); });
      expect(await a.emit('t')).toBe(3);
      off();
      expect(await a.emit('t')).toBe(2);
    } finally { console.error = quiet; }
    expect(order).toEqual([1, 2, 3, 1, 2]);
  });

  test('dropPluginSubscriptions removes what one plugin subscribed to and nothing else', async () => {
    const a = createHostEvents('a'); const b = createHostEvents('b');
    const heard: string[] = [];
    a.on('core:probe', () => { heard.push('a'); }); b.on('core:probe', () => { heard.push('b'); });
    dropPluginSubscriptions('a');
    await emitCoreEvent('core:probe', null);
    expect(heard).toEqual(['b']);
  });
});

describe('core lifecycle events', () => {
  test('init emits core:plugin-loaded and plugin:loaded; stop emits core:plugin-destroyed and plugin:destroyed and drops the plugin\'s listeners', async () => {
    pluginDir(tmp, 'lifecycle-events', {
      host: { needs: ['events'] }, lifecycle: { init: 'boot' },
    }, `export function boot(ctx) { ctx.host.events.on('core:plugin-loaded', (p) => { (globalThis.__seen ??= []).push(p.plugin); }); }\n`);
    const legacy: string[] = [];
    const offLoaded = pluginEventBus.on('plugin:loaded', (e) => { legacy.push(`loaded:${e.plugin}`); });
    const offDestroyed = pluginEventBus.on('plugin:destroyed', (e) => { legacy.push(`destroyed:${e.plugin}:${e.reason}`); });
    const core: string[] = [];
    const watcher = createHostEvents('watcher');
    watcher.on('core:plugin-destroyed', (p) => { core.push(JSON.stringify(p)); });
    try {
      const runtime = await loadUnifiedPlugins({ dirs: [tmp], warn: () => {} });
      await runtime.init();
      expect((globalThis as { __seen?: string[] }).__seen).toEqual(['lifecycle-events']); // it subscribed in init, and hears its own load
      expect(legacy).toEqual(['loaded:lifecycle-events']);
      await runtime.stop('reload');
      expect(legacy).toEqual(['loaded:lifecycle-events', 'destroyed:lifecycle-events:reload']);
      expect(core).toEqual([JSON.stringify({ plugin: 'lifecycle-events', reason: 'reload' })]);
      await emitCoreEvent('core:plugin-loaded', { plugin: 'later' });
      expect((globalThis as { __seen?: string[] }).__seen).toEqual(['lifecycle-events']); // not 'later': its listener went away with stop
    } finally { offLoaded(); offDestroyed(); dropPluginSubscriptions('watcher'); }
  });

  test('core:plugin-loaded carries plugin, version and dir; a degraded plugin is not announced', async () => {
    const dir = join(tmp, 'two');
    pluginDir(dir, 'good-one', {}, 'export default () => ({ ok: true });\n');
    pluginDir(dir, 'bad-one', { lifecycle: { init: 'boot' } }, 'export function boot() { throw new Error("no"); }\n');
    const got: unknown[] = [];
    createHostEvents('watcher').on('core:plugin-loaded', (p) => { got.push(p); });
    try {
      const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
      await runtime.init();
      expect(got).toEqual([{ plugin: 'good-one', version: '1.0.0', dir: join(dir, 'good-one') }]);
    } finally { dropPluginSubscriptions('watcher'); }
  });
});
