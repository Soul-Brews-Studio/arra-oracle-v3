import { expect, test } from 'bun:test';
import { getVectorStoreByModel, getVectorStoreConfigByModel } from '@/vector/factory.ts';

test('vector factory falls back to available models and fails clearly when none exist', () => {
  const models = {
    custom: { collection: 'custom_collection', model: 'custom-model', adapter: 'sqlite-vec' as const },
  };

  expect(getVectorStoreConfigByModel('missing', models)).toMatchObject({
    type: 'sqlite-vec',
    collectionName: 'custom_collection',
    embeddingModel: 'custom-model',
  });
  expect(() => getVectorStoreByModel('missing', {})).toThrow('No embedding models configured');
});
