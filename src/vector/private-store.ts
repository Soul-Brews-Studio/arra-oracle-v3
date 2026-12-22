/**
 * A private space's own vector store (#3436): the general opener (lance-store.ts) behind the space's token.
 *
 * Two reads, for search (private-search.ts), and one change, for the job that works off the list (private-catch-up.ts).
 * Every call asks again for the token mark, the switch and the folder: a store handed on to other work does not answer
 * there. Whatever is wrong, the caller gets VectorStoreUnavailable, and never the shared store.
 */
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { changeLanceTable, type LanceChange } from './lance-change.ts';
import { assertStoresMayOpen, lanceStoreInPrivateRoot, type LanceHit, type LanceStore, type LanceStoreSpec } from './lance-store.ts';
import { PrivateEmbedder } from './private-embedder.ts';
import { privateVectorSpace, type PrivateVectorSpace } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export { assertStoresMayOpen }; // the job asks before every look at the database: after shutdown it writes nothing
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
      // Not a row to skip: something wrote where only this space may write.
      if (hits.some((hit) => hit.metadata.tenant_id !== space.id)) throw new VectorStoreUnavailable('the vector store holds a row that is not of this space');
      return hits;
    },
  };
}

/** The space is switched on and this call showed its token. Without that nothing about a private space changes. */
export const privateVectorsOpen = (spaceId: string | undefined): boolean =>
  spaceId !== undefined && privateTokenAccepted(spaceId) && privateVectorSpace(spaceId).on;

/** Embeds `texts`, then writes them and removes `gone` in one guarded step. */
export async function changePrivateStore(spaceId: string, change: { texts: Array<{ id: string; text: string }> } & Pick<LanceChange, 'gone' | 'still' | 'done'>): Promise<void> {
  const { texts, ...rest } = change, before = specOf(openSpace(spaceId));
  const vectors = texts.length ? await before.embedder.embed(texts.map(({ text }) => text), 'passage') : [];
  const space = openSpace(spaceId); // again: embedding can take seconds
  await changeLanceTable(specOf(space), { ...rest, stamp: space.id, rows: texts.map(({ id }, i) => ({ id, vector: vectors[i]! })) });
}

/** The mark first: no path is built and no disk is read without the space's token. */
function openSpace(spaceId: string): PrivateVectorSpace {
  if (!privateTokenAccepted(spaceId)) throw new VectorStoreUnavailable('the space was not opened with its token');
  const rule = privateVectorSpace(spaceId);
  if (!rule.on) throw new VectorStoreUnavailable(rule.reason);
  return rule.space;
}

const specOf = ({ dir, embedUrl, embedModel }: PrivateVectorSpace): LanceStoreSpec => ({
  dir, collection: PRIVATE_COLLECTION, embedder: new PrivateEmbedder(embedUrl, embedModel), model: embedModel, ownerOnly: true,
});

const openStore = (space: PrivateVectorSpace): Promise<LanceStore> => lanceStoreInPrivateRoot(specOf(space));
