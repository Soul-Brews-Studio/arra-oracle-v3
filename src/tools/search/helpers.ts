import { blend, scoreOf } from '@/search/blend.ts';
import { buildFtsMatchQuery } from '@/search/fts-query.ts';
import type { CombinedSearchResult, FtsResult, PointerResult, SearchConfidence, SearchProvenance, VectorResult } from './types.ts';

const FTS_TOKEN_LIMIT = 32;

/**
 * Weight of a pointer-index-only hit (no FTS, no vector). It was 0.7, so a common pointer
 * (`docker`, a date; score ~0.86) scored ~0.6 and beat EVERY FTS-only hit, whose ceiling is
 * ftsWeight (0.5) -- even with the rank normalizer fixed. A pointer is a weak signal on its
 * own; keep it below the FTS-only ceiling so a keyword hit outranks it. Pointer matches
 * still boost docs that FTS/vector also found (additive pointerWeight). #3103.
 */
export const POINTER_ONLY_WEIGHT = Number(process.env.ORACLE_POINTER_ONLY_WEIGHT ?? 0.25);

/** Sanitize FTS5 query — shared builder (OR + phrase clause per opaque token). */
export function sanitizeFtsQuery(query: string, isCommon?: (term: string) => boolean): string {
  return buildFtsMatchQuery(query, { augment: true, tokenLimit: FTS_TOKEN_LIMIT, isCommon });
}

/**
 * Normalize FTS5 rank into a 0-1 score where higher = better.
 *
 * FTS5's `rank` is bm25(): negative, and MORE negative = better match, which is
 * why fts.ts orders by it ascending. So `|rank|` is the match strength and the
 * score has to rise with it. The previous form returned `exp(-0.3 * |rank|)`,
 * which fell as the match got stronger — combined with the descending sort in
 * `mergeResults` that reversed every FTS result set: SQL handed back its best
 * rows and this ranked them last. Because callers over-fetch and then truncate,
 * they received the weakest of the strong matches, which reads as
 * plausible-but-wrong rather than empty, so nothing surfaced the fault.
 *
 * Saturating, so it stays inside 0-1 for the hybrid blend against cosine
 * similarity. Note it compresses at the top (|rank| 10 -> 0.950, 30 -> 0.9999):
 * ordering is correct throughout, but separating two strong FTS hits would want
 * normalisation across the returned set rather than a fixed curve.
 */
export function normalizeFtsScore(rank: number): number {
  return 1 - Math.exp(-0.3 * Math.abs(rank));
}

export function parseConceptsFromMetadata(concepts: unknown): string[] {
  if (!concepts) return [];
  if (Array.isArray(concepts)) return concepts;
  if (typeof concepts === 'string') {
    try {
      const parsed = JSON.parse(concepts);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** What a pointer hit adds to a note that a list found too, on the score's own scale (a keyword-only hit reaches 0.5). */
export const POINTER_WEIGHT = 0.35;

/**
 * The tool's answer rows: the one blend of the two lists (src/search/blend.ts), then the pointer hits. `share` says how much
 * of the question's weight stands in a keyword hit, counted on its whole text (`ftsResults` hold 500 characters of it).
 * A pointer hit adds POINTER_WEIGHT x its score to a note a list found, and stands alone at POINTER_ONLY_WEIGHT x its score.
 */
export function combineResults(
  ftsResults: FtsResult[],
  vectorResults: VectorResult[],
  pointerResults: PointerResult[] = [],
  share: (id: string) => number = () => 1,
  pointerOnlyWeight = POINTER_ONLY_WEIGHT,
): CombinedSearchResult[] {
  const pointers = new Map(pointerResults.map((result) => [result.id, result]));
  const combined: CombinedSearchResult[] = blend(ftsResults, vectorResults, share).map(({ id, keyword, meaning, half }) => {
    const pointer = pointers.get(id);
    pointers.delete(id);
    const { score: _own, ...row } = (keyword ?? meaning)!;
    return {
      ...row,
      ...(keyword ? { ftsScore: keyword.score } : {}),
      ...(meaning ? { vectorScore: meaning.score, distance: meaning.distance, model: meaning.model } : {}),
      ...(meaning?.models ? { models: meaning.models, ranks: meaning.ranks } : {}),
      ...(pointer ? { pointerScore: pointer.pointerScore, pointerMatches: pointer.pointerMatches } : {}),
      source: (keyword ? 1 : 0) + (meaning ? 1 : 0) + (pointer ? 1 : 0) > 1 ? 'hybrid' : row.source,
      score: scoreOf(half + POINTER_WEIGHT * (pointer?.pointerScore ?? 0)),
    };
  });
  for (const { score: _own, ...pointer } of pointers.values()) combined.push({ ...pointer, score: scoreOf(pointer.pointerScore * pointerOnlyWeight) });
  return combined.sort((x, y) => y.score - x.score);
}

function boundedScore(value: number | undefined): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, Number(value)));
}

