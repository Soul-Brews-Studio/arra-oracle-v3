/**
 * The server half of the plugin SDK, numbered (#3133). The browser half (`frontend/src/plugins/host.ts`) reports the
 * same number as `window.arraHost.sdk.version`.
 *
 * Rule while below 1.0 (Nat, 2026-12-08): ADDITIVE = PATCH. A new member, need or method that nothing already running can
 * notice is a patch; a minor is only for a removal or a change of behaviour a running plugin could notice. From 0.3.0 a caret
 * `^0.2.N` (N <= 9) is still accepted (`sdkRangeProblem`), so plugins pinned under 0.2 keep loading. A plugin that
 * needs a member says `sdk: "^0.2.N"` for the patch that added it, so an older server refuses it instead of running it
 * without the member; a plugin that needs nothing new keeps `^0.2.0` and loads on every 0.2.x. A plugin that declares what
 * it needs from the host (a `host` block in plugin.json) must also declare an `sdk` range this version satisfies.
 *
 * 0.2.1 `auth` (`host.auth`, built on the feed split's branch, #3139, and shipped here with the rest).
 * 0.2.2 `vector`, `entities`, `audit`, `llm`, `indexing`, `documents.bumpUsage` and `tenant.current()` (#3153);
 * `documents.index` (#3145) was added at 0.2.0's number before this rule and is held under `^0.2.0` pins as it is.
 * `documents.retrieve` (#3136, the evidence step of the old `POST /api/ask`) was added at 0.2.2's number, like `documents.index`: a plugin
 * that needs it names it in `host.needs`, and an older server refuses an unknown need, so no running plugin can notice it.
 * 0.2.3 `documents.learn` takes `{ id, sourceFile, createdBy }` and writes under the active tenant (`learnIdentity`, #3142); an `apiRoutes[]`
 * entry may say `rawBody: true` and gets `ctx.rawBody` (`rawBody`, #3140 #3146); a plugin vector engine is sent `x-arra-collection` and
 * `x-arra-engine-config` on every request (`engineHeaders`, #3143); `host.vector.connect()` stores have `queryById` (`vectorQueryById`, #3149). Core also listens to `hub:vault-changed` and `hub:knock` from a plugin named `hub`.
 * 0.2.4 `host.indexing` takes a worker's half (`indexingQueue`, #3156): `claim`, `complete`, `fail`, `prune` (they need `host.write: ["indexing"]`), `list`,
 * `depth`, `docText`; a vector document may carry its own `vector`. A plugin that runs the indexer worker in process pins `^0.2.4`.
 * 0.2.5 `host.health.contribute(fn)` (needs `health`, #3159): a plugin adds a small status to `GET /api/health` under `plugins.<name>`, time-boxed
 * (250 ms), cached (5 s), errors reported as `{ status: 'unknown', error }`, dropped when its runtime stops. A plugin that uses it pins `^0.2.5`.
 *
 * 0.2.6 `host.i18n.t(key, vars?, locale?)` (needs `i18n`, #3161): the plugin's own catalogs (plugin.json `i18n`) in the user's language, falling back to
 * `en` and then the key. In the browser `host.t`, `host.locale()` and `host.onLocale(fn)`. A plugin that uses either pins `^0.2.6`.
 * 0.2.7 `host.auth.registerPeerToken(peer, token, expiresAt)` and `host.auth.revokePeer(peer)` (needs `auth`): let a paired oracle
 * into /mcp as `peer:<name>` (shared tiers only, interface tools only, audited; src/mcp/peer-policy.ts). arra-signal pins `^0.2.7`.
 *
 * 0.2.8 `host.vector.connect().compact()` (needs `host.write: ["vector"]`, #3185): merges the table's small fragments (LanceDB `optimize()`) and reports
 * fragment counts and ms; a store without it answers `{ ms: 0, skipped: true }`. arra-indexer-daemon pins `^0.2.8`.
 *
 * 0.2.9 `host.documents.put(docs)` (needs `documents.put`): a plugin stores documents of its own with a type of its own (a library's
 * `book`), ids `plugin_<name>_<id>`, under the active tenant, full-text at once and queued for vectors. arra's library plugin pins `^0.2.9`.
 *
 * 0.3.0 (minor, #3374). Behaviour a running plugin can notice: with no tenant, host.tenant.where() and current() read the default tenant (#3313/#3314, shipped under 0.2.9's number); host.documents.put throws under an all-spaces request; a plugin may no longer adopt trace_log (db.adopts). New: host.traces put/list (needs traces, traces.put, traces.list), traces.adopt (by name only), documents.put supersedes/supersedeReason, a `superseded` result and `{ vectors: false }`; the d.ts no longer has an import(). Compat: a ^0.2.N range (N <= 9) still loads on 0.3.x; a plugin using a 0.3.0 member pins ^0.3.0.
 *
 * #3461 removed the `vectorEngines` and `engineHeaders` features with the engine plugins; only those four retired plugins could
 * notice, so the number did not move.
 *
 * A bump is two edits in one commit: this file and `frontend/src/plugins/host.ts` (`tests/build/sdk-version-sync.test.ts` fails when they differ).
 */
