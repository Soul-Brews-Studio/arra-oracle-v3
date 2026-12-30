// #3179: the picker leaves ?model= out for the primary, so `primary` has to be the collection a search with no model
// really uses. The server decides that in primaryModelKey (src/vector/primary-model.ts); this is the same rule.
import { expect, test } from 'bun:test';
import { paletteCollections } from '../collections';

const body = (collections: Record<string, object>) => ({ config: { collections } });
const col = (name: string, flags: object = {}) => ({ collection: name, model: name, ...flags });

test('the collection marked primary, when it is enabled', () => {
  const got = paletteCollections(body({ 'bge-m3': col('oracle_knowledge_bge_m3'), 'gemma-ane': col('oracle_knowledge_gemma_ane', { primary: true }) }));
  expect(got.primary).toBe('gemma-ane');
  expect(got.options[0].key).toBe('gemma-ane');
});

test('the marked one is switched off: bge-m3 answers when it is enabled', () => {
  const got = paletteCollections(body({
    qwen3: col('oracle_knowledge_qwen3'),
    'gemma-ane': col('oracle_knowledge_gemma_ane', { primary: true, enabled: false }),
    'bge-m3': col('oracle_knowledge_bge_m3'),
  }));
  expect(got.primary).toBe('bge-m3');
  expect(got.options.map((o) => o.key)).toEqual(['bge-m3', 'qwen3']);
});

test('none marked and no bge-m3: the first enabled one in config order, not in name order', () => {
  const got = paletteCollections(body({ qwen3: col('oracle_knowledge_qwen3'), nomic: col('oracle_knowledge') }));
  expect(got.primary).toBe('qwen3');
  expect(got.options.map((o) => o.key)).toEqual(['qwen3', 'nomic']);
});
