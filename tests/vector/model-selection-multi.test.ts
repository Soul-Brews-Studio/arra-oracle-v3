import { expect, test } from 'bun:test';
import { selectVectorSearchModelKeys } from '@/vector/model-selection.ts';

function modelMap(keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.map((key) => [key, { collection: key }]));
}

test('multi asks every enabled collection, the primary first (gemma-ane was only an "extra" before)', () => {
  const models = modelMap(['bge-m3', 'gemma-ane']);
  expect(selectVectorSearchModelKeys('multi', models, 'gemma-ane')).toEqual(['gemma-ane', 'bge-m3']);
});

test('multi keeps config order after the primary, whatever the keys are called', () => {
  expect(selectVectorSearchModelKeys('multi', modelMap(['custom', 'qwen3', 'bge-m3']), 'bge-m3')).toEqual(['bge-m3', 'custom', 'qwen3']);
});

test('multi falls back to config order when the primary is not among the enabled ones', () => {
  expect(selectVectorSearchModelKeys('multi', modelMap(['nomic', 'qwen3']), 'bge-m3')).toEqual(['nomic', 'qwen3']);
});

test('specific vector search keeps default fallback sentinel for unknown models', () => {
  expect(selectVectorSearchModelKeys('qwen3', modelMap(['bge-m3', 'qwen3']))).toEqual(['qwen3']);
  expect(selectVectorSearchModelKeys('missing', modelMap(['bge-m3', 'qwen3']))).toEqual([undefined]);
  expect(selectVectorSearchModelKeys(undefined, modelMap(['bge-m3']))).toEqual([undefined]);
});
