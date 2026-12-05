import { describe, expect, test } from 'bun:test';
import { activeVectorTab, VECTOR_TABS } from '../tabs';

describe('vector tabs', () => {
  test('maps paths (with or without a base prefix) to tabs', () => {
    expect(activeVectorTab('/vector')).toBe('overview');
    expect(activeVectorTab('/vector/')).toBe('overview');
    expect(activeVectorTab('/studio/vector/documents')).toBe('documents');
    expect(activeVectorTab('/vector/results')).toBe('search');
    expect(activeVectorTab('/vector/first-run')).toBe('first-run');
    expect(activeVectorTab('/vector/unknown')).toBe('overview');
  });

  test('every retired vector route has a tab path', () => {
    const paths = VECTOR_TABS.map((t) => t.path);
    for (const p of ['/vector', '/vector/search', '/vector/documents', '/vector/export', '/vector/settings', '/vector/index', '/vector/first-run']) {
      expect(paths).toContain(p);
    }
  });
});
