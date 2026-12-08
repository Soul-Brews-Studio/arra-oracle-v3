/** host.health.contribute (#3159): gated by needs `health`, bounded, cached, contained, dropped when the runtime stops. */
import { afterAll, afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHost } from '@/plugins/sdk/host.ts';
import { createHostHealth, readPluginHealth, resetPluginHealth } from '@/plugins/sdk/health.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { pluginDir } from '../_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sdk-health-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
afterEach(() => resetPluginHealth());
const info = (needs: string[]) => ({ name: 'p', version: '1.0.0', dir: tmp, config: {}, host: { needs } });
const never = () => new Promise<never>(() => {});

describe('host.health member', () => {
  test('there only when the manifest names `health`', () => {
    expect(createHost(info(['db'])).health).toBeUndefined();
    expect(typeof createHost(info(['health'])).health?.contribute).toBe('function');
    expect(createHost(info(['health'])).sdk.has('health')).toBe(true);
  });

  test('a plugin named like one of /api/health plugins keys (count, status, items) cannot contribute', () => {
    for (const name of ['count', 'status', 'items']) expect(() => createHostHealth(name).contribute(() => ({}))).toThrow('core\'s own key');
    expect(() => createHostHealth('p').contribute('no' as never)).toThrow('needs a function');
  });
});

describe('what a contribution reports', () => {
  test('an object with a status is kept as it is; one without gets status ok; a sync or async function both work', async () => {
    createHostHealth('a').contribute(() => ({ status: 'degraded', pending: 3 }));
    createHostHealth('b').contribute(async () => ({ running: true }));
    expect(await readPluginHealth()).toEqual({ a: { status: 'degraded', pending: 3 }, b: { status: 'ok', running: true } });
  });

  test('a throw, a rejection, a non-object and an oversize answer are { status: unknown, error }', async () => {
    createHostHealth('throws').contribute(() => { throw new Error('boom'); });
    createHostHealth('rejects').contribute(async () => { throw new Error('nope'); });
    createHostHealth('array').contribute(() => [1]);
    createHostHealth('text').contribute(() => 'fine');
    createHostHealth('big').contribute(() => ({ blob: 'x'.repeat(5000) }));
    const circular: Record<string, unknown> = {}; circular.self = circular;
    createHostHealth('loop').contribute(() => circular);
    const got = await readPluginHealth();
    expect(got.throws).toEqual({ status: 'unknown', error: 'boom' });
    expect(got.rejects).toEqual({ status: 'unknown', error: 'nope' });
    expect(got.array).toEqual({ status: 'unknown', error: 'health function must return an object' });
    expect(got.text).toEqual({ status: 'unknown', error: 'health function must return an object' });
    expect(got.big).toEqual({ status: 'unknown', error: 'result is larger than 4096 bytes' });
    expect((got.loop as { error: string }).error).toStartWith('result is not JSON');
  });
});

