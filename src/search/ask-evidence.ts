/**
 * The retrieval step behind POST /api/ask (#3136): hybrid search with the HTTP route's tenant rules, then the as-of filter,
 * the entity re-rank and the supersede flags. It was the first half of routes/ask/answer.ts; the ask feature is a plugin
 * now and reaches it as `ctx.host.documents.retrieve` (src/plugins/sdk/documents.ts), so the plugin never opens the
 * database or imports `@/search/*`. Same order of checks as before: the model, then the as-of timestamp.
 */
import { sqlite } from '@/db/index.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { asOfResponse } from '@/routes/search/asof.ts';
import { parseOptionalSearchModel } from '@/routes/search/model-key.ts';
import { handleTenantSearch } from '@/routes/search/tenant-search.ts';
import { augmentQueryWithAcronyms } from '@/search/acronyms.ts';
import { filterResultsAsOf, parseAsOf } from '@/search/bitemporal.ts';
import { rerankByEntityLinks } from '@/search/entity-ranking.ts';
import { attachSupersedeStatus } from '@/search/supersede-status.ts';
import { handleSearch } from '@/server/handlers.ts';
import type { SearchResult } from '@/server/types.ts';

export type AskEvidenceInput = { q: string; limit: number; type?: string; project?: string; cwd?: string; model?: string; asOf?: string };
export type AskEvidence =
  | { ok: true; results: SearchResult[]; total: number; warning?: string; vectorAvailable?: boolean; asOf: Record<string, unknown> }
  | { ok: false; status: 400; error: string };

export async function retrieveAskEvidence(input: AskEvidenceInput): Promise<AskEvidence> {
  const parsedModel = parseOptionalSearchModel(input.model);
  if (!parsedModel.ok) return { ok: false, status: 400, error: parsedModel.error };
  const asOf = parseAsOf(input.asOf);
  if (!asOf.ok) return { ok: false, status: 400, error: asOf.error };
  const augmentedQ = augmentQueryWithAcronyms(input.q);
  const type = input.type ?? 'all';
  const tenantResult = handleTenantSearch(augmentedQ, type, input.limit, 0, asOf.value);
  const result = tenantResult
    ?? await handleSearch(augmentedQ, type, input.limit, 0, 'hybrid', input.project, input.cwd, parsedModel.value);
  if (asOf.value && !tenantResult) {
    result.results = filterResultsAsOf(
      sqlite,
      result.results as unknown as Array<Record<string, unknown>>,
      asOf.value,
    ) as unknown as typeof result.results;
    result.total = result.results.length;
  }
  result.results = rerankByEntityLinks(sqlite, result.results, augmentedQ, currentTenantId()) as typeof result.results;
  attachSupersedeStatus(sqlite, result.results as unknown as Array<Record<string, unknown>>);
  return { ok: true, results: result.results, total: result.total, warning: result.warning, vectorAvailable: result.vectorAvailable, asOf: asOfResponse(asOf.value) };
}
