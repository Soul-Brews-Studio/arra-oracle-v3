import { t } from 'elysia';
import type { ProviderApiOptions } from '@/vector/provider-api.ts';
import { MOVED_EMBEDDERS } from '@/vector/embedder-moved.ts';

export type VectorProvidersEndpointOptions = ProviderApiOptions;

export const embeddingProviderSchema = t.Union([
  t.Literal('none'),
  t.Literal('local'),
  t.Literal('remote'),
  t.Literal('chromadb-internal'),
  t.Literal('ollama'),
]);

export function shouldForceRefresh(query: { cached?: string; force?: string }): boolean {
  if (query.force !== undefined) return parseBool(query.force, true);
  if (query.cached !== undefined) return !parseBool(query.cached, false);
  return true;
}

function parseBool(value: string, fallback: boolean): boolean {
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'y'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n'].includes(normalized)) return false;
  return fallback;
}

/** What a probe may name: a provider core builds, or one that left core, so the answer is the install sentence and not a schema 422 (#3125). */
export const probedProviderSchema = t.Union([
  embeddingProviderSchema,
  ...Object.keys(MOVED_EMBEDDERS).map((name) => t.Literal(name)),
]);
