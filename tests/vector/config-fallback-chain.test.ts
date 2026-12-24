import { expect, test } from 'bun:test';
import { configToModels, generateDefaultConfig } from '@/vector/config.ts';

test('vector config propagates embedder fallback chain to model presets', () => {
  const models = configToModels({
    ...generateDefaultConfig(),
    embedder: { backend: 'ollama', fallbackChain: ['remote', 'local'] },
  });

  expect(models['bge-m3'].embedder).toMatchObject({
    backend: 'ollama',
    model: 'bge-m3',
    fallbackChain: ['remote', 'local'],
  });
});
