/** The vector stores' step of a shutdown. It waits briefly: the database step that follows must not depend on a store. */
import { closeCachedVectorStores } from '@/vector/factory.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { within } from '@/vector/lance-inflight.ts';
import { SHUTDOWN_STORE_WAIT_MS } from './shutdown.ts';

export async function closeStoresForShutdown(close = (): Promise<unknown> => Promise.all([closeCachedVectorStores(), closeLanceStores()])): Promise<void> {
  if (!(await within(close(), SHUTDOWN_STORE_WAIT_MS))) {
    console.warn(`[Shutdown] a vector store is still busy after ${SHUTDOWN_STORE_WAIT_MS} ms: the process ends with it open`);
  }
}
