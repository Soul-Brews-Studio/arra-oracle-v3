/** B3a: a parse-time stamp, the order of own fields, created_at and the chunk's line numbers never move the fingerprint. */
import { expect, test } from 'bun:test';
import { indexHash, type HashContext } from '@/indexer/index-hash.ts';
import type { OracleDocument } from '@/types.ts';

const ctx: HashContext = { project: null, tenantId: 'default', runStart: 2_000_000 };
const base = (over: Partial<OracleDocument> = {}): OracleDocument => ({ id: 'learning_a_0', type: 'learning', source_file: 'ψ/memory/learnings/a.md', content: 'A note', concepts: ['x'], created_at: 10, updated_at: 2_000_001, ...over });

test('an updated_at at or after the start of the run is a parse-time stamp: two runs hash the same', () => {
  expect(indexHash(base({ updated_at: 2_000_001 }), ctx)).toBe(indexHash(base({ updated_at: 2_000_777 }), ctx));
  expect(indexHash(base({ updated_at: 2_000_000 }), ctx)).toBe(indexHash(base({ updated_at: 2_000_777 }), ctx));
});

test('created_at, line numbers and the order of own fields do not matter', () => {
  const a = base({ node: { fields: { b: '1', a: '2' }, missing: 0 } });
  const b = base({ created_at: 99, line_start: 3, line_end: 9, node: { fields: { a: '2', b: '1' }, missing: 0 } });
  expect(indexHash(a, ctx)).toBe(indexHash(b, ctx));
});
