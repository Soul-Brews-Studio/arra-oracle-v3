import type { VectorResult } from './types.ts';

/**
 * Vector hits as they enter the hybrid blend. `vectorSearch` already hands back a similarity (higher = closer:
 * `cosineDistanceToSimilarity` in vector.ts, and the RRF score for model=multi), so it passes through, only kept
 * inside 0..1. It used to be flipped (`1 - score`), which ranked the closest vector hit last (#3183).
 */
export function vectorScoresForBlend<T extends Pick<VectorResult, 'score'>>(results: T[]): T[] {
  return results.map((result) => ({ ...result, score: Math.min(1, Math.max(0, Number(result.score) || 0)) }));
}
