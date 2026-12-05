import { isRecord, unwrapEnvelope } from '../status/envelope';

export type ExportFormat = 'json' | 'jsonl' | 'csv' | 'markdown';
export type ExportSource = 'local' | 'oracle-v2';

export interface ExportCollection { id: string; label: string; count?: number; description?: string }

export const EXPORT_FORMATS: Array<{ value: ExportFormat; label: string; detail: string }> = [
  { value: 'json', label: 'JSON', detail: 'Full metadata dump for restore tooling.' },
  { value: 'jsonl', label: 'JSONL', detail: 'Line-delimited records for streaming restore jobs.' },
  { value: 'csv', label: 'CSV', detail: 'Tabular backup for spreadsheet review and audits.' },
  { value: 'markdown', label: 'Markdown', detail: 'Readable vault-style backup files.' },
];
const ALL_FORMATS = EXPORT_FORMATS.map((f) => f.value);
const FORMAT_SET = new Set<string>(ALL_FORMATS);

/** The Oracle v2 proxy (POST /api/v1/export/run) writes json, markdown or csv only. */
export const ORACLE_V2_FORMATS: ExportFormat[] = ['json', 'csv', 'markdown'];
export const DEFAULT_V2_URL = 'http://localhost:47778';
export const GRAPH_LABEL = 'Graph relationships';

function text(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

export function numberValue(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const parsed = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function collectionList(payload: Record<string, unknown> | unknown[]): unknown[] {
  if (Array.isArray(payload)) return payload;
  return [payload.collections, payload.items, payload.data, payload.tables].find(Array.isArray) ?? [];
}

/**
 * Collections from either `/api/v1/export/app/collections` or the Oracle v2
 * proxy, enveloped or not. Malformed rows are dropped; the graph pseudo
 * collection (payload.graph.collection) is appended last.
 */
export function normalizeExportCollections(raw: unknown): ExportCollection[] {
  const body = unwrapEnvelope(raw);
  const payload = Array.isArray(body) ? body : isRecord(body) ? body : [];
  const items = collectionList(payload)
    .map((item): ExportCollection | null => {
      if (typeof item === 'string') return item.trim() ? { id: item.trim(), label: item.trim() } : null;
      if (!isRecord(item)) return null;
      const id = text(item.id, item.name, item.key, item.collection, item.table);
      if (!id) return null;
      return {
        id,
        label: text(item.label, item.title, item.name, item.collection, item.table) || id,
        count: numberValue(item.count, item.rowCount, item.docs, item.docCount, item.documentCount),
        description: text(item.description, item.detail) || undefined,
      };
    })
    .filter((item): item is ExportCollection => item !== null)
    .sort((a, b) => a.label.localeCompare(b.label));
  const graph = !Array.isArray(payload) && isRecord(payload.graph) ? text(payload.graph.collection) : '';
  if (graph && !items.some((item) => item.id === graph)) items.push({ id: graph, label: GRAPH_LABEL });
  return items;
}

/** Formats the server advertises (unknown ones dropped); all four when it says nothing. */
export function normalizeExportFormats(raw: unknown): ExportFormat[] {
  const body = unwrapEnvelope(raw);
  const list = isRecord(body) && Array.isArray(body.formats) ? body.formats : [];
  const formats = list.filter((f): f is ExportFormat => typeof f === 'string' && FORMAT_SET.has(f));
  return formats.length ? formats : ALL_FORMATS;
}

export function collectionLabel(collection: ExportCollection): string {
  const count = typeof collection.count === 'number' ? ` · ${collection.count.toLocaleString()} rows` : '';
  return `${collection.label}${count}`;
}

export function normalizeBackendUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return DEFAULT_V2_URL;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

export function oracleV2CollectionsPath(oracleV2Url: string): string {
  const query = new URLSearchParams({ baseUrl: normalizeBackendUrl(oracleV2Url) });
  return `/api/v1/export/oracle-v2/collections?${query.toString()}`;
}

export function oracleV2RunPayload(collection: string, format: ExportFormat, oracleV2Url: string) {
  return { collection, format, oracleV2Url: normalizeBackendUrl(oracleV2Url) };
}

export function localRunPayload(collection: string, format: ExportFormat, includeGraph: boolean) {
  return { collection, format, includeGraph };
}

export function filenameFor(format: ExportFormat, collection: string): string {
  const safe = collection.replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '') || 'oracle-export';
  return `${safe}.${format === 'markdown' ? 'md' : format}`;
}
