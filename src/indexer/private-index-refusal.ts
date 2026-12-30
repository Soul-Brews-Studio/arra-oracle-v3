/** A private space is keyword-only (#3383): a vector index run for it embeds nothing and writes no manifest rows. */
import { privateTenantWrite } from './private-docs.ts';

export const PRIVATE_NO_VECTOR_INDEX = 'private space is keyword-only: no vector index (#3383)';

/** The 409 body when this run's tenant is a private space, else null. */
export function privateIndexRefusal(): { error: string } | null {
  return privateTenantWrite() ? { error: PRIVATE_NO_VECTOR_INDEX } : null;
}
