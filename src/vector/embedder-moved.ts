/**
 * Embedding backends that left core (#3125). A backend's line is here, its `case` is gone from embeddings.ts and its
 * name from `EmbeddingProviderType`. A config file or an environment variable that still names one does not stop the
 * server: the name is kept (so status, health and errors can say it), that embedder is unavailable, and search answers
 * from full text. Same install sentence as src/catalog/moved.ts and engine-moved.ts.
 *
 * `plugin` / `repo`: the plugin whose embedding service (`embed:<plugin>`, src/plugins/embedder-registration.ts) serves
 * the backend now; once it is installed the old name embeds through it (embedder-moved-service.ts). A line without
 * them is a backend nothing replaced.
 */
import { MOVED_INSTALL } from '../catalog/moved.ts';
import type { EmbeddingProviderType } from './types.ts';

export interface MovedEmbedder { plugin?: string; repo?: string }

export const MOVED_EMBEDDERS = {
  openai: { plugin: 'arra-embed-openai', repo: 'Soul-Brews-Studio/arra-embed-openai' },
  gemini: {},
  'cloudflare-ai': {},
} as const satisfies Record<string, MovedEmbedder>;

export type MovedEmbedderName = keyof typeof MOVED_EMBEDDERS;
/** What a config or the environment may name: a backend core builds, or one that left core. */
export type EmbedderName = EmbeddingProviderType | MovedEmbedderName;

/** `name` exactly as the table has it: callers trim and lowercase first. */
export function isMovedEmbedder(name: unknown): name is MovedEmbedderName {
  return typeof name === 'string' && Object.hasOwn(MOVED_EMBEDDERS, name);
}

/** The sentence a status, a health row and a search warning carry: which backend, and what to install (or that nothing replaced it). */
export function movedEmbedderMessage(name: MovedEmbedderName): string {
  const hit: MovedEmbedder = MOVED_EMBEDDERS[name];
  if (hit.plugin && hit.repo) {
    return `embedding provider "${name}" moved to plugin ${hit.plugin} (${hit.repo}), which is not installed. Install it: ${MOVED_INSTALL.replace('<repo>', hit.repo)}`;
  }
  return `embedding provider "${name}" left core and no plugin provides it: register an embedding service that speaks the embedder contract `
    + '(POST /api/vector/embedders/register) and choose it for the collection, or use a provider core builds (ollama, local, remote)';
}
