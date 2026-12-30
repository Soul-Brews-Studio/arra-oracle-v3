// Export format registry + browser download for /api/v1/vector/export.

export interface VectorExportFormatOption {
  format: string;
  label: string;
  mimeType: string;
  extension: string;
}

export const FALLBACK_EXPORT_FORMATS: VectorExportFormatOption[] = [
  { format: 'json', label: 'JSON', mimeType: 'application/json', extension: 'json' },
  { format: 'jsonl', label: 'JSONL', mimeType: 'application/x-ndjson', extension: 'jsonl' },
  { format: 'csv', label: 'CSV', mimeType: 'text/csv', extension: 'csv' },
  { format: 'markdown', label: 'Markdown', mimeType: 'text/markdown', extension: 'md' },
];

function isFormatOption(value: unknown): value is VectorExportFormatOption {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.format === 'string' && typeof item.label === 'string'
    && typeof item.mimeType === 'string' && typeof item.extension === 'string';
}

/** Keeps only well-formed entries; an empty or broken registry yields []. */
export function normalizeExportFormats(payload: unknown): VectorExportFormatOption[] {
  const formats = payload && typeof payload === 'object' ? (payload as { formats?: unknown }).formats : undefined;
  return Array.isArray(formats) ? formats.filter(isFormatOption) : [];
}

/**
 * The server's format list, for a store admin only: /api/vector/export* answers anyone else 401. Empty = keep the fallback list.
 */
export async function loadExportFormats(admin: boolean, get: () => Promise<unknown>): Promise<VectorExportFormatOption[]> {
  if (!admin) return [];
  try { return normalizeExportFormats(await get()); } catch { return []; }
}

export function formatLabelFor(formats: VectorExportFormatOption[], format: string): string {
  return formats.find((f) => f.format === format)?.label ?? format.toUpperCase();
}

/** Accept header for a format; unknown formats ask for anything. */
export function acceptFor(formats: VectorExportFormatOption[], format: string): string {
  return formats.find((f) => f.format === format)?.mimeType
    ?? FALLBACK_EXPORT_FORMATS.find((f) => f.format === format)?.mimeType
    ?? '*/*';
}

export function exportFilename(collection: string, format: string, formats: VectorExportFormatOption[] = []): string {
  const safe = collection.trim().replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '') || 'collection';
  const ext = formats.find((f) => f.format === format)?.extension ?? format;
  return `${safe}.${ext}`;
}

export function saveBlobAsDownload(blob: Blob, filename: string): void {
  if (!globalThis.document?.createElement || !globalThis.URL?.createObjectURL) throw new Error('Browser downloads are unavailable');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body?.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function exportStatus(state: string, count: number, collection: string, label: string): string {
  if (state === 'loading') return 'Loading vector collections…';
  if (state === 'error') return 'Could not load vector collections.';
  if (!count) return 'No vector collections are available to export.';
  return `Ready to export ${collection || 'a collection'} as ${label}.`;
}
