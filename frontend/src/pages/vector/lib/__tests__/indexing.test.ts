import { describe, expect, test } from 'bun:test';
import { formatIndexEta, gapLabel, jobNotice, progressFor, statusSummary } from '../indexing';
import type { VectorIndexStatusResponse } from '../types';

const job = (patch: Partial<VectorIndexStatusResponse>): VectorIndexStatusResponse => ({
  jobId: 'j', model: 'bge-m3', status: 'indexing', current: 25, total: 100, startedAt: 0, docsPerSec: 5, eta: 15, ...patch,
});

describe('vector index view-model', () => {
  test('eta formatting', () => {
    expect(formatIndexEta(0)).toBe('calculating');
    expect(formatIndexEta(42)).toBe('42s');
    expect(formatIndexEta(120)).toBe('2m');
    expect(formatIndexEta(125)).toBe('2m 5s');
  });

  test('progress and summaries', () => {
    expect(progressFor(job({}))).toBe(25);
    expect(progressFor(job({ total: 0, status: 'completed' }))).toBe(100);
    expect(statusSummary(null)).toBe('No active index job.');
    expect(statusSummary(job({}))).toBe('Backfilling bge-m3… 25/100 (25%)');
  });

  test('gap label prefers the live job, then the registry', () => {
    expect(gapLabel({}, job({}))).toBe('75 docs need backfill');
    expect(gapLabel({ a: { collection: 'a', model: 'm', adapter: 'x', count: 0 } }, null)).toBe('Source docs need a first vector backfill.');
    expect(gapLabel({ a: { collection: 'a', model: 'm', adapter: 'x', count: 3 } }, null)).toBe('0 docs need backfill');
  });

  test('job notices only for finished jobs', () => {
    expect(jobNotice(job({}))).toBeNull();
    expect(jobNotice(job({ status: 'completed', current: 100 }))).toMatchObject({ tone: 'ok', title: 'Index job complete' });
    expect(jobNotice(job({ status: 'error', error: 'boom' }))).toMatchObject({ tone: 'err', detail: 'boom' });
  });

});
