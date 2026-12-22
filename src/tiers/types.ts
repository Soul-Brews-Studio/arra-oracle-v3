/** Memory tiers (docs/memory-tiers/SPEC.md): the shelves every oracle_documents row sits on. */

export const SEARCH_MODES = ['boost', 'normal', 'ask', 'hidden'] as const;
export const FADE_MODES = ['never', 'slow', 'normal', 'fast', 'none'] as const;

export type TierSearch = (typeof SEARCH_MODES)[number];
export type TierFade = (typeof FADE_MODES)[number];

/** Who may search a tier: every paired oracle, or only the named peers. */
export type TierShare = true | string[];

/** A tier's own MCP tool, `oracle_<verb>` (#3432, src/tiers/tools.ts). `said_by` left out = required. */
export interface TierTool { verb: string; description: string; said_by?: 'required' | 'optional' }

export interface Tier {
  key: string;
  label: string;
  color: string;
  order: number;
  enabled: boolean;
  search: TierSearch;
  fade: TierFade;
  /** Folder rule: globs matched against a note's source_file (`ψ/writing/dreams/**`). */
  from: string[];
  /** New notes of this tier come from agents (MCP oracle_learn): the Studio's create route answers 403. Edit, Move and Archive stay open. */
  agents_only: boolean;
  /**
   * Paired oracles may search this tier (arra.search/1). Off unless saved: sharing is chosen per tier (Nat 2026-12-08).
   * `true` = every paired oracle; a list of peer names (`["white"]`) = only those peers (issue #3170 step 3).
   */
  shared?: TierShare;
  /** Locked tiers cannot be removed or renamed (archive). */
  locked?: boolean;
  /** The MCP tool this tier brings. A saved value is kept as it is; one that is not valid is never listed. */
  tool?: TierTool;
}

/** Views are not tiers: Superseded is a filter over superseded_by. Its switch only shows or hides the Studio tab. */
export interface Views { superseded: { enabled: boolean } }

export const TIERS_SETTING = 'memory.tiers';
export const VIEWS_SETTING = 'memory.tiers.views';
/** May people move notes between tiers from the Studio (agents always can, over MCP). Off unless saved `true`. */
export const HUMAN_MOVE_SETTING = 'memory.tiers.human_move';
/** Overrides file, relative to the vault root: `{ source_file: tier }`. Read by the indexer as step 0. */
export const OVERRIDES_FILE = 'ψ/memory/tier-overrides.json';
export const TIER_KEY_PATTERN = /^[a-z0-9-]+$/;
/** The tier a note falls into when its frontmatter names a key that is not in the list (SPEC, 2026-12-08: learning, the default). */
export const UNKNOWN_TIER = 'learning';
export const FALLBACK_TIER = 'learning';
/** A peer name in a `shared` list: the same rule as src/mcp/peer-tokens.ts PEER_NAME. */
export const SHARE_PEER_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const BOOST_FACTOR = 1.25;
