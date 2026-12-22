/**
 * What a plugin hands `host.vector` to write, made plain before anything is checked (#3388). The ownership check, the store
 * and a later read must all see the same id and the same stamp:
 *   - an id is a non-empty primitive string with no lone surrogate (a store would save that as U+FFFD: checked as one id,
 *     stored as another). Anything else refuses the whole call. The ids are copied, so a caller that changes its array
 *     after the check does not change what is written or deleted.
 *   - metadata keeps only its own string, finite-number and boolean values: no nested object, no function (a `toJSON`
 *     would replace the whole metadata, stamp included, when the store serialises it).
 *   - `tenant_id`, `tenantId` and `tenant` are the server's to say: the plugin's are dropped and `tenant_id` is the caller's space.
 */
type Value = string | number;
const TENANT_KEYS = ['tenant_id', 'tenantId', 'tenant'];
const wellFormed = (text: string) => !/\p{Surrogate}/u.test(text);

export function plainIds(ids: unknown, call: string, done: string): string[] {
  if (!Array.isArray(ids)) throw new Error(`host.vector.${call} needs an array`);
  return ids.map((id) => {
    if (typeof id !== 'string' || !id || !wellFormed(id)) throw new Error(`host.vector.${call}: every id must be a non-empty, well-formed string; ${done} (#3388)`);
    return id;
  });
}

/** The plain values of `metadata`, the plugin's tenant keys still in (a private tag is looked at before they go). */
export function plainMetadata(metadata: unknown): Record<string, Value> {
  const out: Record<string, Value> = {};
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return out;
  for (const key of Object.keys(metadata)) {
    const value = (metadata as Record<string, unknown>)[key];
    if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) out[key] = value as Value;
  }
  return out;
}

/** `metadata` without any tenant key of the plugin's, stamped with `tenant`. */
export function stamped(metadata: Record<string, Value>, tenant: string): Record<string, Value> {
  return { ...Object.fromEntries(Object.entries(metadata).filter(([key]) => !TENANT_KEYS.includes(key))), tenant_id: tenant };
}
