// Memory tiers client (docs/memory-tiers/SPEC.md, "API contract"). /api/tiers answers plain JSON, not the v1 envelope.
import { API_BASE } from './oracle';
import { readApiJson } from './envelope';
import type { ChainLink } from './chain';

export type TierSearch = 'boost' | 'normal' | 'ask' | 'hidden';
export type TierFade = 'never' | 'slow' | 'normal' | 'fast' | 'none';

/** The MCP tool a tier brings, `oracle_<verb>` (#3432). `said_by` left out = required. */
export interface TierTool { verb: string; description: string; said_by?: 'required' | 'optional' }

export interface Tier {
  key: string;
  label: string;
  color: string;
  order: number;
  enabled: boolean;
  search: TierSearch;
  fade: TierFade;
  from: string[];
  locked?: boolean;
  tool?: TierTool;
  /** Only agents write here (default true for learning and dream): the Studio offers no New note on it. Missing means false. */
  agents_only?: boolean;
  /** Paired oracles may search this tier: true = every peer, a list = only those peer names. */
  shared?: boolean | string[];
}

/** Superseded is a view, not a tier: it has a switch (its tab only; its notes are out of default search either way). */
export interface TierViews { superseded: { enabled: boolean } }
export const DEFAULT_VIEWS: TierViews = { superseded: { enabled: true } };
/** `humanMove` is the server's `human_move`: may people move notes between tiers from the Studio (default false). */
export interface TiersPayload { tiers: Tier[]; views: TierViews; humanMove: boolean }

export interface TierCounts { counts: Record<string, number>; superseded: number }

/** One card: one source_file, its chunks collapsed. */
export interface TierDoc {
  id: string;
  source_file: string;
  title: string;
  preview: string;
  chunks: number;
  created_at: number | string | null;
  tier: string;
  /** On the Superseded view: the notes that replaced each other, oldest first. */
  chain?: ChainLink[];
  /** On the Archive view: the tier the note came from (Restore puts it back there) and when it was archived. */
  previous_tier?: string | null;
  archived_at?: number | string | null;
}

export interface TierDocsPage { docs: TierDoc[]; total: number }
export type TierSort = 'newest' | 'oldest' | 'title' | 'relevance';
export interface TierDocsQuery { limit?: number; offset?: number; q?: string; sort?: TierSort }
/** One line of a re-sort preview: how many notes would leave `from` for `to` (POST /api/tiers/resolve). */
export interface ResolveMove { from: string; to: string; count: number }
export interface ResolveResult { moves: ResolveMove[]; applied?: number }

export interface MoveResult { ok: boolean; wrote: 'frontmatter' | 'override'; reindexed: number }

export interface TiersClient {
  tiers(): Promise<TiersPayload>;
  saveTiers(tiers: Tier[], views: TierViews, humanMove: boolean): Promise<void>;
  counts(): Promise<TierCounts>;
  docs(key: string, query?: TierDocsQuery): Promise<TierDocsPage>;
  move(sourceFile: string, tier: string): Promise<MoveResult>;
  /** Re-run the tier rules over existing notes: dry_run lists the moves, otherwise it applies them. */
  resolve(dryRun: boolean): Promise<ResolveResult>;
}

/** A read that hangs (the server restarting) gives up after this long, so the page can show an error and a retry. */
export const READ_TIMEOUT_MS = 20_000;

/** Thrown when a read does not answer in time; the page shows it with a retry button. */
export class TierTimeoutError extends Error {
  readonly path: string;
  readonly seconds: number;
  constructor(path: string, seconds: number) {
    super(`/api${path} did not answer in ${seconds} s`);
    this.path = path;
    this.seconds = seconds;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init?.body) headers['Content-Type'] = 'application/json';
  // Only reads time out: a write that is slow may still land, and must not be reported as failed.
  const read = !init?.method || init.method === 'GET';
  try {
    const signal = read ? AbortSignal.timeout(READ_TIMEOUT_MS) : undefined;
    const response = await fetch(`${API_BASE}${path}`, { ...init, headers, ...(signal ? { signal } : {}) });
    // a refused save names every problem in `errors` (a tool name already taken); `error` alone says only "invalid tiers"
    const reasons = response.ok ? undefined : ((await response.clone().json().catch(() => null)) as { errors?: unknown } | null)?.errors;
    if (Array.isArray(reasons) && reasons.length) throw new Error(`/api${path} returned ${response.status}: ${reasons.join('; ')}`);
    return await readApiJson<T>(response, `/api${path}`);
  } catch (cause) {
    if (read && cause instanceof DOMException && cause.name === 'TimeoutError') throw new TierTimeoutError(path, READ_TIMEOUT_MS / 1000);
    throw cause;
  }
}

export function docsPath(key: string, query: TierDocsQuery = {}): string {
  const params = new URLSearchParams();
  if (query.limit) params.set('limit', String(query.limit));
  if (query.offset) params.set('offset', String(query.offset));
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.sort) params.set('sort', query.sort);
  const qs = params.toString();
  return `/tiers/${encodeURIComponent(key)}/docs${qs ? `?${qs}` : ''}`;
}

export const tiersClient: TiersClient = {
  async tiers() {
    const body = await call<{ tiers?: Tier[]; views?: Partial<TierViews>; human_move?: boolean }>('/tiers');
    return { tiers: Array.isArray(body.tiers) ? body.tiers : [], views: { superseded: { enabled: body.views?.superseded?.enabled !== false } }, humanMove: body.human_move === true };
  },
  async saveTiers(tiers, views, humanMove) {
    await call('/tiers', { method: 'PUT', body: JSON.stringify({ tiers, views, human_move: humanMove }) });
  },
  async counts() {
    const body = await call<Partial<TierCounts>>('/tiers/counts');
    return { counts: body.counts ?? {}, superseded: body.superseded ?? 0 };
  },
  async docs(key, query) {
    const body = await call<Partial<TierDocsPage>>(docsPath(key, query));
    return { docs: Array.isArray(body.docs) ? body.docs : [], total: body.total ?? 0 };
  },
  move: (sourceFile, tier) => call('/tiers/move', { method: 'POST', body: JSON.stringify({ source_file: sourceFile, tier }) }),
  async resolve(dryRun) {
    const body = await call<Partial<ResolveResult>>('/tiers/resolve', { method: 'POST', body: JSON.stringify({ dry_run: dryRun }) });
    return { moves: Array.isArray(body.moves) ? body.moves : [], applied: body.applied };
  },
};

/** Tabs, the page and the editor all read the same lists: any of them that changes one tells the others. */
export const TIERS_CHANGED = 'arra:tiers-changed';
export const announceTiersChanged = () => window.dispatchEvent(new Event(TIERS_CHANGED));
