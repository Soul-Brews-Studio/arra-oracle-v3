/** MCP tool schemas for the oracle_trace* tools; the handlers live in trace.ts. */

export const traceToolDef = {
  name: 'oracle_trace',
  description: 'Log a trace session with dig points (files, commits, issues found). Use to capture /trace command results for future exploration.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What was traced (required)' },
      queryType: { type: 'string', enum: ['general', 'project', 'pattern', 'evolution', 'session'], description: 'Type of trace query (session = one whole agent session)', default: 'general' },
      foundFiles: { type: 'array', items: { type: 'object', required: ['path'], properties: { path: { type: 'string' }, type: { type: 'string', enum: ['learning', 'retro', 'resonance', 'other'] }, matchReason: { type: 'string' }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] } } }, description: 'Files discovered' },
      foundCommits: { type: 'array', items: { type: 'object', properties: { hash: { type: 'string' }, shortHash: { type: 'string' }, date: { type: 'string' }, message: { type: 'string' } } }, description: 'Commits discovered' },
      foundIssues: { type: 'array', items: { type: 'object', properties: { number: { type: 'number' }, title: { type: 'string' }, state: { type: 'string', enum: ['open', 'closed'] }, url: { type: 'string' } } }, description: 'GitHub issues discovered' },
      foundRetrospectives: { type: 'array', items: { type: 'string' }, description: 'Retrospective file paths' },
      foundLearnings: { type: 'array', items: { type: 'string' }, description: 'Learning file paths' },
      foundResonance: { type: 'array', items: { type: 'string' }, description: 'Resonance file paths' },
      sessionId: { type: 'string', description: 'Session the trace came from' },
      scope: { type: 'string', enum: ['project', 'cross-project', 'human'], description: 'Trace scope. project=single repo, cross-project=spans repos, human=about the person' },
      parentTraceId: { type: 'string', description: 'Parent trace ID if this is a dig from another trace' },
      project: { type: 'string', description: 'Project context (ghq format)' },
      agentCount: { type: 'number', description: 'Number of agents used in trace' },
      durationMs: { type: 'number', description: 'How long trace took in milliseconds' },
    },
    required: ['query']
  }
};

export const traceListToolDef = {
  name: 'oracle_trace_list',
  description: 'List recent traces with optional filters. Returns trace summaries for browsing.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Filter by query content' },
      project: { type: 'string', description: 'Filter by project' },
      status: { type: 'string', enum: ['raw', 'reviewed', 'distilling', 'distilled'], description: 'Filter by distillation status' },
      depth: { type: 'number', description: 'Filter by recursion depth (0 = top-level traces)' },
      limit: { type: 'number', description: 'Maximum traces to return', default: 20 },
      offset: { type: 'number', description: 'Pagination offset', default: 0 },
    }
  }
};

export const traceGetToolDef = {
  name: 'oracle_trace_get',
  description: 'Get full details of a specific trace including all dig points (files, commits, issues).',
  inputSchema: {
    type: 'object',
    properties: {
      traceId: { type: 'string', description: 'UUID of the trace' },
      includeChain: { type: 'boolean', description: 'Include parent/child trace chain', default: false },
    },
    required: ['traceId']
  }
};

export const traceLinkToolDef = {
  name: 'oracle_trace_link',
  description: 'Link two traces as a chain (prev \u2192 next). Creates bidirectional navigation without deleting anything. Use when agents create related traces that should be connected.',
  inputSchema: {
    type: 'object',
    properties: {
      prevTraceId: { type: 'string', description: 'UUID of the trace that comes first (will link forward)' },
      nextTraceId: { type: 'string', description: 'UUID of the trace that comes after (will link backward)' },
    },
    required: ['prevTraceId', 'nextTraceId']
  }
};

export const traceUnlinkToolDef = {
  name: 'oracle_trace_unlink',
  description: 'Remove a link between traces. Breaks the chain connection in the specified direction.',
  inputSchema: {
    type: 'object',
    properties: {
      traceId: { type: 'string', description: 'UUID of the trace to unlink from' },
      direction: { type: 'string', enum: ['prev', 'next'], description: 'Which direction to unlink (prev or next)' },
    },
    required: ['traceId', 'direction']
  }
};

export const traceChainToolDef = {
  name: 'oracle_trace_chain',
  description: 'Get the full linked chain for a trace. Returns all traces in the chain and the position of the requested trace.',
  inputSchema: {
    type: 'object',
    properties: {
      traceId: { type: 'string', description: 'UUID of any trace in the chain' },
    },
    required: ['traceId']
  }
};

/** All trace tool definitions for ListTools */
export const traceToolDefs = [
  traceToolDef,
  traceListToolDef,
  traceGetToolDef,
  traceLinkToolDef,
  traceUnlinkToolDef,
  traceChainToolDef,
];
