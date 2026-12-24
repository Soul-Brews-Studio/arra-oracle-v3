/**
 * Oracle v2 Type Definitions
 * Following claude-mem patterns for granular vector documents
 */

export type OracleDocumentType = 'principle' | 'pattern' | 'learning' | 'retro' | 'distillation' | 'security-corpus';

/**
 * Granular document stored in vector DB
 * Following claude-mem's pattern of splitting large documents into smaller chunks
 */
export interface OracleDocument {
  id: string;           // e.g., "resonance_oracle_principle_1"
  type: OracleDocumentType;
  source_file: string;  // Relative path from repo root
  content: string;      // The actual text to embed
  concepts: string[];   // Tags for filtering: ['trust', 'patterns', 'mirror']
  chunk_index?: number; // Indexer chunk ordinal within source document
  line_start?: number;  // 1-based inclusive source line for this chunk
  line_end?: number;    // 1-based inclusive source line for this chunk
  created_at: number;   // Unix timestamp
  updated_at: number;   // Unix timestamp
  project?: string | null; // Source project (null = universal, undefined = inherit)
  node?: import('./content-types/node.ts').NodeHint; // provenance + own fields the source file's frontmatter carries (src/content-types/)
  note_hash?: string;   // textHash of the source file's whole text without its frontmatter, the same on each of its documents (src/indexer/note-text.ts)
  tier_hint?: string;   // `tier:` frontmatter of the source file; the store resolves it to the row's tier (src/tiers/)
  head?: import('./indexer/note-head.ts').NoteHead | null; // whose the source file says it is and what replaced it; null: it says nothing (src/indexer/note-head.ts)
  arra_id?: string;     // the note whose file this is, as the server wrote it into the head (src/indexer/skip-unchanged.ts)
}

/**
 * Metadata stored in SQLite (source of truth)
 */
export interface OracleMetadata {
  id: string;
  type: OracleDocumentType;
  source_file: string;
  concepts: string;     // JSON array as string
  created_at: number;
  updated_at: number;
  indexed_at: number;   // When this was indexed
}

/**
 * Search result from hybrid search
 */
export interface SearchResult {
  document: OracleDocument;
  score: number;        // Relevance score from vector search
  source: 'vector' | 'fts' | 'hybrid';
}

/**
 * Tool input schemas
 */
export interface OracleSearchInput {
  query: string;
  type?: OracleDocumentType | 'all';
  limit?: number;
}

export interface OracleConsultInput {
  decision: string;
  context?: string;
}

export interface OracleReflectInput {
  // No parameters - returns random wisdom
}

/**
 * oracle_list input - browse documents without search query
 */
export interface OracleListInput {
  type?: OracleDocumentType | 'all';
  limit?: number;
  offset?: number;
}

/**
 * Tool output types
 */
export interface OracleSearchOutput {
  results: SearchResult[];
  total: number;
}

export interface OracleConsultOutput {
  principles: SearchResult[];
  patterns: SearchResult[];
  guidance: string;
}

export interface OracleReflectOutput {
  principle: OracleDocument;
}

/**
 * oracle_list output - paginated document list
 */
export interface OracleListOutput {
  documents: Array<{
    id: string;
    type: OracleDocumentType;
    title: string;
    content: string;
    source_file: string;
    concepts: string[];
    indexed_at: number;
  }>;
  total: number;
  limit: number;
  offset: number;
  type: string;
}

/**
 * Hybrid search options for combining FTS and vector results
 */
export interface HybridSearchOptions {
  ftsWeight?: number;     // Weight for FTS results (default 0.5)
  vectorWeight?: number;  // Weight for vector results (default 0.5)
}

/**
 * Indexer configuration
 */
export interface IndexerConfig {
  repoRoot: string;
  /** Set: collect only the project-first vaults ({host}/{org}/{repo}/ψ) it accepts, and nothing of the root's own ψ (#3388, a space's own projects). */
  onlyProjects?: (project: string) => boolean;
  /** Set: keep only the documents whose file (absolute path) it accepts (#3388, by real path: src/indexer/real-project.ts). */
  onlyFiles?: (file: string) => boolean;
  dbPath: string;
  sourcePaths: {
    resonance: string;
    learnings: string;
    retrospectives: string;
    distillations: string;
    learn: string;              // ψ/learn/ — auto-learned repo exploration docs
    inbox?: string;             // ψ/inbox/ — fleet correspondence, indexed as knowledge (#2855)
    security_corpus?: string;  // Optional: ψ/learn/security-corpus/ — opt-in via ORACLE_INDEX_SECURITY_CORPUS=1
  };
}
