/** #3103: a pointer-only hit must not outrank a real keyword (FTS-only) hit. */
import { describe, expect, test } from 'bun:test';
import { combineResults } from '../../src/tools/search/helpers.ts';

const base = { type: 'learning', content: '', source_file: '', concepts: [] as string[] };

describe('combineResults: pointer-only vs FTS-only', () => {
  test('a moderate FTS-only hit outranks a strong pointer-only hit', () => {
    const out = combineResults(
      [{ ...base, id: 'kw', source: 'fts', score: 0.6 }],
      [],
      0.5, 0.5,
      [{ ...base, id: 'ptr', source: 'pointer', pointerScore: 0.9, pointerMatches: [] } as any],
    );
    expect(out.map((r) => r.id)).toEqual(['kw', 'ptr']);
  });

  test('ten pointer-only hits do not push the keyword hit out of the top ten', () => {
    const pointers = Array.from({ length: 10 }, (_, i) => ({ ...base, id: `p${i}`, source: 'pointer', pointerScore: 0.86, pointerMatches: [] } as any));
    const out = combineResults([{ ...base, id: 'kw', source: 'fts', score: 0.6 }], [], 0.5, 0.5, pointers);
    expect(out[0].id).toBe('kw');
  });

  test('a pointer match still boosts a doc that FTS also found', () => {
    const [plain] = combineResults([{ ...base, id: 'a', source: 'fts', score: 0.6 }], []);
    const [boosted] = combineResults(
      [{ ...base, id: 'a', source: 'fts', score: 0.6 }], [], 0.5, 0.5,
      [{ ...base, id: 'a', source: 'pointer', pointerScore: 0.9, pointerMatches: [] } as any],
    );
    expect(boosted.score).toBeGreaterThan(plain.score);
  });
});
