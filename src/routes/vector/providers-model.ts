import { t } from 'elysia';
import type { ProviderApiOptions } from '../../vector/provider-api.ts';

export type VectorProvidersEndpointOptions = ProviderApiOptions;

export const embeddingProviderSchema = t.Union([
  t.Literal('none'),
  t.Literal('local'),
  t.Literal('remote'),
  t.Literal('chromadb-internal'),
  t.Literal('ollama'),
  t.Literal('openai'),
  t.Literal('gemini'),
  t.Literal('cloudflare-ai'),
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
