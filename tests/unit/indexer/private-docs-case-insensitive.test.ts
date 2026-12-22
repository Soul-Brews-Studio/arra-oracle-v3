// #3383: a 'RELIC' row is private when ORACLE_PRIVATE_SPACES says 'relic'; the id-based checks compare lowercased.
import { afterEach, expect, test } from 'bun:test';
import { dropPrivate, privateDocIds } from '@/indexer/private-docs.ts';
import { privateDb, seedDoc } from '../scripts/private-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('privateDocIds counts a case variant of the private tenant', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  seedDoc(db, 'u1', 'RELIC'); seedDoc(db, 'd1', 'default');
  expect([...privateDocIds(db, ['u1', 'u1:entity:a', 'd1'])].sort()).toEqual(['u1', 'u1:entity:a']);
});

test('privateDocIds matches when the env value itself is upper case', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'Relic';
  const db = privateDb();
  seedDoc(db, 'u1', 'relic');
  expect([...privateDocIds(db, ['u1'])]).toEqual(['u1']);
});

test('dropPrivate drops a doc whose metadata tag is a case variant', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const db = privateDb();
  const kept = dropPrivate(db, [
    { id: 'a', metadata: { tenant_id: 'RELIC' } }, { id: 'b', metadata: { tenant_id: 'default' } }, { id: 'c' },
  ]);
  expect(kept.map((d) => d.id)).toEqual(['b', 'c']);
});
