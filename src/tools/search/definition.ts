export const searchToolDef = {
  name: 'oracle_search',
  description: 'Search Oracle knowledge base using hybrid search (FTS5 keywords + LanceDB vectors). Finds relevant principles, patterns, learnings, retrospectives or any other content type. Narrow it with type, project (one or several), org and tag; the filters combine by AND and apply to keyword, vector and hybrid results alike. Falls back to FTS5-only if the vector index is unavailable.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Search query (e.g., "nothing deleted", "force push safety")',
      },
      type: {
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Content type key(s): "learning", "retro", "principle", an owner-defined one such as "finding" or "discord-day" (see oracle_type_list), several as ["finding","learning"] or "finding,learning", or "all" (default). An unknown type is refused with the list of known ones.',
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
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Filter by project (e.g., "github.com/owner/repo", lowercase) or several: ["github.com/o/a","github.com/o/b"] or "github.com/o/a,github.com/o/b". Returns those projects + universal results.',
      },
      org: {
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Filter by org: "laris-co" or "github.com/laris-co" (case-insensitive) matches every project under that org; several orgs allowed. Notes with no project are not under any org. Combines with project, type and tag by AND.',
      },
      tag: {
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Filter by tag (concept): "oracle" or ["oracle","search"] or "oracle,search". A note matches when it carries ANY of them (see match). Case-insensitive.',
      },
      match: {
        type: 'string',
        enum: ['any', 'all'],
        description: 'tag matching: any (default, a note with at least one of the tags) or all (a note with every tag)',
        default: 'any',
      },
      said_by: {
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Filter by who said it (one or several). Hits carry said_by, posted_by, said_at and room when the note has them.',
      },
      room: {
        oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
        description: 'Filter by the room or channel it was said in (one or several).',
      },
      said_after: {
        type: 'string',
        description: 'Only what was said on or after this date (2026-12-22) or ISO datetime. Notes with no said_at are left out.',
      },
      said_before: {
        type: 'string',
        description: 'Only what was said on or before this date (the whole day) or ISO datetime.',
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
      trace: {
        type: 'boolean',
        description: 'true: also save the results as one trace (query + the notes found) and return its traceId, so the search shows on the Traces page. If it cannot be saved (read-only caller, no results) the answer carries traceError instead. Default false: nothing is written.',
        default: false,
      },
      sessionId: {
        type: 'string',
        description: 'Session id stored on the trace when trace is true',
      },
    },
    required: ['query'],
  },
};
