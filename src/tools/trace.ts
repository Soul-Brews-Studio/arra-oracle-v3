/**
 * Oracle Trace Tool Handlers
 *
 * Thin wrappers around trace/handler.ts — these don't need ToolContext
 * since trace handlers use their own module-scoped DB.
 */

import type {
  CreateTraceInput,
  ListTracesInput,
  GetTraceInput,
} from '../trace/types.ts';

import type { ToolResponse } from './types.ts';

/** The trace store, tenant-scoped like the REST routes (src/trace/tenant-scope.ts): an MCP call reads and writes the active tenant. */
type TraceHandlerModule = Pick<typeof import('../trace/tenant-scope.ts'), 'listTenantTraces' | 'getTenantTrace' | 'getTenantTraceChain' | 'linkTenantTraces' | 'unlinkTenantTraces' | 'getTenantTraceLinkedChain' | 'createTenantTrace'>;
let traceHandlerModule: TraceHandlerModule | null = null;
async function loadTraceHandler(): Promise<TraceHandlerModule> {
  if (!traceHandlerModule) {
    traceHandlerModule = await import('../trace/tenant-scope.ts');
  }
  return traceHandlerModule;
}

// Tool definitions live in trace-defs.ts (split for the 250-line rule).
export * from './trace-defs.ts';

// ============================================================================
// Handlers
// ============================================================================

/** A usage error as an MCP tool answer: isError with the JSON body. */
function invalid(body: Record<string, unknown>): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(body, null, 2) }], isError: true };
}

export async function handleTrace(input: CreateTraceInput): Promise<ToolResponse> {
  if (input == null || typeof input !== 'object') {
    return invalid({
      success: false,
      error: "arra_trace requires field 'query' (non-empty string).",
      usage: "arra_trace({ query: 'what was traced', scope?: 'project'|'cross-project'|'human', queryType?: 'general'|'project'|'pattern'|'evolution' })",
      tip: "List recent traces with arra_trace_list()."
    });
  }
  const q = (input as { query?: unknown }).query;
  if (typeof q !== 'string' || q.trim().length === 0) {
    return invalid({
      success: false,
      error: "arra_trace requires field 'query' (non-empty string).",
      received: q === undefined ? 'undefined' : typeof q,
      usage: "arra_trace({ query: 'what was traced', ... })"
    });
  }
  const { createTenantTrace } = await loadTraceHandler();
  const result = createTenantTrace(input);
  console.error(`[MCP:TRACE] query=${input.query.length} chars depth=${result.depth} digPoints=${result.summary.totalDigPoints}`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        success: result.success,
        trace_id: result.traceId,
        depth: result.depth,
        summary: {
          file_count: result.summary.fileCount,
          commit_count: result.summary.commitCount,
          issue_count: result.summary.issueCount,
          total_dig_points: result.summary.totalDigPoints,
        },
        message: `Trace logged. Use oracle_trace_get with trace_id="${result.traceId}" to explore dig points.`
      }, null, 2)
    }]
  };
}

export async function handleTraceList(input: ListTracesInput): Promise<ToolResponse> {
  const { listTenantTraces } = await loadTraceHandler();
  const result = listTenantTraces(input);
  console.error(`[MCP:TRACE_LIST] found=${result.total} returned=${result.traces.length}`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        traces: result.traces.map(t => ({
          trace_id: t.traceId,
          query: t.query,
          scope: t.scope,
          depth: t.depth,
          file_count: t.fileCount,
          commit_count: t.commitCount,
          issue_count: t.issueCount,
          status: t.status,
          has_awakening: t.hasAwakening,
          created_at: new Date(t.createdAt).toISOString(),
        })),
        total: result.total,
        has_more: result.hasMore,
      }, null, 2)
    }]
  };
}

