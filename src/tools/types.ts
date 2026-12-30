/**
 * Shared types for Oracle tool handlers
 */

import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Database } from 'bun:sqlite';
import type * as schema from '../db/schema.ts';
import type { VectorStoreAdapter } from '../vector/types.ts';

/**
 * Context object passed to all tool handlers.
 * Replaces `this` references from the old class methods.
 */
export interface ToolContext {
  db: BunSQLiteDatabase<typeof schema>;
  sqlite: Database;
  repoRoot: string;
  vectorStore: VectorStoreAdapter;
  vectorStatus: 'unknown' | 'connected' | 'unavailable' | 'degraded';
  vectorReason?: string;
  embedderProvider?: string;
  version: string;
}

export interface ToolResponse {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

// ============================================================================
// Input interfaces (moved from index.ts)
// ============================================================================

export interface OracleRecapInput {
  limit?: number;
  maxTokens?: number;
}

export interface OracleSearchInput {
  query: string;
  /** A content type key, "all", or several (array or comma list). An unknown key is refused. */
  type?: string | string[];
  limit?: number;
  offset?: number;
  mode?: 'hybrid' | 'fts' | 'vector';
  retrieval?: 'full' | 'compact-summary';
  /** One or several exact projects (array or comma list); each also returns the universal notes. */
  project?: string | string[];
  /** Every project under this org ("laris-co" or "github.com/laris-co"); several allowed. */
  org?: string | string[];
  /** Concepts: a note matches when it carries any of them (all of them with `match: "all"`). */
  tag?: string | string[];
  match?: 'any' | 'all';
  /** Who said it, one or several. */
  said_by?: string | string[];
  room?: string | string[];
  /** A date or ISO datetime, inclusive. */
  said_after?: string;
  said_before?: string;
  cwd?: string;
  model?: string;
  asOf?: string;
  /** Memory tier key(s), comma separated, or "all": reaches `ask` and `hidden` tiers (src/tiers/search.ts). */
  tier?: string | string[];
  /** relevance (default; tier boost applied) | tier (ladder order, then score) | newest. */
  sort?: 'relevance' | 'tier' | 'newest';
  /** true: also write one trace of the results (src/trace/from-search.ts) and return its traceId. Default false. */
  trace?: boolean | 'true';
  sessionId?: string;
}

export interface OracleReflectInput {}

export interface OracleLearnInput {
  pattern: string;
  source?: string;
  concepts?: string[];
  project?: string;
  /** Memory tier key; written as `tier:` frontmatter. Unknown keys are rejected. */
  tier?: string;
  /** Content type key (src/content-types/): written as `type:`. Default learning. */
  type?: string;
  /** The type's own fields, by name. */
  fields?: Record<string, unknown>;
  /** Provenance, written to the note's frontmatter and the row. */
  said_by?: string;
  posted_by?: string;
  room?: string;
  said_at?: string | number;
}

export interface OracleListInput {
  type?: 'principle' | 'pattern' | 'learning' | 'retro' | 'all';
  limit?: number;
  offset?: number;
  asOf?: string;
}

export interface OracleStatsInput {}

export interface OracleConceptsInput {
  limit?: number;
  type?: 'principle' | 'pattern' | 'learning' | 'retro' | 'all';
}

export interface OracleSupersededInput {
  oldId: string;
  newId: string;
  reason?: string;
}

export interface OracleHandoffInput {
  content: string;
  slug?: string;
}

export interface OracleInboxInput {
  limit?: number;
  offset?: number;
  type?: 'handoff' | 'all';
}

export interface OracleVerifyInput {
  check?: boolean;
  type?: string;
}

export interface OracleReadInput {
  file?: string;
  id?: string;
}
