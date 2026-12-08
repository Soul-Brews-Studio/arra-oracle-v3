/**
 * The embedder the vector config FILE names for its primary collection (2026-12-08).
 *
 * Health asked "is an embedder configured?" by looking at environment variables only. A host whose
 * vector-server.json names an embedder for every collection (bge-m3 on a running Ollama, here) and sets no
 * ORACLE_EMBEDDER was reported as "no embedder configured/reachable — FTS5-only" without one probe being sent,
 * so health said vectors were down and search stayed on FTS. The file is configuration too.
 */
import { configPath, loadVectorConfig } from './config.ts';
import type { EmbedderConfig } from './types.ts';

export type ConfiguredEmbedder = { provider?: string; model?: string; endpoint?: string; embedder?: EmbedderConfig };

/** The primary enabled collection's embedder, or undefined when there is no config file or it names none. */
export function configuredPrimaryEmbedder(file = configPath()): ConfiguredEmbedder | undefined {
  const config = loadVectorConfig(file);
  if (!config) return undefined;
  const enabled = Object.values(config.collections).filter((collection) => collection.enabled !== false);
  const chosen = enabled.find((collection) => collection.primary) ?? enabled[0];
  if (!chosen || !(chosen.embedder?.backend || chosen.embedder?.service || chosen.provider)) return undefined;
  return { provider: chosen.provider, model: chosen.model, endpoint: chosen.endpoint, embedder: chosen.embedder };
}
