// #3383: a lineage walk stays inside the tenant of the note it starts from.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { chainToCurrent, lineageOf } from '@/tiers/chain.ts';

const db = new Database(':memory:');
db.exec('CREATE TABLE oracle_documents (id TEXT, tenant_id TEXT, source_file TEXT, superseded_by TEXT, superseded_at INTEGER, superseded_reason TEXT)');
const add = (id: string, tenant: string, by: string | null = null) =>
  db.prepare('INSERT INTO oracle_documents VALUES (?, ?, ?, ?, ?, ?)').run(id, tenant, `${id}.md`, by, by ? 1000 : null, null);
add('a-old', 'a', 'b-new'); // points at another tenant's note
add('b-new', 'b');
add('b-prev', 'b', 'a-live'); // another tenant's note pointing at a's
add('a-live', 'a');

test('forward walk does not cross into another tenant', () => {
  const l = lineageOf(db, 'a-old');
  expect(l.chain.map((c) => c.id)).toEqual(['a-old']);
  expect(l.live).toBeNull();
  expect(l.newestId).toBe('a-old');
  expect(chainToCurrent(db, 'a-old').map((c) => c.id)).toEqual(['a-old']);
});

test('backward walk does not pick up another tenant\'s pointer', () => {
  const l = lineageOf(db, 'a-live');
  expect(l.chain.map((c) => c.id)).toEqual([]);
  expect(l.live).toEqual({ id: 'a-live' });
});
