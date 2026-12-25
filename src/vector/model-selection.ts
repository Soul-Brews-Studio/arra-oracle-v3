import { primaryModelKey } from './primary-model.ts';

/**
 * The collection keys a search asks. `multi` is every key in `models` (the enabled collections), the primary first
 * so it wins ties, then the rest in config order (#3176). A fixed bge-m3/nomic/qwen3 list used to come first, so the
 * collection marked primary (gemma-ane) was just an "extra" behind it.
 */
export function selectVectorSearchModelKeys(
  model: string | undefined,
  models: Record<string, unknown>,
  primary: string = primaryModelKey(models),
): Array<string | undefined> {
  if (model !== 'multi') return [model && hasModel(models, model) ? model : undefined];

  const keys = Object.keys(models);
  const selected = hasModel(models, primary) ? [primary, ...keys.filter((key) => key !== primary)] : keys;
  return selected.length > 0 ? selected : [undefined];
}

function hasModel(models: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(models, key);
}
