// The palette offers what the server runs: enabled collections only, the primary first (m6: bge-m3 off, gemma-ane primary).
import { expect, test } from 'bun:test';
import { paletteCollections } from '../collections';

const body = (collections: Record<string, object>) => ({ config: { collections } });

test('skips disabled collections and picks the primary enabled one', () => {
  const got = paletteCollections(body({
    'bge-m3': { model: 'bge-m3', enabled: false },
    nomic: { model: 'nomic', enabled: true },
    'gemma-ane': { model: 'gemma', enabled: true, primary: true },
  }));
  expect(got.options.map((o) => o.key)).toEqual(['gemma-ane', 'nomic']);
  expect(got.primary).toBe('gemma-ane');
});

test('nothing enabled: no options and no primary, so the palette uses hybrid/fts', () => {
  const got = paletteCollections(body({ 'bge-m3': { model: 'bge-m3', enabled: false, primary: true } }));
  expect(got).toEqual({ options: [], primary: null });
});
