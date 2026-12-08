/** core reacts to plugin events (#3140): trusted by owner, typed, debounced, contained. */
import { afterEach, describe, expect, test } from 'bun:test';
import { startCoreListeners, type CoreListener, type CoreListeners } from '@/plugins/core-listeners.ts';
import { createHostEvents, emitCoreEvent } from '@/plugins/sdk/events.ts';

let running: CoreListeners | null = null;
afterEach(async () => { await running?.stop(); running = null; });

const heard: unknown[] = [];
const listener = (over: Partial<CoreListener<{ n: number; key: string }>> = {}): CoreListener<{ n: number; key: string }> => ({
  owner: 'hub', topic: 'hub:ping',
  parse: (p) => (p && typeof p === 'object' && typeof (p as { n?: unknown }).n === 'number' ? { n: (p as { n: number }).n, key: String((p as { key?: unknown }).key ?? 'k') } : null),
  handle: (v) => { heard.push(v.n); },
  ...over,
});
const start = (l: CoreListener<any>[], log: (m: string) => void = () => {}) => { void running?.stop(); heard.length = 0; running = startCoreListeners(l, log); return running; };

describe('trust: only the owner of the namespace is believed', () => {
  test('the owner\'s event is handled; another plugin cannot forge it, and neither can core', async () => {
    start([listener()]);
    await createHostEvents('hub').emit('hub:ping', { n: 1 });
    await createHostEvents('hub').emit('ping', { n: 2 }); // a bare topic is the plugin's own
    await createHostEvents('evil').emit('hub:ping', { n: 3 }); // becomes evil:hub:ping: a different topic
    await createHostEvents('evil').emit('ping', { n: 4 });
    await emitCoreEvent('hub:ping' as never, { n: 5 }); // core is not the owner either
    expect(heard).toEqual([1, 2]);
  });

  test('a listener outside its owner\'s namespace is refused when it starts', () => {
    expect(() => startCoreListeners([listener({ owner: 'hub', topic: 'other:ping' })])).toThrow('outside the namespace');
    expect(() => startCoreListeners([listener({ owner: '' })])).toThrow('outside the namespace');
  });
});

describe('typed, contained, stoppable', () => {
  test('a payload parse refuses (null, or a throw) is dropped without a word', async () => {
    const logs: string[] = [];
    start([listener({ parse: (p) => { if (p === 'boom') throw new Error('x'); return p === 'ok' ? { n: 9, key: 'k' } : null; } })], (m) => logs.push(m));
    for (const payload of ['bad', 'boom', undefined, 7, { n: 1 }, 'ok']) await createHostEvents('hub').emit('ping', payload);
    expect(heard).toEqual([9]);
    expect(logs).toEqual([]);
  });

  test('a handler that throws is logged and does not stop the emitter or the next listener', async () => {
    const logs: string[] = [];
    start([listener({ handle: () => { throw new Error('disk full'); } }), listener({ handle: (v) => { heard.push(`second ${v.n}`); } })], (m) => logs.push(m));
    expect(await createHostEvents('hub').emit('ping', { n: 1 })).toBe(2);
    expect(heard).toEqual(['second 1']);
    expect(logs).toEqual(['[core-listener] hub:ping failed: disk full']);
    start([listener({ handle: async () => { throw new Error('later'); } })], (m) => logs.push(m));
    await createHostEvents('hub').emit('ping', { n: 1 });
    expect(logs.at(-1)).toBe('[core-listener] hub:ping failed: later');
  });

  test('stop() unsubscribes', async () => {
    const l = start([listener()]);
    await l.stop();
    await createHostEvents('hub').emit('ping', { n: 1 });
    expect(heard).toEqual([]);
  });

  test('a plugin reload does not drop core\'s subscription', async () => {
    start([listener()]);
    const { dropPluginSubscriptions } = await import('@/plugins/sdk/events.ts');
    dropPluginSubscriptions('hub');
    await createHostEvents('hub').emit('ping', { n: 1 });
    expect(heard).toEqual([1]);
  });
});

describe('debounce', () => {
  const debounced = (ms = 30) => listener({ debounce: { ms, key: (v) => v.key } });

  test('a burst with one key is one call, with the newest payload; other keys keep their own', async () => {
    start([debounced()]);
    const hub = createHostEvents('hub');
    await hub.emit('ping', { n: 1, key: 'a' }); await hub.emit('ping', { n: 2, key: 'a' }); await hub.emit('ping', { n: 3, key: 'b' }); await hub.emit('ping', { n: 4, key: 'a' });
    expect(heard).toEqual([]); // nothing yet
    await Bun.sleep(80);
    expect(heard.sort()).toEqual([3, 4]);
    await hub.emit('ping', { n: 5, key: 'a' }); await Bun.sleep(80);
    expect(heard.sort()).toEqual([3, 4, 5]); // a later event starts a new window
  });

  test('a steady stream still fires: the window is not reset by each event', async () => {
    start([debounced(40)]);
    const hub = createHostEvents('hub');
    for (let i = 0; i < 6; i += 1) { await hub.emit('ping', { n: i, key: 'a' }); await Bun.sleep(15); }
    expect(heard.length).toBeGreaterThanOrEqual(1);
  });

  test('flush() and stop() run what is waiting now', async () => {
    const l = start([debounced(10_000)]);
    await createHostEvents('hub').emit('ping', { n: 1, key: 'a' });
    expect(heard).toEqual([]);
    await l.flush();
    expect(heard).toEqual([1]);
    await createHostEvents('hub').emit('ping', { n: 2, key: 'a' });
    await l.stop();
    expect(heard).toEqual([1, 2]);
  });

  test('a debounced handler that throws is contained too', async () => {
    const logs: string[] = [];
    const l = start([listener({ debounce: { ms: 5, key: () => 'k' }, handle: () => { throw new Error('nope'); } })], (m) => logs.push(m));
    await createHostEvents('hub').emit('ping', { n: 1 });
    await l.flush();
    expect(logs).toEqual(['[core-listener] hub:ping failed: nope']);
  });
});
