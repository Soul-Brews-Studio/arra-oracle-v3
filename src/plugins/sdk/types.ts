/**
 * The plugin SDK types, server half (#3133). Self-contained on purpose: no imports, so
 * `bun scripts/gen-plugin-sdk.ts` can ship this file as `docs/sdk/plugin-sdk.d.ts` and a plugin repo never
 * imports `@/...`. `ctx.host` is a contract, not a sandbox: plugins run in the server process with full rights.
 */

export type HostJson = null | boolean | number | string | HostJson[] | { [key: string]: HostJson };

/** The `host` block of plugin.json: what the plugin asks `ctx.host` to hold. */
export interface PluginHostManifest {
  /** `db`, `tenant`, `events`, `settings`, `menu`, `plugins`, `auth`, `vector`, `entities`, `audit`, `llm`, `indexing`, `documents` or one of `documents.search|get|list|learn|supersede|index|bumpUsage|retrieve|put`, `traces` or `traces.put|list|adopt` (adopt only by name). */
  needs?: string[];
  /** Members allowed to change shared state: `db` (writes), `menu` (set), `vector` (addDocuments, deleteDocuments). */
  write?: string[];
}

export interface HostSdk { version: string; has(feature: string): boolean }
export interface HostPlugin { name: string; version: string; dir: string; /** writable, created on first read: ORACLE_DATA_DIR/plugins/<name> */ dataDir: string }
export interface HostConfig { /** manifest `config` overlaid with what the Plugins page or oracle_plugin_set saved; read at call time */ get(): Record<string, unknown> }
export interface HostLog { info(msg: string, fields?: object): void; warn(msg: string, fields?: object): void; error(msg: string, fields?: object): void }

/**
 * Raw SQL on core's own database. It is NOT tenant-scoped: `all`/`get`/`run` see every row of every space, and a private space's
 * rows too (`ORACLE_PRIVATE_SPACES`; the all-spaces gates and `host.documents` skip them, a raw statement does not). A plugin is
 * trusted code, so this is a contract and not a sandbox. Add the clause yourself on any table that has a `tenant_id` column:
 * `host.tenant.where(alias)` gives `AND <alias>.tenant_id = ?` for the active space. The table of notes, `oracle_documents`, is `d` or has no
 * alias: for these two names the clause also leaves out rows that may hold a private space's text. Never copy, log or return a row of a
 * space the request did not name. Prefer `host.documents` (scoped by core) over `host.db` for notes.
 */
