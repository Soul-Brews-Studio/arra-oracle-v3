// Export API — list exportable collections and run an export, either from this
// oracle's own database or, through this server's proxy, from an old Oracle v2.
import { API_BASE } from './oracle';
import { envelopeError, readJsonBody } from '../pages/status/envelope';
import {
  localRunPayload, normalizeExportCollections, normalizeExportFormats, ORACLE_V2_FORMATS, oracleV2CollectionsPath,
  oracleV2RunPayload, type ExportCollection, type ExportFormat, type ExportSource,
} from '../pages/export/exportModel';
import {
  apiPathUrl, progressPatch, resolveDownloadLink, type ExportDownloadLink, type ExportProgressState,
} from '../pages/export/exportJob';

const url = (path: string) => apiPathUrl(API_BASE, path);

async function call(path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url(path), { ...init, headers: { accept: 'application/json', ...(init?.headers ?? {}) } });
  const label = path.split('?')[0];
  const body = await readJsonBody(res, label);
  if (!res.ok) {
    const detail = envelopeError(body);
    throw new Error(`${label} returned ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return body;
}

export interface ExportCatalog { collections: ExportCollection[]; formats: ExportFormat[] }

export async function listExportCollections(source: ExportSource, oracleV2Url: string): Promise<ExportCatalog> {
  if (source === 'oracle-v2') {
    const body = await call(oracleV2CollectionsPath(oracleV2Url));
    return { collections: normalizeExportCollections(body), formats: ORACLE_V2_FORMATS };
  }
  const body = await call('/api/v1/export/app/collections');
  return { collections: normalizeExportCollections(body), formats: normalizeExportFormats(body) };
}

export interface ExportRunOptions {
  source: ExportSource;
  collection: string;
  format: ExportFormat;
  includeGraph: boolean;
  oracleV2Url: string;
}

export interface ExportRunResult { link: ExportDownloadLink; patch: Partial<ExportProgressState> }

export async function runExport(opts: ExportRunOptions): Promise<ExportRunResult> {
  const v2 = opts.source === 'oracle-v2';
  if (v2 && !ORACLE_V2_FORMATS.includes(opts.format)) {
    throw new Error('Oracle v2 export supports JSON, CSV and Markdown only.');
  }
  const path = v2 ? '/api/v1/export/run' : '/api/v1/export/app/run';
  const payload = v2
    ? oracleV2RunPayload(opts.collection, opts.format, opts.oracleV2Url)
    : localRunPayload(opts.collection, opts.format, opts.includeGraph);
  const body = await call(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const link = resolveDownloadLink(API_BASE, body, opts.collection, opts.format);
  if (!link) throw new Error('Export response did not include a download URL or job id.');
  return { link, patch: progressPatch(body) };
}

/** SSE stream of progress events for a job still running. */
export function exportProgressUrl(jobId: string): string {
  return url(`/api/v1/export/progress?jobId=${encodeURIComponent(jobId)}`);
}
