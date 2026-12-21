import { afterEach, expect, test } from 'bun:test';
import { configToModels, generateDefaultConfig } from '@/vector/config.ts';

const KEYS = ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'CF_ACCOUNT_ID', 'CF_API_TOKEN'];
const savedEnv = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) restore(key, savedEnv[key]);
});

function restore(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

test('default vector config is Ollama alone: a cloud key in the environment adds no fallback (#3125)', () => {
  Object.assign(process.env, { OPENAI_API_KEY: 'sk-test', GOOGLE_API_KEY: 'gemini-test', CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 'tok' });

  const models = configToModels(generateDefaultConfig());

  expect(models['bge-m3'].embedder).toEqual({ backend: 'ollama', model: 'bge-m3' });
  expect(models.nomic.embedder).toEqual({ backend: 'ollama', model: 'nomic-embed-text' });
});

test('explicit provider none remains a disabled power-user override', () => {
  const config = generateDefaultConfig();
  config.embedder = undefined;
  config.collections = {
    ftsOnly: { collection: 'fts_only', model: 'manual', provider: 'none', adapter: 'lancedb' },
  };

  expect(configToModels(config).ftsOnly.embedder).toEqual({ backend: 'none' });
});
