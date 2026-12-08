/**
 * #3124: the health probe asks the same provider the old probe asked: same calls (URL and model) and the same
 * status. The reference is the frozen old provider construction in tests/helpers/legacy-embedder-path.ts, run
 * through the unchanged `probeEmbeddingProvider`. Presets for which the probe answers "no embedder" before building
 * anything (backend none, chromadb-internal, nothing named and no environment) are not provider paths and are skipped.
 * Fake fetch, no network.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { clearEmbedderRuntimeStatusForTests, probeConfiguredEmbedder, probeEmbeddingProvider, resolveEmbeddingProviderSelection } from '@/vector/embedder-config.ts';
import { PRESETS, fakeFetch, legacyProbeProvider, parityEnv } from '@tests/helpers/legacy-embedder-path.ts';
import type { EmbeddingProviderType } from '@/vector/types.ts';

let restore = () => {};
const quiet = console.warn;
beforeEach(() => { console.warn = () => {}; });
afterEach(() => { restore(); console.warn = quiet; clearEmbedderRuntimeStatusForTests(); });

const ENVIRONMENTS: Record<string, Record<string, string>> = {
  'OLLAMA_BASE_URL': { OLLAMA_BASE_URL: 'http://env-ollama.test:11434' },
  'ORACLE_EMBEDDER=remote with a url and a model': { ORACLE_EMBEDDER: 'remote', ORACLE_EMBEDDER_URL: 'http://env-remote.test/embed', ORACLE_EMBEDDING_MODEL: 'env-model' },
  'an environment chain': { OLLAMA_BASE_URL: 'http://env-ollama.test:11434', ORACLE_EMBEDDER_CHAIN: 'remote', ORACLE_EMBEDDER_URL: 'http://env-remote.test/embed' },
};
const SKIPPED = new Set(['none', 'chromadb-internal']);
const stripTime = ({ checkedAt: _t, ...rest }: Record<string, unknown>) => rest;

for (const [envName, env] of Object.entries(ENVIRONMENTS)) {
  describe(`probe parity with ${envName}`, () => {
    for (const [presetName, preset] of Object.entries(PRESETS).filter(([name]) => !SKIPPED.has(name))) {
      test(presetName, async () => {
        restore = parityEnv(env);
        const failing = /ollama\.test|env-ollama/;
        const probePreset = { provider: preset.provider, model: preset.model, endpoint: preset.endpoint, embedder: preset.embedder };

        const old = fakeFetch(failing);
        const selection = resolveEmbeddingProviderSelection((preset.provider as EmbeddingProviderType | undefined) ?? preset.embedder?.backend);
        const oldStatus = await probeEmbeddingProvider(legacyProbeProvider(probePreset), selection, { text: 'oracle embedder boot probe' }); old.restore();

        clearEmbedderRuntimeStatusForTests();
        const next = fakeFetch(failing);
        const newStatus = await probeConfiguredEmbedder(probePreset); next.restore();

        expect(next.calls.length).toBeGreaterThan(0);
        expect(next.calls).toEqual(old.calls);
        expect(stripTime(newStatus as never)).toEqual(stripTime(oldStatus as never));
      });
    }
  });
}
