/**
 * #3124: the store factory gives every preset the provider it gave before the shared resolver existed: same name,
 * same dimensions, same calls (URL and model) when it embeds. The reference is the frozen old path in
 * tests/helpers/legacy-embedder-path.ts. Fake fetch, no network.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createEmbedderForModel } from '@/vector/factory.ts';
import { clearEmbedderRuntimeStatusForTests } from '@/vector/embedder-config.ts';
import { ENDPOINT_PRESET_NAME, PRESETS, WITHOUT_ENDPOINT, legacyStoreProvider, observe, parityEnv } from '@tests/helpers/legacy-embedder-path.ts';

let restore = () => {};
const quiet = console.warn;
beforeEach(() => { console.warn = () => {}; });
afterEach(() => { restore(); console.warn = quiet; clearEmbedderRuntimeStatusForTests(); });

const ENVIRONMENTS: Record<string, Record<string, string>> = {
  'no environment': {},
  'ORACLE_EMBEDDER=remote with a url and a model': { ORACLE_EMBEDDER: 'remote', ORACLE_EMBEDDER_URL: 'http://env-remote.test/embed', ORACLE_EMBEDDING_MODEL: 'env-model' },
  'OLLAMA_BASE_URL and an environment chain': { OLLAMA_BASE_URL: 'http://env-ollama.test:11434', ORACLE_EMBEDDER_CHAIN: 'remote', ORACLE_EMBEDDER_URL: 'http://env-remote.test/embed' },
};

for (const [envName, env] of Object.entries(ENVIRONMENTS)) {
  describe(`factory parity with ${envName}`, () => {
    for (const [presetName, preset] of Object.entries(PRESETS)) {
      test(presetName, async () => {
        restore = parityEnv(env);
        const failing = /ollama\.test|env-ollama/; // the first provider of a chain refuses, so the chain walks on
        const before = await observe(() => legacyStoreProvider(preset), failing);
        const after = await observe(() => createEmbedderForModel(preset), failing);
        expect(after).toEqual(before);
        if (presetName !== ENDPOINT_PRESET_NAME) return;
        clearEmbedderRuntimeStatusForTests();
        expect(await observe(() => createEmbedderForModel(WITHOUT_ENDPOINT), failing)).toEqual(after); // the endpoint changes nothing
      });
    }
  });
}
