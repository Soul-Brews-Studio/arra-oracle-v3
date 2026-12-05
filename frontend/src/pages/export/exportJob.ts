import { isRecord, unwrapEnvelope } from '../status/envelope';
import { filenameFor, numberValue, type ExportFormat } from './exportModel';

export type ExportStatus = 'idle' | 'starting' | 'running' | 'done' | 'error';

export interface ExportProgressState {
  status: ExportStatus;
  jobId: string | null;
  progress: number;
  fileSizeEstimate?: number;
  downloadUrl?: string;
  filename?: string;
  error?: string;
}

export const IDLE_PROGRESS: ExportProgressState = { status: 'idle', jobId: null, progress: 0 };

export interface ExportDownloadLink { url: string; filename: string }

type Rec = Record<string, unknown>;

function field(payload: Rec, names: string[]): string {
  for (const name of names) {
    const value = payload[name];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function parts(raw: unknown): { job: Rec; artifact: Rec } {
  const body = unwrapEnvelope(raw);
  const record = isRecord(body) ? body : {};
  return {
    job: isRecord(record.job) ? record.job : record,
    artifact: isRecord(record.artifact) ? record.artifact : {},
  };
}

const URL_FIELDS = ['downloadUrl', 'download_url', 'url', 'href'];
const NAME_FIELDS = ['filename', 'fileName', 'name'];

/**
 * Turn a server path into a URL on the API host. `apiBase` is the Studio's
 * resolved API base (`/api` same-origin, or `https://host:47778/api`).
 */
export function apiPathUrl(apiBase: string, path: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
  return `${apiBase.replace(/\/+$/, '').replace(/\/api$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Where to download the finished export, from a run response (local or Oracle v2 shape). */
export function resolveDownloadLink(apiBase: string, payload: unknown, collection: string, format: ExportFormat): ExportDownloadLink | null {
  const { job, artifact } = parts(payload);
  const rawUrl = field(job, URL_FIELDS) || field(artifact, URL_FIELDS);
  const jobId = field(job, ['jobId', 'id']);
  const path = rawUrl || (jobId ? `/api/v1/export/app/download/${encodeURIComponent(jobId)}` : '');
  if (!path) return null;
  return {
    url: apiPathUrl(apiBase, path),
    filename: field(job, NAME_FIELDS) || field(artifact, NAME_FIELDS) || filenameFor(format, collection),
  };
}

/** A progress update from a run response or an SSE progress event. */
export function progressPatch(payload: unknown): Partial<ExportProgressState> {
  const { job, artifact } = parts(payload);
  const raw = field(job, ['status', 'state']).toLowerCase();
  const status: ExportStatus | undefined = ['completed', 'complete', 'done', 'ready'].includes(raw) ? 'done'
    : raw === 'failed' || raw === 'error' ? 'error'
      : raw ? 'running' : undefined;
  const pct = numberValue(job.progress, job.percent, job.progressPercent);
  return {
    ...(status ? { status } : {}),
    jobId: field(job, ['jobId', 'id']) || undefined,
    progress: pct === undefined ? undefined : Math.max(0, Math.min(100, pct <= 1 ? pct * 100 : pct)),
    fileSizeEstimate: numberValue(job.fileSizeEstimate, job.sizeBytes, job.bytes, artifact.sizeBytes, artifact.bytes),
    downloadUrl: field(job, URL_FIELDS) || field(artifact, URL_FIELDS) || undefined,
    filename: field(job, NAME_FIELDS) || field(artifact, NAME_FIELDS) || undefined,
    error: field(job, ['error']) || undefined,
  };
}

/** Merge a patch without letting `undefined` fields erase what is already known. */
export function applyPatch(current: ExportProgressState, patch: Partial<ExportProgressState>): ExportProgressState {
  const next: ExportProgressState = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) (next as unknown as Rec)[key] = value;
  }
  return next;
}

export function statusText(state: ExportProgressState): string {
  if (state.status === 'starting') return 'Starting export job';
  if (state.status === 'running') return `Exporting ${Math.round(state.progress)}%`;
  if (state.status === 'done') return 'Export ready';
  if (state.status === 'error') return 'Export failed';
  return 'Ready to export';
}
