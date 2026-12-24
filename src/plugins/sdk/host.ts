/**
 * `createHost(plugin, ...)`: the `ctx.host` one plugin gets for one handler call (#3133).
 *
 * Built from the plugin's `host` block: `sdk`, `plugin`, `config` and `log` are always there; `db`, `tenant`,
 * `documents`, `traces`, `vector`, `entities`, `audit`, `llm`, `indexing`, `health`, `i18n`, `events`, `settings`, `menu` and `plugins` only when
 * named in `host.needs`. That is documentation, review and versioning, not isolation: a plugin runs in the server process
 * with full rights and can import core itself.
 */
import { ClaimedNotes } from './claimed-notes.ts';
import { createHostDb } from './db.ts';
import { createHostDocuments } from './documents.ts';
import { createHostAudit } from './audit.ts';
import { createHostEntities } from './entities.ts';
import { createHostEvents } from './events.ts';
import { createHostHealth } from './health.ts';
import { createHostI18n } from './i18n.ts';
import { createHostIndexing } from './indexing.ts';
import { createHostLlm } from './llm.ts';
import { createHostTraces } from './traces.ts';
import { createHostVector } from './vector.ts';
import { createHostAuth, createHostConfig, createHostLog, createHostMenu, createHostPlugin, createHostSettings, createHostTenant, type LogSink } from './members.ts';
import { SDK_FEATURES, SDK_VERSION } from './version.ts';
import type { PluginHost, PluginHostManifest } from './types.ts';

export interface HostPluginInfo { name: string; version: string; dir: string; config: unknown; depends?: string[]; host?: PluginHostManifest; /** false: never read the saved plugin_state (no local database in this process) */ savedConfig?: boolean; /** plugin.json `i18n`: its catalog files per language */ i18n?: Record<string, string> }
export interface CreateHostOptions {
  /** The request the call came from: its id tags the log lines. */
  request?: Request;
  /** `host.plugins.call` for a plugin named in `depends` (unified-loader's invoke). */
  callPlugin?: (target: string, handler: string, args: unknown) => Promise<unknown>;
  dataRoot?: string;
  logSink?: LogSink;
  /** The handler's `ctx.signal`: `host.llm.ask` stops with it. */
  signal?: AbortSignal;
}

export function createHost(plugin: HostPluginInfo, options: CreateHostOptions = {}): PluginHost {
  const needs = new Set(plugin.host?.needs ?? []);
  const writes = new Set(plugin.host?.write ?? []);
  const wants = (name: string) => needs.has(name);
  const host: PluginHost = {
    sdk: { version: SDK_VERSION, has: (feature) => SDK_FEATURES.includes(feature) },
    plugin: createHostPlugin(plugin, options.dataRoot),
    config: createHostConfig(plugin),
    log: createHostLog(plugin.name, options.request, options.logSink),
  };
  const claims = new ClaimedNotes(); // what this host's `indexing.claim` gave out, for its `docText` and its vector writes
  if (wants('db')) host.db = createHostDb(plugin.name, writes.has('db'));
  if (wants('tenant')) host.tenant = createHostTenant();
  if (wants('auth')) host.auth = createHostAuth();
  if (wants('vector')) host.vector = createHostVector(plugin.name, writes.has('vector'), claims);
  if (wants('entities')) host.entities = createHostEntities();
  if (wants('audit')) host.audit = createHostAudit(plugin.name);
  if (wants('llm')) host.llm = createHostLlm(options.signal);
  if (wants('indexing')) host.indexing = createHostIndexing(plugin.name, writes.has('indexing'), claims);
  if (wants('health')) host.health = createHostHealth(plugin.name);
  if (wants('i18n')) host.i18n = createHostI18n(plugin);
  if (wants('events')) host.events = createHostEvents(plugin.name);
  if (wants('settings')) host.settings = createHostSettings(plugin.name);
  if (wants('menu')) host.menu = createHostMenu(plugin.name, writes.has('menu'));
  const all = wants('documents');
  const doc = (call: string) => all || wants(`documents.${call}`);
  const allowed = { search: doc('search'), get: doc('get'), list: doc('list'), learn: doc('learn'), supersede: doc('supersede'), index: doc('index'), bumpUsage: doc('bumpUsage'), retrieve: doc('retrieve'), put: doc('put') };
  if (Object.values(allowed).some(Boolean)) host.documents = createHostDocuments(allowed, plugin.name);
  const allT = wants('traces');
  const tr = (c: string) => allT || wants(`traces.${c}`);
  const tAllowed = { put: tr('put'), list: tr('list'), adopt: wants('traces.adopt') }; // adopt by name only, never via `traces`
  if (tAllowed.put || tAllowed.list || tAllowed.adopt) host.traces = createHostTraces(tAllowed, plugin.name);
  if (wants('plugins')) {
    const depends = new Set(plugin.depends ?? []);
    host.plugins = {
      call: async (target, handler, args) => {
        if (!depends.has(target)) throw new Error(`plugin ${plugin.name} can only call a plugin named in its "depends" (${target} is not)`);
        if (!options.callPlugin) throw new Error('host.plugins.call is not available here');
        return options.callPlugin(target, handler, args);
      },
    };
  }
  return host;
}
