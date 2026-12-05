import { describe, expect, test } from 'bun:test';
import { askErrorMessage, normalizeAskResponse, unwrapEnvelope } from '../askModel';

// Shape answered live by POST /api/v1/ask (2026-12-05), trimmed.
const live = {
  success: true,
  data: {
    query: 'q', answer: 'Use bun [1].', citations: [{ index: 1, id: 'a', title: 'A', sourceFile: 'ψ/a.md', excerpt: 'x', confidence: 0.9 }],
    citationIndexes: [1], warnings: [], noEvidence: false, mode: 'extractive', generatedAt: '2026-12-05T01:56:32.138Z',
    search: { total: 3, limit: 8, vectorAvailable: false },
    sources: [{ index: 1, id: 'a', title: 'A', source_file: 'ψ/a.md', content: 'body', stale: true, superseded_by: 'b', entity_matches: ['bun'] }],
  },
};

describe('normalizeAskResponse', () => {
  test('unwraps the {success,data} envelope and keeps bare payloads', () => {
    expect(unwrapEnvelope(live)).toBe(live.data);
    expect(unwrapEnvelope(live.data)).toBe(live.data);
  });

  test('normalizes snake_case source fields', () => {
    const r = normalizeAskResponse(unwrapEnvelope(live));
    expect(r.answer).toBe('Use bun [1].');
    expect(r.search).toEqual({ total: 3, limit: 8 });
    expect(r.sources[0]).toMatchObject({ sourceFile: 'ψ/a.md', excerpt: 'body', stale: true, supersededBy: 'b', entityMatches: ['bun'] });
  });

  test('falls back to citations when sources are missing, and fills defaults', () => {
    const r = normalizeAskResponse({ citations: [{}, { index: 7 }], no_evidence: true });
    expect(r.sources.map((s) => s.index)).toEqual([1, 7]);
    expect(r.sources[0]).toMatchObject({ id: 'source-1', title: 'Source 1', confidence: undefined });
    expect(r.citationIndexes).toEqual([1, 7]);
    expect(r.noEvidence).toBe(true);
  });

  test('survives garbage', () => {
    const r = normalizeAskResponse(null);
    expect(r).toMatchObject({ query: '', answer: '', sources: [], warnings: [], noEvidence: false });
  });
});

describe('askErrorMessage', () => {
  test('uses the server error string, else the status', () => {
    expect(askErrorMessage({ success: false, error: 'Invalid query: empty after sanitization' }, 400))
      .toBe('Invalid query: empty after sanitization');
    expect(askErrorMessage({}, 502)).toBe('Ask returned 502');
  });
});
