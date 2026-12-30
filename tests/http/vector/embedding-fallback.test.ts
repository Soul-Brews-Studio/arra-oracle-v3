import { expect, mock, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configToModels, generateDefaultConfig, loadVectorConfig, writeVectorConfig } from '@/vector/config.ts';
import { createEmbeddingProvider, FallbackEmbeddings } from '@/vector/embeddings.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

test('FallbackEmbeddings logs and uses fallback when primary embed fails', async () => {
  const events: Array<{ from: string; to?: string; error: string }> = [];
  const failing: EmbeddingProvider = {
    name: 'ollama',
    dimensions: 3,
    embed: mock(async () => { throw new Error('ollama down'); }),
  };
  const fallback: EmbeddingProvider = {
    name: 'remote',
    dimensions: 3,
    embed: mock(async () => [[1, 2, 3]]),
  };

  const provider = new FallbackEmbeddings([failing, fallback], (event) => events.push(event));

  await expect(provider.embed(['oracle'], 'query')).resolves.toEqual([[1, 2, 3]]);
  expect(failing.embed).toHaveBeenCalledWith(['oracle'], 'query');
  expect(fallback.embed).toHaveBeenCalledWith(['oracle'], 'query');
  expect(events).toEqual([{ from: 'ollama', to: 'remote', error: 'ollama down' }]);
});

test('createEmbeddingProvider accepts compact fallback config', () => {
  const provider = createEmbeddingProvider('ollama', 'bge-m3', { fallback: 'remote' });

  expect(provider.name).toBe('ollama>remote');
});

test('vector-server embedder defaults persist and collection overrides win', () => {
  const root = mkdtempSync(join(tmpdir(), 'vector-fallback-config-'));
  try {
    const config = generateDefaultConfig();
    config.embedder = { default: 'remote', fallback: 'ollama', model: 'remote-model' };
    config.collections.qwen3.embedder = {
      default: 'local',
      fallback: 'remote',
      model: 'local-model',
    };

    const fp = writeVectorConfig(config, join(root, 'vector-server.json'));
    const models = configToModels(loadVectorConfig(fp)!);

    expect(models['bge-m3'].embedder).toMatchObject({
      backend: 'remote',
      fallback: 'ollama',
      model: 'remote-model',
    });
    expect(models.qwen3.embedder).toMatchObject({
      backend: 'local',
      fallback: 'remote',
      model: 'local-model',
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