export async function handleTraceGet(input: GetTraceInput): Promise<ToolResponse> {
  if (input == null || typeof input !== 'object' || typeof input.traceId !== 'string' || input.traceId.length === 0) {
    return invalid({
      success: false,
      error: "arra_trace_get requires field 'traceId' (UUID string).",
      received: input == null ? 'undefined' : typeof (input as any).traceId,
      usage: "arra_trace_get({ traceId: '6b381742-...', includeChain?: false })"
    });
  }
  const { getTenantTrace, getTenantTraceChain } = await loadTraceHandler();
  const trace = getTenantTrace(input.traceId);
  if (!trace) throw new Error(`Trace ${input.traceId} not found`);

  console.error(`[MCP:TRACE_GET] id=${input.traceId} query=${trace.query.length} chars`);

  let chain = undefined;
  if (input.includeChain) {
    chain = getTenantTraceChain(input.traceId);
  }

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        trace_id: trace.traceId,
        query: trace.query,
        query_type: trace.queryType,
        scope: trace.scope,
        depth: trace.depth,
        status: trace.status,
        found_files: trace.foundFiles,
        found_commits: trace.foundCommits,
        found_issues: trace.foundIssues,
        found_retrospectives: trace.foundRetrospectives,
        found_learnings: trace.foundLearnings,
        found_resonance: trace.foundResonance,
        file_count: trace.fileCount,
        commit_count: trace.commitCount,
        issue_count: trace.issueCount,
        parent_trace_id: trace.parentTraceId,
        child_trace_ids: trace.childTraceIds,
        prev_trace_id: trace.prevTraceId,
        next_trace_id: trace.nextTraceId,
        project: trace.project,
        session_id: trace.sessionId,
        agent_count: trace.agentCount,
        duration_ms: trace.durationMs,
        awakening: trace.awakening,
        distilled_to_id: trace.distilledToId,
        created_at: new Date(trace.createdAt).toISOString(),
        updated_at: new Date(trace.updatedAt).toISOString(),
        chain: chain ? {
          traces: chain.chain,
          total_depth: chain.totalDepth,
          has_awakening: chain.hasAwakening,
          awakening_trace_id: chain.awakeningTraceId,
        } : undefined,
      }, null, 2)
    }]
  };
}

export async function handleTraceLink(input: { prevTraceId: string; nextTraceId: string }): Promise<ToolResponse> {
  const { linkTenantTraces } = await loadTraceHandler();
  const result = linkTenantTraces(input.prevTraceId, input.nextTraceId);
  if (!result.success) throw new Error(result.message);

  console.error(`[MCP:TRACE_LINK] ${input.prevTraceId} \u2192 ${input.nextTraceId}`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        success: true,
        message: result.message,
        prev_trace: result.prevTrace ? {
          trace_id: result.prevTrace.traceId,
          query: result.prevTrace.query,
          next_trace_id: result.prevTrace.nextTraceId,
        } : undefined,
        next_trace: result.nextTrace ? {
          trace_id: result.nextTrace.traceId,
          query: result.nextTrace.query,
          prev_trace_id: result.nextTrace.prevTraceId,
        } : undefined,
      }, null, 2)
    }]
  };
}

export async function handleTraceUnlink(input: { traceId: string; direction: 'prev' | 'next' }): Promise<ToolResponse> {
  const { unlinkTenantTraces } = await loadTraceHandler();
  const result = unlinkTenantTraces(input.traceId, input.direction);
  if (!result.success) throw new Error(result.message);

  console.error(`[MCP:TRACE_UNLINK] ${input.traceId} direction=${input.direction}`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({ success: true, message: result.message }, null, 2)
    }]
  };
}

export async function handleTraceChain(input: { traceId: string }): Promise<ToolResponse> {
  if (input == null || typeof input !== 'object' || typeof input.traceId !== 'string' || input.traceId.length === 0) {
    return invalid({
      success: false,
      error: "arra_trace_chain requires field 'traceId' (UUID string).",
      received: input == null ? 'undefined' : typeof (input as any).traceId,
      usage: "arra_trace_chain({ traceId: '6b381742-...' })",
      tip: "Pass any trace UUID in the chain to retrieve the full sequence."
    });
  }
  const { getTenantTraceLinkedChain } = await loadTraceHandler();
  const result = getTenantTraceLinkedChain(input.traceId);
  console.error(`[MCP:TRACE_CHAIN] id=${input.traceId} chain_length=${result.chain.length} position=${result.position}`);

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({
        chain: result.chain.map(t => ({
          trace_id: t.traceId,
          query: t.query,
          prev_trace_id: t.prevTraceId,
          next_trace_id: t.nextTraceId,
          created_at: new Date(t.createdAt).toISOString(),
        })),
        position: result.position,
        chain_length: result.chain.length,
      }, null, 2)
    }]
  };
}
