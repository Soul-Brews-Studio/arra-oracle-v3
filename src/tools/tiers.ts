/**
 * MCP doors to the memory tiers (SPEC, Nat 2026-12-08: "make sure can control over mcp"). Every action on the Studio
 * Memory page has one: tabs and counts -> oracle_tiers; the list in a tab -> oracle_tier_docs; Move to tier ->
 * oracle_tier_move; Edit tiers (add, rename, recolour, reorder, switch, remove) -> oracle_tier_set; re-file after a
 * rule change -> oracle_tier_resolve; the Search page sort/tier/chain -> oracle_search. Thin callers, like ./menu.ts:
 * remote, the MCP server forwards them through mcp-rest-map to /api/tiers; embedded, the handler sends the same request
 * to the same routes in-process. The rules that run are the routes' (src/routes/tiers/, src/tiers/).
 */
import type { ToolResponse } from './types.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function tiersApi(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, tiers] = await Promise.all([import('elysia'), import('../routes/tiers/routes.gen.ts')]);
    routes = new Elysia().use(tiers.default);
  }
  return routes;
}

async function call(method: string, path: string, body?: unknown): Promise<ToolResponse> {
  const api = await tiersApi();
  const res = await api.handle(new Request(`http://arra.local${path}`, {
    method,
    // x-arra-client: mcp marks the call as an agent's (agents-only tiers and moving between tiers accept it, src/routes/learn/tier.ts)
    headers: { 'x-arra-client': 'mcp', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { content: [{ type: 'text', text: await res.text() }], ...(res.ok ? {} : { isError: true }) };
}

const asArgs = (input: unknown): Record<string, unknown> => (input && typeof input === 'object' ? input as Record<string, unknown> : {});
const fail = (error: string): ToolResponse => ({ content: [{ type: 'text', text: JSON.stringify({ error }) }], isError: true });
const qs = (params: Record<string, unknown>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  return q.toString() ? `?${q}` : '';
};

const tierFields = {
  label: { type: 'string', description: 'shown name (1-60 chars); archive keeps "Archive"' },
  color: { type: 'string', description: 'colour string, e.g. "#2f7d6d"' },
  search: { type: 'string', enum: ['boost', 'normal', 'ask', 'hidden'], description: 'boost = ranks x1.25; ask = searched only when the tier is named; hidden = never searched by default. archive stays hidden' },
  fade: { type: 'string', enum: ['never', 'slow', 'normal', 'fast', 'none'], description: 'how fast notes of the tier lose rank' },
  from: { type: 'array', items: { type: 'string' }, description: 'auto-fill folder globs, e.g. ["ψ/inbox/**"]; the most specific glob wins; applied when notes are resolved (oracle_tier_resolve)' },
  enabled: { type: 'boolean', description: 'false = no tab, not searched, never auto-filled; the notes stay' },
  agents_only: { type: 'boolean', description: 'true = new notes of this tier come from agents (oracle_learn); the Studio create route answers 403. Edit, move and archive stay open to people' },
  shared: { oneOf: [{ type: 'boolean' }, { type: 'array', items: { type: 'string' } }], description: 'true = every paired oracle (arra-signal) may search this tier; ["white"] = only those peers; false or [] = nobody. Move a note here to share it. Archive is never shared' },
  order: { type: 'number', description: 'position in the ladder, 0 = first; the others move over and are renumbered with no gaps' },
  tool: { type: ['object', 'null'], description: 'the tier brings its own MCP tool oracle_<verb>, which saves a note into this tier; null takes it away', properties: { verb: { type: 'string', description: '^[a-z][a-z0-9_]{1,30}$, not the name of another tool' }, description: { type: 'string', description: 'plain text, up to 500 characters: when an agent should use it' }, said_by: { type: 'string', enum: ['required', 'optional'], description: 'must a call name who said it (default required)' } }, required: ['verb', 'description'] },
};

export const tiersToolDef = {
  name: 'oracle_tiers',
  description: 'The memory tiers in ladder order (the Studio Memory tabs): key, label, color, enabled, search (boost | normal | ask | hidden), fade, from (auto-fill globs), locked, count (rows); plus `superseded` (rows in the Superseded view) and `views.superseded.enabled`. Change them with oracle_tier_set, list a tier with oracle_tier_docs. Same as GET /api/tiers?counts=true.',
  inputSchema: { type: 'object', properties: {} },
};
export const handleTiers = (): Promise<ToolResponse> => call('GET', '/api/tiers?counts=true');

export const tierSetToolDef = {
  name: 'oracle_tier_set',
  description: 'Edit the memory tiers, every control of the Studio tier editor. ONE TIER: {key, label?, color?, search?, fade?, from?, enabled?, order?, tool?}. A key that does not exist yet is CREATED (needs label). {key, remove: true} deletes a tier (not archive): its notes fall back to learning at the next oracle_tier_resolve, files untouched. `order` moves it in the ladder and renumbers the rest. Keys never change. archive: only enabled and order. key "superseded" (the view): only enabled (the tab; search always folds superseded hits into their live successor). WHOLE LIST: {tiers: Tier[], views?} replaces everything, same validation (unique keys matching ^[a-z0-9-]+$, archive locked). Switching a tier on/off or editing `from` does not move existing notes: run oracle_tier_resolve. Same as PATCH/PUT /api/tiers.',
  inputSchema: {
    type: 'object',
    properties: {
      key: { type: 'string', description: 'tier key (lowercase letters, digits, -), or "superseded"' },
      ...tierFields,
      remove: { type: 'boolean', description: 'true: delete this tier' },
      tiers: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, ...tierFields, locked: { type: 'boolean' } }, required: ['key', 'label', 'color', 'enabled', 'search', 'fade'] }, description: 'the whole list, replaces all tiers' },
      views: { type: 'object', properties: { superseded: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'] } }, description: 'with tiers: the Superseded view switch' },
      human_move: { type: 'boolean', description: 'may people move notes between tiers from the Studio (default false; agents always can)' },
    },
  },
};
export async function handleTierSet(input: unknown): Promise<ToolResponse> {
  const { key, tiers, views, human_move, ...rest } = asArgs(input);
  if (tiers !== undefined || views !== undefined || human_move !== undefined) {
    return call('PUT', '/api/tiers', { ...(tiers !== undefined ? { tiers } : {}), ...(views !== undefined ? { views } : {}), ...(human_move !== undefined ? { human_move } : {}) });
  }
  if (typeof key !== 'string' || !key) return fail('oracle_tier_set needs a key (one tier), or tiers / views (the whole list)');
  return call('PATCH', `/api/tiers/${encodeURIComponent(key)}`, rest);
}

export const tierMoveToolDef = {
  name: 'oracle_tier_move',
  description: 'Move one note to a tier ("Move to tier" in the Studio): writes `tier: <key>` into the note\'s own frontmatter when the file is inside the vault and writable, else records it in ψ/memory/tier-overrides.json; then the note\'s rows get the tier. Returns { ok, wrote: "frontmatter" | "override", reindexed }. Same as POST /api/tiers/move.',
  inputSchema: { type: 'object', properties: { source_file: { type: 'string', description: 'the note\'s source_file, as oracle_search or oracle_tier_docs return it' }, tier: { type: 'string', description: 'target tier key' } }, required: ['source_file', 'tier'] },
};
export const handleTierMove = (input: unknown): Promise<ToolResponse> => call('POST', '/api/tiers/move', asArgs(input));

export const tierDocsToolDef = {
  name: 'oracle_tier_docs',
  description: 'The notes in one tier tab, one row per source file: { docs: [{ id, source_file, title, preview, chunks, created_at, tier }], total }. tier = "superseded" lists the superseded notes, each with its `chain` (oldest -> newest). q filters by file name; sort = newest (default) | oldest | title (by file name) | relevance (with q: names that match first). Same as GET /api/tiers/:tier/docs.',
  inputSchema: {
    type: 'object',
    properties: {
      tier: { type: 'string', description: 'tier key, or "superseded"' },
      q: { type: 'string', description: 'part of the file path' },
      sort: { type: 'string', enum: ['newest', 'oldest', 'title', 'relevance'] },
      limit: { type: 'number', description: 'default 50, max 200' },
      offset: { type: 'number' },
    },
    required: ['tier'],
  },
};
export function handleTierDocs(input: unknown): Promise<ToolResponse> | ToolResponse {
  const { tier, q, sort, limit, offset } = asArgs(input);
  if (typeof tier !== 'string' || !tier) return fail('oracle_tier_docs needs a tier');
  return call('GET', `/api/tiers/${encodeURIComponent(tier)}/docs${qs({ q, sort, limit, offset })}`);
}

export const tierResolveToolDef = {
  name: 'oracle_tier_resolve',
  description: 'Re-file every note by the current tier rules, after switching a tier on or off or editing a `from` rule (those change the rules, not the rows). dry_run (default true) only counts: { moves: [{ from: "learning", to: "inbox", count: 120 }], total, applied }. dry_run:false writes the `tier` column for those rows (524k-row index: batched; files untouched). A note whose own frontmatter or the override file names a tier keeps it. Same as POST /api/tiers/resolve.',
  inputSchema: { type: 'object', properties: { dry_run: { type: 'boolean', description: 'default true: count the moves without making them' } } },
};
export const handleTierResolve = (input: unknown): Promise<ToolResponse> => call('POST', '/api/tiers/resolve', asArgs(input));

export const tierUsageToolDef = {
  name: 'oracle_tier_usage',
  description: 'Was the memory search returned actually used? Per tier over the last `days` (default 30): returned (notes a search returned), used (of those, read within window_minutes, default 30, after the search), noise (returned - used), read, used_ratio; plus the number of searches. Feeds the tier fade rule. Same as GET /api/tiers/usage.',
  inputSchema: { type: 'object', properties: { days: { type: 'number', description: '1-365, default 30' }, window_minutes: { type: 'number', description: 'a read counts as use within this many minutes after the search; default 30' } } },
};
export function handleTierUsage(input: unknown): Promise<ToolResponse> {
  const { days, window_minutes } = asArgs(input);
  return call('GET', `/api/tiers/usage${qs({ days, window_minutes })}`);
}
