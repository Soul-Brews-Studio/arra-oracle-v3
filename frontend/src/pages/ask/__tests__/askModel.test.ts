import { describe, expect, test } from 'bun:test';
import {
  answerTokens, asOfInputToIso, askSummary, confidenceLabel,
  normalizeAskResponse, warningLabel,
} from '../askModel';

describe('answerTokens', () => {
  test('tokenizes citation markers for inline source links', () => {
    expect(answerTokens('Alpha [1] beta [12].')).toEqual([
      { text: 'Alpha ' }, { text: '[1]', citation: 1 }, { text: ' beta ' }, { text: '[12]', citation: 12 }, { text: '.' },
    ]);
  });
  test('returns the whole answer when there are no markers', () => {
    expect(answerTokens('plain')).toEqual([{ text: 'plain' }]);
    expect(answerTokens('')).toEqual([{ text: '' }]);
  });
});

describe('asOfInputToIso', () => {
  test('converts optional asOf values from the date picker (local wall-clock)', () => {
    expect(asOfInputToIso('')).toBeUndefined();
    expect(asOfInputToIso('   ')).toBeUndefined();
    expect(asOfInputToIso('2026-07-05T12:30')).toBe(new Date('2026-07-05T12:30').toISOString());
    expect(asOfInputToIso('not a date')).toBe('not a date');
  });
});

describe('warningLabel', () => {
  test('maps known warnings to human labels', () => {
    expect(warningLabel('no_evidence_found')).toBe('No evidence found');
    expect(warningLabel('2 sources superseded')).toBe('Stale or superseded evidence');
    expect(warningLabel('low confidence match')).toBe('Low-confidence evidence');
    expect(warningLabel('vector search is off (x); FTS5-only results')).toBe('Keyword-only search');
    expect(warningLabel('something else')).toBe('Retrieval warning');
  });
});

describe('summary helpers', () => {
  test('pluralises citation and warning counts', () => {
    expect(askSummary(null)).toContain('Cited answers');
    const r = normalizeAskResponse({ citationIndexes: [1], warnings: ['a', 'b'] });
    expect(askSummary(r)).toBe('1 citation · 2 warnings');
    expect(confidenceLabel(undefined)).toBe('—');
    expect(confidenceLabel(0.876)).toBe('88%');
  });
});