export const SDK_VERSION = '0.3.0';

/** Members of `ctx.host` that every plugin gets without asking. */
export const ALWAYS_ON = ['sdk', 'plugin', 'config', 'log'] as const;

/** What a `host.needs` entry may name. A `documents` entry means all nine documents.* calls. */
export const NEEDS = [
  'db', 'tenant', 'events', 'settings', 'menu', 'plugins', 'auth', 'vector', 'entities', 'audit', 'llm', 'indexing', 'health', 'i18n',
  'documents', 'documents.search', 'documents.get', 'documents.list', 'documents.learn', 'documents.supersede', 'documents.index', 'documents.bumpUsage', 'documents.retrieve', 'documents.put',
  'traces', 'traces.put', 'traces.list', 'traces.adopt',
] as const;

/**
 * What `host.write` may name: members that read AND write, so the write is a separate word (`db`, `menu`, `vector`, `indexing`).
 * A member that only writes (`audit`, `documents.learn|supersede|bumpUsage`) is its own `needs` name. `indexing` is both:
 * `enqueue` needs only `needs`, the worker half (`claim`, `complete`, `fail`, `prune`) also needs the write.
 */
export const WRITES = ['db', 'menu', 'vector', 'indexing'] as const;

/** Everything `host.sdk.has()` answers yes to, and what GET /api/plugins/sdk lists. */
export const SDK_FEATURES: readonly string[] = [...ALWAYS_ON, ...NEEDS, 'timeoutMs', 'abortSignal', 'learnIdentity', 'rawBody', 'vectorQueryById', 'indexingQueue', 'vectorCompact', 'documentsPut', 'tracesPut', 'tracesAdopt', 'putSupersedes', 'putNoVectors', 'putRefusesAllSpaces'];

export type HostNeed = typeof NEEDS[number];
export type HostWrite = typeof WRITES[number];

/** `undefined` when `range` is fine for this SDK; otherwise the sentence for the warning and the plugin's status. */
export function sdkRangeProblem(plugin: string, range: string, version = SDK_VERSION): string | undefined {
  let ok = false;
  try { ok = Bun.semver.satisfies(version, range); } catch { /* a range semver cannot read is a range nothing satisfies */ }
  if (!ok && /^0\.3\./.test(version)) { const m = /^\^0\.2\.(\d+)$/.exec(range.trim()); if (m && Number(m[1]) <= 9) ok = true; }
  return ok ? undefined : `plugin "${plugin}" asks for SDK ${range} but this server has ${version}`;
}

export function sdkInfo(): { version: string; features: string[] } {
  return { version: SDK_VERSION, features: [...SDK_FEATURES] };
}
