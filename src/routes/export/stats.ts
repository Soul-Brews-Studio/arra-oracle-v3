import type { Database } from 'bun:sqlite';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '../../config.ts';
import { sqlite as defaultSqlite, type DatabaseConnection } from '../../db/index.ts';
import { introspectDrizzleTables } from '../../cli/commands/backup.ts';
import { countOnWorker, workerAvailable } from '../../db/background-count.ts';
import { measureExportSize, type ExportSize } from '../../db/export-size.ts';

type DumpTable = ReturnType<typeof introspectDrizzleTables>[number];
type QueryConnection = Pick<DatabaseConnection, 'sqlite'>;

export interface ExportStats {
  collections: number;
  totalDocs: number;
  totalSize: string;
  lastExport?: Date;
}

export interface ExportStatsDeps {
  connection?: QueryConnection;
  exportDir?: string;
}

const quoteIdent = (name: string) => `"${name.replaceAll('"', '""')}"`;

/*
 * Rows and export size are computed inside SQLite, one aggregate per table. The route used to select every row
 * of every table into memory and JSON.stringify each table whole, which answered 500 "Out of memory" on a 4 GB
 * database (12.4 M rows, 2026-12-04). The aggregate still scans every row (17-37 s there), so it runs on the
 * count worker (src/db/count-worker.ts) and the answer is kept for SIZE_TTL_MS.
 *
 * The byte count is what JSON.stringify gives for the rows Drizzle returns: keys are the property names, text
 * and numbers json_quote()d, JSON columns minified, booleans true/false, timestamps an ISO string. A blob counts
 * as a Buffer would ({"type":"Buffer","data":[..]}), about 4 bytes a byte; no exported table has one today.
 */
function jsonBytesSql(ident: string, columnType: string): string {
  if (columnType.includes('Blob')) return `CASE WHEN ${ident} IS NULL THEN 4 ELSE 27 + 4 * length(${ident}) END`;
  if (columnType === 'SQLiteBoolean') return `CASE WHEN ${ident} IS NULL OR ${ident} THEN 4 ELSE 5 END`;
  if (columnType === 'SQLiteTimestamp') return `CASE WHEN ${ident} IS NULL THEN 4 ELSE 26 END`;
  if (columnType === 'SQLiteTextJson') {
    return `CASE WHEN json_valid(${ident}) THEN length(CAST(json(${ident}) AS BLOB)) ELSE length(CAST(json_quote(${ident}) AS BLOB)) END`;
  }
  return `length(CAST(json_quote(${ident}) AS BLOB))`;
}

/** SELECT count(*) AS n, sum(<JSON bytes of the row>) AS bytes FROM <table>. */
export function exportSizeQuery(table: DumpTable): string {
  const columns = Object.entries(getTableColumns(table));
  const parts = columns.map(([key, column]) => {
    const value = jsonBytesSql(quoteIdent((column as { name: string }).name), (column as { columnType: string }).columnType);
    return `${JSON.stringify(key).length + 1} + ${value}`;
  });
  const perRow = `2 + ${Math.max(0, columns.length - 1)} + ${parts.join(' + ') || '0'}`;
  return `SELECT count(*) AS n, COALESCE(sum(${perRow}), 0) AS bytes FROM ${quoteIdent(getTableName(table))}`;
}

const SIZE_TTL_MS = 10 * 60_000;
const sizes = new Map<string, { at: number; value?: ExportSize; running?: Promise<ExportSize> }>();

/** Fresh: the kept answer. Stale: the kept answer, and one recount on the worker. Never counted: wait for it. */
async function exportSize(sqlite: Database, queries: string[]): Promise<ExportSize> {
  if (!workerAvailable(sqlite)) return measureExportSize((query) => sqlite.query(query).get(), queries);
  const entry = sizes.get(sqlite.filename) ?? { at: -Infinity };
  sizes.set(sqlite.filename, entry);
  if (entry.value && Date.now() - entry.at < SIZE_TTL_MS) return entry.value;
  entry.running ??= countOnWorker<ExportSize>('exportSize', sqlite, undefined, queries)
    .then((value) => Object.assign(entry, { at: Date.now(), value }).value!)
    .finally(() => { entry.running = undefined; });
  return entry.value ?? entry.running;
}

export function formatExportSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes);
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const rounded = unitIndex === 0 ? String(Math.round(value)) : value >= 10 ? value.toFixed(0) : value.toFixed(1);
  return `${rounded} ${units[unitIndex]}`;
}

async function newestFileMtime(dir: string): Promise<Date | undefined> {
  let latest: Date | undefined;

  async function visit(current: string): Promise<void> {
    const entries = await readEntries(current);
    if (!entries) return;

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await visit(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(fullPath);
      if (!latest || info.mtime > latest) latest = info.mtime;
    }
  }

  async function readEntries(current: string) {
    try {
      return await readdir(current, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
  }

  await visit(dir);
  return latest;
}

export async function buildExportStats(deps: ExportStatsDeps = {}): Promise<ExportStats> {
  const tables = introspectDrizzleTables();
  const { rows: totalDocs, bytes: totalBytes } = await exportSize(deps.connection?.sqlite ?? defaultSqlite, tables.map(exportSizeQuery));

  const lastExport = await newestFileMtime(deps.exportDir ?? path.join(ORACLE_DATA_DIR, 'export-app'));
  return {
    collections: tables.length,
    totalDocs,
    totalSize: formatExportSize(totalBytes),
    ...(lastExport ? { lastExport } : {}),
  };
}

export function createExportStatsRoutes(deps: ExportStatsDeps = {}) {
  return new Elysia().get('/export/stats', () => buildExportStats(deps), {
    detail: { tags: ['export'], summary: 'Export dashboard summary statistics' },
  });
}

export const exportStatsRoutes = new Elysia({ prefix: '/api' }).use(createExportStatsRoutes());
