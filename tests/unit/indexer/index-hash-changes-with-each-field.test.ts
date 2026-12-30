/** B3a: the fingerprint moves when anything the writer derives from the file moves, and for nothing else. */
import { expect, test } from 'bun:test';
import { indexHash, INDEX_HASH_VERSION, type HashContext } from '@/indexer/index-hash.ts';
import type { OracleDocument } from '@/types.ts';

const ctx: HashContext = { project: 'github.com/acme/vault', tenantId: 'default', runStart: 2_000_000 };
const base = (): OracleDocument => ({ id: 'learning_a_0', type: 'learning', source_file: 'ψ/memory/learnings/a.md', content: 'The API stores notes', concepts: ['api', 'notes'], created_at: 10, updated_at: 1_500_000 });

test('the same chunk always gives the same sha256 fingerprint', () => {
  expect(indexHash(base(), ctx)).toBe(indexHash(base(), ctx));
  expect(indexHash(base(), ctx)).toMatch(/^sha256:[0-9a-f]{32}$/);
  expect(INDEX_HASH_VERSION).toBeGreaterThanOrEqual(1);
});

test('each field the writer sets from the file changes it', () => {
  const same = indexHash(base(), ctx);
  const variants: Array<[string, OracleDocument, HashContext]> = [
    ['text', { ...base(), content: 'The API stores many notes' }, ctx],
    ['acronym-bearing text is hashed enriched: a new expansion rewrites', { ...base(), content: 'The DB stores notes' }, ctx],
    ['concepts', { ...base(), concepts: ['api'] }, ctx],
    ['type', { ...base(), type: 'retro' }, ctx],
    ['source_file', { ...base(), source_file: 'ψ/memory/learnings/b.md' }, ctx],
    ['project of the document', { ...base(), project: 'github.com/acme/other' }, ctx],
    ['project of the run', base(), { ...ctx, project: 'github.com/acme/other' }],
    ['tenant', base(), { ...ctx, tenantId: 'nexus' }],
    ['said_by', { ...base(), node: { said_by: 'nat', fields: {}, missing: 0 } }, ctx],
    ['an own field', { ...base(), node: { fields: { rating: '4' }, missing: 0 } }, ctx],
    ['a time that came from the file', { ...base(), updated_at: 1_400_000 }, ctx],
  ];
  for (const [name, doc, c] of variants) expect([name, indexHash(doc, c)]).not.toEqual([name, same]);
});
