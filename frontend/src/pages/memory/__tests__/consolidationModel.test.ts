import { describe, expect, test } from 'bun:test';
import {
  confidenceContext, confidenceTier, normalizeSuggestion, queueSummary, sourceLabel, suggestionsFromPayload,
  type ConsolidationSuggestion,
} from '../consolidationModel';

const llm: ConsolidationSuggestion = {
  id: 'old-a->new-a',
  original: { id: 'old-a', title: 'Legacy runbook', sourceFile: 'ψ/memory/old.md', content: 'Outdated deployment steps.' },
  suggested: { id: 'new-a', title: 'Current runbook', sourceFile: 'ψ/memory/new.md', content: 'Current deployment steps.' },
  confidence: 0.91,
  source: 'sleep-time-llm',
  model: 'mock-llm',
  metrics: { cosine: 0.82, ftsOverlap: 0.74, newConfidence: 0.93 },
  reason: 'mock-llm says the current runbook supersedes the legacy deployment steps.',
};

describe('consolidation suggestions', () => {
  test('normalizes memory-layer plan payloads', () => {
    expect(normalizeSuggestion({
      oldId: 'memory-old',
      newId: 'memory-new',
      cosine: 0.873,
      oldDoc: { title: 'Old note', content: 'stale fact' },
      newDoc: { title: 'New note', content: 'corrected fact' },
      source: 'sleep-time-vector',
      model: 'bge',
      metrics: { ftsOverlap: 0.8 },
    })).toMatchObject({
      id: 'memory-old->memory-new',
      confidence: 0.873,
      source: 'sleep-time-vector',
      model: 'bge',
      metrics: { ftsOverlap: 0.8 },
      original: { id: 'memory-old', title: 'Old note' },
      suggested: { id: 'memory-new', title: 'New note' },
    });
  });

  test('drops rows without both ids and reads every list key the server uses', () => {
    expect(normalizeSuggestion({ oldId: 'a' })).toBeNull();
    expect(normalizeSuggestion('x')).toBeNull();
    const row = { oldId: 'a', newId: 'b' };
    expect(suggestionsFromPayload({ suggestions: [row, {}] })).toHaveLength(1);
    expect(suggestionsFromPayload({ items: [row] })).toHaveLength(1);
    expect(suggestionsFromPayload({ plans: [row] })).toHaveLength(1);
    expect(suggestionsFromPayload([row])).toHaveLength(1);
    expect(suggestionsFromPayload({ success: true, total: 0, suggestions: [], items: [] })).toEqual([]);
  });

  test('labels LLM review vs. similarity sweep provenance', () => {
    expect(sourceLabel(llm)).toBe('LLM mock-llm');
    expect(sourceLabel({ ...llm, source: 'sleep-time-vector', model: undefined })).toBe('similarity sweep');
    expect(normalizeSuggestion({ oldId: 'a', newId: 'b', reason: 'LLM judged it' })?.source).toBe('sleep-time-llm');
    expect(normalizeSuggestion({ oldId: 'a', newId: 'b' })?.source).toBe('similarity-sweep');
  });

  test('confidence context lists the metrics that are present', () => {
    expect(confidenceContext(llm)).toBe('91% confidence · cosine 82% · overlap 74% · new doc 93%');
    expect(confidenceContext({ ...llm, metrics: undefined })).toBe('91% confidence');
  });

  test('queue summary and tiers', () => {
    expect(queueSummary([])).toEqual({ pending: 0, high: 0, avg: 0 });
    expect(queueSummary([llm, { ...llm, id: 'x', confidence: 0.5 }])).toMatchObject({ pending: 2, high: 1 });
    expect([confidenceTier(0.9), confidenceTier(0.7), confidenceTier(0.2)]).toEqual(['high', 'medium', 'low']);
  });
});
