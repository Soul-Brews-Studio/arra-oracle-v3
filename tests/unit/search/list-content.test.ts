/**
 * A list page reads text for its own ids only (src/search/list-content.ts): order kept, missing text is ''.
 */
import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { withFtsContent } from '@/search/list-content.ts';

function store(): Database {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE oracle_fts_content (id INTEGER PRIMARY KEY, c0, c1, c2)');
  db.exec('CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL)');
  db.exec("INSERT INTO oracle_fts_content (c0, c1, c2) VALUES ('a', 'text a', '[]'), ('b', 'text b', '[]'), ('c', 'text c', '[]')");
  return db;
}

describe('withFtsContent', () => {
  test('fills content for the page in the page order, and reads no other row', () => {
    const db = store();
    const seen: string[] = [];
    const spy = { prepare: (sql: string) => { seen.push(sql); return db.prepare(sql); } };
    const rows = withFtsContent(spy as never, [{ id: 'c', n: 1 }, { id: 'a', n: 2 }]);
    expect(rows).toEqual([{ id: 'c', n: 1, content: 'text c' }, { id: 'a', n: 2, content: 'text a' }]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('c0 IN (?,?)');
  });

  test('a document with no text gets an empty string; an empty page asks nothing', () => {
    const db = store();
    expect(withFtsContent(db, [{ id: 'zzz' }])).toEqual([{ id: 'zzz', content: '' }]);
    let asked = 0;
    expect(withFtsContent({ prepare: () => { asked++; throw new Error('no query expected'); } } as never, [])).toEqual([]);
    expect(asked).toBe(0);
  });
});
