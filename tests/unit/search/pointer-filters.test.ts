/** Pointer hits honour the search filters too: a pointer match in another org, type or tag set must not slip past them. */
import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase } from '@/db/index.ts';
import type { DatabaseConnection } from '@/db/create.ts';
import { parseSearchFilters } from '@/search/filters.ts';
import { queryPointerIndex, replaceDocumentPointers } from '@/search/pointer-index.ts';
import { seedDocuments, writeOwnerTypes, type SeedDoc } from '@tests/_support/search-filters-seed.ts';

const roots: string[] = [];
const conns: DatabaseConnection[] = [];
afterEach(() => {
  conns.splice(0).forEach((c) => c.storage.close());
  roots.splice(0).forEach((r) => rmSync(r, { recursive: true, force: true }));
});

const DOCS: SeedDoc[] = [
  { id: 'p-a', type: 'learning', project: 'github.com/laris-co/alpha', concepts: ['wombat', 'ops'] },
  { id: 'p-b', type: 'finding', project: 'github.com/other-org/beta', concepts: ['wombat', 'ops'] },
  { id: 'p-c', type: 'learning', project: 'github.com/laris-co/alpha', concepts: ['wombat'] },
];

function hits(raw: Record<string, unknown>): string[] {
  const root = mkdtempSync(join(tmpdir(), 'arra-pointer-filters-'));
  roots.push(root);
  process.env.ORACLE_DATA_DIR = root;
  writeOwnerTypes(root);
  const conn = createDatabase(join(root, 'oracle.db'));
  conns.push(conn);
  seedDocuments(conn.sqlite, DOCS);
  for (const d of DOCS) replaceDocumentPointers(conn.sqlite, { documentId: d.id, content: `x ${d.id}`, concepts: d.concepts, timestamp: 0 });
  const parsed = parseSearchFilters(raw);
  if (!parsed.ok) throw new Error(parsed.error);
  return queryPointerIndex(conn.sqlite, { query: 'wombat', filters: parsed.filters, limit: 10 }).map((r) => r.id).sort();
}

test('no filter: every pointer match', () => expect(hits({})).toEqual(['p-a', 'p-b', 'p-c']));
test('org', () => expect(hits({ org: 'laris-co' })).toEqual(['p-a', 'p-c']));
test('type (owner-defined)', () => expect(hits({ type: 'finding' })).toEqual(['p-b']));
test('tag', () => expect(hits({ tag: 'ops' })).toEqual(['p-a', 'p-b']));
test('org + tag', () => expect(hits({ org: 'laris-co', tag: 'ops' })).toEqual(['p-a']));
