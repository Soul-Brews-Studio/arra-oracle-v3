/**
 * `host.events` and the events core emits (#3133). Topics are strings:
 *   core:plugin-loaded   { plugin, version, dir }          core:plugin-destroyed  { plugin, reason }
 *   core:document-learned { id, ... }                       core:document-superseded { oldId, newId, reason }
 *   <plugin>:<topic>     whatever that plugin emits (a plugin can only emit under its own name)
 *
 * Listeners run in the order they subscribed; one that throws (or rejects) is contained and does not stop the rest.
 * The bus lives in this process: the stdio MCP server and the HTTP server each have their own, and an event emitted
 * in one does not reach the other's listeners.
 */
import { pluginEventBus } from '../event-bus.ts';

type Listener = (payload: unknown) => void | Promise<void>;
interface Subscription { plugin: string | null; fn: Listener }

const topics = new Map<string, Subscription[]>();

function subscribe(topic: string, plugin: string | null, fn: Listener): () => void {
  const entry: Subscription = { plugin, fn };
  topics.set(topic, [...(topics.get(topic) ?? []), entry]);
  return () => {
    const rest = (topics.get(topic) ?? []).filter((item) => item !== entry);
    if (rest.length) topics.set(topic, rest); else topics.delete(topic);
  };
}

async function dispatch(topic: string, payload: unknown): Promise<number> {
  const listeners = [...(topics.get(topic) ?? [])];
  for (const { fn } of listeners) {
    try { await fn(payload); } catch (error) { console.error(`[plugin-events] listener for ${topic} failed:`, error instanceof Error ? error.message : String(error)); }
  }
  return listeners.length;
}

/** Drop every subscription a plugin made: its runtime stopped (reload, shutdown), and its `init` subscribes again. */
export function dropPluginSubscriptions(plugin: string): void {
  for (const [topic, subs] of [...topics]) {
    const rest = subs.filter((sub) => sub.plugin !== plugin);
    if (rest.length) topics.set(topic, rest); else topics.delete(topic);
  }
}

/** What core calls. `topic` starts with `core:`. */
export function emitCoreEvent(topic: `core:${string}`, payload: unknown): Promise<number> { return dispatch(topic, payload); }

/** Same, without waiting: for call sites (a learn, a supersede) that must not wait on, or fail because of, a listener. */
export function announceCoreEvent(topic: `core:${string}`, payload: unknown): void { void dispatch(topic, payload); }

/** Both names for the plugin lifecycle: the declared `plugin:*` events (event-bus.ts) and the `core:*` topics plugins subscribe to. */
export async function announcePluginLoaded(info: { plugin: string; version: string; dir: string }): Promise<void> {
  await dispatch('core:plugin-loaded', info);
  await pluginEventBus.emit('plugin:loaded', { plugin: info.plugin, dir: info.dir }).catch(() => 0);
}

export async function announcePluginDestroyed(plugin: string, reason: 'shutdown' | 'reload' | 'disabled'): Promise<void> {
  await dispatch('core:plugin-destroyed', { plugin, reason });
  await pluginEventBus.emit('plugin:destroyed', { plugin, reason }).catch(() => 0);
}

export interface HostEventsApi {
  on(topic: string, fn: Listener): () => void;
  emit(topic: string, payload?: unknown): Promise<number>;
}

/** The `host.events` one plugin gets. */
export function createHostEvents(plugin: string): HostEventsApi {
  return {
    on: (topic, fn) => subscribe(topic.includes(':') ? topic : `${plugin}:${topic}`, plugin, fn),
    emit: (topic, payload) => {
      if (topic.startsWith('core:')) throw new Error(`plugin ${plugin} cannot emit core:* events`);
      return dispatch(topic.startsWith(`${plugin}:`) ? topic : `${plugin}:${topic}`, payload);
    },
  };
}
