import { describe, expect, test } from 'bun:test';
import { activeVectorTab, REDIRECTS, VECTOR_TABS, vectorSubtitle } from '../tabs';

describe('vector tabs', () => {
  test('maps paths (with or without a base prefix) to tabs', () => {
    expect(activeVectorTab('/vector')).toBe('overview');
    expect(activeVectorTab('/vector/')).toBe('overview');
    expect(activeVectorTab('/studio/vector/documents')).toBe('documents');
    expect(activeVectorTab('/vector/results')).toBe('search');
    expect(activeVectorTab('/vector/first-run')).toBe('overview');
    expect(activeVectorTab('/vector/unknown')).toBe('overview');
  });

  test('four views; none repeats a Search-section or Settings-section label', () => {
    expect(VECTOR_TABS.map((t) => t.label)).toEqual(['Overview', 'Query', 'Documents', 'Index']);
  });

  test('settings and export moved to the Settings section', () => {
    expect(REDIRECTS).toEqual({ settings: '/storage', export: '/export' });
  });

  test('first run keeps its own subtitle', () => {
    expect(vectorSubtitle('/vector/first-run')).toContain('wizard');
    expect(vectorSubtitle('/vector/index')).toBe(VECTOR_TABS[3].subtitle);
  });
});
