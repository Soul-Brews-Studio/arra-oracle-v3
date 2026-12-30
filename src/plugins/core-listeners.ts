/**
 * Core reacts to a plugin's events (#3140 B1/B2). A plugin cannot write core's tables (`host.db` refuses), so a plugin that
 * moved out of core says what happened with `host.events.emit('<plugin>:<topic>', payload)` and core does the write. This is
 * the one place that wiring lives, so each reaction is a small typed entry and every entry gets the same guarantees:
 *
 *   trusted    only an event emitted BY the plugin that owns the namespace counts: `owner` is that plugin's name, the topic
 *              must start with `<owner>:`, and the emitter the bus saw must be `owner` (events.ts: a plugin's emit is always
 *              prefixed with its own name, so another plugin cannot produce `hub:knock`)
 *   typed      `parse` turns the payload into a value or `null`; `null` (a malformed or hostile payload) is dropped quietly
 *   debounced  optional: events with the same `key` inside `ms` collapse to the last one, run once after the first one's window
 *   its space  a handler runs in the space of its event, a debounced one too: events of two spaces never collapse into one
 *   contained  a handler that throws or rejects is logged and never reaches the emitter or the next entry
 *
 * Core subscriptions survive a plugin reload; with the plugin not installed the topic simply never fires.
 * Listeners that exist today: src/arra/door-listeners.ts (hub:vault-changed, hub:knock).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { workSpace } from '../middleware/server-work.ts';
import { onPluginEvent } from './sdk/events.ts';

export interface CoreListener<T = unknown> {
  /** The plugin that owns the namespace. */
  owner: string;
  /** `<owner>:<topic>` */
  topic: string;
  parse(payload: unknown): T | null;
  handle(value: T): void | Promise<void>;
  debounce?: { ms: number; key(value: T): string };
}

export interface CoreListeners {
  /** Run every debounced call that is waiting now (tests; shutdown). */
  flush(): Promise<void>;
  /** Unsubscribe, flushing first. */
  stop(): Promise<void>;
}

function check(listener: CoreListener<any>): void {
  if (!listener.owner || !listener.topic.startsWith(`${listener.owner}:`)) {
    throw new Error(`core listener "${listener.topic}" is outside the namespace of its owner "${listener.owner}"`);
  }
}

export function startCoreListeners(listeners: ReadonlyArray<CoreListener<any>>, log: (message: string) => void = console.error): CoreListeners {
  const offs: Array<() => void> = [];
  const waiting = new Map<string, { timer: ReturnType<typeof setTimeout>; value: unknown; fire: () => Promise<void> }>();

  listeners.forEach(check); // all of them, before any subscribes
  for (const listener of listeners) {
    const run = async (value: unknown) => {
      try { await listener.handle(value); } catch (error) { log(`[core-listener] ${listener.topic} failed: ${error instanceof Error ? error.message : String(error)}`); }
    };
    offs.push(onPluginEvent(listener.topic, (payload, meta) => {
      if (meta.emitter !== listener.owner || meta.topic !== listener.topic) return; // not the owner's: not trusted
      let value: unknown;
      try { value = listener.parse(payload); } catch { return; }
      if (value === null || value === undefined) return;
      if (!listener.debounce) return run(value);
      const id = `${listener.topic}\0${workSpace()}\0${listener.debounce.key(value)}`;
      const held = waiting.get(id);
      if (held) { held.value = value; return; } // inside the window: the newest payload replaces the waiting one; the timer keeps running, so a steady stream still fires
      const inEvent = AsyncLocalStorage.snapshot(); // flush() may be called from anywhere
      const entry = {
        value,
        timer: setTimeout(() => { void entry.fire(); }, listener.debounce.ms),
        fire: async () => { clearTimeout(entry.timer); waiting.delete(id); await inEvent(() => run(entry.value)); },
      };
      waiting.set(id, entry);
    }));
  }

  const flush = async () => { for (const entry of [...waiting.values()]) await entry.fire(); };
  return { flush, async stop() { for (const off of offs) off(); await flush(); } };
}
