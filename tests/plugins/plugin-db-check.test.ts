import { describe, expect, test } from 'bun:test';
import { refuseStatement, splitStatements } from '@/plugins/plugin-db-check.ts';

const owned = new Set(['mine', 'mine_log']);
const tableOf = (name: string) => ({ idx_core: 'oracle_documents', idx_mine: 'mine' } as Record<string, string>)[name];
const refuse = (sql: string) => splitStatements(sql).map((s) => refuseStatement(s, owned, tableOf)).find(Boolean) ?? null;

describe('plugin migration statement check (#3132)', () => {
  test.each([
    'CREATE TABLE IF NOT EXISTS mine (id integer PRIMARY KEY)',
    'create table `mine` (id integer)',
    'CREATE INDEX IF NOT EXISTS idx_x ON mine (id)',
    'CREATE UNIQUE INDEX idx_y ON "mine" (id)',
    'ALTER TABLE mine ADD COLUMN tag text',
    'ALTER TABLE mine RENAME COLUMN a TO b',
    'INSERT INTO mine (id) VALUES (1)',
    'INSERT OR IGNORE INTO mine_log (id) VALUES (1)',
    'UPDATE mine SET id = 2',
    'DELETE FROM mine WHERE id = 1',
    'DROP INDEX IF EXISTS idx_mine',
    'DROP INDEX IF EXISTS idx_not_there_yet',
    'CREATE TRIGGER t AFTER INSERT ON mine BEGIN INSERT INTO mine_log (id) VALUES (NEW.id); UPDATE mine SET id = id; END;',
    '-- a comment about oracle_documents\nCREATE TABLE mine (note text DEFAULT \'DROP TABLE oracle_documents;\')',
    '/* DROP TABLE x; */ CREATE TABLE mine (id integer)',
  ])('allows %s', (sql) => { expect(refuse(sql)).toBeNull(); });

  test.each([
    ['CREATE TABLE oracle_documents (id integer)', 'targets "oracle_documents"'],
    ['CREATE INDEX idx_z ON oracle_documents (id)', 'targets "oracle_documents"'],
    ['ALTER TABLE oracle_documents ADD COLUMN x text', 'targets "oracle_documents"'],
    ['ALTER TABLE mine DROP COLUMN id', 'DROP COLUMN is never allowed'],
    ['ALTER TABLE mine RENAME TO other', 'RENAME TO is never allowed'],
    ['DROP TABLE mine', 'DROP TABLE is never allowed'],
    ['DROP TABLE IF EXISTS oracle_documents', 'DROP TABLE is never allowed'],
    ['DROP INDEX idx_core', 'sits on "oracle_documents"'],
    ['DELETE FROM oracle_documents', 'targets "oracle_documents"'],
    ['INSERT INTO settings (key) VALUES (1)', 'targets "settings"'],
    ['UPDATE settings SET key = 1', 'targets "settings"'],
    ['CREATE TRIGGER t AFTER INSERT ON oracle_documents BEGIN SELECT 1; END', 'targets "oracle_documents"'],
    ['CREATE TRIGGER t AFTER INSERT ON mine BEGIN DELETE FROM oracle_documents WHERE id = 1; END', 'trigger body writes "oracle_documents"'],
    ['PRAGMA foreign_keys = OFF', 'unsupported statement'],
    ['ATTACH DATABASE \'x.db\' AS x', 'unsupported statement'],
    ['CREATE TABLE mine (id integer); DROP TABLE oracle_documents;', 'DROP TABLE is never allowed'],
  ])('refuses %s', (sql, message) => { expect(refuse(sql)).toContain(message); });

  test('a trigger body with several statements stays one statement', () => {
    const parts = splitStatements('CREATE TRIGGER t AFTER DELETE ON mine BEGIN DELETE FROM mine_log WHERE id = OLD.id; SELECT 1; END; CREATE TABLE mine_log (id integer);');
    expect(parts).toHaveLength(2);
  });
});
