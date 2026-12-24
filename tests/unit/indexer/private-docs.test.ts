// #3383: the private-docs helpers find private-space documents (and their entity sidecar ids) and nothing else.
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { dropPrivate, privateDocIds } from '@/indexer/private-docs.ts';

const db = new Database(':memory:');
db.exec('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL)');
db.exec("INSERT INTO oracle_documents VALUES ('d1','default'),('r1','relic'),('c1','cedar')");
const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('private ids and their entity ids are found; others and unknown ids are not', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  expect([...privateDocIds(db, ['d1', 'r1', 'r1:entity:0', 'c1', 'nope'])].sort()).toEqual(['r1', 'r1:entity:0']);
  const kept = dropPrivate(db, [{ id: 'd1' }, { id: 'r1' }, { id: 'x', metadata: { tenant_id: 'relic' } }, { id: 'c1' }]);
  expect(kept.map((d) => d.id)).toEqual(['d1', 'c1']);
});

test('no private space: nothing is dropped', () => {
  delete process.env.ORACLE_PRIVATE_SPACES;
  expect(privateDocIds(db, ['r1']).size).toBe(0);
  expect(dropPrivate(db, [{ id: 'r1' }]).length).toBe(1);
});
