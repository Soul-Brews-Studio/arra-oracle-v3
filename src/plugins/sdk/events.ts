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
import { servingOwnSpace } from '../own-space-fetch.ts';
import { errorForLog } from '@/util/log-text.ts';

type Listener = (payload: unknown) => void | Promise<void>;
/** Who emitted: the plugin's name, or `core`. Only core's own listeners (`onPluginEvent`) are told; a plugin's listener gets the payload alone. */
export interface EventMeta { topic: string; emitter: string }
type MetaListener = (payload: unknown, meta: EventMeta) => void | Promise<void>;
interface Subscription { plugin: string | null; fn: MetaListener }

const topics = new Map<string, Subscription[]>();

function subscribe(topic: string, plugin: string | null, fn: MetaListener): () => void {
  const entry: Subscription = { plugin, fn };
  topics.set(topic, [...(topics.get(topic) ?? []), entry]);
  return () => {
    const rest = (topics.get(topic) ?? []).filter((item) => item !== entry);
    if (rest.length) topics.set(topic, rest); else topics.delete(topic);
  };
}

async function dispatch(topic: string, payload: unknown, emitter = 'core'): Promise<number> {
  const listeners = [...(topics.get(topic) ?? [])];
  for (const { fn, plugin } of listeners) {
    const call = () => fn(payload, { topic, emitter });
    // A plugin's listener gets the words of a private note too: its calls back to this server name that space or fail, as a handler's do.
    try { await (plugin ? servingOwnSpace(plugin, call) : call()); } catch (error) { console.error(`[plugin-events] listener for ${topic} failed:`, errorForLog(error)); }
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

/**
 * Core listens to a plugin's event (src/plugins/core-listeners.ts is the way to use this). The callback also gets who emitted it:
 * `host.events.emit` puts the emitting plugin's own name in front of the topic, so `hub:vault-changed` can only come from the plugin
 * named `hub`, and `emitter` says so. Not part of the plugin SDK. Core subscriptions are not dropped when a plugin reloads.
 */
export function onPluginEvent(topic: string, fn: MetaListener): () => void { return subscribe(topic, null, fn); }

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
      return dispatch(topic.startsWith(`${plugin}:`) ? topic : `${plugin}:${topic}`, payload, plugin);
    },
  };
}
