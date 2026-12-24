/**
 * oracle_search trace: true (embedded mode): save what the search found as one trace, through the shared mapping
 * (src/trace/from-search.ts). The answer always says what happened: traceId when saved, traceError when not.
 */
import { callerMayWrite, READ_ONLY_TRACE_ERROR } from '@/mcp/write-access.ts';
import { saveSearchTrace, wantsTrace } from '@/trace/from-search.ts';
import { errorForLog } from '@/util/log-text.ts';

export type SearchTraceAnswer = { traceId?: string; traceError?: string };

export function searchTraceAnswer(
  input: { trace?: unknown; sessionId?: string },
  query: string,
  results: unknown,
  extra: { project?: string; durationMs?: number },
): SearchTraceAnswer {
  if (!wantsTrace(input.trace)) return {};
  if (!callerMayWrite()) return { traceError: READ_ONLY_TRACE_ERROR };
  try {
    return { traceId: saveSearchTrace(query, results, { ...extra, sessionId: input.sessionId }).traceId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[MCP:SEARCH] Failed to save trace:', errorForLog(error));
    return { traceError: message };
  }
}