export function confidenceForResult(result: CombinedSearchResult): SearchConfidence {
  const score = boundedScore(result.score);
  const source = result.source;
  const signals: string[] = [];
  if (source === 'hybrid') {
    signals.push(result.ftsScore !== undefined && result.vectorScore !== undefined
      ? 'matched by FTS and vector search'
      : 'matched by multiple retrieval indexes');
  }
  else if (source === 'fts') signals.push('matched by keyword search');
  else if (source === 'vector') signals.push('matched by vector search');
  else signals.push('matched by pointer index');
  if ((result.ftsScore ?? 0) >= 0.7) signals.push('strong keyword score');
  if ((result.vectorScore ?? 0) >= 0.7) signals.push('strong vector score');
  if ((result.pointerScore ?? 0) > 0) signals.push('matched by topic/entity/date pointer index');
  if ((result.entity_score ?? 0) > 0) signals.push('matched by indexed entity-link ranking signal');
  if ((result.entityLinkScore ?? 0) > 0) signals.push('matched by entity-link ranking signal');

  const thresholdBonus = source === 'hybrid' ? 0.05 : 0;
  const adjusted = boundedScore(score + thresholdBonus);
  const level = adjusted >= 0.75 ? 'high' : adjusted >= 0.45 ? 'medium' : 'low';
  return { level, score: Number(score.toFixed(3)), signals };
}

export function provenanceForResult(result: CombinedSearchResult): SearchProvenance {
  return {
    source: result.source,
    source_file: result.source_file,
    ...(result.ftsScore !== undefined ? { fts_score: Number(result.ftsScore.toFixed(3)) } : {}),
    ...(result.vectorScore !== undefined ? { vector_score: Number(result.vectorScore.toFixed(3)) } : {}),
    ...(result.pointerScore !== undefined ? { pointer_score: Number(result.pointerScore.toFixed(3)) } : {}),
    ...(result.pointerMatches?.length ? { pointer_matches: result.pointerMatches } : {}),
    ...(result.distance !== undefined ? { vector_distance: Number(result.distance.toFixed(3)) } : {}),
    ...(result.model ? { vector_model: result.model } : {}),
    ...(result.entity_score !== undefined ? { entity_score: Number(result.entity_score.toFixed(3)) } : {}),
    ...(result.entity_matches?.length ? { entity_matches: result.entity_matches } : {}),
    ...(result.entityLinkScore !== undefined ? { entity_link_score: Number(result.entityLinkScore.toFixed(3)) } : {}),
    ...(result.entityLinkMatches?.length ? { entity_link_matches: result.entityLinkMatches } : {}),
  };
}

export function attachSearchEvidence(results: CombinedSearchResult[]): CombinedSearchResult[] {
  return results.map((result) => ({
    ...result,
    confidence: confidenceForResult(result),
    provenance: provenanceForResult(result),
  }));
}
