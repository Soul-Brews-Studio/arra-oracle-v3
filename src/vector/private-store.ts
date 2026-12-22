/**
 * A private space's own vector store (#3436): the general opener (lance-store.ts) behind the space's token.
 *
 * Reads for search (private-search.ts) and for the person-run commands (src/cli/private-store/), one change, for the job
 * that works off the list (private-catch-up.ts), and the lock a backup or a restore holds.
 * Every call asks again for the token mark, the switch and the folder: a store handed on to other work does not answer
 * there. Whatever is wrong, the caller gets VectorStoreUnavailable, and never the shared store.
 */
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { changeLanceTable, underStoreLock, type LanceChange } from './lance-change.ts';
import { lanceStoreInPrivateRoot, type LanceHit, type LanceStore, type LanceStoreSpec } from './lance-store.ts';
import { PrivateEmbedder } from './private-embedder.ts';
import { privateVectorSpace, type PrivateVectorSpace } from './private-vector-space.ts';
import { VectorStoreUnavailable } from './store-unavailable.ts';

export const PRIVATE_COLLECTION = 'private_docs';
export interface PrivateStore {
  count(): Promise<number>;
  /** The id of every row; each is checked for this space's stamp. */
  ids(): Promise<string[]>;
  /** Nearest rows stamped with this space. The caller still checks each id against the space's own documents. */
  search(text: string, limit: number): Promise<LanceHit[]>;
}

export const privateStoreFor = (spaceId: string): Promise<PrivateStore> => storeAt(spaceId);

/** A copy of the space's store in another folder (a backup being made, a restore being staged), behind the same token. */
export const privateStoreCopy = (spaceId: string, dir: string): Promise<PrivateStore> => storeAt(spaceId, dir);

/** Holds the store's write lock while `work` runs: nothing changes the folder meanwhile. */
export const underPrivateStoreLock = async <T>(spaceId: string, work: (dir: string) => Promise<T>): Promise<T> => {
  const { dir } = openSpace(spaceId);
  return underStoreLock(dir, () => work(dir));
};

async function storeAt(spaceId: string, copyDir?: string): Promise<PrivateStore> {
  const at = () => { const space = openSpace(spaceId); return copyDir ? { ...space, dir: copyDir } : space; };
  // Not a row to skip: something wrote where only this space may write.
  const own = <T extends { metadata: Record<string, unknown> }>(rows: T[], id: string): T[] => {
    if (rows.some((row) => row.metadata.tenant_id !== id)) throw new VectorStoreUnavailable('the vector store holds a row that is not of this space');
    return rows;
  };
  await openStore(at());
  return {
    count: async () => (await openStore(at())).count(),
    ids: async () => {
      const space = at();
      return own(await (await openStore(space)).rows(), space.id).map((row) => row.id);
    },
    search: async (text, limit) => {
      const space = at();
      return own(await (await openStore(space)).search(text, limit), space.id);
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
