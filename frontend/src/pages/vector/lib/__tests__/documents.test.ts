import { describe, expect, test } from 'bun:test';
import { docPreview, normalizeVectorCollections, normalizeVectorDocuments, rowsLabel } from '../documents';

describe('vector documents normalization', () => {
  test('accepts array collection payloads and fills stable collection fallbacks', () => {
    expect(normalizeVectorCollections({ models: [{ key: 'nomic', count: 7 }, 'bad'] })).toEqual([
      { key: 'nomic', collection: 'nomic', model: '', adapter: '', count: 7 },
      { key: 'collection-2', collection: 'collection-2', model: '', adapter: '', count: undefined },
    ]);
  });

  test('reads the record form the live backend returns', () => {
    expect(normalizeVectorCollections({ models: { 'bge-m3': { collection: 'oracle_knowledge_bge_m3', model: 'bge-m3', adapter: 'sqlite-vec', count: 0 } } }))
      .toEqual([{ key: 'bge-m3', collection: 'oracle_knowledge_bge_m3', model: 'bge-m3', adapter: 'sqlite-vec', count: 0 }]);
  });

  test('normalizes document aliases and derives pagination when hasNext is absent', () => {
    const res = normalizeVectorDocuments({
      items: [{ document: '  one\n two  ', sourceFile: 'notes/a.md', metadata: { type: 'note' } }, null],
      total: 75,
    }, 1, 50);
    expect(res.hasNext).toBe(true);
    expect(res.documents[0]).toMatchObject({ id: 'document-1', content: '  one\n two  ', type: 'note', source_file: 'notes/a.md' });
    expect(res.documents[1]).toMatchObject({ id: 'document-2', content: '', type: '—', source_file: '—' });
    expect(docPreview('  one\n   two  ')).toBe('one two');
  });

  test('rows label', () => {
    expect(rowsLabel(2, 50, 75)).toBe('Rows 51-75 of 75');
    expect(rowsLabel(1, 50, 0)).toBe('No rows');
  });
});
