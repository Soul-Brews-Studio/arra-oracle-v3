// Shared by the export core routes (collections-list.ts, documents-get.ts): connections, table reads and the
// standalone export engine.
import { getTableName } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '../../config.ts';
import { introspectDrizzleTables } from '../../cli/commands/backup.ts';
import { isMissingTableError } from '../../db/errors.ts';
import type { DatabaseConnection } from '../../db/index.ts';
import { createStorageBackend } from '../../storage/registry.ts';
import {
  normalizeRecords,
  type ExportRecord,
} from './format.ts';
import { tenantWhereFor } from './tenant.ts';

type ExportTable = ReturnType<typeof introspectDrizzleTables>[number];
type QueryConnection = Pick<DatabaseConnection, 'db' | 'sqlite'>;
type ExportEngine = {
  exportOracleData(options: Record<string, unknown>): Promise<Record<string, unknown>>;
  readOracleV2Documents(connection: Pick<DatabaseConnection, 'sqlite'>): ExportRecord[];
};

export interface ExportCoreRoutesDeps {
  connection?: DatabaseConnection;
  outputDir?: string;
  now?: () => Date;
  idGenerator?: () => string;
}

export type ExportRunBody = {
  outputDir?: string;
};

const exporterUrl = new URL('../../../tools/export-app/exporter.ts', import.meta.url).href;

export async function loadExportEngine(): Promise<ExportEngine> {
  return await import(exporterUrl) as ExportEngine;
}

export function openConnection(deps: ExportCoreRoutesDeps): { connection: QueryConnection; close?: () => void } {
  if (deps.connection) return { connection: deps.connection };
  const storage = createStorageBackend({ readonly: true });
  return { connection: { db: storage.db, sqlite: storage.sqlite }, close: () => storage.close() };
}

function tableMap(): Map<string, ExportTable> {
  return new Map(introspectDrizzleTables().map((table) => [getTableName(table), table]));
}

function selectRows(connection: QueryConnection, table: ExportTable): ExportRecord[] {
  try {
    const query = (connection.db as any).select().from(table).$dynamic();
    const where = tenantWhereFor(table);
    return normalizeRecords((where ? query.where(where) : query).all() as ExportRecord[]);
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

export function readCollectionRows(connection: QueryConnection, collection: string): ExportRecord[] | null {
  const table = tableMap().get(collection);
  return table ? selectRows(connection, table) : null;
}

export function collectionSummary(connection: QueryConnection) {
  return [...tableMap()].map(([name, table]) => ({
    name,
    rowCount: selectRows(connection, table).length,
    documentsUrl: `/api/v1/export/documents/${encodeURIComponent(name)}`,
  }));
}

function defaultOutputRoot(): string {
  return path.join(ORACLE_DATA_DIR, 'export-app', 'http');
}

function resolveOutputDir(deps: ExportCoreRoutesDeps, body: ExportRunBody): { outputDir: string; jobId: string } {
  const jobId = deps.idGenerator?.() ?? randomUUID();
  if (body.outputDir?.trim()) return { outputDir: path.resolve(body.outputDir), jobId };
  return { outputDir: path.join(deps.outputDir ?? defaultOutputRoot(), jobId), jobId };
}

/**
 * The standalone export engine run. It used to be core's POST /api/export/run, but history.ts declared the same
 * route later in the same app and won: the server has only ever served history's. Kept as a handler so its
 * behaviour stays tested (tests/http/export/core.test.ts) without declaring the route twice.
 */
export async function runExportEngine(deps: ExportCoreRoutesDeps, body: unknown, set: { status?: unknown }) {
  const runBody = (body ?? {}) as ExportRunBody;
  const { outputDir, jobId } = resolveOutputDir(deps, runBody);
  try {
    const { exportOracleData } = await loadExportEngine();
    const result = await exportOracleData({
      outputDir,
      connection: deps.connection,
      now: deps.now,
      progress: () => {},
    });
    return { success: true, jobId, ...result };
  } catch (error) {
    set.status = 500;
    return { error: 'Export run failed', message: error instanceof Error ? error.message : String(error) };
  }
}
