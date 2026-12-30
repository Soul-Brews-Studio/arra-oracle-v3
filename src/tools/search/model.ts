/**
 * `oracle_search { model }` is checked when the call arrives, not by an enum in the tool definition (#3175):
 * the choices are the collections in vector-server.json plus `multi`, the rule of `GET /api/v1/search`
 * (src/routes/search/model-key.ts), so a collection added with `oracle_vector_set` is searchable at once.
 */
import { parseOptionalSearchModel } from '@/routes/search/model-key.ts';
import { getEmbeddingModels } from '@/vector/factory.ts';

/** The model to search with, or undefined for the primary collection. Throws, listing the known keys, for an unknown one. */
export function checkSearchModel(value: unknown, models: Record<string, unknown> = getEmbeddingModels()): string | undefined {
  const parsed = parseOptionalSearchModel(value, models as ReturnType<typeof getEmbeddingModels>);
  if (parsed.ok) return parsed.value;
  throw new Error(`${parsed.error}. Known models: ${[...Object.keys(models), 'multi'].join(', ')}`);
}
