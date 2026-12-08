/**
 * The manifest side of the SDK (#3133): the `host` block, `timeoutMs`, and the check a discovered plugin must pass
 * before the loader runs it. Shape errors throw (the plugin is skipped with a warning, like any bad manifest); a
 * `needs` name this SDK does not know, or an `sdk` range it does not satisfy, does not throw: the plugin stays in the
 * list as `degraded` with the sentence from `hostRefusal`, so the Plugins page can say why.
 */
import { NEEDS, SDK_VERSION, WRITES, sdkRangeProblem } from './version.ts';
import type { PluginHostManifest } from './types.ts';

export const MAX_HANDLER_TIMEOUT_MS = 600_000;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Throws with the field that is wrong. `undefined` (no block) is fine. */
export function validateHostManifest(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value)) throw new Error('host must be an object');
  for (const key of ['needs', 'write'] as const) {
    const list = value[key];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.some((item) => typeof item !== 'string' || !item.trim())) throw new Error(`host.${key} must be an array of strings`);
  }
}

/** `timeoutMs` on an api route or an MCP tool: how long its handler may run (default 5000, ARRA_PLUGIN_TIMEOUT_MS). */
export function validateTimeoutMs(value: unknown, field: string): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_HANDLER_TIMEOUT_MS) {
    throw new Error(`${field} must be an integer from 1 to ${MAX_HANDLER_TIMEOUT_MS}, got: ${JSON.stringify(value)}`);
  }
}

/** The sentence that keeps a plugin from running, or undefined. `declaredSdk` is what plugin.json said, not the default. */
export function hostRefusal(plugin: string, host: PluginHostManifest | undefined, declaredSdk: string | undefined): string | undefined {
  if (!host) return undefined; // written before the SDK: `sdk` stays advisory for it (the maw plugins in ~/.maw/plugins say ^1.0.0)
  const range = declaredSdk ? sdkRangeProblem(plugin, declaredSdk) : undefined;
  if (range) return range;
  const known = new Set<string>(NEEDS);
  const unknown = (host.needs ?? []).find((name) => !known.has(name));
  if (unknown) return `plugin "${plugin}" needs host.${unknown}, which SDK ${SDK_VERSION} does not have`;
  const writes = new Set<string>(WRITES);
  const badWrite = (host.write ?? []).find((name) => !writes.has(name));
  if (badWrite) return `plugin "${plugin}" asks to write host.${badWrite}, which SDK ${SDK_VERSION} does not allow`;
  return undefined;
}
