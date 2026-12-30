/**
 * Search filters, one parser for every surface: `oracle_search`, `oracle_search_chain`, `GET /api/search`,
 * `POST /api/v1/search/chain` and the CLI all hand their raw arguments to `parseSearchFilters`, and the SQL
 * (filters-sql.ts) and the vector post-filter (vector-filter.ts) read the same `SearchFilters`.
 *
 * The kinds are ANDed across kinds, ORed inside a kind (tag: any by default, `match=all` asks for every tag):
 *   org      "laris-co" or "github.com/laris-co": every project under that org (case-insensitive). Strict: a note
 *            with no project is not under any org.
 *   project  one or several exact projects, lowercase `github.com/org/repo`. Keeps today's rule: the project's notes
 *            plus the universal ones (project IS NULL).
 *   type     `all`, or one or several content type keys (built-in, owner-defined, or an older document type).
 *            An unknown key is refused with the list of known ones; it used to match nothing, silently.
 *   tag      concepts: a note matches when it carries any (or with match=all, every) one of them.
 *   said_by, room, said_after, said_before   who said it, where and when (who-said.ts).
 * A list is an array, or a comma-separated string (an HTTP query, or a list sent through the MCP-to-HTTP proxy).
 */
import { loadRegistry } from '@/content-types/registry.ts';
import { describeWhoSaid, hasWhoSaid, parseWhoSaid, type WhoSaidFilters } from './who-said.ts';

export type TagMatch = 'any' | 'all';

export interface SearchFilters extends WhoSaidFilters {
  /** Content type keys; empty = every type. */
  types: string[];
  /** Exact lowercase projects; empty = no project filter. */
  projects: string[];
  /** Normalised `host/org/` prefixes; empty = no org filter. */
  orgs: string[];
  /** Lowercase concepts; empty = no tag filter. */
  tags: string[];
  match: TagMatch;
}

export type ParsedFilters = { ok: true; filters: SearchFilters } | { ok: false; error: string };

export interface RawFilters {
  type?: unknown; project?: unknown; org?: unknown; tag?: unknown; match?: unknown;
  said_by?: unknown; room?: unknown; said_after?: unknown; said_before?: unknown;
}

/** Document types older than the registry: still stored on rows, still searchable, never defined by a type file. */
const LEGACY_TYPES = ['pattern', 'distillation', 'security-corpus'];

export const NO_FILTERS: SearchFilters = { types: [], projects: [], orgs: [], tags: [], match: 'any' };

/** The pre-filter arguments: one `type` ('all' or a key, unchecked) and one project, as every internal caller passes them. */
export function legacyFilters(type?: string | null, project?: string | null): SearchFilters {
  const key = type?.trim();
  const lowered = project?.trim().toLowerCase();
  return { ...NO_FILTERS, types: key && key !== 'all' ? [key] : [], projects: lowered ? [lowered] : [] };
}

/** True when a filter other than a single pushed-down type needs the rows looked up (vector hits, pointer hits). */
export function needsPostFilter(f: SearchFilters): boolean {
  return f.projects.length > 0 || f.orgs.length > 0 || f.tags.length > 0 || f.types.length > 1 || hasWhoSaid(f);
}

export function hasFilters(f: SearchFilters): boolean {
  return needsPostFilter(f) || f.types.length > 0;
}

/** The one type a store can filter on itself; several types are checked afterwards. */
export const singleType = (f: SearchFilters): string => (f.types.length === 1 ? f.types[0] : 'all');

/** What is logged and echoed: the types as one string, `all` when there is no filter. */
export const typeLabel = (f: SearchFilters): string => f.types.join(',') || 'all';

export const projectLabel = (f: SearchFilters): string | null => (f.projects.length ? f.projects.join(',') : null);

/** Every type key a caller may filter on: the registry (switched-off types keep their notes) and the older document types. */
export function knownTypes(dir?: string): string[] {
  return [...new Set([...loadRegistry({ dir }).byKey.keys(), ...LEGACY_TYPES])].sort();
}

function listOf(raw: unknown, name: string): string[] | string {
  if (raw === undefined || raw === null) return [];
  const parts = Array.isArray(raw) ? raw : [raw];
  const out: string[] = [];
  for (const part of parts) {
    if (typeof part !== 'string') return `${name} must be a string or a list of strings`;
    for (const piece of part.split(',')) if (piece.trim()) out.push(piece.trim());
  }
  return out;
}

/** "laris-co", "GitHub.com/Laris-Co/", "https://github.com/laris-co" -> "github.com/laris-co/"; null when it is not an org. */
export function orgPrefix(raw: string): string | null {
  const parts = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '').split('/');
  if (parts.length === 1 && parts[0]) return `github.com/${parts[0]}/`;
  if (parts.length === 2 && parts[0].includes('.') && parts[1]) return `${parts[0]}/${parts[1]}/`;
  return null;
}

const unique = (values: string[]): string[] => [...new Set(values)];

export function parseSearchFilters(raw: RawFilters, dir?: string): ParsedFilters {
  const lists = {
    type: listOf(raw.type, 'type'), project: listOf(raw.project, 'project'),
    org: listOf(raw.org, 'org'), tag: listOf(raw.tag, 'tag'),
    said_by: listOf(raw.said_by, 'said_by'), room: listOf(raw.room, 'room'),
  };
  for (const value of Object.values(lists)) if (typeof value === 'string') return { ok: false, error: value };
  const { type, project, org, tag, said_by, room } = lists as Record<string, string[]>;
  const who = parseWhoSaid(said_by, room, raw);
  if (!who.ok) return who;

  const match = raw.match === undefined || raw.match === null || raw.match === '' ? 'any' : String(raw.match).trim().toLowerCase();
  if (match !== 'any' && match !== 'all') return { ok: false, error: 'Invalid match. Expected one of: any, all' };

  const types = unique(type.map((key) => key.toLowerCase()));
  if (!types.includes('all')) {
    const known = knownTypes(dir);
    const unknown = types.filter((key) => !known.includes(key));
    if (unknown.length) return { ok: false, error: `Unknown type: ${unknown.join(', ')}. Known types: all, ${known.join(', ')}` };
  }

  const orgs: string[] = [];
  for (const entry of org) {
    const prefix = orgPrefix(entry);
    if (!prefix) return { ok: false, error: `Invalid org: ${entry}. Expected an org name ("laris-co") or "github.com/laris-co"` };
    orgs.push(prefix);
  }
  return {
    ok: true,
    filters: {
      types: types.includes('all') ? [] : types,
      projects: unique(project.map((p) => p.toLowerCase())),
      orgs: unique(orgs),
      tags: unique(tag.map((t) => t.toLowerCase().replace(/^#/, '')).filter(Boolean)),
      match,
      ...who.filters,
    },
  };
}

/** With no project and no org asked for, the working directory names the project (as it always has). */
export function withCwdProject(f: SearchFilters, detected: string | null | undefined): SearchFilters {
  if (f.projects.length || f.orgs.length || !detected) return f;
  return { ...f, projects: [detected.toLowerCase()] };
}

/** The active filters, for a response's metadata. */
export function describeFilters(f: SearchFilters): Record<string, unknown> {
  return {
    ...(f.types.length ? { type: f.types } : {}),
    ...(f.projects.length ? { project: f.projects } : {}),
    ...(f.orgs.length ? { org: f.orgs.map((o) => o.replace(/\/$/, '')) } : {}),
    ...(f.tags.length ? { tag: f.tags, match: f.match } : {}),
    ...describeWhoSaid(f),
  };
}
