/**
 * The default embedding model: the collection marked `primary: true` in vector-server.json (#3172).
 *
 * Every "no model given" path asks here instead of writing the literal `'bge-m3'`, so
 * `oracle_vector_set { collection, primary: true }` changes what search, indexing and the SDK use.
 * config.ts keeps exactly one `primary` collection; this only reads it.
 */
import { configPath, loadVectorConfig } from './config.ts';

/** The literal that stood in for "primary" before #3172; it is still the fallback when none is marked. */
export const FALLBACK_MODEL_KEY = 'bge-m3';

export function loadActiveVectorConfig(): ReturnType<typeof loadVectorConfig> {
  const dataDir = process.env.ORACLE_DATA_DIR;
  return loadVectorConfig(dataDir ? configPath(dataDir) : configPath());
}

/**
 * The key a model-less call should use. `models` is the registry the caller already holds
 * (disabled collections are not in it); the primary one wins when it is there, else `bge-m3`,
 * else the first key. With nothing configured it answers `bge-m3`, the zero-config default.
 */
export function primaryModelKey(
  models?: Record<string, unknown>,
  cfg: ReturnType<typeof loadVectorConfig> = loadActiveVectorConfig(),
): string {
  const primary = Object.entries(cfg?.collections ?? {}).find(([, col]) => col.primary)?.[0];
  const keys = models ? Object.keys(models) : Object.entries(cfg?.collections ?? {}).filter(([, col]) => col.enabled !== false).map(([key]) => key);
  if (primary && keys.includes(primary)) return primary;
  if (keys.includes(FALLBACK_MODEL_KEY)) return FALLBACK_MODEL_KEY;
  return keys[0] ?? FALLBACK_MODEL_KEY;
}
