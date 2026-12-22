/**
 * A private space's own vector store (#3436): the general opener (lance-store.ts) behind the space's token.
 *
 * Nothing calls this yet; search and learn get it in the next step. It gives out two reads only. Every call asks again
 * for the token mark, the switch and the folder: a store handed on to other work does not answer there. Whatever is
 * wrong, the caller gets VectorStoreUnavailable, and never the shared store.
 */
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { lanceStoreInPrivateRoot, type LanceHit, type LanceStore } from './lance-store.ts';
import { PrivateEmbedder } from './private-embedder.ts';
import { privateVectorSpace, type PrivateVectorSpace } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export const PRIVATE_COLLECTION = 'private_docs';
export interface PrivateStore {
  count(): Promise<number>;
  /** Nearest rows stamped with this space. The caller still checks each id against the space's own documents. */
  search(text: string, limit: number): Promise<LanceHit[]>;
}

export async function privateStoreFor(spaceId: string): Promise<PrivateStore> {
  await openStore(openSpace(spaceId));
  return {
    count: async () => (await openStore(openSpace(spaceId))).count(),
    search: async (text, limit) => {
      const space = openSpace(spaceId);
      const hits = await (await openStore(space)).search(text, limit);
      return hits.filter((hit) => hit.metadata.tenant_id === space.id);
    },
  };
}

/** The mark first: no path is built and no disk is read without the space's token. */
function openSpace(spaceId: string): PrivateVectorSpace {
  if (!privateTokenAccepted(spaceId)) throw new VectorStoreUnavailable('the space was not opened with its token');
  const rule = privateVectorSpace(spaceId);
  if (!rule.on) throw new VectorStoreUnavailable(rule.reason);
  return rule.space;
}

const openStore = ({ dir, embedUrl, embedModel }: PrivateVectorSpace): Promise<LanceStore> => lanceStoreInPrivateRoot({
  dir, collection: PRIVATE_COLLECTION, embedder: new PrivateEmbedder(embedUrl, embedModel), model: embedModel, ownerOnly: true,
});
