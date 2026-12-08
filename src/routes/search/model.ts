/**
 * TypeBox schemas for search routes (FTS / hybrid).
 *
 * Vector-only schemas (SimilarQuery, Map3dQuery, CompareQuery) live in
 * src/routes/vector/model.ts.
 */

import { t } from 'elysia';

export const SearchQuery = t.Object({
  q: t.Optional(t.String()),
  /** "self" | "hub:<name>" — only that space's notes (Studio space switcher, #3110). */
  space: t.Optional(t.String()),
  /** Memory tier(s), comma separated, or "all" (src/tiers/search.ts): names a tier to reach `ask`/`hidden` ones. */
  tier: t.Optional(t.String()),
  /** relevance (default, tier boost applied) | tier (ladder order, then score) | newest. */
  sort: t.Optional(t.String()),
  type: t.Optional(t.String()),
  limit: t.Optional(t.String()),
  offset: t.Optional(t.String()),
  mode: t.Optional(t.String()),
  retrieval: t.Optional(t.String()),
  project: t.Optional(t.String()),
  cwd: t.Optional(t.String()),
  model: t.Optional(t.String()),
  asOf: t.Optional(t.String()),
});

export const ListQuery = t.Object({
  type: t.Optional(t.String()),
  space: t.Optional(t.String()),
  limit: t.Optional(t.String()),
  offset: t.Optional(t.String()),
  group: t.Optional(t.String()),
  asOf: t.Optional(t.String()),
});
