/**
 * Search results -> a trace. ONE mapping, used by the MCP tool (oracle_search trace:true) and by
 * POST /api/traces/from-search (the Studio "Save as trace" button), so a person and an agent get the same trace.
 *
 * Everything goes in foundFiles: it is the only array whose items are objects (id, type, title, path).
 * foundLearnings / foundRetrospectives / foundResonance are plain path strings, which would drop the document
 * id, and foundLearnings text that is not a vault path is written to disk as a NEW learning file.
 */
import { createTenantTrace } from '@/routes/traces/tenant-scope.ts';
import type { CreateTraceInput, CreateTraceResult, FoundFile } from './types.ts';

export type SearchHit = {
  id?: unknown;
  type?: unknown;
  source_file?: unknown;
  content?: unknown;
  title?: unknown;
  score?: unknown;
};

export type FoundSearchFile = FoundFile & { id: string; title?: string; snippet?: string };

export const MAX_TRACE_HITS = 100;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fileType(type: string): FoundFile['type'] {
  if (type === 'learning' || type === 'retro' || type === 'resonance') return type;
  return type === 'principle' ? 'resonance' : 'other';
}

function confidence(score: unknown): FoundFile['confidence'] {
  if (typeof score !== 'number' || !Number.isFinite(score)) return undefined;
  return score >= 0.7 ? 'high' : score >= 0.4 ? 'medium' : 'low';
}

export function searchHitsToFiles(results: unknown): FoundSearchFile[] {
  if (!Array.isArray(results)) return [];
  const seen = new Set<string>();
  const files: FoundSearchFile[] = [];
  for (const raw of results.slice(0, MAX_TRACE_HITS)) {
    const hit = (raw && typeof raw === 'object' ? raw : {}) as SearchHit;
    const id = text(hit.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const body = text(hit.content);
    const title = text(hit.title) || body.split('\n').find((line) => line.trim())?.replace(/^#+\s*/, '').slice(0, 100) || undefined;
    const type = text(hit.type) || 'other';
    files.push({
      id,
      path: text(hit.source_file) || id,
      type: fileType(type),
      matchReason: `search hit (${type}): ${id}`,
      confidence: confidence(hit.score),
      ...(title ? { title } : {}),
      ...(body ? { snippet: body.slice(0, 200) } : {}),
    });
  }
  return files;
}

export function searchResultsToTrace(
  query: string,
  results: unknown,
  extra: { project?: string; sessionId?: string; durationMs?: number } = {},
): CreateTraceInput {
  return {
    query,
    queryType: 'general',
    foundFiles: searchHitsToFiles(results),
    ...(extra.project ? { project: extra.project } : {}),
    ...(extra.sessionId ? { sessionId: extra.sessionId } : {}),
    ...(extra.durationMs ? { durationMs: extra.durationMs } : {}),
  };
}

/** Write the trace in the caller's space (the active tenant), like POST /api/traces. */
export function saveSearchTrace(query: string, results: unknown, extra: Parameters<typeof searchResultsToTrace>[2] = {}): CreateTraceResult {
  return createTenantTrace(searchResultsToTrace(query, results, extra));
}
