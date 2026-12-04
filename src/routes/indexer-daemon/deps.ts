import type Database from 'bun:sqlite';
import type { WorkerEvent } from '../../indexer/worker.ts';

export interface DaemonApiDeps {
  db: Database;
  models: Record<string, { collection: string }>;
  isShuttingDown: () => boolean;
  requestShutdown: () => void;
  /** Subscribe to live worker events. Returns an unsubscribe function. */
  subscribe: (cb: (ev: WorkerEvent) => void) => () => void;
}

/**
 * What a route is built with before the daemon hands it real deps (the load-time default build). The
 * handlers only read deps when a request arrives, so this is never dereferenced by a served request.
 */
export const NO_DEPS = {} as DaemonApiDeps;

export interface IndexingJobRow {
  id: string;
  doc_id: string;
  model_key: string;
  collection: string;
  status: string;
  attempts: number;
  created_at: number;
  claimed_at: number | null;
  finished_at: number | null;
  error: string | null;
}

/**
 * Simple pub-sub bus for worker events. Daemon entrypoint creates one,
 * passes `publish` to each worker's `onEvent`, and `subscribe` to the API.
 */
export interface EventBus<E> {
  publish: (ev: E) => void;
  subscribe: (cb: (ev: E) => void) => () => void;
}

export function makeEventBus<E>(): EventBus<E> {
  const subs = new Set<(ev: E) => void>();
  return {
    publish: (ev) => {
      for (const cb of subs) {
        try { cb(ev); } catch { /* don't let one subscriber kill the others */ }
      }
    },
    subscribe: (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
}
