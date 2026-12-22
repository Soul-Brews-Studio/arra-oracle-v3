/**
 * #3436: how often a Thai question finds the note that answers it by keyword, on made-up notes written through the
 * real write path. With the run searched as one phrase every score here was 0 of 18. Raise the floors, never lower them.
 */
import { expect, test } from 'bun:test';
import { createDatabase } from '@/db/index.ts';
import { storeDocuments } from '@/indexer/storage.ts';
import { commonTerms } from '@/search/common-terms.ts';
import { buildTenantFtsQuery } from '@/search/query.ts';
import { buildFtsQuery } from '@/server/handlers.ts';
import { sanitizeFtsQuery } from '@/tools/search/helpers.ts';
import { THAI_RECALL_NOTES } from './fixtures/thai-recall-notes.ts';
import { THAI_RECALL_QUESTIONS } from './fixtures/thai-recall-questions.ts';

// right note first, in the top 3, found in the top 50
const FLOORS = { 'http (8 terms)': [18, 18, 18], 'mcp (32 terms)': [17, 18, 18], 'tenant (32 terms)': [17, 18, 18] } as const;

test('Thai questions find the note that answers them', async () => {
  const conn = createDatabase(':memory:');
  try {
    await storeDocuments(conn.sqlite, conn.db, null, null, THAI_RECALL_NOTES.map(([id, content]) => ({
      id, type: 'learning' as const, source_file: `ψ/memory/learnings/${id}.md`, content, concepts: [], created_at: 1, updated_at: 1,
    })));
    const search = conn.sqlite.prepare('SELECT id FROM oracle_fts WHERE oracle_fts MATCH ? ORDER BY rank LIMIT 50');
    const builders: Record<keyof typeof FLOORS, (q: string) => string> = {
      'http (8 terms)': buildFtsQuery,
      'mcp (32 terms)': (q) => sanitizeFtsQuery(q, commonTerms(conn.sqlite)),
      'tenant (32 terms)': (q) => buildTenantFtsQuery(q, commonTerms(conn.sqlite)),
    };
    const scores = Object.entries(builders).map(([name, build]) => {
      const places = THAI_RECALL_QUESTIONS.map(([question, answer]) =>
        (search.all(build(question)) as Array<{ id: string }>).findIndex((r) => r.id === answer) + 1);
      const within = (n: number) => places.filter((p) => p >= 1 && p <= n).length;
      return { name, first: within(1), top3: within(3), found: within(50) };
    });
    console.table(scores);
    for (const { name, first, top3, found } of scores) {
      const [minFirst, minTop3, minFound] = FLOORS[name as keyof typeof FLOORS];
      expect(first).toBeGreaterThanOrEqual(minFirst);
      expect(top3).toBeGreaterThanOrEqual(minTop3);
      expect(found).toBeGreaterThanOrEqual(minFound);
    }
  } finally { conn.storage.close(); }
});
