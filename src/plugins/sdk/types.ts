/**
 * The plugin SDK types, server half (#3133). Self-contained on purpose: no imports, so
 * `bun scripts/gen-plugin-sdk.ts` can ship this file as `docs/sdk/plugin-sdk.d.ts` and a plugin repo never
 * imports `@/...`. `ctx.host` is a contract, not a sandbox: plugins run in the server process with full rights.
 */

export type HostJson = null | boolean | number | string | HostJson[] | { [key: string]: HostJson };

/** The `host` block of plugin.json: what the plugin asks `ctx.host` to hold. */
export interface PluginHostManifest {
  /** `db`, `tenant`, `events`, `settings`, `menu`, `plugins`, `documents` or one of `documents.search|get|list|learn|supersede|index`. */
  needs?: string[];
  /** Members allowed to change shared state: `db` (writes), `menu` (set). */
  write?: string[];
}

export interface HostSdk { version: string; has(feature: string): boolean }
export interface HostPlugin { name: string; version: string; dir: string; /** writable, created on first read: ORACLE_DATA_DIR/plugins/<name> */ dataDir: string }
export interface HostConfig { /** manifest `config` overlaid with what the Plugins page or oracle_plugin_set saved; read at call time */ get(): Record<string, unknown> }
export interface HostLog { info(msg: string, fields?: object): void; warn(msg: string, fields?: object): void; error(msg: string, fields?: object): void }

export interface HostDb {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | null;
  /** refused unless plugin.json says `host.write: ["db"]` */
  run(sql: string, params?: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  /** synchronous: the callback must not await. Refused without `host.write: ["db"]`. */
  transaction<T>(fn: (db: HostDb) => T): T;
}

export interface HostTenant {
  id(): string;
  /** `AND <alias>.tenant_id = ?` for the active tenant, or nothing when there is none */
  where(alias?: string): { clause: string; params: string[] };
  dataPath(path: string): string;
}

/** What `documents.index` did: the stored document ids, the vector jobs queued, and what failed without stopping it. */
export interface HostIndexResult { ids: string[]; jobs: number; errors: string[] }

/** Same inputs and the same JSON as oracle_search, oracle_read, oracle_list, oracle_learn, oracle_supersede; `index` is core's ψ/learn file indexer. */
export interface HostDocuments {
  search?(query: string, opts?: Record<string, unknown>): Promise<unknown>;
  get?(id: string): Promise<unknown>;
  list?(opts?: Record<string, unknown>): Promise<unknown>;
  learn?(input: { pattern: string; source?: string; concepts?: string[]; project?: string }): Promise<unknown>;
  supersede?(id: string, by: string, reason?: string): Promise<unknown>;
  /** Store the documents of one ψ/learn Markdown file (under `repoRoot`, default core's) and queue their vector jobs; a file outside ψ/learn is refused. */
  index?(file: string, opts?: { repoRoot?: string }): Promise<HostIndexResult>;
}

export interface HostEvents {
  /** `core:*` or `<plugin>:<topic>` as written; a bare topic means this plugin's own. Returns the unsubscribe. */
  on(topic: string, fn: (payload: unknown) => void | Promise<void>): () => void;
  /** Always `<this plugin>:<topic>`; `core:` is refused. Listeners run in order; one that throws does not stop the rest. */
  emit(topic: string, payload?: unknown): Promise<number>;
}

export interface HostSettings { get(key: string): HostJson | null; set(key: string, value: HostJson | null): void }
export interface HostMenu { get(): Promise<unknown>; /** needs `host.write: ["menu"]` */ set(sections: unknown[]): Promise<unknown> }
export interface HostPlugins { /** only a plugin named in this plugin's `depends` */ call(plugin: string, handler: string, args?: unknown): Promise<unknown> }

export interface PluginHost {
  sdk: HostSdk;
  plugin: HostPlugin;
  config: HostConfig;
  log: HostLog;
  db?: HostDb;
  tenant?: HostTenant;
  documents?: HostDocuments;
  events?: HostEvents;
  settings?: HostSettings;
  menu?: HostMenu;
  plugins?: HostPlugins;
}

/** What a handler receives. `config` is the merged config; `signal` aborts when the handler's timeout passes. */
export interface PluginHandlerContext {
  source: 'api' | 'mcp' | 'cli' | 'server' | 'plugin' | 'init' | 'destroy';
  plugin: string;
  args?: unknown[] | Record<string, unknown>;
  request?: Request;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
  config: Record<string, unknown>;
  host: PluginHost;
  signal: AbortSignal;
}
