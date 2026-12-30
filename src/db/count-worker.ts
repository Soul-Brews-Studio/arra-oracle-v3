// Runs the counts that /api/health shows on their own thread and their own read-only connection, so counting
// a few hundred thousand rows never stops the server thread (6-15 s per count on the 248k-doc test hub, seen as
// eventLoop.blocked with ORACLE_OTEL=1). In: { id, kind, path, tenantId, arg }. Out: { id, value } or { id, error }.
import { Database } from 'bun:sqlite';
import { countEntityCoverage } from '../search/entity-coverage-count.ts';
import { countDashboardConcepts } from '../dashboard/concept-counts.ts';
import { countDocumentStats } from './document-stats.ts';
import { countDocsBySource, countDocumentInventory, countFilesByType, countSpace } from './document-inventory.ts';
import { buildMap3dBody } from './map3d-body.ts';
import { countFtsRows } from './fts-counts-core.ts';
import { readOracleActivity } from './oracle-activity.ts';
import { withBusyTimeout } from './busy-timeout.ts';

declare const self: Worker;
const COUNTS = {
  entityCoverage: (db: Database, tenantId?: string) => countEntityCoverage(db, tenantId),
  documentStats: (db: Database, tenantId?: string) => countDocumentStats(db, tenantId),
  // GET /api/dashboard/summary's concept totals: every document's concepts column (src/dashboard/cached-concepts.ts).
  dashboardConcepts: (db: Database, tenantId?: string) => countDashboardConcepts(db, tenantId ?? 'default'),
  // GET /api/stats and the dashboard summary's document totals (src/db/cached-inventory.ts).
  documentInventory: (db: Database, tenantId?: string) => countDocumentInventory(db, tenantId),
  // arg: the Studio space of GET /api/stats?space= (`self` or `hub:<name>`).
  spaceCounts: (db: Database, tenantId?: string, arg?: unknown) => countSpace(db, String(arg), tenantId),
  // GET /api/arra/spaces: live documents per source for one tenant.
  sourceCounts: (db: Database, tenantId?: string) => countDocsBySource(db, tenantId ?? 'default'),
  // GET /api/stats by_type_files: distinct files per type.
  filesByType: (db: Database, tenantId?: string) => countFilesByType(db, tenantId),
  // GET /api/map3d: the globe's JSON text (src/db/map3d-body.ts).
  map3dBody: (db: Database, tenantId?: string) => buildMap3dBody(db, tenantId),
  // GET /api/health's FTS line (src/db/fts-counts.ts).
  ftsCounts: (db: Database) => countFtsRows(db),
  // arg: the window in hours. GET /api/oracles (src/db/oracle-activity.ts): groups every document by project.
  oracleActivity: (db: Database, tenantId?: string, arg?: unknown) => readOracleActivity(db, tenantId, Number(arg)),
  // GET /api/health's warning about private notes an older build left outside (src/server/private-notes-left.ts). Loaded only when asked.
  // arg: the server's notes root.
  privateNotesLeft: async (db: Database, _tenantId?: string, arg?: unknown) => {
    const { root } = arg as { root: string };
    const { ownVectorFiles } = await import('../cli/notes/vector-files.ts');
    const closed = (await import('../indexer/closed-notes.ts')).findClosed(db, root);
    return { closed, left: (await import('../cli/notes/left-count.ts')).countPrivateLeft(db, root, await ownVectorFiles()) };
  },
} as const;
export type CountKind = keyof typeof COUNTS;
const connections = new Map<string, Database>();

self.onmessage = async (event: MessageEvent<{ id: number; kind: CountKind; path: string; tenantId?: string; arg?: unknown; spaces: string }>) => {
  const { id, kind, path, tenantId, arg, spaces } = event.data;
  process.env.ORACLE_PRIVATE_SPACES = spaces; // what a worker does not see when it was set after the start: every count leaves closed notes out
  try {
    let db = connections.get(path);
    if (!db) { db = withBusyTimeout(new Database(path, { readonly: true })); connections.set(path, db); }
    self.postMessage({ id, value: await COUNTS[kind](db, tenantId, arg) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