describe('time box and cache', () => {
  test('a function that never answers costs one box, not a hang; the others are still reported', async () => {
    createHostHealth('hung').contribute(never);
    createHostHealth('fine').contribute(() => ({ status: 'ok' }));
    const started = performance.now();
    const got = await readPluginHealth({ boxMs: 40 });
    expect(performance.now() - started).toBeLessThan(400);
    expect(got.hung).toEqual({ status: 'unknown', error: 'no answer within 40 ms' });
    expect(got.fine).toEqual({ status: 'ok' });
  });

  test('two slow plugins wait together, not one after the other', async () => {
    createHostHealth('s1').contribute(never);
    createHostHealth('s2').contribute(never);
    const started = performance.now();
    await readPluginHealth({ boxMs: 120 });
    expect(performance.now() - started).toBeLessThan(220);
  });

  test('fresh: the function is not called again inside the TTL, for a good answer and for a failure alike', async () => {
    let good = 0; let bad = 0; let t = 1000;
    createHostHealth('good').contribute(() => ({ n: ++good }));
    createHostHealth('bad').contribute(() => { bad++; throw new Error('x'); });
    const read = () => readPluginHealth({ ttlMs: 5000, now: () => t });
    await read(); t += 4000; await read();
    expect([good, bad]).toEqual([1, 1]);
  });

  test('stale: the old answer comes back at once and one refresh runs for the next request (a request never waits for it)', async () => {
    let n = 0; let t = 0; let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    createHostHealth('p').contribute(async () => { n++; if (n > 1) await gate; return { n }; });
    const read = () => readPluginHealth({ ttlMs: 1000, now: () => t, boxMs: 5000 });
    expect(await read()).toEqual({ p: { status: 'ok', n: 1 } });
    t = 5000;
    const started = performance.now();
    expect(await read()).toEqual({ p: { status: 'ok', n: 1 } }); // stale, served at once while the refresh is held at the gate
    expect(performance.now() - started).toBeLessThan(200);
    await read(); await read();
    expect(n).toBe(2); // one refresh in flight, not one per request
    release(); await Bun.sleep(10);
    expect(await read()).toEqual({ p: { status: 'ok', n: 2 } });
  });

  test('a function that timed out is not called again while it is still running; its late answer replaces the unknown', async () => {
    let calls = 0; let t = 0; let answer!: (v: unknown) => void;
    createHostHealth('slow').contribute(() => { calls++; return new Promise((resolve) => { answer = resolve; }); });
    const read = () => readPluginHealth({ boxMs: 30, ttlMs: 100, now: () => t });
    expect((await read()).slow).toMatchObject({ status: 'unknown' });
    t = 1000; await read(); t = 2000; await read();
    expect(calls).toBe(1);
    answer({ status: 'ok', late: true }); await Bun.sleep(10);
    expect((await read()).slow).toEqual({ status: 'ok', late: true });
  });
});

describe('lifecycle', () => {
  test('contribute returns the unregister; a second contribute by the same plugin replaces the first', async () => {
    const health = createHostHealth('p');
    health.contribute(() => ({ v: 1 }));
    const off = health.contribute(() => ({ v: 2 }));
    expect(await readPluginHealth()).toEqual({ p: { status: 'ok', v: 2 } });
    off();
    expect(await readPluginHealth()).toEqual({});
  });

  test('a plugin that contributes in init is listed after init, and gone after stop, reload or uninstall; its init contributes again after a reload', async () => {
    const dir = join(tmp, 'plugins');
    const entry = `export function boot(ctx) { ctx.host.health.contribute(() => ({ status: 'ok', from: 'init' })); }\n`;
    pluginDir(dir, 'health-plug', { host: { needs: ['health'] }, lifecycle: { init: 'boot' } }, entry);
    pluginDir(dir, 'other-plug', { host: { needs: ['health'] }, lifecycle: { init: 'boot' } }, entry.replace('init', 'other'));
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(await readPluginHealth()).toEqual({});               // nothing before init
    await runtime.init();
    expect(await readPluginHealth()).toEqual({ 'health-plug': { status: 'ok', from: 'init' }, 'other-plug': { status: 'ok', from: 'other' } });
    await runtime.reload();                                      // stop('reload') drops them, init registers again
    expect(Object.keys(await readPluginHealth()).sort()).toEqual(['health-plug', 'other-plug']);
    rmSync(join(dir, 'other-plug'), { recursive: true });        // uninstall
    await runtime.reload();
    expect(Object.keys(await readPluginHealth())).toEqual(['health-plug']);
    await runtime.stop('shutdown');
    expect(await readPluginHealth()).toEqual({});
  });

  test('a plugin that did not name `health` has no host.health: its init fails instead of contributing', async () => {
    const dir = join(tmp, 'plugins-no-need');
    pluginDir(dir, 'no-need', { host: { needs: [] }, lifecycle: { init: 'boot' } }, `export function boot(ctx) { ctx.host.health.contribute(() => ({})); }\n`);
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    await runtime.init();
    expect(await readPluginHealth()).toEqual({});
    expect(runtime.pluginStatuses()[0]?.status).toBe('degraded');
  });
});
