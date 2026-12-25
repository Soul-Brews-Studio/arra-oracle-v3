// A search hit as oracle_search and /api/search return it, for the from-search mapping tests.
export const hit = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'learning', source_file: `ψ/memory/learnings/${id}.md`, content: `# ${id}\nbody`, ...extra });
