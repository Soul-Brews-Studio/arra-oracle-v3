// View-model for the Embedders card: one registered embedding service (GET /api/v1/vector/embedders) plus the
// last answer of its test (POST .../:name/test). Pure, so the card stays a thin renderer.
import type { Tone } from '../ui';

export interface EmbedderRow { name: string; endpoint: string; model?: string; plugin?: string; enabled: boolean }
export interface EmbedderTest {
  success?: boolean;
  reachable?: boolean;
  health?: boolean;
  embedOk?: boolean;
  dimension?: number;
  latencyMs?: number;
  models?: string[];
  error?: string;
}
export interface EmbedderView {
  name: string;
  endpoint: string;
  model: string;
  status: string;
  tone: Tone;
  dimension: string;
  latency: string;
  detail?: string;
}

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

/** The row as the card shows it. `test` is undefined until the service was tested. */
export function embedderView(row: EmbedderRow, test?: EmbedderTest): EmbedderView {
  const base = {
    name: row.name,
    endpoint: row.endpoint,
    model: row.model || test?.models?.[0] || '—',
    dimension: typeof test?.dimension === 'number' ? String(test.dimension) : '—',
    latency: typeof test?.latencyMs === 'number' ? `${test.latencyMs} ms` : '—',
    detail: test?.error,
  };
  if (!row.enabled) return { ...base, status: 'Disabled', tone: 'muted' };
  if (!test) return { ...base, status: 'Not tested', tone: 'muted' };
  if (test.embedOk) return { ...base, status: 'Up', tone: 'ok' };
  if (test.reachable) return { ...base, status: 'Degraded', tone: 'warn' };
  return { ...base, status: 'Down', tone: 'err' };
}

/** The same checks the server makes (src/vector/embedder-registry.ts), so the form can say no before a round trip. */
export function validateEmbedderForm(name: string, endpoint: string): string | null {
  if (!NAME_RE.test(name.trim())) return 'Name: letters, digits and . _ : - (at most 64), starting with a letter or digit.';
  let url: URL;
  try { url = new URL(endpoint.trim()); } catch { return 'Endpoint must be an http(s) URL.'; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Endpoint must be an http(s) URL.';
  if (url.username || url.password) return 'Endpoint must not carry credentials: the service keeps its own API key.';
  if (url.search || url.hash) return 'Endpoint must not carry a query string.';
  return null;
}

export function embedderSummary(views: EmbedderView[]): string {
  if (views.length === 0) return 'No embedding services registered.';
  const up = views.filter((v) => v.status === 'Up').length;
  return `${views.length} service${views.length === 1 ? '' : 's'}, ${up} up.`;
}

/** One registered service as GET /api/vector/health lists it: the server's cached reachability, never a live probe. */
export interface EmbedderHealthRow {
  name: string;
  plugin?: string;
  enabled: boolean;
  status: 'up' | 'down' | 'unknown';
  checkedAt?: string;
}

export function embedderHealthSummary(rows: EmbedderHealthRow[] = []): string {
  if (rows.length === 0) return 'No embedding services registered';
  const enabled = rows.filter((r) => r.enabled);
  if (enabled.length === 0) return `${rows.length} registered, all disabled`;
  return `${enabled.filter((r) => r.status === 'up').length}/${enabled.length} enabled services up`;
}

export function embedderHealthPill(row: EmbedderHealthRow): { tone: Tone; text: string } {
  // A plugin's service is named embed:<plugin>: the plugin only needs saying when the name does not already.
  const name = row.plugin && row.name !== `embed:${row.plugin}` ? `${row.name} (plugin ${row.plugin})` : row.name;
  if (!row.enabled) return { tone: 'muted', text: `${name}: disabled` };
  return { tone: row.status === 'up' ? 'ok' : row.status === 'down' ? 'err' : 'muted', text: `${name}: ${row.status}` };
}
