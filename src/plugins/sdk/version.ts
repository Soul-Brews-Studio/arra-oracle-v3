/**
 * The server half of the plugin SDK, numbered (#3133). The browser half (`frontend/src/plugins/host.ts`) reports the
 * same number as `window.arraHost.sdk.version`.
 *
 * Rule while below 1.0: a minor bump may break a plugin, a patch never does. 0.2.1 added `host.auth` (a patch: nothing
 * that ran on 0.2.0 stops); a plugin that needs it says `sdk: "^0.2.1"` and an older server refuses it instead of running it open. A plugin that declares what it needs from
 * the host (a `host` block in plugin.json) must also declare an `sdk` range this version satisfies.
 */
export const SDK_VERSION = '0.2.1';

/** Members of `ctx.host` that every plugin gets without asking. */
export const ALWAYS_ON = ['sdk', 'plugin', 'config', 'log'] as const;

/** What a `host.needs` entry may name. A `documents` entry means all five documents.* calls. */
export const NEEDS = [
  'db', 'tenant', 'events', 'settings', 'menu', 'plugins', 'auth',
  'documents', 'documents.search', 'documents.get', 'documents.list', 'documents.learn', 'documents.supersede',
] as const;

/** What `host.write` may name: the members that change something shared. */
export const WRITES = ['db', 'menu'] as const;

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
