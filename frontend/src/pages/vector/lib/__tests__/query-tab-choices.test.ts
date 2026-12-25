// #3179: the Vector Query tab offers the server's own collections. Its three stock collections are only the fallback
// for "the config could not be read"; a server that answered gets exactly what it runs.
import { expect, test } from 'bun:test';
import { offeredModels } from '../../../../components/model-picker/options';
import type { ModelChoices } from '../../../../components/model-picker/useModelChoices';
import { FALLBACK_COLLECTIONS, queryTabChoices } from '../search';

const ready: ModelChoices = { status: 'ready', primary: 'gemma-ane', options: [{ key: 'gemma-ane', label: 'gemma-ane', count: 95163 }, { key: 'bge-m3', label: 'bge-m3', count: 703 }] };

test('the server answered: its list, its primary, nothing from the fixed list', () => {
  expect(queryTabChoices(ready)).toBe(ready);
  expect(queryTabChoices(ready).options.map((o) => o.key)).not.toContain('qwen3');
});

test('the config could not be read: the three stock collections, the first as the default', () => {
  const fallback = queryTabChoices({ status: 'failed', options: [], primary: null });
  expect(fallback.options.map((o) => o.key)).toEqual(FALLBACK_COLLECTIONS.map((c) => c.key));
  expect(fallback.options.map((o) => o.key)).toEqual(['bge-m3', 'nomic', 'qwen3']);
  expect(fallback.primary).toBe('bge-m3');
});

test('still loading, or the server runs no collection: no stock list is invented', () => {
  expect(queryTabChoices({ status: 'loading', options: [], primary: null }).options).toEqual([]);
  expect(queryTabChoices({ status: 'ready', options: [], primary: null }).options).toEqual([]);
});

test('this tab offers no multi: GET /api/vector/search cannot answer it', () => {
  expect(offeredModels(queryTabChoices(ready).options, false)).toEqual(['gemma-ane', 'bge-m3']);
  expect(offeredModels(queryTabChoices(ready).options)).toEqual(['gemma-ane', 'bge-m3', 'multi']);   // Search, by contrast
});
