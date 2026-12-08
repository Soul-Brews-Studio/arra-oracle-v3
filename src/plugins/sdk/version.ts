/**
 * The server half of the plugin SDK, numbered (#3133). The browser half (`frontend/src/plugins/host.ts`) reports the
 * same number as `window.arraHost.sdk.version`.
 *
 * Rule while below 1.0 (Nat, 2026-12-08): ADDITIVE = PATCH. A new member, need or method that nothing already running can
 * notice is a patch; a minor is only for a removal or a change of behaviour a running plugin could notice. A plugin that
 * needs a member says `sdk: "^0.2.N"` for the patch that added it, so an older server refuses it instead of running it
 * without the member; a plugin that needs nothing new keeps `^0.2.0` and loads on every 0.2.x. A plugin that declares what
 * it needs from the host (a `host` block in plugin.json) must also declare an `sdk` range this version satisfies.
 *
 * 0.2.1 `auth` (`host.auth`, built on the feed split's branch, #3139, and shipped here with the rest).
 * 0.2.2 `vector`, `entities`, `audit`, `llm`, `indexing`, `documents.bumpUsage` and `tenant.current()` (#3153);
 * `documents.index` (#3145) was added at 0.2.0's number before this rule and is held under `^0.2.0` pins as it is.
 * `documents.retrieve` (#3136, the evidence step of the old `POST /api/ask`) was added at 0.2.2's number, like `documents.index`: a plugin
 * that needs it names it in `host.needs`, and an older server refuses an unknown need, so no running plugin can notice it.
 */
export const SDK_VERSION = '0.2.2';

/** Members of `ctx.host` that every plugin gets without asking. */
export const ALWAYS_ON = ['sdk', 'plugin', 'config', 'log'] as const;

/** What a `host.needs` entry may name. A `documents` entry means all eight documents.* calls. */
export const NEEDS = [
  'db', 'tenant', 'events', 'settings', 'menu', 'plugins', 'auth', 'vector', 'entities', 'audit', 'llm', 'indexing',
  'documents', 'documents.search', 'documents.get', 'documents.list', 'documents.learn', 'documents.supersede', 'documents.index', 'documents.bumpUsage', 'documents.retrieve',
] as const;

/**
 * What `host.write` may name: members that read AND write, so the write is a separate word (`db`, `menu`, `vector`).
 * A member that only writes (`audit`, `indexing`, `documents.learn|supersede|bumpUsage`) is its own `needs` name.
 */
export const WRITES = ['db', 'menu', 'vector'] as const;

/** Everything `host.sdk.has()` answers yes to, and what GET /api/plugins/sdk lists. */
export const SDK_FEATURES: readonly string[] = [...ALWAYS_ON, ...NEEDS, 'timeoutMs', 'abortSignal', 'vectorEngines'];

export type HostNeed = typeof NEEDS[number];
export type HostWrite = typeof WRITES[number];

/** `undefined` when `range` is fine for this SDK; otherwise the sentence for the warning and the plugin's status. */
export function sdkRangeProblem(plugin: string, range: string, version = SDK_VERSION): string | undefined {
  let ok = false;
  try { ok = Bun.semver.satisfies(version, range); } catch { /* a range semver cannot read is a range nothing satisfies */ }
  return ok ? undefined : `plugin "${plugin}" asks for SDK ${range} but this server has ${version}`;
}

export function sdkInfo(): { version: string; features: string[] } {
  return { version: SDK_VERSION, features: [...SDK_FEATURES] };
}
