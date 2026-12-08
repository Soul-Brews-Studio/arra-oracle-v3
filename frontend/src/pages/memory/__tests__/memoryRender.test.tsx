/**
 * Server-rendered markup (no DOM) for the copy that matters: the memory dashboard must let a reader
 * tell *empty* from *broken* (#2859), and the consolidation queue must show what it asks a human to approve.
 */
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { MemoryDashboardContent } from '../MemoryDashboardContent';
import { MemoryConsolidation } from '../MemoryConsolidation';
import type { ConsolidationSuggestion } from '../consolidationModel';

const empty = (filtered: boolean) =>
  renderToStaticMarkup(<MemoryDashboardContent items={[]} total={0} state="ready" filtered={filtered} />);

describe('empty memory tier reads as empty, not broken', () => {
  const html = empty(false);
  test('says it is empty, hand-written, and not the document corpus', () => {
    expect(html).toContain('empty, not broken');
    expect(html).toContain('written by hand');
    expect(html).toContain('/api/v1/memory');
    expect(html).toContain('not the document corpus');
    expect(html).toContain('are both normal at the same time');
    expect(html).not.toContain('matched this filter');
  });
  test('a filtered empty result names the filter, not an empty tier', () => {
    const filtered = empty(true);
    expect(filtered).toContain('No memories matched this filter');
    expect(filtered).not.toContain('empty, not broken');
  });
  test('never calls the tier the KB', () => {
    expect(html).not.toContain('KB memories');
    expect(html).toContain('hand-written memory tier');
  });
});

const suggestion: ConsolidationSuggestion = {
  id: 'old-a->new-a',
  original: { id: 'old-a', title: 'Legacy runbook', content: 'Outdated deployment steps.' },
  suggested: { id: 'new-a', title: 'Current runbook', content: 'Current deployment steps.' },
  confidence: 0.91, source: 'sleep-time-llm', model: 'mock-llm',
  metrics: { cosine: 0.82 }, reason: 'mock-llm says the current runbook supersedes the legacy one.',
};
const page = (items: ConsolidationSuggestion[]) =>
  renderToStaticMarkup(<MemoryRouter><MemoryConsolidation initialSuggestions={items} /></MemoryRouter>);

describe('consolidation review queue', () => {
  test('renders a pending suggestion for human review', () => {
    const html = page([suggestion]);
    for (const text of ['Consolidation review queue', 'Original doc', 'Suggested supersede', 'Legacy runbook',
      'Current runbook', '91% confidence', 'LLM mock-llm', 'cosine 82%', 'Review reason', 'Approve', 'Reject']) {
      expect(html).toContain(text);
    }
  });
  test('renders the empty reviewed state', () => {
    const html = page([]);
    expect(html).toContain('No pending reviews');
    expect(html).toContain('0%');
  });
});
