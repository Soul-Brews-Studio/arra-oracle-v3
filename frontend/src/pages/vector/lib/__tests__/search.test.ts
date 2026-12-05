import { describe, expect, test } from 'bun:test';
import {
  collectionsFromModels, contentPreview, distanceLabel, distancePercent, FALLBACK_COLLECTIONS,
  normalizeSearchResponse, searchStatus,
} from '../search';

describe('vector search view-model', () => {
  test('normalizes vector index models into collection selector rows', () => {
    expect(collectionsFromModels({ models: { nomic: { collection: 'oracle_nomic', model: 'nomic-embed-text', adapter: 'lancedb', count: 4 } } }))
      .toEqual([{ key: 'nomic', collection: 'oracle_nomic', model: 'nomic-embed-text', adapter: 'lancedb', count: 4 }]);
  });

  test('empty registry falls back to stock collections unless told not to', () => {
    expect(collectionsFromModels({ models: {} })).toBe(FALLBACK_COLLECTIONS);
    expect(collectionsFromModels(null, false)).toEqual([]);
  });

  test('formats distance scores and inverse distance percentages', () => {
    expect(distanceLabel({ distance: 0.25 })).toBe('0.250');
    expect(distancePercent({ distance: 0.25 })).toBe(87.5);
    expect(distanceLabel({ score: 0.5 })).toBe('50.0%');
    expect(distanceLabel({})).toBe('—');
    expect(distancePercent({})).toBe(0);
  });

  test('compacts whitespace and truncates long content previews', () => {
    expect(contentPreview('Oracle\n\nmemory '.repeat(20), 24)).toBe('Oracle memory Oracle me…');
  });

  test('malformed search payload falls back to zero results', () => {
    expect(normalizeSearchResponse({ results: {}, total: 'many' })).toEqual({ results: [], total: 0 });
  });

  test('status lines', () => {
    expect(searchStatus('loading', 'psi', 0, 0)).toBe('Searching “psi”…');
    expect(searchStatus('ready', 'psi', 0, 0)).toBe('No vector matches found for “psi”.');
    expect(searchStatus('ready', 'psi', 2, 5)).toBe('2 shown of 5 for “psi”.');
  });
});
