/**
 * Engines core always read an endpoint for from the environment (#3143). TurboVec was configured by `ORACLE_TURBOVEC_URL` /
 * `TURBOVEC_URL` before it was an engine plugin; a plugin that provides `turbovec` keeps that working. A table, not a rule:
 * `QDRANT_URL` is Qdrant itself, not a `vector-proxy-v1` server, so no engine may be pointed at it by its name.
 */
const ENGINE_ENDPOINT_ENV: Record<string, readonly string[]> = {
  turbovec: ['ORACLE_TURBOVEC_URL', 'TURBOVEC_URL'],
};

export function engineEndpointFromEnv(name: string, env: Record<string, string | undefined> = process.env): string | undefined {
  for (const key of ENGINE_ENDPOINT_ENV[name] ?? []) {
    const value = env[key]?.trim();
    if (value) return value;
  }
  return undefined;
}
