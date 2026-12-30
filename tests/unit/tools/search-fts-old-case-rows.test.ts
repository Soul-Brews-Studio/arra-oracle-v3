// The MCP search tool's keyword step (searchFts) reads the notes an earlier build stored under another case of the space
// id, as list and REST search do (#3388). Other spaces and the default space stay out.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { searchFts } from '@/tools/search/fts.ts';
import { ctx, dbMod, setup, teardown } from './_read-owner-kit.ts';

const TERM = 'oldcaseterm';
function note(id: string, tenant: string): void {
  dbMod.sqlite.prepare('INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tenant_id) VALUES (?, ?, ?, ?, 1, 1, 1, ?)')
    .run(id, 'learning', `ψ/memory/${id}.md`, '[]', tenant);
  dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `${TERM} note ${id}`, '');
}

beforeAll(async () => {
  await setup();
  note('cedar-own', 'cedar'); note('cedar-old', 'Cedar'); note('maple-own', 'maple'); note('dflt-own', 'default');
  dbMod.forgetSpaceSpellingsForTests();
});
afterAll(teardown);

const found = (tenant?: string) => {
  const run = () => searchFts(ctx, TERM, 'all', 50, null).map((row) => row.id).sort();
  return tenant ? runWithTenant(tenant, run) : run();
};

test('cedar finds its notes in both stored cases, under any case of the id', () => {
  expect(found('cedar')).toEqual(['cedar-old', 'cedar-own']);
  expect(found('Cedar')).toEqual(['cedar-old', 'cedar-own']);
});

test('another space and the default space do not get them', () => {
  expect(found('maple')).toEqual(['maple-own']);
  expect(found()).toEqual(['dflt-own']);
});
