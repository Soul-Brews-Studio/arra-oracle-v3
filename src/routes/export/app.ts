// The export app (Studio's export page): formats, table reads and the graph, shared by the app-*.ts routes.
import { count, getTableName } from 'drizzle-orm';
import { db as defaultDb, type DatabaseConnection } from '../../db/index.ts';
import { introspectDrizzleTables } from '../../cli/commands/backup.ts';
import { tenantWhereFor } from './tenant.ts';
import { isMissingTableError } from '../../db/errors.ts';
export type ExportRecord = Record<string, unknown>;
type BaseExportFormat = 'json' | 'csv' | 'markdown';
export type ExportFormat = BaseExportFormat | 'jsonl';
type DumpTable = ReturnType<typeof introspectDrizzleTables>[number];
export type QueryConnection = Pick<DatabaseConnection, 'db'>;
export interface ExportTools {
  extensionFor(format: BaseExportFormat): string;
  formatCollection(name: string, rows: ExportRecord[], format: BaseExportFormat): string;
  normalizeRecords(rows: ExportRecord[]): ExportRecord[];
  graphRelationships(collections: Record<string, ExportRecord[]>): ExportRecord[];
}
export interface ExportJob {
  jobId: string;
  tenantId?: string;
  collection: string;
  format: ExportFormat;
  includeGraph: boolean;
  filePath: string;
  filename: string;
  mimeType: string;
  rowCount: number;
  relationshipCount: number;
  sizeBytes: number;
  createdAt: string;
}
export interface ExportAppDeps {
  connection?: QueryConnection;
  outputDir?: string;
  now?: () => Date;
  idGenerator?: () => string;
}

export const APP_EXPORT_FORMATS = ['json', 'csv', 'markdown', 'jsonl'] as const;
const formatsUrl = new URL('../../../tools/export-app/formats.ts', import.meta.url).href;
const graphUrl = new URL('../../../tools/export-app/graph.ts', import.meta.url).href;

export async function loadExportTools(): Promise<ExportTools> {
  const [formats, graph] = await Promise.all([import(formatsUrl), import(graphUrl)]) as any[];
  return { ...formats, graphRelationships: graph.graphRelationships } as ExportTools;
}

export function connectionFrom(deps: ExportAppDeps): QueryConnection {
  return deps.connection ?? { db: defaultDb };
}

export function tableMap(): Map<string, DumpTable> {
  return new Map(introspectDrizzleTables().map((table) => [getTableName(table), table]));
}

export function selectRows(connection: QueryConnection, table: DumpTable): ExportRecord[] {
  try {
    const query = (connection.db as any).select().from(table);
    const where = tenantWhereFor(table);
    return (where ? query.where(where) : query).all() as ExportRecord[];
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

/** Rows in one table for the Export page. COUNT(*), never selectRows(...).length: on a 530k-document index that loaded
 *  every row of every table to count them and held the event loop for 217 s (2026-12-07), so every other request
 *  (an MCP call included) waited behind the Export page. */
export function countRows(connection: QueryConnection, table: DumpTable): number {
  try {
    const query = (connection.db as any).select({ n: count() }).from(table);
    const where = tenantWhereFor(table);
    return Number(((where ? query.where(where) : query).all() as Array<{ n: number }>)[0]?.n ?? 0);
  } catch (error) {
    if (isMissingTableError(error)) return 0;
    throw error;
  }
}

export function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function mimeType(format: ExportFormat): string {
  if (format === 'csv') return 'text/csv; charset=utf-8';
  if (format === 'markdown') return 'text/markdown; charset=utf-8';
  if (format === 'jsonl') return 'application/x-ndjson; charset=utf-8';
  return 'application/json; charset=utf-8';
}

export function isExportFormat(value: unknown): value is ExportFormat {
  return typeof value === 'string' && APP_EXPORT_FORMATS.includes(value as ExportFormat);
}

export function truthy(value: unknown): boolean { return value === true || value === 'true' || value === '1'; }

export function extensionFor(format: ExportFormat, tools: ExportTools): string {
  return format === 'jsonl' ? 'jsonl' : tools.extensionFor(format);
}

function formatJsonl(rows: ExportRecord[]): string {
  return rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
}

export function formatRows(name: string, rows: ExportRecord[], format: ExportFormat, tools: ExportTools): string {
  return format === 'jsonl' ? formatJsonl(rows) : tools.formatCollection(name, rows, format);
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export async function allCollections(connection: QueryConnection, tools: ExportTools): Promise<Record<string, ExportRecord[]>> {
  return Object.fromEntries([...tableMap()].map(([name, table]) => [name, tools.normalizeRecords(selectRows(connection, table))]));
}

export function attachGraph(content: string, format: ExportFormat, relationships: ExportRecord[]): string {
  if (relationships.length === 0) return content;
  if (format === 'json') {
    const payload = JSON.parse(content);
    payload.graph = { relationshipCount: relationships.length, relationships };
    return `${JSON.stringify(payload, null, 2)}\n`;
  }
  if (format === 'jsonl') {
    const graphRows = relationships.map((row) => JSON.stringify({ collection: 'relationships', ...row }));
    return `${content}${graphRows.join('\n')}\n`;
  }
  if (format === 'markdown') {
    const lines = ['# graph_relationships', '', `Rows: ${relationships.length}`, ''];
    relationships.forEach((row, index) => lines.push(`## relationship-${index + 1}`, '', `- **type**: ${row.type}`, `- **from**: ${row.from}`, `- **to**: ${row.to}`, `- **metadata**: \`${JSON.stringify(row.metadata ?? {})}\``, ''));
    return `${content}\n\n${lines.join('\n')}`;
  }
  const header = 'relationship_type,from,to,metadata';
  const rows = relationships.map((row) => [row.type, row.from, row.to, row.metadata].map(csvCell).join(','));
  return `${content}\n${header}\n${rows.join('\n')}\n`;
}

/** Jobs written by POST /api/export/app/run, read by GET /api/export/app/download/:jobId. */
export const appJobs = new Map<string, ExportJob>();
