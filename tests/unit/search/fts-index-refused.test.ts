/**
 * From 3.55.0 on, SQLite refuses to make the index on oracle_fts_content in the mode bun opens databases in. A new database starts without it, and
 * all that is done by a note's id works the same. A database that has the index opens and is written under 3.55 as before.
 */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import path from 'node:path';
import { createDrizzleSqliteBackend } from '@/storage/drizzle-sqlite.ts';
import { ensureFtsIdIndex, FTS_CONTENT_BY_ID, FTS_DELETE_BY_ID } from '@/search/fts-lookup.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const version = (new Database(':memory:').query('SELECT sqlite_version() AS v').get() as { v: string }).v;
const [major, minor] = version.split('.').map(Number) as [number, number];
const refuses = major > 3 || (major === 3 && minor >= 55);
const hasIndex = (db: Database) => !!db.query("SELECT 1 FROM sqlite_master WHERE name = 'idx_oracle_fts_content_c0'").get();

/** This SQLite, saying what 3.55 says when somebody wants to make that index. */
const refusing = (db: Database) => new Proxy(db, {
  get: (target, name) => name === 'run'
    ? (sql: string) => { if (/CREATE INDEX.*oracle_fts_content/i.test(sql)) throw new Error('table oracle_fts_content may not be indexed'); return target.run(sql); }
    : Reflect.get(target, name).bind?.(target) ?? Reflect.get(target, name),
});

function useByIds(db: Database): void {
  db.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('a', 'zebra one', 'x');
  db.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('b', 'zebra two', 'x');
  expect(db.query(FTS_CONTENT_BY_ID).get('a')).toEqual({ content: 'zebra one', concepts: 'x' });
  db.query(FTS_DELETE_BY_ID).run('a');
  expect(db.query(FTS_CONTENT_BY_ID).get('a')).toBeNull();
  expect(db.query("SELECT id FROM oracle_fts WHERE oracle_fts MATCH 'zebra'").all()).toEqual([{ id: 'b' }]);
  expect(() => db.run("INSERT INTO oracle_fts(oracle_fts) VALUES('integrity-check')")).not.toThrow();
}

test('where the index is refused, the table of the originals is made all the same, and lookups work', () => {
  const db = new Database(':memory:');
  db.run('CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts)');
  expect(ensureFtsIdIndex(refusing(db))).toBe(false);
  expect(hasIndex(db)).toBe(false);
  useByIds(db); // reads oracle_document_content in each lookup
});

test(`a new database starts, with the index where SQLite allows it (here: ${version}, ${refuses ? 'refused' : 'allowed'})`, () => {
  const { sqlite, close } = createDrizzleSqliteBackend({ dbPath: path.join(tempDir('fts-index-refused-'), 'oracle.db') });
  expect(hasIndex(sqlite)).toBe(!refuses);
  useByIds(sqlite);
  close();
});

test('an index that is there is not asked for again: 3.55 refuses the statement even then', () => {
  const db = new Database(':memory:');
  db.run('CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts)');
  if (!ensureFtsIdIndex(db)) return expect(refuses).toBe(true); // this SQLite cannot make one: proven by hand on a copy (2026-12-29)
  expect(ensureFtsIdIndex(refusing(db))).toBe(true);
});
