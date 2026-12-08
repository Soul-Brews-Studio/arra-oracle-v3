/**
 * The `embedder` block of plugin.json (#3125): "this plugin's server speaks the embedder contract"
 * (docs/design/embedder-contract.md). With a `server` block too, the loader registers it as the embedding
 * service `embed:<plugin>` (embedder-registration.ts).
 *
 *   "embedder": { "contract": 1, "models": [{ "name": "bge-m3", "dimensions": 1024 }] }
 */
export interface UnifiedEmbedderManifest {
  /** Version of the HTTP contract the server speaks. Core speaks 1. */
  contract: number;
  /** The models the service offers, as a hint for the Studio and for the registry's default model. */
  models: Array<{ name: string; dimensions: number }>;
}

export const EMBEDDER_CONTRACT_VERSION = 1;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Throws with the field that is wrong. `undefined` (no block) is fine. */
export function validateEmbedderManifest(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value)) throw new Error('embedder must be an object');
  if (value.contract !== EMBEDDER_CONTRACT_VERSION) throw new Error(`embedder.contract must be ${EMBEDDER_CONTRACT_VERSION}, got: ${JSON.stringify(value.contract)}`);
  if (!Array.isArray(value.models)) throw new Error('embedder.models must be an array');
  for (const model of value.models) {
    if (!isRecord(model) || typeof model.name !== 'string' || !model.name.trim()) throw new Error('embedder.models[].name must be a string');
    if (!Number.isInteger(model.dimensions) || (model.dimensions as number) < 1) throw new Error(`embedder.models.${model.name}.dimensions must be a positive integer`);
  }
}
