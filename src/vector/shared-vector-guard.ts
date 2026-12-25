/**
 * The shared vector store and the shared embedder refuse a private space (#3436).
 *
 * A private space (ORACLE_PRIVATE_SPACES) keeps its text out of the shared store: its question is not embedded with
 * the shared embedder and not searched in the shared store, and nothing of it is written there. The rule sits here,
 * at the one place both are obtained (createVectorStore and its embedder in factory.ts), so a route written later is
 * covered without knowing the rule. It is checked when a method is CALLED, not when the store is made: stores are
 * cached and shared between requests, and callers make them outside the request's space on purpose.
 *
 * Deny by default: every method of the store is refused except the few in OPEN, which carry no text and return no
 * rows. A method an adapter gains later is refused until it is added there. A route turns the refusal into a
 * keyword-only answer where it has one; otherwise it reaches the client as a 400 (`status` below).
 *
 * To everybody else a method that gives rows leaves out the old vectors of removed copies (removed-copies.ts).
 */
import { currentTenantId, tenantIdFromHeaders } from '@/middleware/tenant.ts';
import { isPrivateSpace, PRIVATE_SPACE_KEYWORD_ONLY } from '@/middleware/private-spaces.ts';
import { givesRows, withoutRemoved } from './removed-copies.ts';
import type { EmbeddingProvider, VectorStoreAdapter } from './types.ts';

export const SHARED_VECTOR_REFUSED = 'private_space_shared_vector_refused';

export class PrivateSpaceSharedVectorRefused extends Error {
  readonly status = 400;
  readonly code = SHARED_VECTOR_REFUSED;
  constructor(readonly what: string) {
    super(`${PRIVATE_SPACE_KEYWORD_ONLY} (${what})`);
    this.name = 'PrivateSpaceSharedVectorRefused';
  }
}

export function isSharedVectorRefusal(error: unknown): error is PrivateSpaceSharedVectorRefused {
  return error instanceof PrivateSpaceSharedVectorRefused || (error as { code?: unknown } | null)?.code === SHARED_VECTOR_REFUSED;
}

/** The refusal for the space this call runs in, or null when it is not a private space. */
export function sharedVectorRefusal(what: string): PrivateSpaceSharedVectorRefused | null {
  return isPrivateSpace(currentTenantId()) ? new PrivateSpaceSharedVectorRefused(what) : null;
}

export function assertSharedVectorAllowed(what: string): void {
  const refusal = sharedVectorRefusal(what);
  if (refusal) throw refusal;
}

/** For code that runs before the space is in context (the gateway): does the request itself name a private space? Unreadable credentials count as yes. */
export function requestNamesPrivateSpace(request: Request): boolean {
  if (isPrivateSpace(currentTenantId())) return true;
  try { return isPrivateSpace(tenantIdFromHeaders(request.headers)); } catch { return true; }
}

/** No text in, no rows out: lifecycle and counts. Everything else is refused for a private space. */
const OPEN = new Set<PropertyKey>(['connect', 'close', 'getStats', 'getStatsStrict', 'getCollectionInfo']);

const WHOLE = Symbol('the store with everything in it');
/** For whoever takes vectors out: also what no reader gets. */
export function wholeStore<T extends object>(store: T): T {
  assertSharedVectorAllowed('the whole store');
  return (store as { [WHOLE]?: T })[WHOLE] ?? store;
}

export function guardSharedStore<T extends object>(store: T): T {
  return new Proxy(store, {
    get(target, prop) {
      if (prop === WHOLE) return target;
      const value = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      if (OPEN.has(prop)) return value.bind(target);
      return (...args: unknown[]) => {
        const refusal = sharedVectorRefusal(`store.${String(prop)}`);
        if (refusal) return Promise.reject(refusal);
        return givesRows(prop) ? withoutRemoved(target as VectorStoreAdapter, String(prop), args) : value.apply(target, args);
      };
    },
  });
}

/** Every other property of the embedder passes through unchanged; only `embed`, the call that carries text, is checked. */
export function guardSharedEmbedder<T extends EmbeddingProvider>(embedder: T): T {
  return new Proxy(embedder, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      if (prop !== 'embed') return value.bind(target);
      return (...args: unknown[]) => {
        const refusal = sharedVectorRefusal('embed');
        return refusal ? Promise.reject(refusal) : value.apply(target, args);
      };
    },
  });
}
