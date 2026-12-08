/**
 * The `vectorEngines` block of plugin.json (#3133, found by #3143): "this plugin provides a vector engine the factory
 * can build by name" (docs/design/plugin-embedder-vector.md). Registered in front of the `switch` in
 * src/vector/factory.ts (src/vector/engine-registry.ts), so `ORACLE_VECTOR_DB=<name>` or `adapter: "<name>"` in
 * vector-server.json picks it.
 *
 *   "vectorEngines": [{ "name": "my-engine", "protocol": "vector-proxy-v1", "endpoint": "http://127.0.0.1:7801" }]
 *
 * An engine speaks the `vector-proxy-v1` HTTP protocol (src/vector/proxy-protocol.ts). `endpoint` is optional when the
 * plugin has a `server` block: the engine is then that server, reached through this server's plugin proxy.
 */
import { VECTOR_PROXY_PROTOCOL_VERSION } from '../vector/proxy-protocol.ts';
import { BUILTIN_VECTOR_ENGINES } from '../vector/engine-names.ts';
import { isRecord } from './manifest-assert.ts';

export interface UnifiedVectorEngineManifest {
  /** What `ORACLE_VECTOR_DB` or `adapter` says. Lowercase letters, digits and `-`; not a built-in engine's name. */
  name: string;
  protocol?: typeof VECTOR_PROXY_PROTOCOL_VERSION;
  endpoint?: string;
}

const ENGINE_NAME_RE = /^[a-z][a-z0-9-]*$/;

/** Throws with the field that is wrong. */
export function validateVectorEngineManifests(engines: unknown[]): void {
  const seen = new Set<string>();
  for (const engine of engines) {
    if (!isRecord(engine) || typeof engine.name !== 'string' || !ENGINE_NAME_RE.test(engine.name)) {
      throw new Error(`vectorEngines[].name must match ${ENGINE_NAME_RE}, got: ${JSON.stringify(isRecord(engine) ? engine.name : engine)}`);
    }
    if ((BUILTIN_VECTOR_ENGINES as readonly string[]).includes(engine.name)) throw new Error(`vectorEngines.${engine.name} is a built-in engine name`);
    if (seen.has(engine.name)) throw new Error(`vectorEngines.${engine.name} is declared twice`);
    seen.add(engine.name);
    if (engine.protocol !== undefined && engine.protocol !== VECTOR_PROXY_PROTOCOL_VERSION) {
      throw new Error(`vectorEngines.${engine.name}.protocol must be ${VECTOR_PROXY_PROTOCOL_VERSION}, got: ${JSON.stringify(engine.protocol)}`);
    }
    if (engine.endpoint !== undefined && (typeof engine.endpoint !== 'string' || !/^https?:\/\//.test(engine.endpoint))) {
      throw new Error(`vectorEngines.${engine.name}.endpoint must be an http(s) URL`);
    }
  }
}
