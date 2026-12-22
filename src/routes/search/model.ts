/**
 * TypeBox schemas for search routes (FTS / hybrid).
 *
 * Vector-only schemas (SimilarQuery, Map3dQuery, CompareQuery) live in
 * src/routes/vector/model.ts.
 */

import { t } from 'elysia';

/** A filter that takes one value, a comma list ("a,b") or a repeated parameter (?project=a&project=b). */
const ListParam = t.Union([t.String(), t.Array(t.String())]);

export const SearchQuery = t.Object({
  q: t.Optional(t.String()),
  /** "self" | "hub:<name>" — only that space's notes (Studio space switcher, #3110). */
  space: t.Optional(t.String()),
  /** Memory tier(s), comma separated, or "all" (src/tiers/search.ts): names a tier to reach `ask`/`hidden` ones. */
  tier: t.Optional(t.String()),
  /** relevance (default, tier boost applied) | tier (ladder order, then score) | newest. */
  sort: t.Optional(t.String()),
  /** Content type key(s) or "all": built-in, owner-defined, comma list or repeated. Unknown keys answer 400 with the known ones. */
  type: t.Optional(ListParam),
  limit: t.Optional(t.String()),
  offset: t.Optional(t.String()),
  mode: t.Optional(t.String()),
  retrieval: t.Optional(t.String()),
  /** Exact lowercase project(s), `github.com/org/repo`; each also returns the universal notes. */
  project: t.Optional(ListParam),
  /** Org(s): "laris-co" or "github.com/laris-co" — every project under it, case-insensitive. */
  org: t.Optional(ListParam),
  /** Tag(s) (concepts): a note matches when it carries ANY of them, or every one with match=all. */
  tag: t.Optional(ListParam),
  /** any (default) | all — how several tags combine. */
  match: t.Optional(t.String()),
  /** Who said it (one or several), the room, and when (date or ISO datetime, inclusive). */
  said_by: t.Optional(ListParam),
  room: t.Optional(ListParam),
  said_after: t.Optional(t.String()),
  said_before: t.Optional(t.String()),
  cwd: t.Optional(t.String()),
  model: t.Optional(t.String()),
  asOf: t.Optional(t.String()),
});

export const ListQuery = t.Object({
  type: t.Optional(t.String()),
  exclude_type: t.Optional(t.String()),
  space: t.Optional(t.String()),
  limit: t.Optional(t.String()),
  offset: t.Optional(t.String()),
  group: t.Optional(t.String()),
  asOf: t.Optional(t.String()),
});
