import { describe, expect, test } from 'bun:test';
import type { EmbeddingProvider } from '@/vector/types.ts';
import { runPair } from '../../benchmarks/embed-http-vs-inprocess.ts';

function recorder(name: string, log: string[]): EmbeddingProvider {
  return { name, dimensions: 2, embed: async (texts) => { log.push(`${name}:${texts[0]}`); return texts.map(() => [1, 0]); } };
}

describe('embed hop pair run', () => {
  test('warm-up is not counted, every text runs on both paths, and the first path alternates', async () => {
    const log: string[] = [];
    const r = await runPair('t', recorder('in', log), recorder('http', log), ['a', 'b', 'c'], 2);
    expect(r.inProcess.calls).toBe(3);
    expect(r.http.calls).toBe(3);
    expect(log).toEqual(['in:warm-up 0', 'http:warm-up 0', 'in:warm-up 1', 'http:warm-up 1', 'in:a', 'http:a', 'http:b', 'in:b', 'in:c', 'http:c']);
    expect(r.dimensions).toBe(2);
  });
  test('a path that returns no vector stops the run instead of timing nothing', async () => {
    const empty: EmbeddingProvider = { name: 'empty', dimensions: 0, embed: async () => [[]] };
    await expect(runPair('t', recorder('in', []), empty, ['a'], 0)).rejects.toThrow(/no vector/);
  });
});
