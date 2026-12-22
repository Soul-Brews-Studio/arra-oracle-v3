/**
 * What a plugin provides (#3126): `provides` in plugin.json, or, when it is absent, derived from the surfaces the
 * manifest already declares, so no existing plugin has to change. An explicit list wins over the derived one. The
 * values the catalog starts with: embedder, vector, page, mcp, api, cli, server, menu (a plugin may name others).
 *
 * A manifest key named `embedder` counts as providing `embedder` even though UnifiedPluginManifest does not declare it
 * yet (the embedder phase adds it), so it is read defensively as an untyped key.
 */
export const KNOWN_PROVIDES = ['embedder', 'vector', 'page', 'mcp', 'api', 'cli', 'server', 'menu'] as const;

/** The parts of a manifest the derivation reads; every one is optional so a raw, normalized or built-in def fits. */
export interface ProvidesSource {
  provides?: unknown;
  mcpTools?: Array<{ enabled?: boolean }>;
  apiRoutes?: unknown[];
  proxy?: unknown[];
  server?: unknown;
  menu?: unknown[];
  cliSubcommands?: unknown[];
  pages?: unknown;
  embedder?: unknown;
  /** Retired (#3461), still read: an old engine plugin's server route stays refused to a private space. */
  vectorEngines?: unknown;
}

const has = (list: unknown): boolean => Array.isArray(list) && list.length > 0;
const clean = (list: unknown[]): string[] => [...new Set(list.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean))];

/** From declared surfaces only, in a fixed order. */
export function deriveProvides(source: ProvidesSource): string[] {
  const out: string[] = [];
  if (source.embedder !== undefined && source.embedder !== null && source.embedder !== false) out.push('embedder');
  if (has(source.vectorEngines) || (source.vectorEngines && typeof source.vectorEngines === 'object' && Object.keys(source.vectorEngines).length > 0)) out.push('vector');
  if (has(source.pages)) out.push('page');
  if (Array.isArray(source.mcpTools) && source.mcpTools.some((tool) => tool.enabled !== false)) out.push('mcp');
  if (has(source.apiRoutes) || has(source.proxy)) out.push('api');
  if (has(source.cliSubcommands)) out.push('cli');
  if (source.server) out.push('server');
  if (has(source.menu)) out.push('menu');
  return out;
}

/** The explicit `provides` when the manifest has the key (even an empty list), else the derived list. */
export function providesOf(source: ProvidesSource): string[] {
  return Array.isArray(source.provides) ? clean(source.provides) : deriveProvides(source);
}

/** An embedder or a vector engine: its server route is sent the text to embed or to search, so a private space is refused it (#3436).
 *  Both readings count: an explicit `provides` that leaves it out does not open the route. */
export function servesVectorSide(source: ProvidesSource): boolean {
  return [...deriveProvides(source), ...providesOf(source)].some((value) => providesMatch([value], 'embedder') || providesMatch([value], 'vector'));
}

/** Is `wanted` in the list? Case-insensitive; an empty wanted matches everything. */
export function providesMatch(list: readonly string[] | undefined, wanted: string | undefined): boolean {
  const want = wanted?.trim().toLowerCase();
  return !want || (list ?? []).some((value) => value.toLowerCase() === want);
}

export function filterByProvides<T extends { provides?: string[] }>(items: T[], wanted: string | undefined): T[] {
  return wanted?.trim() ? items.filter((item) => providesMatch(item.provides, wanted)) : items;
}
