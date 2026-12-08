// Oracle Dig client (#3110). The oracle-dig plugin (repo Soul-Brews-Studio/arra-oracle-dig, installed like any plugin)
// declares GET/POST /api/plugins/oracle-dig. A plugin's fixed path beats the server route GET /api/plugins/:name
// (wasm bytes, src/routes/plugins/get-by-name.ts): src/plugins/runtime-routes.ts lets a fixed path win and
// tests/plugins/runtime-route-precedence.test.ts pins it. The list is still only trusted when the body carries
// `findings`: with the plugin not installed, that path answers from the :name route instead.
import { API_BASE } from './oracle';
import { readApiJson, unwrapEnvelope } from './envelope';

export const DIG_FINDINGS_ENDPOINT = '/api/plugins/oracle-dig';
export const DIG_TOGGLE_ENDPOINT = '/api/plugins/oracle-dig/toggle';

export type DigEvidenceKind = 'github' | 'session' | 'oracle-msg' | 'web';

export interface DigFinding {
  id: string;
  tenantId: string;
  subject: string;
  relation: string | null;
  object: string | null;
  dugBy: string;
  asOfTs: number;
  asOfCommit: string | null;
  confidence: number;
  topic: string | null;
  frictionScore: number | null;
  commissionedBy: string | null;
  iterations: number;
  createdAt: number;
  updatedAt: number;
}

export interface DigEvidence {
  id: number;
  findingId: string;
  tenantId: string;
  kind: DigEvidenceKind;
  githubOwner: string | null;
  githubRepo: string | null;
  githubPath: string | null;
  githubRef: string | null;
  githubLine: number | null;
  sessionId: string | null;
  sessionOracle: string | null;
  oracleMsgFrom: string | null;
  oracleMsgAt: number | null;
  webUrl: string | null;
  webFetchedAt: number | null;
  commit: string | null;
  createdAt: number;
}

export interface DigListQuery {
  subject?: string;
  topic?: string;
  dugBy?: string;
  limit?: number;
}

export interface DigListResult {
  findings: DigFinding[];
  total: number;
  hasMore: boolean;
}

export interface DigPluginStatus {
  enabled: boolean | null;
  installed: boolean;
  detail: string;
}

export function digListQuery(query: DigListQuery = {}): string {
  const params = new URLSearchParams();
  if (query.subject?.trim()) params.set('subject', query.subject.trim());
  if (query.topic?.trim()) params.set('topic', query.topic.trim());
  if (query.dugBy?.trim()) params.set('dugBy', query.dugBy.trim());
  params.set('limit', String(query.limit ?? 100));
  return params.toString();
}

/** A body is a findings list only when it says so; anything else means the plugin did not answer. */
export function parseDigList(body: unknown): DigListResult | null {
  const data = unwrapEnvelope<Record<string, unknown> | null>(body);
  if (!data || typeof data !== 'object' || !Array.isArray(data.findings)) return null;
  const findings = data.findings as DigFinding[];
  const total = typeof data.total === 'number' ? data.total : findings.length;
  return { findings, total, hasMore: data.hasMore === true };
}

export async function fetchDigFindings(query: DigListQuery = {}): Promise<DigListResult> {
  const path = `/plugins/oracle-dig?${digListQuery(query)}`;
  const response = await fetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' } });
  const body = await readApiJson<unknown>(response, `/api${path}`);
  const parsed = parseDigList(body);
  if (!parsed) throw new Error(`${DIG_FINDINGS_ENDPOINT} did not return findings — the oracle-dig plugin is not loaded by this server (install it: maw plugin install Soul-Brews-Studio/arra-oracle-dig).`);
  return parsed;
}

/** Read oracle-dig's row out of the plugin registry (GET /api/plugins). */
export function parsePluginStatus(body: unknown): DigPluginStatus {
  const data = unwrapEnvelope<{ plugins?: unknown } | null>(body);
  const plugins = data && Array.isArray(data.plugins) ? data.plugins as Record<string, unknown>[] : [];
  const row = plugins.find((plugin) => plugin?.name === 'oracle-dig');
  if (!row) return { enabled: null, installed: false, detail: 'oracle-dig is not in this server’s plugin registry.' };
  const enabled = typeof row.enabled === 'boolean' ? row.enabled : null;
  const version = typeof row.version === 'string' ? ` v${row.version}` : '';
  const tools = Array.isArray(row.mcpTools) ? row.mcpTools.length : 0;
  return { enabled, installed: true, detail: `oracle-dig${version} · ${enabled === false ? 'disabled' : 'enabled'} · ${tools} MCP tool${tools === 1 ? '' : 's'}` };
}

export async function fetchDigPluginStatus(): Promise<DigPluginStatus> {
  const response = await fetch(`${API_BASE}/plugins`, { headers: { accept: 'application/json' } });
  return parsePluginStatus(await readApiJson<unknown>(response, '/api/plugins'));
}

export async function toggleDigPlugin(enabled: boolean): Promise<{ enabled: boolean; mcpToolCount: number }> {
  const response = await fetch(`${API_BASE}/plugins/oracle-dig/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  const body = await readApiJson<{ enabled?: boolean; mcpToolCount?: number }>(response, DIG_TOGGLE_ENDPOINT);
  return { enabled: body.enabled ?? enabled, mcpToolCount: body.mcpToolCount ?? 0 };
}
