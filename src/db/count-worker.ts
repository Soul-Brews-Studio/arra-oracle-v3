// Runs the counts that /api/health shows on their own thread and their own read-only connection, so counting
// a few hundred thousand rows never stops the server thread (6-15 s per count on the 248k-doc test hub, seen as
// eventLoop.blocked with ORACLE_OTEL=1). In: { id, kind, path, tenantId }. Out: { id, value } or { id, error }.
import { Database } from 'bun:sqlite';
import { countEntityCoverage } from '../search/entity-coverage-count.ts';
import { countDocumentStats } from './document-stats.ts';

declare const self: Worker;
const COUNTS = { entityCoverage: countEntityCoverage, documentStats: countDocumentStats } as const;
export type CountKind = keyof typeof COUNTS;
const connections = new Map<string, Database>();

self.onmessage = (event: MessageEvent<{ id: number; kind: CountKind; path: string; tenantId?: string }>) => {
  const { id, kind, path, tenantId } = event.data;
  try {
    let db = connections.get(path);
    if (!db) { db = new Database(path, { readonly: true }); connections.set(path, db); }
    self.postMessage({ id, value: COUNTS[kind](db, tenantId) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
