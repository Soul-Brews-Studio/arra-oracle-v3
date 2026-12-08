import { describe, expect, test } from 'bun:test';
import {
  collectionLabel, filenameFor, normalizeBackendUrl, normalizeExportCollections, normalizeExportFormats,
  oracleV2CollectionsPath, oracleV2RunPayload,
} from '../exportModel';

describe('export model', () => {
  test('normalizes legacy collection payloads', () => {
    expect(normalizeExportCollections({
      collections: [{ name: 'oracle_documents', rowCount: 12, description: 'docs' }, { collection: 'trace_log', count: '7' }],
    })).toEqual([
      { id: 'oracle_documents', label: 'oracle_documents', count: 12, description: 'docs' },
      { id: 'trace_log', label: 'trace_log', count: 7, description: undefined },
    ]);
  });

  test('ignores malformed rows', () => {
    expect(normalizeExportCollections({ collections: [['bad'], { name: ' valid ', docs: '3' }, null, ''] }))
      .toEqual([{ id: 'valid', label: 'valid', count: 3, description: undefined }]);
  });

  test('unwraps the live v1 envelope and appends the graph pseudo collection last', () => {
    const live = {
      success: true,
      data: {
        collections: [{ name: 'oracle_documents', rowCount: 3 }, { key: 'learn_log', count: '2' }],
        formats: ['json', 'csv', 'yaml', 'markdown'],
        graph: { collection: 'relationships' },
      },
    };
    expect(normalizeExportCollections(live).map((c) => c.id)).toEqual(['learn_log', 'oracle_documents', 'relationships']);
    expect(normalizeExportCollections(live).at(-1)?.label).toBe('Graph relationships');
    expect(normalizeExportFormats(live)).toEqual(['json', 'csv', 'markdown']);
    expect(normalizeExportFormats({})).toEqual(['json', 'jsonl', 'csv', 'markdown']);
  });

  test('a missing row count stays undefined rather than 0', () => {
    expect(normalizeExportCollections(['a'])).toEqual([{ id: 'a', label: 'a' }]);
    expect(normalizeExportCollections({ collections: [{ name: 'x', rowCount: null }] })[0].count).toBeUndefined();
    expect(collectionLabel({ id: 'x', label: 'x', count: 1200 })).toBe('x · 1,200 rows');
    expect(collectionLabel({ id: 'x', label: 'x' })).toBe('x');
  });

  test('backend URL and Oracle v2 proxy helpers', () => {
    expect(normalizeBackendUrl('')).toBe('http://localhost:47778');
    expect(normalizeBackendUrl('localhost:47778/')).toBe('http://localhost:47778');
    expect(normalizeBackendUrl('https://oracle.example/api/')).toBe('https://oracle.example/api');
    expect(oracleV2CollectionsPath('old.example/oracle'))
      .toBe('/api/v1/export/oracle-v2/collections?baseUrl=http%3A%2F%2Fold.example%2Foracle');
    expect(oracleV2RunPayload('oracle_documents', 'json', 'old.example'))
      .toEqual({ collection: 'oracle_documents', format: 'json', oracleV2Url: 'http://old.example' });
  });

  test('fallback filenames', () => {
    expect(filenameFor('markdown', 'oracle docs')).toBe('oracle-docs.md');
    expect(filenameFor('jsonl', '///')).toBe('oracle-export.jsonl');
  });
});
