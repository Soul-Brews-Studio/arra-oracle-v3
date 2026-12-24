/**
 * What a plugin hands `host.vector` to write, made plain before anything is checked (#3388). The ownership check, the store
 * and a later read must all see the same id and the same stamp:
 *   - an id is a non-empty primitive string with no lone surrogate (a store would save that as U+FFFD: checked as one id,
 *     stored as another). Anything else refuses the whole call. The ids are copied, so a caller that changes its array
 *     after the check does not change what is written or deleted.
 *     An id that is too long or has too many chunk and entity parts is refused for a write (`strangeId`, private-docs.ts); one stored before can still be deleted.
 *   - a document is rebuilt as exactly `{ id, document, metadata, vector? }` (`plainDocuments`): what the store serialises
 *     is ours, so a field or method the plugin added (a document-level `toJSON`, an array with its own `map`) changes nothing.
 *   - metadata keeps only its own string, finite-number and boolean values: no nested object, no function (a `toJSON`
 *     would replace the whole metadata, stamp included, when the store serialises it).
 *   - `tenant_id`, `tenantId` and `tenant` are the server's to say: the plugin's are dropped and `tenant_id` is the caller's space.
 */
import { MAX_ID_LENGTH, MAX_ID_PARTS, strangeId } from '@/indexer/private-docs.ts';

type Value = string | number;
export type PlainDocument = { id: string; document: string; metadata: Record<string, Value>; vector?: number[] };
const TENANT_KEYS = ['tenant_id', 'tenantId', 'tenant'];
const wellFormed = (text: string) => !/\p{Surrogate}/u.test(text);

function plainId(id: unknown, call: string, done: string): string {
  if (typeof id !== 'string' || !id || !wellFormed(id)) throw new Error(`host.vector.${call}: every id must be a non-empty, well-formed string; ${done} (#3388)`);
  return id;
}

export function plainIds(ids: unknown, call: string, done: string): string[] {
  if (!Array.isArray(ids)) throw new Error(`host.vector.${call} needs an array`);
  const out: string[] = [];
  for (let i = 0, n = ids.length; i < n; i++) out.push(plainId(ids[i], call, done));
  return out;
}

/** A plain array of finite numbers, or undefined when the plugin gave no vector. Anything else refuses the call. */
function plainVector(vector: unknown, done: string): number[] | undefined {
  if (vector === undefined || vector === null) return undefined;
  if (!Array.isArray(vector) && !(ArrayBuffer.isView(vector) && !(vector instanceof DataView))) throw new Error(`host.vector.addDocuments: a vector must be an array of finite numbers; ${done} (#3388)`);
  const from = vector as ArrayLike<unknown>, out: number[] = [];
  for (let i = 0, n = from.length; i < n; i++) {
    const value = from[i];
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`host.vector.addDocuments: a vector must be an array of finite numbers; ${done} (#3388)`);
    out.push(value);
  }
  return out.length > 0 ? out : undefined;
}

/**
 * The documents as the store gets them: exactly `{ id, document, metadata, vector? }`, each a new plain object in a new plain
 * array. Every field is read ONCE, by index and by name; no method of the plugin's array or objects is called (its own
 * `map`, `toJSON`, iterator or `toString` never runs), and no other field is carried over.
 */
export function plainDocuments(documents: unknown, done: string, dropped?: Set<string>): PlainDocument[] {
  if (!Array.isArray(documents)) throw new Error('host.vector.addDocuments needs an array');
  const out: PlainDocument[] = [];
  for (let i = 0, n = documents.length; i < n; i++) {
    const given: unknown = documents[i];
    if (!given || typeof given !== 'object') throw new Error(`host.vector.addDocuments: every document must be an object; ${done} (#3388)`);
    const d = given as Record<string, unknown>;
    const id = plainId(d.id, 'addDocuments', done);
    if (strangeId(id)) throw new Error(`host.vector.addDocuments: an id takes at most ${MAX_ID_LENGTH} characters and ${MAX_ID_PARTS} chunk or entity parts; ${done}`);
    const text = d.document;
    if (typeof text === 'object' && text !== null || typeof text === 'function' || typeof text === 'symbol') throw new Error(`host.vector.addDocuments: every document text must be a string; ${done} (#3388)`);
    const vector = plainVector(d.vector, done);
    out.push({ id, document: text === undefined || text === null ? '' : String(text), metadata: plainMetadata(d.metadata, dropped), ...(vector ? { vector } : {}) });
  }
  return out;
}

/** The plain values of `metadata`, the plugin's tenant keys still in (a private tag is looked at before they go). */
export function plainMetadata(metadata: unknown, dropped?: Set<string>): Record<string, Value> {
  const out: Record<string, Value> = {};
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return out;
  for (const key of Object.keys(metadata)) {
    const value = (metadata as Record<string, unknown>)[key];
    if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) out[key] = value as Value;
    else if (value !== undefined) dropped?.add(key.slice(0, 60)); // null, arrays, objects, functions: not stored, and said so by the caller
  }
  return out;
}

/** `metadata` without any tenant key of the plugin's, stamped with `tenant`. */
export function stamped(metadata: Record<string, Value>, tenant: string): Record<string, Value> {
  return { ...Object.fromEntries(Object.entries(metadata).filter(([key]) => !TENANT_KEYS.includes(key))), tenant_id: tenant };
}
