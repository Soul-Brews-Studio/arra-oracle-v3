import { describe, expect, test } from 'bun:test';
import {
  buildVectorCollectionCards, docCountLabel, docsLabel, freshnessLine, pendingLine, providerSummary,
  storageSummary, vectorDashboardSummary,
} from '../dashboard';

describe('vector dashboard view-model', () => {
  test('counts healthy cards from model and health responses', () => {
    const cards = buildVectorCollectionCards(
      { models: { bge: { collection: 'bge_docs', model: 'bge-m3', adapter: 'lancedb', count: 1 } } },
      { status: 'ok', engines: [{ key: 'bge', model: 'bge-m3', collection: 'bge_docs', ok: true }], checked_at: 'now' },
    );
    expect(cards).toMatchObject([{ collection: 'bge_docs', healthy: true, healthLabel: 'Healthy' }]);
    expect(vectorDashboardSummary(cards, 'ready')).toBe('1/1 vector collections healthy.');
  });

  test('a down engine with an error reads Down, and carries the detail', () => {
    const cards = buildVectorCollectionCards(
      { models: { nomic: { collection: 'oracle_knowledge', model: 'nomic-embed-text', adapter: 'sqlite-vec', count: 0 } } },
      { status: 'down', engines: [{ key: 'nomic', ok: false, error: 'vector section disabled' }] },
    );
    expect(cards[0]).toMatchObject({ healthy: false, healthLabel: 'Down', healthDetail: 'vector section disabled' });
    expect(vectorDashboardSummary(cards, 'ready')).toBe('0/1 vector collections healthy.');
  });

  test('empty and loading summaries', () => {
    expect(vectorDashboardSummary([], 'loading')).toBe('Loading vector collections…');
    expect(vectorDashboardSummary([], 'error')).toBe('Vector status is unavailable.');
    expect(vectorDashboardSummary([], 'ready')).toBe('No vector collections are registered.');
  });

  test('doc counts and totals tolerate unknown counts', () => {
    expect(docCountLabel(undefined)).toBe('unknown docs');
    expect(docCountLabel(1)).toBe('1 doc');
    const cards = buildVectorCollectionCards({ models: {
      a: { collection: 'a', model: 'm', adapter: 'x', count: 2 },
      b: { collection: 'b', model: 'm', adapter: 'x' },
    } }, null);
    expect(docsLabel(cards)).toBe('2+ docs across 2 collections');
    expect(docsLabel([])).toBe('No collection data yet');
  });

  test('health summaries for providers, storage and freshness', () => {
    expect(providerSummary([{ type: 'ollama', status: 'green', available: true }, { type: 'openai', status: 'red', available: false }]))
      .toBe('1/2 providers available');
    expect(storageSummary([{ adapter: 'sqlite-vec', status: 'red', healthy: 0, total: 3 }])).toBe('0/1 storage backends healthy');
    expect(freshnessLine({ status: 'empty', totalIndexed: 0 })).toBe('empty · 0 indexed');
    expect(pendingLine({ status: 'stale', totalIndexed: 1, sourceDocs: 10, docsPending: 9 })).toBe('9 pending of 10 source docs');
    expect(pendingLine(undefined)).toBe('Pending count unavailable');
  });
});

test('whenText shows epoch milliseconds and ISO text as a local date and minute', async () => {
  const { whenText } = await import('../dashboard');
  const local = new Date(1787249089868);
  const two = (n: number) => String(n).padStart(2, '0');
  const expected = `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())} ${two(local.getHours())}:${two(local.getMinutes())}`;
  expect(whenText('1787249089868')).toBe(expected);
  expect(whenText(1787249089868)).toBe(expected);
  expect(whenText(local.toISOString())).toBe(expected);
  expect(whenText(undefined)).toBe('unknown');
  expect(whenText('not a date')).toBe('not a date');
});
