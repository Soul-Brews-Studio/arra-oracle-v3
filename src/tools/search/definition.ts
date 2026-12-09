export const searchToolDef = {
  name: 'oracle_search',
  description: 'Search Oracle knowledge base using hybrid search (FTS5 keywords + LanceDB vectors). Finds relevant principles, patterns, learnings, or retrospectives. Falls back to FTS5-only if the vector index is unavailable.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Search query (e.g., "nothing deleted", "force push safety")',
      },
      type: {
        type: 'string',
        enum: ['principle', 'pattern', 'learning', 'retro', 'all'],
        description: 'Filter by document type',
        default: 'all',
      },
      limit: {
        type: 'number',
        description: 'Maximum number of results',
        default: 5,
      },
      offset: {
        type: 'number',
        description: 'Number of results to skip (for pagination)',
        default: 0,
      },
      mode: {
        type: 'string',
        enum: ['hybrid', 'fts', 'vector'],
        // Pointer signals are not a mode. `queryPointerIndex` runs unconditionally in the
        // handler, so `fts` was never "keywords only" — it can and does return `source:
        // "pointer"` results the FTS5 MATCH never saw.
        description: 'Search mode: hybrid (FTS5 + vectors + pointer signals), fts (FTS5 + pointer signals, no vectors), vector (vectors + pointer signals, no FTS5)',
        default: 'hybrid',
      },
      retrieval: {
        type: 'string',
        enum: ['full', 'compact-summary'],
        description: 'Result payload size: full returns normal result content, compact-summary returns query-aware distilled snippets for token economy',
        default: 'full',
      },
      project: {
        type: 'string',
        description: 'Filter by project (e.g., "github.com/owner/repo"). Returns project + universal results.',
      },
      cwd: {
        type: 'string',
        description: 'Auto-detect project from working directory path (follows symlinks to ghq paths)',
      },
      model: {
        type: 'string',
        description: 'Vector collection key from vector-server.json (see oracle_vector_config), or "multi" for all of them. Default: the primary collection. An unknown key is refused with the list of known ones.',
      },
      asOf: {
        type: 'string',
        description: 'Valid-time timestamp for historical search, e.g. 2026-06-17T00:00:00Z',
      },
      tier: {
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Memory tier key(s): "bible", "bible,experience" or ["bible","experience"]; "all"; "superseded" for superseded notes with their chains. Default searches every enabled tier except hidden ones and those marked ask (dream); naming a tier reaches it (archive too). Boost tiers rank x1.25. Superseded hits fold into their newest live successor as a chain.',
      },
      sort: {
        type: 'string',
        enum: ['relevance', 'tier', 'newest'],
        description: 'relevance (default, tier boost applied) | tier (ladder order, then score within a tier) | newest',
        default: 'relevance',
      },
    },
    required: ['query'],
  },
};
