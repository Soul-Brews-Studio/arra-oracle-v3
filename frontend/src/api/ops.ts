// Ops API — server health, runtime metrics, MCP tool config (Status / Metrics / Tools pages).
// Calls /api/v1 directly (the /api/x aliases only 308 there) and reads both the
// `{ success, data }` envelope and bare bodies.
import { API_BASE } from './oracle';
import { envelopeError, isRecord, readJsonBody, unwrapEnvelope } from '../pages/status/envelope';
import type { HealthView, VectorHealthView } from '../pages/status/statusModel';
import { parseMetrics, type MetricsSnapshot } from '../pages/metrics/metricsModel';
import { parseToolConfig, TOOLS_ENDPOINT, type ToolConfig } from '../pages/tools-config/toolsConfigModel';
import type { AuditPage } from '../pages/audit/auditView';

const V1 = `${API_BASE}/v1`;

async function getJson(path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${V1}${path}`, init);
  const body = await readJsonBody(res, `/api/v1${path}`);
  if (!res.ok) {
    const detail = envelopeError(body);
    throw new Error(`/api/v1${path} returned ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return unwrapEnvelope(body);
}

export async function getHealth(): Promise<HealthView> {
  const body = await getJson('/health');
  if (!isRecord(body)) throw new Error('/api/v1/health returned a non-object payload');
  return body as HealthView;
}

/**
 * Vector health answers 503 when the vector layer is down — with the engine
 * report still in the body. That report is what the page wants, so a 503 with
 * a `status` field is data, not an error.
 */
export async function getVectorHealth(): Promise<VectorHealthView> {
  const res = await fetch(`${V1}/vector/health`);
  const body = unwrapEnvelope(await readJsonBody(res, '/api/v1/vector/health'));
  if (isRecord(body) && typeof body.status === 'string') return body as VectorHealthView;
  throw new Error(`/api/v1/vector/health returned ${res.status}${envelopeError(body) ? `: ${envelopeError(body)}` : ''}`);
}

export async function getMetrics(): Promise<MetricsSnapshot> {
  return parseMetrics(await getJson('/metrics'));
}

export async function getToolConfig(): Promise<ToolConfig> {
  return parseToolConfig(await getJson(TOOLS_ENDPOINT.replace('/api/v1', '')));
}

/** PUT takes the full allow-list — anything omitted becomes disabled. */
export async function saveEnabledTools(enabled: string[]): Promise<ToolConfig> {
  return parseToolConfig(await getJson(TOOLS_ENDPOINT.replace('/api/v1', ''), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled_tools: enabled }),
  }));
}

/** One page of the audit log, one entry per request (GET /api/v1/audit, src/storage/audit-read.ts). */
export async function getAudit(opts: { before?: number | null; who?: string; limit?: number } = {}): Promise<AuditPage> {
  const q = new URLSearchParams({ limit: String(opts.limit ?? 50) });
  if (opts.before) q.set('before', String(opts.before));
  if (opts.who) q.set('who', opts.who);
  return await getJson(`/audit?${q}`) as AuditPage;
}
