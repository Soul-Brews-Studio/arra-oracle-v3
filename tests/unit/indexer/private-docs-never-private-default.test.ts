// #3383: 'default' and '*' are never private, in any case. ORACLE_PRIVATE_SPACES=Default must not turn every default
// document into a private one (that would cancel default vector jobs and let purge-private delete default vectors).
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { dropPrivate, privateDocIds, privateIdsLower } from '@/indexer/private-docs.ts';

const db = new Database(':memory:');
db.exec('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL)');
db.exec("INSERT INTO oracle_documents VALUES ('d1','default'),('r1','relic')");
const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('Default / DEFAULT / * are ignored; a real private space still counts', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'Default,DEFAULT, * ,Relic';
  expect(privateIdsLower()).toEqual(['relic']);
  expect([...privateDocIds(db, ['d1', 'r1'])]).toEqual(['r1']);
  expect(dropPrivate(db, [{ id: 'd1' }, { id: 'x', metadata: { tenant_id: 'DEFAULT' } }]).map((d) => d.id)).toEqual(['d1', 'x']);
});
