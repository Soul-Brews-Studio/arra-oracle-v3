/**
 * A backend that left core, once its plugin is installed (#3125). The plugin registers the embedding service
 * `embed:<plugin>` (src/plugins/embedder-registration.ts); a config file or an environment variable that still says
 * `openai` then embeds through that service. So `ORACLE_EMBEDDER` (and its aliases) keeps its meaning after the move,
 * and `ORACLE_EMBEDDING_MODEL` is the model asked of the service. Said once per process for each mapping.
 *
 * Not mapped: `OLLAMA_BASE_URL` and `ORACLE_EMBEDDER_URL`. They configure `ollama` and `remote`, which core still
 * builds; putting a service in their place would change a provider that is live (the task for #3125: ollama must not
 * change at all). The issue text lists them; this is the one deliberate gap, recorded on the PR.
 *
 * A registered service is used even when it is disabled: its own error says so (embedder-service-choice.ts).
 */
import { embedderServiceName } from '../plugins/embedder-registration.ts';
import { getEmbedder } from './embedder-registry.ts';
import { createServiceEmbedder } from './embedder-service-choice.ts';
import { MOVED_EMBEDDERS, isMovedEmbedder, movedEmbedderMessage, type MovedEmbedder, type MovedEmbedderName } from './embedder-moved.ts';
import type { EmbeddingProvider } from './types.ts';

export interface MovedEmbedderUse {
  collection?: string;
  model?: string;
  dimensions?: number;
  /** Where the old name was read from, for the log line: 'the environment' or 'the vector config'. */
  namedBy?: string;
}

const said = new Set<string>();

/** The provider that serves `name` now; undefined when its plugin is not installed, or nothing replaced the backend. */
export function movedEmbedderService(name: MovedEmbedderName, use: MovedEmbedderUse = {}, log: (line: string) => void = console.info): EmbeddingProvider | undefined {
  const plugin = (MOVED_EMBEDDERS[name] as MovedEmbedder).plugin;
  if (!plugin) return undefined;
  const service = embedderServiceName(plugin);
  if (!getEmbedder(service)) return undefined;
  if (!said.has(`${name}\0${service}`)) {
    said.add(`${name}\0${service}`);
    log(`[Embedder] ${use.namedBy ?? 'the configuration'} names "${name}", which left core for plugin ${plugin}: embedding through its service "${service}"${use.model ? ` with model ${use.model}` : ''}`);
  }
  return createServiceEmbedder({ service, collection: use.collection, model: use.model, dimensions: use.dimensions });
}

/**
 * What to tell a person who just saved a config that names a backend that left core: the sentence of
 * movedEmbedderMessage, unless the plugin's service is registered now (then the name embeds through it, nothing to warn).
 * Undefined for a name core builds.
 */
export function movedEmbedderWarning(name: unknown): string | undefined {
  const key = typeof name === 'string' ? name.trim().toLowerCase() : '';
  if (!isMovedEmbedder(key)) return undefined;
  const plugin = (MOVED_EMBEDDERS[key] as MovedEmbedder).plugin;
  if (plugin && getEmbedder(embedderServiceName(plugin))) return undefined;
  return movedEmbedderMessage(key);
}

/** A fallback that left core and has no service is left out of its chain: said once, with what to install. */
export function movedFallbackSkipped(name: MovedEmbedderName, log: (line: string) => void = console.warn): void {
  if (said.has(`skipped\0${name}`)) return;
  said.add(`skipped\0${name}`);
  log(`[Embedder] fallback left out of the chain: ${movedEmbedderMessage(name)}`);
}

export function clearMovedEmbedderLogForTests(): void {
  said.clear();
}