export interface HostDb {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | null;
  /** refused unless plugin.json says `host.write: ["db"]` */
  run(sql: string, params?: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  /** synchronous: the callback must not await. Refused without `host.write: ["db"]`. */
  transaction<T>(fn: (db: HostDb) => T): T;
}

export interface HostTenant {
  /** the active tenant, `default` when there is none: the one to write under */
  id(): string;
  /** the tenant the request named, or `undefined` when it named none: NOT "every tenant" (no tenant reads the default tenant, #3313); only an allowed all-spaces read has no clause */
  current(): string | undefined;
  /** `AND <alias>.tenant_id = ?` for the tenant a read covers (`default` when the request named none); nothing only for an allowed all-spaces read. For `d` (the default) and `oracle_documents`, the table of notes, also without the rows that are closed */
  where(alias?: string): { clause: string; params: string[] };
  dataPath(path: string): string;
}

/** What `documents.retrieve` takes: the question already cleaned, the limit already between 1 and 20. */
export interface HostRetrieveInput { q: string; limit: number; type?: string; project?: string; cwd?: string; model?: string; asOf?: string }

/** The evidence behind a cited answer: search results with supersede flags, or the 400 the caller should answer with. */
export type HostRetrieveResult =
  | { ok: true; results: Array<Record<string, unknown>>; total: number; warning?: string; vectorAvailable?: boolean; /** `{ asOf, asOfSupportedEndpoints }` when the caller asked as of a time, else `{}` */ asOf: Record<string, unknown> }
  | { ok: false; status: 400; error: string };

/** What `documents.index` did: the stored document ids, the vector jobs queued, and what failed without stopping it. */
export interface HostIndexResult { ids: string[]; jobs: number; errors: string[] }

/** Who may use the server: the same session check core's settings and vault routes make. */
export interface HostAuth {
  /** true when auth is off, the caller is on a local network with the local bypass on, or the request carries a valid `oracle_session` cookie */
  isAuthenticated(request: Request): boolean;
  /** SDK 0.2.7: let a paired oracle into /mcp with this token until expiresAt (ms, null = no expiry). Held hashed, in memory. */
  registerPeerToken(peer: string, token: string, expiresAt: number | null): void;
  /** SDK 0.2.7: drop a paired oracle's token now. true when one was live. */
  revokePeer(peer: string): boolean;
}

/** SDK 0.2.9: a document of the plugin's own, stored as `plugin_<name>_<id>`; `title` becomes `# title`. SDK 0.3.0: `supersedes` = an older id of this plugin's in this space, marked superseded by this one (nothing deleted). */
export interface HostPutDoc { id: string; type: string; content: string; title?: string; project?: string | null; concepts?: string[]; createdAt?: number; supersedes?: string; supersedeReason?: string }
/** `ids`: stored rows (one per chunk); `refused`: ids the takeover guard kept or already superseded; `superseded`: older rows marked now; `jobs`: vector jobs queued (0 with `vectors: false`). */
export interface HostPutResult { ids: string[]; refused: string[]; superseded: string[]; jobs: number; errors: string[] }

/** Same inputs and the same JSON as oracle_search, oracle_read, oracle_list, oracle_learn, oracle_supersede; `index` is core's ψ/learn file indexer; `retrieve` is the evidence step of POST /api/ask. */
export interface HostDocuments {
  search?(query: string, opts?: Record<string, unknown>): Promise<unknown>;
  get?(id: string): Promise<unknown>;
  list?(opts?: Record<string, unknown>): Promise<unknown>;
  /** `id`, `sourceFile`, `createdBy` optional (a session summary sets them; `sourceFile` is a `.md` note under `ψ/memory/`, relative to the repo root; a taken id or file throws `File already exists`); written under the active tenant. */
  learn?(input: { pattern: string; source?: string; concepts?: string[]; project?: string; id?: string; sourceFile?: string; createdBy?: string }): Promise<unknown>;
  supersede?(id: string, by: string, reason?: string): Promise<unknown>;
  /** Hybrid search the way POST /api/ask ran it: the HTTP route's tenant rules, as-of filter, entity re-rank, supersede flags. A bad `model` or `asOf` answers `{ ok: false, status: 400, error }`; nothing throws for it. */
  retrieve?(input: HostRetrieveInput): Promise<HostRetrieveResult>;
  /** Count one use of each document (`usage_count`, `last_accessed_at`), as a search that returned them does. Only the active tenant's documents; returns how many were bumped. */
  bumpUsage?(ids: string[]): Promise<number>;
  /** SDK 0.2.9: store documents of the plugin's own, with a type of its own; ids become `plugin_<name>_<id>`. SDK 0.3.0: `supersedes`, `{ vectors: false }`. Refuses an all-spaces request. */
  put?(docs: HostPutDoc[], opts?: { vectors?: boolean }): Promise<HostPutResult>;
  /** Store the documents of one ψ/learn Markdown file (under `repoRoot`, default core's) and queue their vector jobs; a file outside ψ/learn is refused. */
  index?(file: string, opts?: { repoRoot?: string }): Promise<HostIndexResult>;
}

export interface HostVectorModel { collection: string; model: string; adapter?: string }
/** `vector`: the embedding already computed (by `host.vector.embed`), stored as is; without it the store embeds `document` itself. */
export interface HostVectorDocument { id: string; document: string; metadata: Record<string, string | number>; vector?: number[] }
export interface HostVectorHits { ids: string[]; documents: string[]; metadatas: Array<Record<string, unknown>>; distances: number[] }
/** One embedding collection, connected. Writing needs `host.write: ["vector"]`. */
export interface HostVectorStore {
  query(query: string, limit?: number, where?: Record<string, string | number>): Promise<HostVectorHits>;
  /** The nearest neighbours of a document already in this collection, from its stored vector (no re-embedding); the document itself is left out, an unknown id throws. Read-only; `where` filters after `limit`. */
  queryById(id: string, limit?: number, opts?: { where?: Record<string, string | number> }): Promise<HostVectorHits>;
  addDocuments(documents: HostVectorDocument[]): Promise<void>;
  deleteDocuments(ids: string[]): Promise<void>;
  /** SDK 0.2.8 (#3185): merge small fragments (LanceDB `optimize()`); needs `host.write: ["vector"]`; call between writes. A store with nothing to compact answers `{ ms: 0, skipped: true }`. */
  compact(): Promise<{ before?: number; after?: number; ms: number; skipped?: boolean }>;
}
/** Core's configured embedder and vector store. Reads drop hits another tenant or a private space owns; a vector without a document row (`memory:<id>`) belongs to the space its metadata `tenant_id` names (only that space sees it), and an unstamped one belongs to the default space only; `addDocuments` always stamps `tenant_id` with the calling space (`default` with no space header) and never keeps a `tenant_id`, `tenantId` or `tenant` you set; metadata keeps plain strings, numbers and booleans only; an id must be a non-empty well-formed string; a write or delete of an id another space owns (its row or its stored stamp) is refused, and so is a rowless id on a store that cannot say whose it is while the server has another space (#3383, #3388). `model` is a key of `models()`; omitted means core's default (`bge-m3`, else the first). */
export interface HostVector {
  /** the configured collections by key; never an endpoint, key or token */
  models(): Promise<Record<string, HostVectorModel>>;
  search(query: string, opts?: { model?: string; limit?: number; where?: Record<string, string | number> }): Promise<HostVectorHits>;
  embed(texts: string[], opts?: { model?: string; type?: 'query' | 'passage' }): Promise<number[][]>;
  connect(model?: string): Promise<HostVectorStore>;
}

export interface HostEntitySignal { score: number; matches: string[] }
/** The entity links search ranks with (`oracle_entity_links`, `routes/vector/entity-boost.ts`). The table stays core's. */
export interface HostEntities {
  /** Per candidate id the signal of its entity links to the query (acronyms expanded as the fanout does); ids with no link are absent. `tenant`: omitted = the active tenant (none = every tenant), a string = that tenant, `null` = none. */
  signals(ids: string[], query: string, opts?: { tenant?: string | null }): Promise<Map<string, HostEntitySignal>>;
  /** Core's `GET /api/vector/search` boost on hits (adds `score`, `entity_score`, `entity_matches`, `entity_boost`); the active tenant. */
  boost<T extends { id: string; score?: number }>(hits: T[], query: string): Promise<T[]>;
}

/** One `audit_log` row. `who` is always `plugin:<name>`: a plugin names the actor inside `what`. */
export interface HostAuditEvent { what: string | Record<string, unknown>; /** an X-Request-Id to join the row to a request */ requestId?: string | null }
export interface HostAudit { write(event: HostAuditEvent): Promise<{ id: number }> }

/** What an LLM call carries; the endpoint (`ORACLE_ASK_LLM_URL`) gets this JSON. */
export interface HostLlmPrompt { instruction: string; question: string; sources?: Array<Record<string, unknown>> }
/** The ask client of `POST /api/ask`: `ORACLE_ASK_LLM=1` and `ORACLE_ASK_LLM_URL`. */
export interface HostLlm {
  /** false when no endpoint is configured: `ask` then throws */
  available(): boolean;
  /** The endpoint's answer, a string or JSON as it sent it. `signal` defaults to the handler's `ctx.signal`: a timed-out handler stops waiting and the request is aborted. */
  ask(prompt: HostLlmPrompt, opts?: { signal?: AbortSignal }): Promise<unknown>;
}

export interface HostIndexed { id: string; docId: string; modelKey: string; collection: string }
/** A claimed job. `claimedAt` is the lease token: pass it back to `complete` and `fail` so a worker whose lease ran out cannot overwrite a re-claim. */
export interface HostIndexingJob extends HostIndexed { claimedAt: number; attempts: number }
/** One `indexing_jobs` row, as `GET /jobs` of the old indexer daemon listed it. */
export interface HostIndexingRow {
  id: string; doc_id: string; model_key: string; collection: string; status: string; attempts: number;
  created_at: number; claimed_at: number | null; finished_at: number | null; error: string | null;
}
/** Core's own queue (`indexing_jobs`): a plugin never writes the table. `claim`, `complete`, `fail` and `prune` need `host.write: ["indexing"]`. */
export interface HostIndexing {
  /** One job per document and model (`models`: keys of `host.vector.models()`; omitted = all). A missing or other-tenant document, or a failed insert, is reported in `errors` and does not stop the rest; a document that already has a pending or claimed job for a model is counted in `skipped`. Up to 1000 ids. */
  enqueue(docIds: string[], models?: string[]): Promise<{ jobs: HostIndexed[]; skipped: number; errors: string[] }>;
  /** Up to `limit` (1 to 100, default 1) runnable jobs of one model, oldest first, each claimed atomically: pending, a claim whose lease ran out, or an error past its backoff (core's `claimNextJob`). `leaseMs` (default 10 min, at most 24 h): a job another worker claimed longer ago than this counts as orphaned and is taken over, so give every worker the same value and finish a batch inside it. */
  claim(modelKey: string, limit?: number, leaseMs?: number): Promise<HostIndexingJob[]>;
  /** Mark a claimed job done. false when the lease was lost (another worker re-claimed it): nothing is written. Without `claimedAt` the lease is not checked. */
  complete(jobId: string, claimedAt?: number): Promise<boolean>;
  /** Keep the row, store the error; the job is retried after a backoff until it has failed 5 times. false when the lease was lost. */
  fail(jobId: string, error: string, claimedAt?: number): Promise<boolean>;
  /** Delete `done` jobs that finished more than `keepMs` ago (default 7 days); returns how many went. */
  prune(keepMs?: number): Promise<number>;
  /** Newest first (`limit` 1 to 1000, default 100). */
  list(filter?: { status?: string; modelKey?: string; limit?: number }): Promise<HostIndexingRow[]>;
  /** Pending plus claimed jobs per model; a model with none is absent. */
  depth(modelKey?: string): Promise<Record<string, number>>;
  /** The text a job embeds: the document's own original, as stored (not the file on disk, which `host.documents.get` reads first). null when the document is gone, or is another space's and this host holds no claim on it. For a job claimed through this same `host`, the note's own space counts (also for `host.vector` writes); a claimed note that moved or became private throws: `fail` the job. */
  docText(docId: string): Promise<string | null>;
}

export interface HostEvents {
  /** `core:*` or `<plugin>:<topic>` as written; a bare topic means this plugin's own. Returns the unsubscribe. */
  on(topic: string, fn: (payload: unknown) => void | Promise<void>): () => void;
  /** Always `<this plugin>:<topic>`; `core:` is refused. Listeners run in order; one that throws does not stop the rest. */
  emit(topic: string, payload?: unknown): Promise<number>;
}

/** What a plugin shows in `GET /api/health` under `plugins.<name>`: a small JSON object, `status` a word of the plugin's choosing (`ok`, `degraded`, `down`; core adds `unknown`). */
export interface HostHealthStatus { status: string; error?: string; [detail: string]: unknown }
export interface HostHealth {
  /** SDK 0.2.5 (#3159): register the plugin's status (one per plugin; `fn` fast, returns a JSON object of at most 4 KiB). Cached 5 s, first answer waits 250 ms; a throw or timeout is `{ status: 'unknown', error }`. Call in `init`; returns unregister. */
  contribute(fn: () => unknown | Promise<unknown>): () => void;
}

/** A value a catalog string can show: `{name}` takes it as it is, `{n:number}` and `{when:date}` format it through `Intl`. */
export type HostI18nVars = Record<string, string | number | Date | null | undefined>;
export interface HostI18n {
  /** SDK 0.2.6 (#3161; needs `i18n`): the plugin's catalog string (plugin.json `i18n`, no `<plugin>.` prefix) in the user's language, falling back to `en`, then `key`. `vars.count` picks the plural form. */
  t(key: string, vars?: HostI18nVars, locale?: string): string;
  /** The language the user chose in Studio Settings (`en` when none). */
  locale(): string;
  /** The languages the plugin ships a catalog for. */
  locales(): string[];
}

/** SDK 0.3.0: one external session as this plugin's trace (`created_by plugin:<name>`, `query_type session`) in the active space, keyed by sessionId. */
export interface HostTracePut { sessionId: string; query: string; createdAt?: number; project?: string | null; scope?: 'project' | 'cross-project' | 'human'; durationMs?: number | null; agentCount?: number; foundFiles?: Array<{ path: string; type: 'learning' | 'retro' | 'resonance' | 'other'; matchReason?: string; confidence?: 'high' | 'medium' | 'low' }> }
/** ids: sessionId -> traceId; refused: sessions owned by core, a person or another plugin in this space. */
export interface HostTracePutResult { ids: Record<string, string>; created: string[]; updated: string[]; unchanged: string[]; refused: string[] }
export interface HostTraceListQuery { sessionIds?: string[]; project?: string; mine?: boolean; limit?: number; offset?: number }
export interface HostTraceRow { traceId: string; sessionId: string | null; query: string; project: string | null; createdBy: string | null; fileCount: number; agentCount: number; durationMs: number | null; status: string; createdAt: number; updatedAt: number }
/** moved: sessionId -> traceId now in the active space; already: this plugin's there; missing: no unowned session trace in default written before `writtenBefore`; refused: linked, ambiguous or taken. */
export interface HostTraceAdoptResult { moved: Record<string, string>; already: string[]; missing: string[]; refused: Array<{ sessionId: string; reason: string }> }
/** Every call refuses an all-spaces request. `adopt` (need `traces.adopt`, never implied by `traces`) moves unowned default session traces into the active non-default space that has its own token. */
export interface HostTraces { put?(traces: HostTracePut[]): Promise<HostTracePutResult>; list?(q?: HostTraceListQuery): Promise<{ traces: HostTraceRow[]; total: number; hasMore: boolean }>; adopt?(items: Array<{ sessionId: string; query: string }>, opts: { writtenBefore: number; project?: string }): Promise<HostTraceAdoptResult> }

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
  auth?: HostAuth;
  documents?: HostDocuments;
  traces?: HostTraces;
  vector?: HostVector;
  entities?: HostEntities;
  audit?: HostAudit;
  llm?: HostLlm;
  indexing?: HostIndexing;
  health?: HostHealth;
  i18n?: HostI18n;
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
  /** The request's bytes, untouched, on an `apiRoutes[]` entry with `"rawBody": true` (then `body` is undefined and `request` is still unread). */
  rawBody?: Uint8Array;
  config: Record<string, unknown>;
  host: PluginHost;
  signal: AbortSignal;
}
